import { table } from './db';
import { upsert, softDelete, restore } from './repo';
import { totalPayable } from './emi';
import type { Emi, Transaction } from './schema';

const base = { toAccountId: '', tags: '', attachmentUrl: '', recurringId: '' };
export const purchaseTxId = (emiId: string) => `emi-${emiId}`;

/**
 * Saves the EMI and its purchase on the card. My own EMI is an expense of everything I'll pay the bank;
 * one for someone else is money they owe me (a loan_out from the card), not my spending.
 */
export async function saveEmi(data: Partial<Emi>) {
  const e = await upsert<Emi>('emis', data);
  const self = !e.forWhom.trim();
  await upsert<Transaction>('transactions', {
    ...base, id: purchaseTxId(e.id), date: e.purchaseDate, accountId: e.cardAccountId, amount: totalPayable(e),
    type: self ? 'expense' : 'loan_out', categoryId: self ? e.categoryId : '', payee: self ? e.merchant : e.forWhom.trim(),
    note: self ? `EMI: ${e.item} (${e.tenure} months)` : `EMI for ${e.forWhom.trim()}: ${e.item}`,
    refType: 'emi', refId: e.id, deleted: false,
  });
  return e;
}

export async function deleteEmi(e: Emi) {
  const txs = (await table<Transaction>('transactions').toArray()).filter((t) => !t.deleted && t.refType === 'emi' && t.refId === e.id);
  await softDelete('emis', e.id);
  for (const t of txs) await softDelete('transactions', t.id);
  return async () => { await restore('emis', e.id); for (const t of txs) await restore('transactions', t.id); };
}

export const settleEmi = (e: Emi, date: string) => upsert<Emi>('emis', { id: e.id, status: 'settled', settledDate: date });
export const reopenEmi = (e: Emi) => upsert<Emi>('emis', { id: e.id, status: 'active', settledDate: '' });

/** A payment from the person who uses my card. emiId = for one EMI; otherwise spread oldest first. */
export function recordEmiPayment(p: { party: string; emiId?: string; amount: number; date: string; accountId: string; note?: string }) {
  return upsert<Transaction>('transactions', {
    ...base, type: 'loan_in', amount: p.amount, date: p.date, accountId: p.accountId, categoryId: '',
    payee: p.party.trim(), note: p.note?.trim() || `EMI payment from ${p.party.trim()}`,
    refType: p.emiId ? 'emi' : 'emi_party', refId: p.emiId || p.party.trim(),
  });
}

export async function deleteEmiPayment(t: Transaction) {
  await softDelete('transactions', t.id);
  return () => restore('transactions', t.id);
}
