import { table } from './db';
import { upsert, softDelete, restore } from './repo';
import { money, dayLabel } from './format';
import type { Category, Loan, Transaction, TxType } from './schema';

const base = { categoryId: '', toAccountId: '', tags: '', attachmentUrl: '', recurringId: '', refType: 'loan' };

/** Direction of cash for an event on a loan. "give" = the original amount moving (lending out / borrowing in). */
export function cashType(l: Loan, event: 'give' | 'repay'): TxType {
  if (l.direction === 'lent') return event === 'give' ? 'loan_out' : 'loan_in';
  return event === 'give' ? 'loan_in' : 'loan_out';
}

export async function createLoan(data: Omit<Loan, 'id' | 'createdAt' | 'updatedAt' | 'deleted' | 'status'>) {
  const loan = await upsert<Loan>('loans', { ...data, status: 'open' });
  if (data.principal > 0) {
    await upsert<Transaction>('transactions', {
      ...base, refId: loan.id, type: cashType(loan, 'give'), amount: data.principal, accountId: data.accountId,
      date: data.startDate, payee: data.party, note: data.note || (loan.direction === 'lent' ? `Lent to ${data.party}` : `Borrowed from ${data.party}`),
    });
  }
  return loan;
}

async function interestCategory(kind: 'expense' | 'income') {
  const name = kind === 'expense' ? 'Loan Interest' : 'Profit & Interest';
  const all = await table<Category>('categories').toArray();
  const found = all.find((c) => !c.deleted && c.kind === kind && c.name === name);
  if (found) return found.id;
  const c = await upsert<Category>('categories', { name, kind, icon: 'Percent', color: kind === 'expense' ? '#dc2626' : '#8b5cf6', parentId: '', archived: false, sort: 99 });
  return c.id;
}

export async function addLoanEntry(l: Loan, e: { event: 'give' | 'repay'; amount: number; interest?: number; date: string; accountId: string; note?: string }) {
  if (e.amount > 0) {
    await upsert<Transaction>('transactions', {
      ...base, refId: l.id, type: cashType(l, e.event), amount: e.amount, accountId: e.accountId, date: e.date, payee: l.party,
      note: e.note || (e.event === 'give' ? (l.direction === 'lent' ? `Lent more to ${l.party}` : `Borrowed more from ${l.party}`) : (l.direction === 'lent' ? `Repaid by ${l.party}` : `Repaid to ${l.party}`)),
    });
  }
  if (e.interest && e.interest > 0) {
    const kind = l.direction === 'lent' ? 'income' : 'expense';
    await upsert<Transaction>('transactions', {
      ...base, refId: l.id, type: kind, amount: e.interest, accountId: e.accountId, date: e.date, payee: l.party,
      categoryId: await interestCategory(kind), note: `Interest · ${l.party}`,
    });
  }
}

export async function deleteLoan(l: Loan, entries: Transaction[]) {
  await softDelete('loans', l.id);
  for (const t of entries) await softDelete('transactions', t.id);
  return async () => { await restore('loans', l.id); for (const t of entries) await restore('transactions', t.id); };
}

export const setLoanStatus = (l: Loan, status: Loan['status']) => upsert<Loan>('loans', { id: l.id, status });

export function txLoanLabel(t: Transaction, l?: Loan) {
  if (!l) return 'Loan';
  if (t.type === 'income' || t.type === 'expense') return `Interest · ${l.party}`;
  const give = cashType(l, 'give') === t.type;
  if (l.direction === 'lent') return give ? `Lent to ${l.party}` : `Repaid by ${l.party}`;
  return give ? `Borrowed from ${l.party}` : `Repaid to ${l.party}`;
}

export function isOverdue(l: Loan, outstanding: number, todayIso: string) {
  return l.status === 'open' && outstanding > 0 && !!l.dueDate && l.dueDate < todayIso;
}

/** Friendly reminder via the phone's share sheet, or WhatsApp if a number is saved. */
export async function shareReminder(l: Loan, outstanding: number) {
  const text = `Assalamu alaikum ${l.party}, a gentle reminder about the ${money(outstanding)} still pending from ${dayLabel(l.startDate)}${l.dueDate ? ` (due ${dayLabel(l.dueDate)})` : ''}. Thank you!`;
  const digits = l.phone.replace(/\D/g, '');
  const intl = digits.startsWith('01') ? `88${digits}` : digits;
  if (!intl && navigator.share) { try { await navigator.share({ text }); return; } catch { /* cancelled */ } }
  window.open(`https://wa.me/${intl}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}
