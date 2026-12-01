// Offline saving and syncing, end to end against the in-memory Google fake: changes wait on the device, go to
// the group's sheet when the connection is back, and survive lost answers, conflicts and restarts.
import { afterEach, describe, expect, it } from 'vitest';
import type { ExpenseInput, GroupDetail, User } from '@shared/types';
import { createDataApi } from '../data/actions';
import { FakeGoogle } from '../data/fakeGoogle';
import { readRecords } from '../data/schema';
import { memoryKV, type KV } from './kv';
import { Outbox, type OutboxOp } from './outbox';
import { applyOps, localGroup, overlaySummaries } from './overlay';
import { SyncEngine } from './syncEngine';

const APP = 'https://example.test/fairshare/';
const world = new FakeGoogle();
let clock = Date.parse('2026-12-01T10:00:00Z');
const now = () => new Date((clock += 1000)).toISOString();

const alice = 'alice@gmail.com';
const bob = 'bob@gmail.com';
const carol = 'carol@gmail.com';
const dave = 'dave@gmail.com';

const engines: SyncEngine[] = [];
afterEach(() => engines.forEach((e) => e.stop()));

let opSeq = 0;
async function device(email: string, googleName: string, kv: KV = memoryKV()) {
  const time = { ts: null as string | null };
  const outbox = new Outbox(kv, () => `op-${++opSeq}-0000`, now);
  const data = createDataApi({
    google: world.client(email),
    account: async () => ({ email, googleName }),
    appUrl: APP,
    now: () => time.ts ?? now(),
  });
  const details = new Map<string, GroupDetail | null>();
  const notices: { message: string; kind: string }[] = [];
  const remaps: [string, string][] = [];
  const engine = new SyncEngine({
    outbox,
    data: () => data,
    clock: time,
    onDetail: (id, d) => details.set(id, d),
    onUser: () => undefined,
    onRemap: (a, b) => remaps.push([a, b]),
    onNotice: (message, kind) => notices.push({ message, kind }),
    myEmail: () => email,
    delays: [60 * 60_000],
  });
  engines.push(engine);
  await outbox.load(email);
  return { email, data, outbox, engine, details, notices, remaps, kv };
}

function expense(amountMinor: number, payer: string, among: string[], more: Partial<ExpenseInput> = {}): ExpenseInput {
  return {
    description: 'Dinner',
    category: 'food',
    amountMinor,
    date: '2026-11-30',
    splitMethod: 'EQUAL',
    payers: [{ email: payer, amountMinor }],
    splitInputs: among.map((email) => ({ email })),
    notes: '',
    receiptFileId: '',
    ...more,
  };
}

const rows = (fileId: string, tab: string) => readRecords(world.sheet(fileId, tab));
const expenseRows = (g: string, id: string) => rows(g, 'Expenses').filter((r) => r.expenseId === id);
const activityFor = (g: string, id: string, action: string) => rows(g, 'Activity').filter((r) => r.entityId === id && r.action === action);

/** A group with alice (owner), bob and carol, all joined. */
async function group(name: string) {
  const A = await device(alice, 'Alice');
  const B = await device(bob, 'Bob');
  const C = await device(carol, 'Carol');
  const d = await A.data.createGroup({ name, description: '', currency: 'BDT', memberEmails: [bob, carol] });
  const g = d.group.id;
  world.pick(bob, g);
  world.pick(carol, g);
  await B.data.joinGroup({ groupId: g });
  await C.data.joinGroup({ groupId: g });
  return { A, B, C, g };
}

