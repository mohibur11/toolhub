// What the app shows = the group as last read from Google + the changes still waiting on this device, applied
// in order. The data from Google is never edited; when a change syncs, Google's answer replaces it and the change
// leaves the outbox, so the screen doesn't flicker or roll back.
import { deriveGroupState } from '@shared/settle';
import { computeShares } from '@shared/split';
import type { ApiActions, Expense, ExpenseInput, GroupDetail, GroupSummary, Member, Payment, User } from '@shared/types';
import { summaryOf } from '../data/groupDoc';
import type { OutboxOp, QueuedAction } from './outbox';

type P<A extends QueuedAction> = ApiActions[A]['req'];

const prefix = (email: string) => email.split('@')[0];

const flags = (op: OutboxOp) => ({ pending: op.status === 'pending', syncFailed: op.status === 'failed' || undefined });

function toExpense(input: ExpenseInput, base: Expense): Expense {
  return {
    ...base,
    description: input.description.trim(),
    category: input.category,
    amountMinor: input.amountMinor,
    date: input.date,
    splitMethod: input.splitMethod,
    payers: input.payers,
    shares: computeShares(input.amountMinor, input.splitMethod, input.splitInputs),
    notes: input.notes,
    receiptFileId: '',
  };
}

const upsert = <T extends { id: string }>(list: T[], item: T): T[] =>
  list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];

const patchExpense = (d: GroupDetail, id: string, patch: Partial<Expense>): GroupDetail => ({
  ...d,
  expenses: d.expenses.map((e) => (e.id === id ? { ...e, ...patch } : e)),
});

const patchMember = (d: GroupDetail, email: string, patch: (m: Member) => Member): GroupDetail => ({
  ...d,
  members: d.members.map((m) => (m.email === email ? patch(m) : m)),
});

/** One waiting change applied to a group. */
function applyOne(d: GroupDetail, op: OutboxOp, me: User): GroupDetail {
  const f = flags(op);
  switch (op.action) {
    case 'addExpense': {
      const p = op.payload as P<'addExpense'>;
      if (!p.clientId) return d;
      const blank: Expense = {
        id: p.clientId,
        description: '',
        category: 'general',
        amountMinor: 0,
        date: '',
        splitMethod: 'EQUAL',
        payers: [],
        shares: [],
        notes: '',
        receiptFileId: '',
        createdBy: me.email,
        createdAt: op.ts,
        updatedBy: me.email,
        updatedAt: op.ts,
        deleted: false,
      };
      const existing = d.expenses.find((e) => e.id === p.clientId);
      return { ...d, expenses: upsert(d.expenses, { ...toExpense(p.expense, existing ?? blank), ...f }) };
    }
    case 'updateExpense': {
      const p = op.payload as P<'updateExpense'>;
      const old = d.expenses.find((e) => e.id === p.expenseId);
      if (!old) return d;
      return { ...d, expenses: upsert(d.expenses, { ...toExpense(p.expense, old), updatedBy: me.email, updatedAt: op.ts, ...f }) };
    }
    case 'deleteExpense':
      return patchExpense(d, (op.payload as P<'deleteExpense'>).expenseId, { deleted: true, ...f });
    case 'restoreExpense':
      return patchExpense(d, (op.payload as P<'restoreExpense'>).expenseId, { deleted: false, ...f });
    case 'addPayment': {
      const p = op.payload as P<'addPayment'>;
      if (!p.clientId) return d;
      const payment: Payment = { id: p.clientId, ...p.payment, createdBy: me.email, createdAt: op.ts, deleted: false, ...f };
      return { ...d, payments: upsert(d.payments, payment) };
    }
    case 'deletePayment': {
      const id = (op.payload as P<'deletePayment'>).paymentId;
      return { ...d, payments: d.payments.map((x) => (x.id === id ? { ...x, deleted: true, ...f } : x)) };
    }
    case 'updateGroup': {
      const p = op.payload as P<'updateGroup'>;
      return {
        ...d,
        group: {
          ...d.group,
          ...(p.name !== undefined && { name: p.name.trim() }),
          ...(p.description !== undefined && { description: p.description.trim() }),
          ...(p.simplifyDebts !== undefined && { simplifyDebts: p.simplifyDebts }),
        },
      };
    }
    case 'archiveGroup':
      return { ...d, group: { ...d.group, archived: (op.payload as P<'archiveGroup'>).archived } };
    case 'setMemberNickname': {
      const p = op.payload as P<'setMemberNickname'>;
      const nickname = p.nickname.trim();
      return patchMember(d, p.email, (m) => ({ ...m, nickname: nickname || undefined, displayName: nickname || m.profileName }));
    }
    case 'addMember': {
      const email = (op.payload as P<'addMember'>).email.trim().toLowerCase();
      if (d.members.some((m) => m.email === email)) return patchMember(d, email, (m) => ({ ...m, active: true }));
      const m: Member = { email, displayName: prefix(email), profileName: prefix(email), role: 'member', active: true, joinedAt: '' };
      return { ...d, members: [...d.members, m] };
    }
    case 'removeMember':
      return patchMember(d, (op.payload as P<'removeMember'>).email.trim().toLowerCase(), (m) => ({ ...m, active: false }));
    case 'updateProfile': {
      const name = (op.payload as P<'updateProfile'>).name.trim() || me.googleName || prefix(me.email);
      return patchMember(d, me.email, (m) => ({ ...m, profileName: name, displayName: m.nickname || name }));
    }
    default:
      return d;
  }
}

