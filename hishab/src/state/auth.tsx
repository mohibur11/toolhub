import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { openDb, deleteLocalDb, table } from '@/lib/db';
import { clearToken, fetchUserInfo, getValidToken, requestToken, type GoogleUser } from '@/lib/google';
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

  const reconnect = useCallback(async () => {
    if (!session || session.mode !== 'google') return;
    await requestToken({ prompt: '', hint: session.user.email });
    requestSync(0);
  }, [session]);

  // Token expired: refresh quietly on the user's next tap (browsers need a tap to open Google's window).
  useEffect(() => {
    if (sync.status !== 'needs-auth' || !navigator.onLine || session?.mode !== 'google') return;
    const lastTry = Number(sessionStorage.getItem('hishab.autoReconnect') || 0);
    if (Date.now() - lastTry < 10 * 60_000) return;
    const handler = () => {
      sessionStorage.setItem('hishab.autoReconnect', String(Date.now()));
      reconnect().catch(() => { /* user can use the Reconnect chip */ });
    };
    window.addEventListener('pointerdown', handler, { once: true, capture: true });
    return () => window.removeEventListener('pointerdown', handler, { capture: true });
  }, [sync.status, session, reconnect]);

  const signIn = useCallback(async () => {
    setError(null);
    try {
      setStep('Waiting for Google…');
      await requestToken({ prompt: 'select_account' });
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
