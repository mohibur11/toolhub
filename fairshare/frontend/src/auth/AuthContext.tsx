import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { User } from '@shared/types';
import { api, ApiCallError, onNeedsSignIn, resetApi } from '../api/client';
import { forgetCachedGroups } from '../api/hooks';
import { persister } from '../api/queryClient';import { isOnline } from '../offline/online';
import { isNative } from '../platform';
import { loadAccount, onSyncedUser, outbox, startSync, stopSync, sync } from '../offline/runtime';
import {
  describeSignInError,
  dropToken,
  hasToken,
  lastEmail,
  renewNative,
  renewWithPopup,
  signInNative,
  signInWithRedirect,
  signOutLocally,
  tokenExpiresAt,
  type RedirectResult,
} from '../google/auth';

type Status = 'loading' | 'signedOut' | 'signedIn';

interface AuthState {
  status: Status;
  user: User | null;
  /** Google access ran out during use; tapping "Continue" (reconnect) renews it. */
  needsReconnect: boolean;
  /** Why the last sign-in failed, for the login page. */
  signInError: string;
  /** Go to Google to sign in (choose the account). */
  signIn: () => void;
  /** Renew Google access with a popup. Call from a click. */
  reconnect: () => Promise<void>;
  signOut: () => void;
  /** Replace the signed-in user's profile (e.g. after changing their name). */
  updateUser: (u: User) => void;
}

const AuthContext = createContext<AuthState | null>(null);
const USER_KEY = 'fairshare.user';

export function readUser(): User | null {
  try {
    const v = localStorage.getItem(USER_KEY);
    return v ? (JSON.parse(v) as User) : null;
  } catch {
    return null;
  }
}

function saveUser(u: User | null) {
  try {
    if (u) localStorage.setItem(USER_KEY, JSON.stringify(u));
    else localStorage.removeItem(USER_KEY);
  } catch {
    // ignore
  }
}

