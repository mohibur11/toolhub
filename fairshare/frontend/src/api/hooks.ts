// Data hooks for the screens. Reads come from the data cache (kept on the device) and refresh from Google when
// online; changes that can wait are saved on the device first (offline/save.ts) and shown at once with the
// waiting changes applied on top (offline/overlay.ts). Actions that need Google right away (joining, handing a
// group over, deleting it) say so when there's no connection.
import { useCallback, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { ApiActions, GroupDetail, GroupSummary, User } from '@shared/types';
import { useAuth, useMe } from '../auth/AuthContext';
import { useToast } from '../components/Toast';
import { isOnline } from '../offline/online';
import { isLocalId, isQueued, type OutboxOp, type QueuedAction } from '../offline/outbox';
import { applyOps, localGroup, overlaySummaries } from '../offline/overlay';
import { keys, outbox, useOutbox } from '../offline/runtime';
import { saveChange, saveNewGroup } from '../offline/save';
import { api, ApiCallError } from './client';

export { keys };

export const NEEDS_INTERNET = 'This needs an internet connection. Try again when you are online.';

// "No access" won't fix itself by retrying (the user must pick the sheet first), so don't retry it.
const retry = (count: number, err: Error) =>
  count < 1 && !['NO_ACCESS', 'NEEDS_SIGNIN', 'FORBIDDEN'].includes((err as { code?: string }).code ?? '');

/** Left over from before the cache was kept on the device. */
export function forgetCachedGroups() {
  try {
    localStorage.removeItem('fairshare.groupsCache');
  } catch {
    // ignore
  }
}

/** The group as shown right now: last copy from Google (or the local draft) + waiting changes. */
function shownGroup(qc: QueryClient, groupId: string, me: User): GroupDetail | undefined {
  const id = outbox.resolve(groupId);
  const ops = outbox.snapshot();
  const create = isLocalId(id) ? ops.find((o) => o.action === 'createGroup' && o.groupId === id) : undefined;
  const base = create ? localGroup(create as OutboxOp<'createGroup'>, me) : qc.getQueryData<GroupDetail>(keys.group(id));
  return base && applyOps(base, ops, me);
}

/** My groups, with groups made on this device and other waiting changes shown. */
export function useGroups() {
  const me = useMe();
  const ops = useOutbox();
  const qc = useQueryClient();
  const select = useCallback(
    (list: GroupSummary[]) => overlaySummaries(list, ops, (id) => qc.getQueryData<GroupDetail>(keys.group(id)), me),
    [ops, me, qc],
  );
  const q = useQuery({
    queryKey: keys.groups,
    queryFn: async () => {
      const list = await api('listGroups', {});
      // A group that couldn't be loaded just now (say, the connection dropped) keeps its last known line.
      const prev = new Map((qc.getQueryData<GroupSummary[]>(keys.groups) ?? []).filter((g) => !g.error).map((g) => [g.id, g]));
      return list.map((g) => (g.error && prev.has(g.id) ? prev.get(g.id)! : g));
    },
    select,
    retry,
  });
  // Nothing loaded yet (first start with no connection): still show groups made on this device.
  const localOnly = useMemo(() => (q.data ? undefined : overlaySummaries([], ops, () => undefined, me)), [q.data, ops, me]);
  return { ...q, data: q.data ?? (localOnly?.length ? localOnly : undefined) };
}

export interface GroupQuery {
  data: GroupDetail | undefined;
  isLoading: boolean;
  error: Error | null;
  refetch: () => unknown;
}

export function useGroup(groupId: string): GroupQuery {
  const me = useMe();
  const ops = useOutbox();
  const id = outbox.resolve(groupId);
  const local = isLocalId(id);
  const mine = useMemo(() => ops.filter((o) => o.groupId === id || o.groupId === null), [ops, id]);
  const select = useCallback((d: GroupDetail) => applyOps(d, mine, me), [mine, me]);
  const q = useQuery({ queryKey: keys.group(id), queryFn: () => api('getGroup', { groupId: id }), retry, select, enabled: !local });
  const create = local ? (mine.find((o) => o.action === 'createGroup') as OutboxOp<'createGroup'> | undefined) : undefined;
  const draft = useMemo(() => (create ? applyOps(localGroup(create, me), mine, me) : undefined), [create, mine, me]);
  if (!local) return q;
  return {
    data: draft,
    isLoading: false,
    error: draft ? null : new ApiCallError('NOT_FOUND', 'This group was discarded before it synced.'),
    refetch: () => undefined,
  };
}

export function useActivity(groupId: string) {
  const id = outbox.resolve(groupId);
  return useQuery({
    queryKey: keys.activity(id),
    queryFn: () => api('getActivity', { groupId: id, limit: 300 }),
    retry,
    enabled: !isLocalId(id),
  });
}

/** Everyone with Google access to the group's sheet. */
export function useAccess(groupId: string, enabled: boolean) {
  const id = outbox.resolve(groupId);
  return useQuery({
    queryKey: keys.access(id),
    queryFn: () => api('getAccess', { groupId: id }),
    enabled: enabled && !isLocalId(id),
    retry,
  });
}

export function useRemoveAccess(groupId: string) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (email: string) => {
      if (!isOnline()) throw new Error(NEEDS_INTERNET);
      return api('removeAccess', { groupId: outbox.resolve(groupId), email });
    },
    onSuccess: (list) => {
      qc.setQueryData(keys.access(outbox.resolve(groupId)), list);
      toast.success('Access removed');
    },
    onError: (err: Error) => toast.error(err.message),
  });
}

