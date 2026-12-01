// Changes saved on this device and waiting to be written to the group's Google Sheet, oldest first.
// Every change lands here first, so saving is instant and works with no connection; the sync engine
// (syncEngine.ts) sends them to Google in order when it can.
import type { ApiActions } from '@shared/types';
import type { KV } from './kv';

/** Actions that can be saved on the device and synced later. Everything else needs a connection. */
export const QUEUED_ACTIONS = [
  'createGroup',
  'updateGroup',
  'archiveGroup',
  'addMember',
  'removeMember',
  'setMemberNickname',
  'updateProfile',
  'addExpense',
  'updateExpense',
  'deleteExpense',
  'restoreExpense',
  'addPayment',
  'deletePayment',
] as const;
export type QueuedAction = (typeof QUEUED_ACTIONS)[number];
export const isQueued = (action: string): action is QueuedAction => (QUEUED_ACTIONS as readonly string[]).includes(action);

/** Groups made on this device that aren't in Google yet have an ID like `local-<uuid>` until they sync. */
export const LOCAL_PREFIX = 'local-';
export const isLocalId = (id: string | null | undefined): boolean => !!id && id.startsWith(LOCAL_PREFIX);

export interface OutboxOp<A extends QueuedAction = QueuedAction> {
  id: string;
  action: A;
  /** The group it changes; null for changes to your own profile (all groups). */
  groupId: string | null;
  payload: ApiActions[A]['req'];
  /** When the change was made. It is written to the sheet as the change's time, not when it synced. */
  ts: string;
  /** Short description for the sync list, e.g. `Dinner · ৳1,200.00`. */
  label: string;
  status: 'pending' | 'failed';
  error?: { code: string; message: string };
}

interface Saved {
  version: 1;
  ops: OutboxOp[];
  /** local-… group ID -> its Google Sheet ID, once created. */
  remap: Record<string, string>;
}

export class Outbox {
  private ops: OutboxOp[] = [];
  private remap: Record<string, string> = {};
  private key = '';
  private listeners = new Set<() => void>();
  private saving: Promise<void> = Promise.resolve();

  constructor(
    private readonly kv: KV,
    private readonly newId: () => string,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}

  /** Load the waiting changes of this Google account. */
  async load(account: string): Promise<void> {
    const key = `fairshare.outbox.${account.toLowerCase()}`;
    if (key === this.key) return;
    const saved = await this.kv.get<Saved>(key);
    this.key = key;
    this.ops = saved?.ops ?? [];
    this.remap = saved?.remap ?? {};
    this.emit();
  }

  /** Forget the loaded account (signing out keeps its waiting changes on the device; `clear` deletes them). */
  unload(): void {
    this.key = '';
    this.ops = [];
    this.remap = {};
    this.emit();
  }

  async clear(): Promise<void> {
    const key = this.key;
    this.unload();
    if (key) await this.kv.del(key);
  }

  get loaded(): boolean {
    return !!this.key;
  }

  // ---- reading (React reads these through useSyncExternalStore) ----

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  /** The waiting changes, oldest first. A new array after every change, so it can be compared by identity. */
  snapshot = (): readonly OutboxOp[] => this.ops;

  /** The real group ID for a local one that has synced since (or the ID itself). */
  resolve(groupId: string): string {
    return this.remap[groupId] ?? groupId;
  }

  get(id: string): OutboxOp | undefined {
    return this.ops.find((o) => o.id === id);
  }

  /** The next change to send: the oldest waiting one, skipping changes to a group whose creation failed. */
  next(): OutboxOp | undefined {
    const blocked = new Set(this.ops.filter((o) => o.action === 'createGroup' && o.status === 'failed').map((o) => o.groupId));
    return this.ops.find((o) => o.status === 'pending' && !(o.groupId && blocked.has(o.groupId)));
  }

  // ---- changing ----

  enqueue<A extends QueuedAction>(action: A, groupId: string | null, payload: ApiActions[A]['req'], label: string): OutboxOp<A> {
    if (!this.key) throw new Error('Not signed in');
    const gid = groupId === null ? null : this.resolve(groupId);
    const p = gid && 'groupId' in (payload as object) ? { ...payload, groupId: gid } : payload;
    const op: OutboxOp<A> = { id: this.newId(), action, groupId: gid, payload: p, ts: this.now(), label, status: 'pending' };
    this.set([...this.ops, op as OutboxOp]);
    return op;
  }

  remove(id: string): void {
    this.set(this.ops.filter((o) => o.id !== id));
  }

  markFailed(id: string, error: { code: string; message: string }): void {
    this.set(this.ops.map((o) => (o.id === id ? { ...o, status: 'failed' as const, error } : o)));
  }

  /** Try a failed change again. */
  retry(id: string): void {
    this.set(this.ops.map((o) => (o.id === id ? { ...o, status: 'pending' as const, error: undefined } : o)));
  }

  /** Drop a change. Dropping a group's creation drops the changes made inside that group too. */
  discard(id: string): void {
    const op = this.get(id);
    if (!op) return;
    const dependent = op.action === 'createGroup' ? op.groupId : null;
    this.set(this.ops.filter((o) => o.id !== id && !(dependent && o.groupId === dependent)));
  }

  /** A group made on this device now exists in Google: point its waiting changes at the real sheet. */
  remapGroup(localId: string, realId: string): void {
    this.remap = { ...this.remap, [localId]: realId };
    this.set(
      this.ops.map((o) => {
        if (o.groupId !== localId) return o;
        const payload = 'groupId' in (o.payload as object) ? { ...o.payload, groupId: realId } : o.payload;
        return { ...o, groupId: realId, payload } as OutboxOp;
      }),
    );
  }

  /** Resolves once everything changed so far is stored on the device. */
  flush(): Promise<void> {
    return this.saving;
  }

  private set(ops: OutboxOp[]): void {
    this.ops = ops;
    const key = this.key;
    const data: Saved = { version: 1, ops, remap: this.remap };
    this.saving = this.saving.then(() => (key ? this.kv.set(key, data) : undefined)).catch(() => undefined);
    this.emit();
  }

  private emit(): void {
    this.listeners.forEach((fn) => fn());
  }
}