describe('offline saving and sync', () => {
  it('keeps changes on the device while offline and sends them when the connection is back', async () => {
    const { A, g } = await group('Offline basics');
    world.offline.add(alice);
    const op = A.outbox.enqueue(
      'addExpense',
      g,
      { groupId: g, expense: expense(30000, alice, [alice, bob, carol]), clientId: 'exp-offline-1' },
      'Dinner',
    );
    await A.engine.kick();
    expect(A.engine.phase).toBe('offline');
    expect(A.outbox.snapshot()).toHaveLength(1);
    expect(expenseRows(g, 'exp-offline-1')).toHaveLength(0);

    world.offline.delete(alice);
    await A.engine.kick();
    expect(A.engine.phase).toBe('idle');
    expect(A.outbox.snapshot()).toHaveLength(0);
    const [row] = expenseRows(g, 'exp-offline-1');
    expect(row).toMatchObject({ createdAt: op.ts, updatedAt: op.ts, createdBy: alice });
    expect(A.details.get(g)?.balances).toEqual({ [alice]: 20000, [bob]: -10000, [carol]: -10000 });
  });

  it('sends a change again when its answer was lost, without writing it twice', async () => {
    const { A, g } = await group('Lost answers');
    world.loseNextAnswer.add(g);
    A.outbox.enqueue('addExpense', g, { groupId: g, expense: expense(9000, alice, [alice, bob]), clientId: 'exp-lost-1' }, 'Taxi');
    await A.engine.kick();
    expect(A.outbox.snapshot()).toHaveLength(1); // the write landed, but we couldn't know
    await A.engine.kick();
    expect(A.outbox.snapshot()).toHaveLength(0);
    expect(expenseRows(g, 'exp-lost-1')).toHaveLength(1);
    expect(activityFor(g, 'exp-lost-1', 'add')).toHaveLength(1);

    // The same for an edit and a delete.
    const base = expenseRows(g, 'exp-lost-1')[0].updatedAt as string;
    world.loseNextAnswer.add(g);
    A.outbox.enqueue(
      'updateExpense',
      g,
      {
        groupId: g,
        expenseId: 'exp-lost-1',
        expense: expense(9000, alice, [alice, bob], { description: 'Taxi home' }),
        baseUpdatedAt: base,
      },
      'Taxi home',
    );
    await A.engine.kick();
    await A.engine.kick();
    expect(activityFor(g, 'exp-lost-1', 'update')).toHaveLength(1);
    world.loseNextAnswer.add(g);
    A.outbox.enqueue('deleteExpense', g, { groupId: g, expenseId: 'exp-lost-1' }, 'Taxi home');
    await A.engine.kick();
    await A.engine.kick();
    expect(activityFor(g, 'exp-lost-1', 'delete')).toHaveLength(1);
    expect(expenseRows(g, 'exp-lost-1')[0]).toMatchObject({ description: 'Taxi home', deleted: true });
  });

  it('an offline edit loses to a newer edit made by someone else, and says so', async () => {
    const { A, B, g } = await group('Conflicts 1');
    await A.data.addExpense({ groupId: g, expense: expense(12000, alice, [alice, bob]), clientId: 'exp-conflict-1' });
    const base = expenseRows(g, 'exp-conflict-1')[0].updatedAt as string;
    world.offline.add(alice);
    A.outbox.enqueue(
      'updateExpense',
      g,
      {
        groupId: g,
        expenseId: 'exp-conflict-1',
        expense: expense(12000, alice, [alice, bob], { description: 'Alice offline edit' }),
        baseUpdatedAt: base,
      },
      'Alice offline edit',
    );
    await A.engine.kick();
    await B.data.updateExpense({
      groupId: g,
      expenseId: 'exp-conflict-1',
      expense: expense(15000, alice, [alice, bob], { description: 'Bob later edit' }),
    });
    world.offline.delete(alice);
    await A.engine.kick();
    expect(A.outbox.snapshot()).toHaveLength(0);
    expect(expenseRows(g, 'exp-conflict-1')[0]).toMatchObject({ description: 'Bob later edit', amountMinor: 15000 });
    expect(A.notices).toEqual([expect.objectContaining({ kind: 'info', message: expect.stringContaining('newer version was kept') })]);
  });

  it('an offline edit made after someone else’s edit wins', async () => {
    const { A, B, g } = await group('Conflicts 2');
    await A.data.addExpense({ groupId: g, expense: expense(12000, alice, [alice, bob]), clientId: 'exp-conflict-2' });
    const base = expenseRows(g, 'exp-conflict-2')[0].updatedAt as string;
    await B.data.updateExpense({
      groupId: g,
      expenseId: 'exp-conflict-2',
      expense: expense(15000, alice, [alice, bob], { description: 'Bob edit' }),
    });
    world.offline.add(alice);
    A.outbox.enqueue(
      'updateExpense',
      g,
      {
        groupId: g,
        expenseId: 'exp-conflict-2',
        expense: expense(18000, alice, [alice, bob], { description: 'Alice later offline edit' }),
        baseUpdatedAt: base,
      },
      'Alice later offline edit',
    );
    world.offline.delete(alice);
    await A.engine.kick();
    expect(expenseRows(g, 'exp-conflict-2')[0]).toMatchObject({ description: 'Alice later offline edit', amountMinor: 18000 });
    expect(A.notices).toEqual([]);
  });

  it('an edit of an expense someone deleted meanwhile waits in the sync list; later changes still go out', async () => {
    const { A, B, g } = await group('Conflicts 3');
    await A.data.addExpense({ groupId: g, expense: expense(5000, alice, [alice, bob]), clientId: 'exp-deleted-1' });
    const base = expenseRows(g, 'exp-deleted-1')[0].updatedAt as string;
    await B.data.deleteExpense({ groupId: g, expenseId: 'exp-deleted-1' });
    const edit = A.outbox.enqueue(
      'updateExpense',
      g,
      { groupId: g, expenseId: 'exp-deleted-1', expense: expense(6000, alice, [alice, bob]), baseUpdatedAt: base },
      'Dinner',
    );
    A.outbox.enqueue(
      'addPayment',
      g,
      { groupId: g, payment: { from: bob, to: alice, amountMinor: 100, date: '2026-12-01', note: '' }, clientId: 'pay-after-1' },
      'Bob paid Alice',
    );
    await A.engine.kick();
    expect(A.outbox.snapshot().map((o) => [o.id, o.status, o.error?.code])).toEqual([[edit.id, 'failed', 'CONFLICT']]);
    expect(rows(g, 'Payments').filter((r) => r.paymentId === 'pay-after-1')).toHaveLength(1);
    expect(A.notices[A.notices.length - 1]?.kind).toBe('error');

    A.outbox.discard(edit.id);
    expect(A.outbox.snapshot()).toHaveLength(0);
  });

  it('a change that is no longer valid (member removed meanwhile) fails alone', async () => {
    const { A, g } = await group('Removed member');
    const D = await device(dave, 'Dave');
    await A.data.addMember({ groupId: g, email: dave });
    world.pick(dave, g);
    await D.data.joinGroup({ groupId: g });
    world.offline.add(carol);
    const C = await device(carol, 'Carol');
    const bad = C.outbox.enqueue(
      'addExpense',
      g,
      { groupId: g, expense: expense(4000, carol, [carol, dave]), clientId: 'exp-with-dave' },
      'Snacks',
    );
    C.outbox.enqueue('addExpense', g, { groupId: g, expense: expense(4000, carol, [carol, alice]), clientId: 'exp-without-dave' }, 'Tea');
    await A.data.removeMember({ groupId: g, email: dave });
    world.offline.delete(carol);
    await C.engine.kick();
    expect(C.outbox.snapshot().map((o) => [o.id, o.status, o.error?.code])).toEqual([[bad.id, 'failed', 'INVALID']]);
    expect(expenseRows(g, 'exp-without-dave')).toHaveLength(1);
    expect(expenseRows(g, 'exp-with-dave')).toHaveLength(0);
  });

  it('pauses when Google sign-in runs out and carries on after it is renewed', async () => {
    const { A, g } = await group('Sign-in pause');
    world.expired.add(alice);
    A.outbox.enqueue(
      'addPayment',
      g,
      { groupId: g, payment: { from: bob, to: alice, amountMinor: 700, date: '2026-12-01', note: '' }, clientId: 'pay-signin-1' },
      'Bob paid Alice',
    );
    await A.engine.kick();
    expect(A.engine.phase).toBe('signin');
    expect(A.outbox.snapshot()).toHaveLength(1);
    world.expired.delete(alice);
    await A.engine.kick();
    expect(A.engine.phase).toBe('idle');
    expect(rows(g, 'Payments').filter((r) => r.paymentId === 'pay-signin-1')).toHaveLength(1);
  });

  it('sends changes in the order they were made', async () => {
    const { A, g } = await group('Order');
    world.offline.add(alice);
    A.outbox.enqueue('addExpense', g, { groupId: g, expense: expense(2000, alice, [alice, bob]), clientId: 'exp-order-1' }, 'Coffee');
    A.outbox.enqueue('deleteExpense', g, { groupId: g, expenseId: 'exp-order-1' }, 'Coffee');
    A.outbox.enqueue('restoreExpense', g, { groupId: g, expenseId: 'exp-order-1' }, 'Coffee');
    A.outbox.enqueue('deleteExpense', g, { groupId: g, expenseId: 'exp-order-1' }, 'Coffee');
    world.offline.delete(alice);
    await A.engine.kick();
    expect(expenseRows(g, 'exp-order-1')).toEqual([expect.objectContaining({ deleted: true })]);
    expect(
      rows(g, 'Activity')
        .filter((r) => r.entityId === 'exp-order-1')
        .map((r) => r.action),
    ).toEqual(['add', 'delete', 'restore', 'delete']);
  });

  it('makes a group created offline, with the expenses added inside it, as one sheet', async () => {
    const A = await device(alice, 'Alice');
    world.offline.add(alice);
    const local = 'local-3f0c2a7e-offline-trip';
    A.outbox.enqueue(
      'createGroup',
      local,
      { name: 'Offline trip', description: 'made on a plane', currency: 'USD', memberEmails: [bob], clientId: '3f0c2a7e-offline-trip' },
      'Offline trip',
    );
    A.outbox.enqueue(
      'addExpense',
      local,
      { groupId: local, expense: expense(5000, alice, [alice, bob]), clientId: 'exp-in-local-1' },
      'Snacks',
    );
    A.outbox.enqueue('updateGroup', local, { groupId: local, name: 'Offline trip 2026' }, 'Group settings');
    await A.engine.kick();
    expect(A.outbox.snapshot()).toHaveLength(3);

    world.offline.delete(alice);
    await A.engine.kick();
    expect(A.outbox.snapshot()).toHaveLength(0);
    expect(A.remaps).toHaveLength(1);
    const [[from, real]] = A.remaps;
    expect(from).toBe(local);
    expect(A.outbox.resolve(local)).toBe(real);
    expect(world.files.get(real)!.title).toBe('FairShare – Offline trip 2026');
    expect(expenseRows(real, 'exp-in-local-1')).toHaveLength(1);
    expect(world.shares.filter((s) => s.fileId === real).map((s) => s.to)).toEqual([bob]);
    expect(A.details.get(real)?.group).toMatchObject({ name: 'Offline trip 2026', currency: 'USD' });
  });

  it('a retried create finds the sheet the first attempt made instead of making a second one', async () => {
    const A = await device(alice, 'Alice');
    world.loseNextCreate.add(alice);
    const local = 'local-9b1d-lost-create';
    A.outbox.enqueue(
      'createGroup',
      local,
      { name: 'Lost create', description: '', currency: 'BDT', memberEmails: [bob, carol], clientId: '9b1d-lost-create' },
      'Lost create',
    );
    await A.engine.kick();
    expect(A.outbox.snapshot()).toHaveLength(1);
    await A.engine.kick();
    expect(A.outbox.snapshot()).toHaveLength(0);
    const made = [...world.files.values()].filter((f) => f.title === 'FairShare – Lost create');
    expect(made).toHaveLength(1);
    const g = made[0].id;
    expect(rows(g, 'Members').map((r) => r.email)).toEqual([alice, bob, carol]);
    expect(world.shares.filter((s) => s.fileId === g).map((s) => s.to)).toEqual([bob, carol]);
    expect(activityFor(g, g, 'create')).toHaveLength(1);
  });

  it('leaving a group offline finishes even if the first answer was lost', async () => {
    const { A, C, g } = await group('Leaving');
    world.loseNextAnswer.add(g);
    C.outbox.enqueue('removeMember', g, { groupId: g, email: carol }, 'Leave the group');
    await C.engine.kick();
    await C.engine.kick();
    expect(C.outbox.snapshot()).toHaveLength(0);
    expect(C.details.get(g)).toBeNull();
    expect(world.files.get(g)!.permissions.has(carol)).toBe(false);
    expect((await A.data.getGroup({ groupId: g })).members.find((m) => m.email === carol)?.active).toBe(false);
  });

  it('keeps waiting changes across restarts', async () => {
    const kv = memoryKV();
    const first = await device(alice, 'Alice', kv);
    world.offline.add(alice);
    first.outbox.enqueue('updateProfile', null, { name: 'Ali' }, 'Your name');
    await first.outbox.flush();
    first.engine.stop();
    const again = await device(alice, 'Alice', kv);
    expect(again.outbox.snapshot().map((o) => o.action)).toEqual(['updateProfile']);
    world.offline.delete(alice);
    await again.engine.kick();
    expect(again.outbox.snapshot()).toHaveLength(0);
    const other = await device(bob, 'Bob', kv);
    expect(other.outbox.snapshot()).toHaveLength(0); // per account
  });
});