/** Open a group shared with me (after picking it), or several at once. */
export function useJoinGroups() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (groupIds: string[]) => {
      if (!isOnline()) throw new Error(NEEDS_INTERNET);
      const out = [];
      for (const groupId of groupIds) out.push(await api('joinGroup', { groupId }));
      return out;
    },
    onSuccess: (details) => {
      details.forEach((d) => qc.setQueryData(keys.group(d.group.id), d));
      qc.invalidateQueries({ queryKey: keys.groups });
    },
  });
}

/** Actions that take { groupId } and return the fresh GroupDetail. */
type GroupWrite = {
  [A in keyof ApiActions]: ApiActions[A]['req'] extends { groupId: string }
    ? ApiActions[A]['res'] extends GroupDetail | null
      ? A
      : never
    : never;
}[keyof ApiActions];

export interface Write<P> {
  mutate: (payload: P, opts?: { onSuccess?: () => void }) => void;
  isPending: boolean;
}

/**
 * A change to a group. Changes that can wait are saved on the device and shown at once (they sync in the
 * background); the rest (handover) go to Google straight away and need a connection.
 */
export function useGroupWrite<A extends GroupWrite>(groupId: string, action: A): Write<Omit<ApiActions[A]['req'], 'groupId'>> {
  const qc = useQueryClient();
  const toast = useToast();
  const me = useMe();
  const direct = useMutation({
    mutationFn: (payload: Omit<ApiActions[A]['req'], 'groupId'>) => {
      if (!isOnline()) throw new Error(NEEDS_INTERNET);
      return api(action, { ...payload, groupId: outbox.resolve(groupId) } as ApiActions[A]['req']);
    },
    onError: (err: Error) => toast.error(err.message),
    onSuccess: (data) => {
      const id = outbox.resolve(groupId);
      if (data) qc.setQueryData(keys.group(id), data);
      else qc.removeQueries({ queryKey: keys.group(id) });
      qc.invalidateQueries({ queryKey: keys.groups });
      qc.invalidateQueries({ queryKey: keys.activity(id) });
      qc.invalidateQueries({ queryKey: keys.access(id) });
    },
  });
  if (!isQueued(action)) return { mutate: (payload, opts) => direct.mutate(payload, opts), isPending: direct.isPending };
  return {
    isPending: false,
    mutate: (payload, opts) => {
      try {
        const id = outbox.resolve(groupId);
        saveChange(action as QueuedAction, id, { ...payload, groupId: id } as ApiActions[QueuedAction]['req'], {
          me,
          group: shownGroup(qc, id, me),
          serverGroup: qc.getQueryData<GroupDetail>(keys.group(id)),
        });
        opts?.onSuccess?.();
      } catch (e) {
        toast.error(e instanceof Error ? e.message : String(e));
      }
    },
  };
}

/** A new group: saved on the device at once (it opens straight away) and created in Google Drive by the sync. */
export function useCreateGroup() {
  const me = useMe();
  const [error, setError] = useState<Error | null>(null);
  return {
    isPending: false,
    error,
    mutate: (req: Omit<ApiActions['createGroup']['req'], 'clientId'>, opts?: { onSuccess?: (d: GroupDetail) => void }) => {
      try {
        const op = saveNewGroup(req, me);
        setError(null);
        opts?.onSuccess?.(localGroup(op, me));
      } catch (e) {
        setError(e instanceof Error ? e : new Error(String(e)));
      }
    },
  };
}

export function useDeleteGroup(groupId: string) {
  const qc = useQueryClient();
  const toast = useToast();
  const drop = (id: string) => {
    // Waiting changes for a deleted group would only fail.
    outbox
      .snapshot()
      .filter((o) => o.groupId === id)
      .forEach((o) => outbox.discard(o.id));
    qc.setQueryData<ApiActions['listGroups']['res']>(keys.groups, (list) => list?.filter((g) => g.id !== id));
    qc.removeQueries({ queryKey: keys.group(id) });
    qc.removeQueries({ queryKey: keys.activity(id) });
  };
  return useMutation({
    mutationFn: async (confirmName: string) => {
      const id = outbox.resolve(groupId);
      // A group that never reached Google only needs forgetting.
      if (isLocalId(id)) return id;
      if (!isOnline()) throw new Error(NEEDS_INTERNET);
      await api('deleteGroup', { groupId: id, confirmName });
      return id;
    },
    onSuccess: (id) => {
      drop(id);
      toast.success('Group deleted');
    },
    onError: (err: Error) => toast.error(err.message),
  });
}

/** Change your own FairShare name. It shows at once and is written to your groups by the sync. */
export function useUpdateProfile() {
  const toast = useToast();
  const me = useMe();
  const { updateUser } = useAuth();
  return {
    isPending: false,
    mutate: (name: string, opts?: { onSuccess?: () => void }) => {
      try {
        saveChange('updateProfile', null, { name }, { me });
        updateUser({ ...me, name: name.trim() || me.googleName || me.email.split('@')[0] });
        toast.success('Name updated');
        opts?.onSuccess?.();
      } catch (e) {
        toast.error(e instanceof Error ? e.message : String(e));
      }
    },
  };
}
