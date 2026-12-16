import { GOOGLE_CLIENT_ID, SCOPES } from './config';

/* Minimal typings for Google Identity Services token client */
interface TokenResponse { access_token: string; expires_in: number; error?: string; error_description?: string }
interface TokenClient { requestAccessToken(o?: { prompt?: string; login_hint?: string }): void }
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
          revoke(token: string, done?: () => void): void;
        };
      };
    };
  }
}

export class AuthError extends Error {}

const TOKEN_KEY = 'hishab.token';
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
        const expiresAt = Date.now() + (r.expires_in - 60) * 1000;
        try { localStorage.setItem(TOKEN_KEY, JSON.stringify({ t: r.access_token, e: expiresAt })); } catch { /* ignore */ }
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

export function getValidToken(): string | null {
  try {
    const raw = localStorage.getItem(TOKEN_KEY);
    if (!raw) return null;
    const { t, e } = JSON.parse(raw) as { t: string; e: number };
    return Date.now() < e ? t : null;
  } catch { return null; }
}

export function clearToken() {
  const t = getValidToken();
  try { localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
  if (t) window.google?.accounts.oauth2.revoke(t);
}

/** fetch with the current Google token. Throws AuthError when there is no valid token. */
export async function gfetch<T = unknown>(url: string, init: RequestInit = {}): Promise<T> {
  const token = getValidToken();
  if (!token) throw new AuthError('Not signed in');
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  if (res.status === 401) {
    try { localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
    throw new AuthError('Session expired');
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
