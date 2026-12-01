// Sends the waiting changes (outbox.ts) to Google, one at a time and oldest first, whenever it can: after each
// save, when the connection comes back, when the app opens or returns to the screen, and on a timer while
// changes wait. Each change runs the same action code as an online save (data/actions.ts), with the change's own
// time as "now", and every action is safe to repeat, so a change whose answer was lost is simply sent again.
import type { GroupDetail, User } from '@shared/types';
import type { DataApi } from '../data/actions';
import type { Outbox, OutboxOp } from './outbox';

export type SyncPhase =
  /** Nothing waiting, or all sent. */
  | 'idle'
  | 'syncing'
  /** No connection; waiting changes go out when it's back. */
  | 'offline'
  /** Google was busy or down; trying again shortly. */
  | 'retrying'
  /** Google sign-in ran out; continues once it's renewed. */
  | 'signin';

export interface SyncDeps {
  outbox: Outbox;
  /** The data actions, made with `now: () => clock.ts ?? <real now>`. */
  data: () => DataApi;
  clock: { ts: string | null };
  /** Google's answer for a group (null: the group is gone for me, e.g. I left it). */
  onDetail: (groupId: string, detail: GroupDetail | null) => void;
  onUser: (user: User) => void;
  /** A group made on this device now exists in Google under `realId`. */
  onRemap: (localId: string, realId: string) => void;
  onNotice: (message: string, kind: 'info' | 'error') => void;
  /** Email of the signed-in account. */
  myEmail: () => string;
  isOnline?: () => boolean;
  /** Waits between retries after a passing failure, in ms. */
  delays?: number[];
}

interface ErrorLike {
  code?: string;
  message?: string;
  transient?: boolean;
  network?: boolean;
}

const DELAYS = [2_000, 5_000, 15_000, 30_000, 60_000, 120_000, 300_000];

export class SyncEngine {
  phase: SyncPhase = 'idle';
  private running: Promise<void> | null = null;
  private again = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private attempt = 0;
  private listeners = new Set<() => void>();
  private stopped = false;

  constructor(private readonly deps: SyncDeps) {}

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getPhase = (): SyncPhase => this.phase;

  /** Send what's waiting now. Resolves when the outbox is empty or sending has to pause. */
  kick(): Promise<void> {
    this.stopped = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      try {
        do {
          this.again = false;
          await this.drain();
        } while (this.again && !this.stopped);
      } finally {
        this.running = null;
      }
    })();
    return this.running;
  }

  /** Stop sending (signing out). Waiting changes stay in the outbox. */
  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.attempt = 0;
    this.setPhase('idle');
  }

  private setPhase(p: SyncPhase) {
    if (this.phase === p) return;
    this.phase = p;
    this.listeners.forEach((fn) => fn());
  }

  private retryLater(phase: SyncPhase) {
    this.setPhase(phase);
    const delays = this.deps.delays ?? DELAYS;
    const wait = delays[Math.min(this.attempt, delays.length - 1)];
    this.attempt++;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.kick();
    }, wait);
  }

  private async drain(): Promise<void> {
    const { outbox } = this.deps;
    for (;;) {
      if (this.stopped) return;
      const op = outbox.next();
      if (!op) return this.setPhase('idle');
      if (this.deps.isOnline && !this.deps.isOnline()) return this.setPhase('offline');
      this.setPhase('syncing');
      let apply: () => void;
      try {
        this.deps.clock.ts = op.ts;
        apply = await this.send(op);
      } catch (e) {
        const err = (e ?? {}) as ErrorLike;
        if (this.stopped) return;
        if (err.code === 'NEEDS_SIGNIN') return this.setPhase('signin');
        if (err.transient) return this.retryLater(err.network ? 'offline' : 'retrying');
        if (err.code === 'STALE') {
          outbox.remove(op.id);
          this.deps.onNotice(err.message ?? 'A newer change was kept.', 'info');
          continue;
        }
        // Leaving a group: if I can't open it any more, I'm already out.
        const leaving =
          op.action === 'removeMember' && (op as OutboxOp<'removeMember'>).payload.email.trim().toLowerCase() === this.deps.myEmail();
        if (leaving && (err.code === 'NO_ACCESS' || err.code === 'FORBIDDEN')) {
          outbox.remove(op.id);
          if (op.groupId) this.deps.onDetail(op.groupId, null);
          continue;
        }
        outbox.markFailed(op.id, { code: err.code ?? 'INTERNAL', message: err.message ?? String(e) });
        this.deps.onNotice(`Couldn't sync "${op.label}": ${err.message ?? String(e)}`, 'error');
        continue;
      } finally {
        this.deps.clock.ts = null;
      }
      if (this.stopped) return;
      this.attempt = 0;
      // Show Google's answer and drop the change in the same moment, so the screen doesn't flicker.
      apply();
      outbox.remove(op.id);
    }
  }

  /** Send one change; returns how to show Google's answer. */
  private async send(op: OutboxOp): Promise<() => void> {
    const { outbox, onDetail, onRemap, onUser } = this.deps;
    const data = this.deps.data();
    if (op.action === 'createGroup') {
      const d = await data.createGroup(op.payload as Parameters<DataApi['createGroup']>[0]);
      const localId = op.groupId!;
      return () => {
        onDetail(d.group.id, d);
        outbox.remapGroup(localId, d.group.id);
        onRemap(localId, d.group.id);
      };
    }
    if (op.action === 'updateProfile') {
      const { user } = await data.updateProfile(op.payload as Parameters<DataApi['updateProfile']>[0]);
      return () => onUser(user);
    }
    const groupId = outbox.resolve(op.groupId!);
    const run = data[op.action] as (req: unknown) => Promise<GroupDetail | null>;
    const res = await run({ ...(op.payload as object), groupId });
    return () => onDetail(groupId, res);
  }
}