describe('what the screen shows while changes wait', () => {
  const me: User = { email: alice, name: 'Alice', googleName: 'Alice' };
  const op = <A extends OutboxOp['action']>(
    action: A,
    groupId: string | null,
    payload: OutboxOp<A>['payload'],
    status: OutboxOp['status'] = 'pending',
  ): OutboxOp => ({
    id: `op-${action}-${groupId}`,
    action,
    groupId,
    payload,
    ts: '2026-12-01T09:00:00.000Z',
    label: action,
    status,
  });
  const create = op('createGroup', 'local-g1', {
    name: ' Flat ',
    description: '',
    currency: 'BDT',
    memberEmails: [bob, 'ALICE@gmail.com'],
    clientId: 'g1',
  }) as OutboxOp<'createGroup'>;
  const base = localGroup(create, me);

  it('a group made on this device', () => {
    expect(base.group).toMatchObject({ id: 'local-g1', name: 'Flat', ownerEmail: alice });
    expect(base.members.map((m) => [m.email, m.role])).toEqual([
      [alice, 'owner'],
      [bob, 'member'],
    ]);
  });

  it('waiting expenses and payments, with balances recomputed and marked as not yet synced', () => {
    const v = applyOps(
      base,
      [
        op('addExpense', 'local-g1', { groupId: 'local-g1', expense: expense(1000, alice, [alice, bob]), clientId: 'e1-local' }),
        op(
          'addPayment',
          'local-g1',
          { groupId: 'local-g1', payment: { from: bob, to: alice, amountMinor: 200, date: '2026-12-01', note: '' }, clientId: 'p1-local' },
          'failed',
        ),
        op('addExpense', 'other', { groupId: 'other', expense: expense(999, alice, [alice]), clientId: 'e2-other' }),
      ],
      me,
    );
    expect(v.expenses.map((e) => [e.id, e.pending, e.createdBy])).toEqual([['e1-local', true, alice]]);
    expect(v.payments.map((p) => [p.id, p.syncFailed])).toEqual([['p1-local', true]]);
    expect(v.balances).toEqual({ [alice]: 300, [bob]: -300 });
  });

  it('the dashboard: new local groups appear, groups I am leaving disappear', () => {
    const left = { ...base, group: { ...base.group, id: 'g-left' } };
    const list = overlaySummaries(
      [
        {
          id: 'g-left',
          name: 'Old',
          description: '',
          currency: 'BDT',
          role: 'member',
          memberCount: 2,
          memberPreview: [],
          myNetMinor: 0,
          archived: false,
          lastActivityAt: '2026-01-01',
        },
      ],
      [create, op('removeMember', 'g-left', { groupId: 'g-left', email: alice })],
      (id) => (id === 'g-left' ? left : undefined),
      me,
    );
    expect(list.map((s) => s.id)).toEqual(['local-g1']);
  });
});
