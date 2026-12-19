import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { openDb, deleteLocalDb, table } from '@/lib/db';
import { canRenewInBackground, clearToken, fetchUserInfo, getValidToken, refreshSilently, requestToken, signInWithCode, type GoogleUser } from '@/lib/google';
import { TOKEN_HELPER_URL } from '@/lib/config';
import { createSpreadsheet, findSpreadsheet, isSpreadsheetGone } from '@/lib/sheets';
import { configureSync, startAutoSync, stopSync, syncNow, getSyncState, requestSync, useSyncState } from '@/lib/sync';
import { seedDefaults } from '@/lib/seed';

type Mode = 'google' | 'local';
interface Session { user: GoogleUser; mode: Mode }
type Phase = 'loading' | 'signed-out' | 'working' | 'ready';

interface AuthCtx {
  phase: Phase;
  step: string;
  error: string | null;
  session: Session | null;
  spreadsheetId: string | null;
  signIn(): Promise<void>;
  useLocal(): Promise<void>;
  reconnect(): Promise<void>;
  signOut(): Promise<void>;
}

const Ctx = createContext<AuthCtx | null>(null);
const SESSION_KEY = 'hishab.session';
const sheetKey = (sub: string) => `hishab.sheet.${sub}`;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [step, setStep] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [spreadsheetId, setSpreadsheetId] = useState<string | null>(null);
  const sync = useSyncState();

  const ensureSheet = useCallback(async (sub: string) => {
    const known = localStorage.getItem(sheetKey(sub));
    if (known && !(await isSpreadsheetGone(known))) return known;
    let id = await findSpreadsheet();
    if (!id) {
      setStep('Creating your Hishab sheet in Google Drive…');
      id = await createSpreadsheet();
      if ((await table('categories').count()) === 0) await seedDefaults();
    }
    localStorage.setItem(sheetKey(sub), id);
    setSpreadsheetId(id);
    return id;
  }, []);

  const start = useCallback((s: Session) => {
    openDb(s.user.sub);
    const sid = localStorage.getItem(sheetKey(s.user.sub));
    setSpreadsheetId(sid);
    configureSync({ userId: s.user.sub, spreadsheetId: sid, local: s.mode === 'local', ensureSheet: () => ensureSheet(s.user.sub) });
    setSession(s);
  }, [ensureSheet]);

  // restore session on load — works fully offline
  useEffect(() => {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (raw) { start(JSON.parse(raw)); setPhase('ready'); return; }
    } catch { /* ignore */ }
    setPhase('signed-out');
  }, [start]);

  // background sync while signed in
  useEffect(() => {
    if (phase !== 'ready' || !session || session.mode === 'local') return;
    return startAutoSync();
  }, [phase, session]);

  // A deliberate tap on "Tap to reconnect": silent renewal first, Google's window only if that can't work.
  const reconnect = useCallback(async () => {
    if (!session || session.mode !== 'google') return;
    if (!(await refreshSilently())) {
      if (TOKEN_HELPER_URL) await signInWithCode({ hint: session.user.email });
      else await requestToken({ prompt: '', hint: session.user.email });
    }
    requestSync(0);
  }, [session]);

  // Access expired: renew in the background. Never opens a Google window by itself.
  useEffect(() => {
    if (sync.status !== 'needs-auth' || !navigator.onLine || session?.mode !== 'google' || !canRenewInBackground()) return;
    let alive = true;
    void refreshSilently().then((t) => { if (t && alive) requestSync(0); });
    return () => { alive = false; };
  }, [sync.status, session]);

  const signIn = useCallback(async () => {
    setError(null);
    try {
      setStep('Waiting for Google…');
      // with the token helper, sign-in also sets up silent renewal for this device
      if (TOKEN_HELPER_URL) await signInWithCode();
      else await requestToken({ prompt: 'select_account' });
      setPhase('working');
      setStep('Loading your profile…');
      const user = await fetchUserInfo();
      const s: Session = { user, mode: 'google' };
      start(s);
      setStep('Finding your Hishab sheet…');
      await ensureSheet(user.sub);
      configureSync({ userId: user.sub, spreadsheetId: localStorage.getItem(sheetKey(user.sub)), local: false, ensureSheet: () => ensureSheet(user.sub) });
      setStep('Syncing your data…');
      await syncNow();
      if (getSyncState().status === 'error') throw new Error(getSyncState().error ?? 'Sync failed');
      localStorage.setItem(SESSION_KEY, JSON.stringify(s));
      setPhase('ready');
    } catch (e) {
      setError((e as Error).message);
      setSession(null);
      stopSync();
      setPhase('signed-out');
    } finally {
      setStep('');
    }
  }, [start, ensureSheet]);

  const useLocal = useCallback(async () => {
    const s: Session = { user: { sub: 'local', email: '', name: 'Guest' }, mode: 'local' };
    start(s);
    if ((await table('categories').count()) === 0) await seedDefaults();
    localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    setPhase('ready');
  }, [start]);

  const signOut = useCallback(async () => {
    if (!session) return;
    if (session.mode === 'google' && getValidToken() && navigator.onLine) {
      try { await syncNow(); } catch { /* ignore */ }
    }
    stopSync();
    if (session.mode === 'google') clearToken();
    await deleteLocalDb(session.user.sub);
    localStorage.removeItem(SESSION_KEY);
    setSession(null);
    setSpreadsheetId(null);
    setPhase('signed-out');
  }, [session]);

  return (
    <Ctx.Provider value={{ phase, step, error, session, spreadsheetId, signIn, useLocal, reconnect, signOut }}>
      {children}
    </Ctx.Provider>
  );
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside provider');
  return c;
}
