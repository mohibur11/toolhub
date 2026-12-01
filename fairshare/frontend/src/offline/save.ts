// Saving a change: check it on the device with the same rules the sheet uses, put it in the outbox (instant, works
// offline), and start sending. Problems that only Google can spot (someone removed a member meanwhile, for example)
// show up later in the sync list.
import { CURRENCIES, formatMoney } from '@shared/money';
import type { ApiActions, GroupDetail, User } from '@shared/types';
import { MAX_MEMBERS } from '../data/actions';
import { ApiError, invalid } from '../data/errors';
import { email, text, validateExpense, validatePayment } from '../data/validate';
import { newId } from '../lib/id';
import { LOCAL_PREFIX, type OutboxOp, type QueuedAction } from './outbox';
import { outbox, sync } from './runtime';

type Req<A extends QueuedAction> = ApiActions[A]['req'];

const activeEmails = (d: GroupDetail) => new Set(d.members.filter((m) => m.active).map((m) => m.email));
const nameIn = (d: GroupDetail, mail: string) => d.members.find((m) => m.email === mail)?.displayName ?? mail.split('@')[0];

function forbid(message: string): never {
  throw new ApiError('FORBIDDEN', message);
}

/** Check a change against the group as shown (with earlier waiting changes applied); returns its sync-list label. */
function check<A extends QueuedAction>(action: A, p: Req<A>, d: GroupDetail | undefined, me: User): string {
  const cur = d?.group.currency ?? 'BDT';
  const owner = d?.group.ownerEmail === me.email;
  const need = () => d ?? invalid('This group is still loading. Try again in a moment.');
  switch (action) {
    case 'addExpense':
    case 'updateExpense': {
      const e = validateExpense((p as Req<'addExpense'>).expense, activeEmails(need()));
      return `${e.description} · ${formatMoney(e.amountMinor, cur)}`;
    }
    case 'deleteExpense':
    case 'restoreExpense': {
      const e = need().expenses.find((x) => x.id === (p as Req<'deleteExpense'>).expenseId);
      if (!e) throw new ApiError('NOT_FOUND', 'Expense not found');
      return `${action === 'deleteExpense' ? 'Delete' : 'Restore'} "${e.description}"`;
    }
    case 'addPayment': {
      const pay = validatePayment((p as Req<'addPayment'>).payment, activeEmails(need()));
      return `${nameIn(need(), pay.from)} paid ${nameIn(need(), pay.to)} ${formatMoney(pay.amountMinor, cur)}`;
    }
    case 'deletePayment':
      return 'Delete a payment';
    case 'updateGroup': {
      const u = p as Req<'updateGroup'>;
      if (u.name !== undefined) text(u.name, 'Group name', 1, 60);
      if (u.description !== undefined) text(u.description, 'Description', 0, 300);
      return 'Group settings';
    }
    case 'archiveGroup':
      if (!owner) forbid('Only the group owner can archive the group');
      return (p as Req<'archiveGroup'>).archived ? 'Archive the group' : 'Unarchive the group';
    case 'addMember': {
      const target = email((p as Req<'addMember'>).email);
      const g = need();
      if (g.members.some((m) => m.email === target && m.active)) throw new ApiError('CONFLICT', `${target} is already in this group`);
      if (activeEmails(g).size >= MAX_MEMBERS) invalid(`A group can have at most ${MAX_MEMBERS} members`);
      return `Add ${target}`;
    }
    case 'removeMember': {
      const target = email((p as Req<'removeMember'>).email);
      const g = need();
      const self = target === me.email;
      if (!self && !owner) forbid('Only the group owner can remove members');
      if (target === g.group.ownerEmail)
        forbid(self ? 'Make another member the owner before you leave' : 'The group owner cannot be removed');
      if ((g.balances[target] ?? 0) !== 0) throw new ApiError('CONFLICT', 'This person still has an unsettled balance. Settle up first.');
      return self ? 'Leave the group' : `Remove ${nameIn(g, target)}`;
    }
    case 'setMemberNickname': {
      const n = p as Req<'setMemberNickname'>;
      if (!owner) forbid("Only the group owner can change members' names");
      text(n.nickname ?? '', 'Name', 0, 40);
      return `Rename ${nameIn(need(), n.email)}`;
    }
    case 'updateProfile':
      text((p as Req<'updateProfile'>).name ?? '', 'Name', 0, 40);
      return 'Your name';
    case 'createGroup': {
      const c = p as Req<'createGroup'>;
      const name = text(c.name, 'Group name', 1, 60);
      text(c.description ?? '', 'Description', 0, 300);
      if (!CURRENCIES.some((x) => x.code === c.currency)) invalid('Unsupported currency');
      const others = new Set(c.memberEmails.map(email));
      others.delete(me.email);
      if (others.size + 1 > MAX_MEMBERS) invalid(`A group can have at most ${MAX_MEMBERS} members`);
      return `New group "${name}"`;
    }
    default:
      return action;
  }
}

/**
 * Save a change on the device and start syncing it. Throws (with a message for the user) if it isn't valid.
 * `group` is the group as shown; `serverGroup` is the last copy read from Google (for edit conflicts).
 */
export function saveChange<A extends QueuedAction>(
  action: A,
  groupId: string | null,
  payload: Req<A>,
  ctx: { me: User; group?: GroupDetail; serverGroup?: GroupDetail },
): OutboxOp<A> {
  const label = check(action, payload, ctx.group, ctx.me);
  let p = payload;
  if (action === 'updateExpense') {
    const id = (payload as Req<'updateExpense'>).expenseId;
    const base = ctx.serverGroup?.expenses.find((e) => e.id === id)?.updatedAt;
    p = { ...payload, baseUpdatedAt: base } as Req<A>;
  }
  const op = outbox.enqueue(action, groupId, p, label);
  void sync.kick();
  return op;
}

/** A new group, saved on the device under a temporary ID until its sheet exists. */
export function saveNewGroup(req: Omit<Req<'createGroup'>, 'clientId'>, me: User): OutboxOp<'createGroup'> {
  const clientId = newId();
  return saveChange('createGroup', `${LOCAL_PREFIX}${clientId}`, { ...req, clientId }, { me });
}
