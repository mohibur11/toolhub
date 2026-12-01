// The app's one outbox and sync engine, wired to the data cache. Sync runs while the app is open: after every
// save, when the connection returns, when the app comes back to the screen, and every minute while changes wait.
import { useSyncExternalStore } from 'react';
import type { ApiActions, GroupDetail, User } from '@shared/types';
import { forgetProfile, reportNeedsSignIn, syncClock, syncDataApi } from '../api/client';
import { queryClient } from '../api/queryClient';
import { summaryOf } from '../data/groupDoc';
import { newId } from '../lib/id';
import { deviceKV } from './kv';
import { isOnline, onOnlineChange } from './online';
import { Outbox, type OutboxOp } from './outbox';
import { SyncEngine, type SyncPhase } from './syncEngine';

export const keys = {
  groups: ['groups'] as const,
  group: (id: string) => ['group', id] as const,
  activity: (id: string) => ['activity', id] as const,
  access: (id: string) => ['access', id] as const,
};

export const outbox = new Outbox(deviceKV(), newId);

// ---- events the UI listens to ----

type Notice = { message: string; kind: 'info' | 'error' };
const noticeListeners = new Set<(n: Notice) => void>();
const remapListeners = new Set<(localId: string, realId: string) => void>();
const userListeners = new Set<(u: User) => void>();
function listen<F>(set: Set<F>, fn: F): () => void {
  set.add(fn);
  return () => void set.delete(fn);
}
export const onSyncNotice = (fn: (n: Notice) => void) => listen(noticeListeners, fn);
export const onGroupRemap = (fn: (localId: string, realId: string) => void) => listen(remapListeners, fn);
export const onSyncedUser = (fn: (u: User) => void) => listen(userListeners, fn);

let myEmail = '';

function showDetail(groupId: string, d: GroupDetail | null) {
  type List = ApiActions['listGroups']['res'];
  if (!d) {
    queryClient.removeQueries({ queryKey: keys.group(groupId) });
    queryClient.setQueryData<List>(keys.groups, (list) => list?.filter((g) => g.id !== groupId));
    return;
  }
  queryClient.setQueryData(keys.group(groupId), d);
  const summary = summaryOf(d, myEmail);
  queryClient.setQueryData<List>(keys.groups, (list) =>
    list ? (list.some((g) => g.id === groupId) ? list.map((g) => (g.id === groupId ? summary : g)) : [summary, ...list]) : list,
  );
  void queryClient.invalidateQueries({ queryKey: keys.activity(groupId) });
}

export const sync = new SyncEngine({
  outbox,
  data: syncDataApi,
  clock: syncClock,
  onDetail: showDetail,
  onUser: (u) => {
    forgetProfile();
    userListeners.forEach((fn) => fn(u));
    void queryClient.invalidateQueries({ queryKey: ['group'] });
  },
  onRemap: (localId, realId) => remapListeners.forEach((fn) => fn(localId, realId)),
  onNotice: (message, kind) => noticeListeners.forEach((fn) => fn({ message, kind })),
  myEmail: () => myEmail,
  isOnline,
});

sync.subscribe(() => {
  if (sync.phase === 'signin') reportNeedsSignIn();
});

// ---- starting and stopping with the signed-in account ----

let wired = false;
function wireTriggers() {
  if (wired || typeof window === 'undefined') return;
  wired = true;
  onOnlineChange(() => isOnline() && void sync.kick());
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void sync.kick());
  setInterval(() => outbox.next() && void sync.kick(), 60_000);
}

/** Load this account's waiting changes (call before showing its data, so nothing flickers). */
export async function loadAccount(email: string): Promise<void> {
  myEmail = email.toLowerCase();
  await outbox.load(myEmail).catch(() => undefined);
}

/** Signed in with working Google access: start sending. */
export function startSync(): void {
  wireTriggers();
  void sync.kick();
}

/** Signing out: stop sending; the waiting changes stay on this device for this account's next sign-in. */
export function stopSync(): void {
  sync.stop();
  outbox.unload();
  myEmail = '';
}

// ---- React ----

export function useOutbox(): readonly OutboxOp[] {
  return useSyncExternalStore(outbox.subscribe, outbox.snapshot, outbox.snapshot);
}

export function useSyncPhase(): SyncPhase {
  return useSyncExternalStore(sync.subscribe, sync.getPhase, sync.getPhase);
}