export function AuthProvider({ children, redirect }: { children: ReactNode; redirect: RedirectResult }) {
  const queryClient = useQueryClient();
  // With Google access still valid, paint straight away with the last known profile; `me` confirms it.
  // With no connection, a returning user also goes straight in: their data and changes are on this device.
  // The Android app also goes straight in: it renews Google access without any screen.
  const native = isNative();
  const stored = readUser();
  const returning = !!stored && lastEmail() === stored.email;
  const offlineStart = !hasToken() && !isOnline() && returning;
  const cachedUser = hasToken() || offlineStart || (native && returning) ? stored : null;
  const [user, setUser] = useState<User | null>(cachedUser);
  const [status, setStatus] = useState<Status>(cachedUser ? 'signedIn' : 'loading');
  const [needsReconnect, setNeedsReconnect] = useState(false);
  const [signInError, setSignInError] = useState(redirect && !redirect.ok ? describeSignInError(redirect.error) : '');
  const renewing = useRef(false);

  const remember = useCallback((u: User) => {
    setUser(u);
    saveUser(u);
    setStatus('signedIn');
    setNeedsReconnect(false);
  }, []);

  /** Read who is signed in from Google, then show their data and start syncing. */
  const confirmAccount = useCallback(
    async (previous: User | null) => {
      const r = await api('me', {});
      // Another account signed in on this device: drop what was cached for the previous one.
      if (previous && previous.email !== r.user.email) {
        stopSync();
        forgetCachedGroups();
        queryClient.clear();
      }
      await loadAccount(r.user.email);
      remember(r.user);
      startSync();
    },
    [queryClient, remember],
  );

  const signIn = useCallback(() => {
    setSignInError('');
    if (!isNative()) return signInWithRedirect({ chooseAccount: true });
    signInNative()
      .then(() => confirmAccount(readUser()))
      .catch((e: { code?: string; message?: string }) => {
        if (e.code !== 'cancelled')
          setSignInError(e.code === 'missing_scopes' ? describeSignInError('missing_scopes') : e.message || 'Google sign-in failed.');
      });
  }, [confirmAccount]);

  const signOut = useCallback(() => {
    const waiting = outbox.snapshot().length;
    if (
      waiting &&
      !confirm(
        `${waiting === 1 ? '1 change hasn’t' : `${waiting} changes haven’t`} synced yet. They stay on this device and sync the next time you sign in here. Sign out anyway?`,
      )
    )
      return;
    stopSync();
    signOutLocally();
    saveUser(null);
    forgetCachedGroups();
    resetApi();
    queryClient.clear();
    void persister.removeClient();
    setUser(null);
    setNeedsReconnect(false);
    setStatus('signedOut');
  }, [queryClient]);

  const reconnect = useCallback(async () => {
    await (isNative() ? renewNative(true) : renewWithPopup());
    setNeedsReconnect(false);
    void sync.kick();
    await queryClient.invalidateQueries();
  }, [queryClient]);

  // Start-up: use the token we have, or (for someone who signed in before) fetch a new one without a click.
  useEffect(() => {
    let lastQuietRenewal = 0;
    onNeedsSignIn(() => {
      // The Android app tries a quiet renewal first; the banner is only for when Google wants a confirmation.
      // At most once a minute: if Google keeps refusing fresh tokens (access removed), ask instead of looping.
      if (!isNative() || Date.now() - lastQuietRenewal < 60_000) return setNeedsReconnect(true);
      lastQuietRenewal = Date.now();
      renewNative(false)
        .then(() => {
          setNeedsReconnect(false);
          void sync.kick();
        })
        .catch(() => setNeedsReconnect(true));
    });
    const failedJustNow = !!redirect && !redirect.ok;
    if (offlineStart) {
      // Changes made now wait on the device; Google access is renewed once the connection is back.
      startSync();
      return;
    }
    if (!hasToken() && !native) {
      if (lastEmail() && !failedJustNow) signInWithRedirect();
      else setStatus('signedOut');
      return;
    }
    if (native && !lastEmail()) {
      setStatus('signedOut');
      return;
    }
    if (cachedUser) startSync();
    confirmAccount(cachedUser).catch((e: ApiCallError) => {
      if (e.code === 'NEEDS_SIGNIN') {
        dropToken();
        if (native) {
          if (cachedUser) return setNeedsReconnect(true);
          return setStatus('signedOut');
        }
        if (lastEmail() && !failedJustNow) return signInWithRedirect();
      }
      // No connection right now: carry on with what's on this device.
      if (cachedUser && e.network) return;
      if (!cachedUser) {
        setSignInError(e.message);
        setStatus('signedOut');
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Renew quietly on a tap shortly before access runs out (browsers allow Google's popup only after a tap),
  // and show the "Continue" banner if it ran out while the app was idle.
  useEffect(() => {
    if (status !== 'signedIn') return;
    if (isNative()) {
      // Android renews quietly ahead of time, so a save never waits for it.
      const tick = setInterval(() => {
        if (isOnline() && tokenExpiresAt() - Date.now() < 5 * 60_000) void renewNative(false).catch(() => undefined);
      }, 60_000);
      return () => clearInterval(tick);
    }
    const onTap = () => {
      const left = tokenExpiresAt() - Date.now();
      if (renewing.current || left > 5 * 60_000) return;
      renewing.current = true;
      renewWithPopup()
        .then(() => {
          setNeedsReconnect(false);
          void sync.kick();
        })
        .catch(() => !hasToken(0) && setNeedsReconnect(true))
        .finally(() => (renewing.current = false));
    };
    const tick = setInterval(() => !hasToken(0) && setNeedsReconnect(true), 30_000);
    window.addEventListener('pointerdown', onTap, true);
    return () => {
      clearInterval(tick);
      window.removeEventListener('pointerdown', onTap, true);
    };
  }, [status]);

  const updateUser = useCallback((u: User) => {
    setUser(u);
    saveUser(u);
  }, []);

  // Your name, as written to your groups by the sync.
  useEffect(() => onSyncedUser(updateUser), [updateUser]);

  const value = useMemo(
    () => ({ status, user, needsReconnect, signInError, signIn, reconnect, signOut, updateUser }),
    [status, user, needsReconnect, signInError, signIn, reconnect, signOut, updateUser],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/** The signed-in user; only call inside authenticated routes. */
export function useMe(): User {
  const { user } = useAuth();
  if (!user) throw new Error('Not signed in');
  return user;
}
