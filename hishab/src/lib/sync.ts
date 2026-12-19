import { useSyncExternalStore } from 'react';
import { table } from './db';
import { AuthError, ensureToken } from './google';
import { ensureSchema, readAll, toRowArray, writeRows, type Headers } from './sheets';
import { TABLE_NAMES, type BaseRow, type TableName } from './schema';

export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'needs-auth' | 'error' | 'local';

interface State { status: SyncStatus; lastSync: number | null; pending: number; error: string | null }

let state: State = { status: 'idle', lastSync: null, pending: 0, error: null };
const listeners = new Set<() => void>();
const set = (p: Partial<State>) => { state = { ...state, ...p }; listeners.forEach((l) => l()); };

export function useSyncState(): State {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state);
}
export const getSyncState = () => state;

interface Ctx { userId: string; spreadsheetId: string | null; local: boolean; ensureSheet?: () => Promise<string> }
let ctx: Ctx | null = null;
let headers: Headers | null = null;
let running = false;
let again = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let failures = 0;

export function configureSync(c: Ctx) {
  ctx = c;
  headers = null;
  set({ status: c.local ? 'local' : 'idle', lastSync: Number(localStorage.getItem(`hishab.lastSync.${c.userId}`)) || null });
  refreshPending();
}

export function stopSync() { ctx = null; if (timer) clearTimeout(timer); }

async function refreshPending() {
  if (!ctx) return;
  let n = 0;
  for (const t of TABLE_NAMES) n += await table(t).where('_dirty').equals(1).count();
  set({ pending: n });
}

/** Debounced background sync — call after any local change. */
export function requestSync(delay = 1200) {
  refreshPending();
  if (!ctx || ctx.local) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { void syncNow(); }, delay);
}

export async function syncNow(): Promise<void> {
  if (!ctx || ctx.local) return;
  if (running) { again = true; return; }
  if (!navigator.onLine) { set({ status: 'offline' }); return; }
  if (!(await ensureToken())) { set({ status: 'needs-auth' }); return; }

  running = true;
  set({ status: 'syncing', error: null });
  try {
    if (!ctx.spreadsheetId) {
      if (!ctx.ensureSheet) throw new Error('No spreadsheet');
      ctx.spreadsheetId = await ctx.ensureSheet();
    }
    const id = ctx.spreadsheetId;
    headers ??= await ensureSchema(id);
    const remote = await readAll(id, headers);

    const updates: { t: TableName; row: number; values: unknown[] }[] = [];
    const appends: { t: TableName; values: unknown[] }[] = [];
    const pushed: { t: TableName; id: string; updatedAt: string }[] = [];

    for (const t of TABLE_NAMES) {
      const tbl = table<BaseRow>(t);
      const locals = await tbl.toArray();
      const localMap = new Map(locals.map((r) => [r.id, r]));
      const remoteMap = new Map(remote[t].map((r) => [String(r.rec.id), r]));
      // Compare whole rows, not just updatedAt: edits typed into the sheet don't change updatedAt.
      const cells = (r: BaseRow) => JSON.stringify(toRowArray(t, headers!, r as unknown as Record<string, unknown>));
      const toPut: BaseRow[] = [];
      const toDelete: string[] = [];

      // pull: remote → local
      for (const { rec } of remote[t]) {
        const r = rec as unknown as BaseRow;
        const l = localMap.get(r.id);
        if (!l) toPut.push({ ...r, _dirty: 0 });
        else if (l._dirty) { if (String(r.updatedAt) > String(l.updatedAt)) toPut.push({ ...r, _dirty: 0 }); }
        else if (cells(r) !== cells(l)) toPut.push({ ...r, _dirty: 0 });
      }
      // push: dirty local → remote; synced rows gone from the sheet were deleted there
      for (const l of locals) {
        const rr = remoteMap.get(l.id);
        if (l._dirty) {
          if (rr && String(rr.rec.updatedAt) > String(l.updatedAt)) continue; // remote newer, already pulled
          const { _dirty, ...clean } = l;
          void _dirty;
          const values = toRowArray(t, headers, clean as Record<string, unknown>);
          if (rr) updates.push({ t, row: rr.row, values });
          else appends.push({ t, values });
          pushed.push({ t, id: l.id, updatedAt: l.updatedAt });
        } else if (!rr) {
          toDelete.push(l.id);
        }
      }
      if (toPut.length) await tbl.bulkPut(toPut);
      if (toDelete.length) await tbl.bulkDelete(toDelete);
    }

    await writeRows(id, updates, appends);

    // clear dirty flags only for rows not edited again while we were syncing
    for (const p of pushed) {
      const tbl = table<BaseRow>(p.t);
      await tbl.where('id').equals(p.id).modify((r) => { if (r.updatedAt === p.updatedAt) r._dirty = 0; });
    }

    failures = 0;
    const now = Date.now();
    localStorage.setItem(`hishab.lastSync.${ctx.userId}`, String(now));
    set({ status: 'idle', lastSync: now });
  } catch (e) {
    if (e instanceof AuthError) set({ status: 'needs-auth' });
    else if (!navigator.onLine) set({ status: 'offline' });
    else {
      failures++;
      set({ status: 'error', error: (e as Error).message });
      // gentle retry with backoff (max ~5 min)
      requestSync(Math.min(300_000, 5000 * 2 ** failures));
    }
  } finally {
    running = false;
    await refreshPending();
    if (again) { again = false; requestSync(300); }
  }
}

/** Wire up automatic triggers: reconnect, tab focus, and a periodic pull. */
export function startAutoSync(): () => void {
  const onOnline = () => requestSync(200);
  const onOffline = () => set({ status: ctx?.local ? 'local' : 'offline' });
  const onVis = () => { if (document.visibilityState === 'visible') requestSync(300); };
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  document.addEventListener('visibilitychange', onVis);
  const iv = setInterval(() => { if (document.visibilityState === 'visible') requestSync(0); }, 60_000);
  requestSync(100);
  return () => {
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
    document.removeEventListener('visibilitychange', onVis);
    clearInterval(iv);
  };
}
