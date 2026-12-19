import { GOOGLE_CLIENT_ID, SCOPES, TOKEN_HELPER_URL } from './config';

/* Minimal typings for Google Identity Services token client */
interface TokenResponse { access_token: string; expires_in: number; error?: string; error_description?: string }
interface TokenClient { requestAccessToken(o?: { prompt?: string; login_hint?: string }): void }
interface CodeResponse { code?: string; error?: string; error_description?: string }
interface CodeClient { requestCode(): void }
declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient(c: {
            client_id: string; scope: string;
            callback: (r: TokenResponse) => void;
            error_callback?: (e: { type: string; message?: string }) => void;
          }): TokenClient;
          initCodeClient(c: {
            client_id: string; scope: string; ux_mode: 'popup'; prompt?: string; login_hint?: string;
            callback: (r: CodeResponse) => void;
            error_callback?: (e: { type: string; message?: string }) => void;
          }): CodeClient;
          revoke(token: string, done?: () => void): void;
        };
      };
    };
  }
}

export class AuthError extends Error {}

const TOKEN_KEY = 'hishab.token';
const REFRESH_KEY = 'hishab.refresh';
let gisPromise: Promise<void> | null = null;
let client: TokenClient | null = null;
let pending: { resolve: (t: string) => void; reject: (e: Error) => void } | null = null;

export function loadGis(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gisPromise) return gisPromise;
  gisPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { gisPromise = null; reject(new Error('Could not load Google sign-in (offline?)')); };
    document.head.appendChild(s);
  });
  return gisPromise;
}

function getClient(): TokenClient {
  if (client) return client;
  client = window.google!.accounts.oauth2.initTokenClient({
    client_id: GOOGLE_CLIENT_ID,
    scope: SCOPES,
    callback: (r) => {
      if (r.error || !r.access_token) {
        pending?.reject(new AuthError(r.error_description || r.error || 'Sign-in failed'));
      } else {
        storeAccess(r.access_token, r.expires_in);
        pending?.resolve(r.access_token);
      }
      pending = null;
    },
    error_callback: (e) => {
      pending?.reject(new AuthError(e.type === 'popup_closed' ? 'Sign-in window was closed' : e.message || e.type));
      pending = null;
    },
  });
  return client;
}

/** Must be called from a user gesture (click/tap) so the popup is not blocked. */
export async function requestToken(opts: { prompt?: '' | 'consent' | 'select_account'; hint?: string } = {}): Promise<string> {
  await loadGis();
  return new Promise((resolve, reject) => {
    pending = { resolve, reject };
    getClient().requestAccessToken({ prompt: opts.prompt ?? '', login_hint: opts.hint });
  });
}

function storeAccess(token: string, expiresIn: number) {
  const expiresAt = Date.now() + (Number(expiresIn || 3600) - 120) * 1000;
  try { localStorage.setItem(TOKEN_KEY, JSON.stringify({ t: token, e: expiresAt })); } catch { /* ignore */ }
}
const getRefresh = () => { try { return localStorage.getItem(REFRESH_KEY); } catch { return null; } };

/* ── Background renewal (needs the Apps Script token helper) ───────────────────────────────
 * Sign-in once with a popup → one-time code → the helper swaps it for a refresh token kept on
 * this device. From then on the helper swaps the refresh token for fresh access with a plain
 * request: no Google window, no tap, even when the app was closed for days. */

export const canRenewInBackground = () => !!TOKEN_HELPER_URL && !!getRefresh();

async function helper(body: Record<string, string>) {
  const res = await fetch(TOKEN_HELPER_URL, {
    method: 'POST',
    // text/plain keeps it a "simple" request (no CORS preflight), which Apps Script needs
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body),
  });
  return (await res.json()) as { access_token?: string; expires_in?: number; refresh_token?: string; error?: string; error_description?: string };
}

/** Popup sign-in that also gives a refresh token. Must run from a click. */
export async function signInWithCode(opts: { hint?: string } = {}): Promise<string> {
  await loadGis();
  const code = await new Promise<string>((resolve, reject) => {
    window.google!.accounts.oauth2.initCodeClient({
      client_id: GOOGLE_CLIENT_ID, scope: SCOPES, ux_mode: 'popup',
      // consent makes Google issue a refresh token for this device
      prompt: 'select_account consent', login_hint: opts.hint,
      callback: (r) => (r.code ? resolve(r.code) : reject(new AuthError(r.error_description || r.error || 'Sign-in failed'))),
      error_callback: (e) => reject(new AuthError(e.type === 'popup_closed' ? 'Sign-in window was closed' : e.message || e.type)),
    }).requestCode();
  });
  const r = await helper({ action: 'exchange', code, redirect_uri: window.location.origin });
  if (!r.access_token) throw new AuthError(r.error_description || r.error || 'Sign-in failed');
  storeAccess(r.access_token, r.expires_in ?? 3600);
  if (r.refresh_token) { try { localStorage.setItem(REFRESH_KEY, r.refresh_token); } catch { /* ignore */ } }
  return r.access_token;
}

let refreshing: Promise<string | null> | null = null;
/** Fresh access from the refresh token, silently. null when not possible (offline, revoked, no helper). */
export function refreshSilently(): Promise<string | null> {
  const rt = getRefresh();
  if (!TOKEN_HELPER_URL || !rt || !navigator.onLine) return Promise.resolve(null);
  refreshing ??= (async () => {
    try {
      const r = await helper({ action: 'refresh', refresh_token: rt });
      if (r.access_token) { storeAccess(r.access_token, r.expires_in ?? 3600); return r.access_token; }
      if (r.error === 'invalid_grant') { try { localStorage.removeItem(REFRESH_KEY); } catch { /* ignore */ } } // revoked or expired
      return null;
    } catch { return null; } finally { refreshing = null; }
  })();
  return refreshing;
}

/** A usable access token: the current one, or a silently renewed one. */
export async function ensureToken(): Promise<string | null> {
  return getValidToken() ?? (await refreshSilently());
}

export function getValidToken(): string | null {
  try {
    const raw = localStorage.getItem(TOKEN_KEY);
    if (!raw) return null;
    const { t, e } = JSON.parse(raw) as { t: string; e: number };
    return Date.now() < e ? t : null;
  } catch { return null; }
}

export function clearToken() {
  const t = getValidToken(), rt = getRefresh();
  try { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(REFRESH_KEY); } catch { /* ignore */ }
  const revoke = rt ?? t;
  if (revoke) fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(revoke)}`, { method: 'POST', mode: 'no-cors' }).catch(() => {});
}

/** fetch with the current Google token. Throws AuthError when there is no valid token. */
export async function gfetch<T = unknown>(url: string, init: RequestInit = {}): Promise<T> {
  const call = (token: string) => fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  const token = await ensureToken();
  if (!token) throw new AuthError('Not signed in');
  let res = await call(token);
  if (res.status === 401) {
    try { localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
    const fresh = await refreshSilently();
    if (!fresh) throw new AuthError('Session expired');
    res = await call(fresh);
    if (res.status === 401) throw new AuthError('Session expired');
  }
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`;
    try { const j = await res.json(); msg = j?.error?.message ?? msg; } catch { /* ignore */ }
    throw Object.assign(new Error(msg), { status: res.status });
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export interface GoogleUser { sub: string; email: string; name: string; picture?: string }

export function fetchUserInfo() {
  return gfetch<GoogleUser>('https://www.googleapis.com/oauth2/v3/userinfo');
}
