import type { Account, TxType } from './schema';

export interface CardUse {
  limit: number;
  /** what you owe on the card now (EMIs count in full until their installments are paid off) */
  used: number;
  /** limit − used; negative when over the limit */
  available: number;
  /** 0..1 share of the limit in use (capped at 1) */
  pct: number;
}

/** Limit use of a credit card. null when it isn't a card or has no limit set. */
export function cardUse(a: Account | undefined, balance: number): CardUse | null {
  const limit = Number(a?.creditLimit) || 0;
  if (!a || a.kind !== 'card' || !(limit > 0)) return null;
  const used = Math.max(0, -(Number(balance) || 0));
  return { limit, used, available: limit - used, pct: Math.min(1, used / limit) };
}

/** Colour for a limit bar: calm until 70%, amber to 90%, red after. */
export const useTone = (pct: number) => (pct >= 0.9 ? 'rose' : pct >= 0.7 ? 'amber' : 'emerald');

/** Transaction types that take money out of `accountId` (so they eat into a card's limit). */
export const isOutflow = (t: TxType) => t === 'expense' || t === 'loan_out' || t === 'transfer';