/** The changes that apply to this group: its own, plus profile changes (which touch every group). */
const forGroup = (ops: readonly OutboxOp[], groupId: string) => ops.filter((o) => o.groupId === groupId || o.groupId === null);

/** A group with the waiting changes on top, balances recomputed with the same shared logic as the sheet. */
export function applyOps(d: GroupDetail, ops: readonly OutboxOp[], me: User): GroupDetail {
  const mine = forGroup(ops, d.group.id);
  if (!mine.length) return d;
  let next = d;
  for (const op of mine) {
    try {
      next = applyOne(next, op, me);
    } catch {
      // A change that can't be shown (it will fail to sync too and appear in the sync list).
    }
  }
  const active = next.members.filter((m) => m.active).map((m) => m.email);
  return { ...next, ...deriveGroupState(next.expenses, next.payments, active, next.group.simplifyDebts) };
}

/** A group made on this device that isn't in Google yet. */
export function localGroup(op: OutboxOp<'createGroup'>, me: User): GroupDetail {
  const p = op.payload;
  const others = [...new Set(p.memberEmails.map((e) => e.trim().toLowerCase()))].filter((e) => e && e !== me.email);
  const members: Member[] = [
    {
      email: me.email,
      displayName: me.name,
      profileName: me.name,
      pictureUrl: me.pictureUrl,
      role: 'owner',
      active: true,
      joinedAt: op.ts,
    },
    ...others.map((email): Member => ({
      email,
      displayName: prefix(email),
      profileName: prefix(email),
      role: 'member',
      active: true,
      joinedAt: '',
    })),
  ];
  return {
    group: {
      id: op.groupId!,
      name: p.name.trim(),
      description: p.description.trim(),
      currency: p.currency,
      createdBy: me.email,
      createdAt: op.ts,
      simplifyDebts: true,
      archived: false,
      ownerEmail: me.email,
      pendingOwner: '',
    },
    members,
    expenses: [],
    payments: [],
    balances: {},
    settlePlan: [],
  };
}

/** The dashboard list with the waiting changes on top: new local groups, changed balances, groups you left. */
export function overlaySummaries(
  list: GroupSummary[],
  ops: readonly OutboxOp[],
  detailOf: (groupId: string) => GroupDetail | undefined,
  me: User,
): GroupSummary[] {
  if (!ops.length) return list;
  const touched = new Set(ops.map((o) => o.groupId));
  const profile = touched.has(null);
  const view = (d: GroupDetail): GroupSummary | null => {
    const v = applyOps(d, ops, me);
    return v.members.find((m) => m.email === me.email)?.active === false ? null : summaryOf(v, me.email);
  };
  const out: GroupSummary[] = [];
  for (const s of list) {
    const d = !s.error && (profile || touched.has(s.id)) ? detailOf(s.id) : undefined;
    const v = d ? view(d) : s;
    if (v) out.push(v);
  }
  const known = new Set(list.map((s) => s.id));
  for (const op of ops) {
    if (op.action !== 'createGroup' || !op.groupId || known.has(op.groupId)) continue;
    const v = view(localGroup(op as OutboxOp<'createGroup'>, me));
    if (v) out.push(v);
  }
  return out.sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));
}
