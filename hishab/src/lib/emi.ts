import { addMonths } from './dates';
import type { Emi, Transaction } from './schema';

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Monthly installment: equal split at 0%, otherwise a standard reducing-balance EMI. */
export function calcInstallment(principal: number, months: number, ratePercent: number) {
  if (!principal || !months) return 0;
  const r = ratePercent / 12 / 100;
  if (!r) return r2(principal / months);
  return r2((principal * r) / (1 - (1 + r) ** -months));
}

/** Everything the card holder has to pay the bank for this EMI (installments + fee). */
export function totalPayable(e: Emi) {
  return r2((Number(e.installment) || 0) * (Number(e.tenure) || 0) + (Number(e.fee) || 0));
}

export interface Installment { n: number; date: string; amount: number; billed: boolean }

/** Installments as they hit the card statement. Early settlement bills everything left on that date. */
export function emiSchedule(e: Emi, asOf: string): Installment[] {
  const out: Installment[] = [];
  const n = Number(e.tenure) || 0;
  const inst = Number(e.installment) || 0;
  for (let i = 1; i <= n; i++) {
    let date = addMonths(e.firstDueDate || e.purchaseDate, i - 1);
    if (e.status === 'settled' && e.settledDate && date > e.settledDate) date = e.settledDate;
    out.push({ n: i, date, amount: inst, billed: date <= asOf });
  }
  return out;
}

export type CoverState = 'paid' | 'part' | 'unpaid' | 'upcoming';
export interface CoverRow extends Installment { fee: boolean; covered: number; state: CoverState }

/**
 * The bank's installments, filled by what the person has paid you so far (any amounts, any dates),
 * oldest first. The fee is due with the first installment, so it's filled first.
 */
export function coverage(e: Emi, paid: number, asOf: string): CoverRow[] {
  const sched = emiSchedule(e, asOf);
  const fee = Number(e.fee) || 0;
  const rows: Installment[] = fee > 0 && sched.length ? [{ n: 0, date: sched[0].date, amount: fee, billed: sched[0].billed }, ...sched] : sched;
  let left = Math.max(0, Number(paid) || 0);
  return rows.map((x) => {
    const covered = r2(Math.min(x.amount, left));
    left = r2(left - covered);
    const state: CoverState = covered >= x.amount - 0.005 ? 'paid' : covered > 0 ? 'part' : x.billed ? 'unpaid' : 'upcoming';
    return { ...x, fee: x.n === 0, covered, state };
  });
}

/** What has fallen due by `asOf` (fee counts from the first installment). */
export function dueBy(e: Emi, asOf: string) {
  const s = emiSchedule(e, asOf);
  const billed = s.filter((x) => x.billed);
  return r2(billed.reduce((a, b) => a + b.amount, 0) + (billed.length ? Number(e.fee) || 0 : 0));
}

export const partyKey = (name: string) => name.trim().toLowerCase();

/** An EMI payment from someone: refType 'emi' (for one EMI, refId = EMI id) or 'emi_party' (refId = their name). */
export const isEmiPayment = (t: Transaction) => t.type === 'loan_in' && (t.refType === 'emi' || t.refType === 'emi_party');
/** Whose payment it is: the EMI's person, or the name it was recorded under (also when its EMI is gone). */
export const paymentPartyName = (t: Transaction, emiById: Map<string, Emi>) =>
  (t.refType === 'emi' ? emiById.get(t.refId)?.forWhom : t.refId) || t.payee || '';

export interface OrphanPayments { key: string; name: string; total: number; payments: Transaction[] }
/**
 * Payments from someone with no EMI left here (their EMI was deleted). They still count in the account they went into,
 * so they're shown on the EMI page to be re-linked (add the person's EMI again) or deleted.
 */
export function orphanEmiPayments(emis: Emi[], txs: Transaction[]): OrphanPayments[] {
  const byId = new Map(emis.map((e) => [e.id, e]));
  const people = new Set(emis.filter((e) => e.forWhom.trim()).map((e) => partyKey(e.forWhom)));
  const out = new Map<string, OrphanPayments>();
  for (const t of txs) {
    if (t.deleted || !isEmiPayment(t)) continue;
    const name = paymentPartyName(t, byId).trim() || 'Someone';
    const k = partyKey(name);
    if (people.has(k)) continue;
    const o = out.get(k) ?? { key: k, name, total: 0, payments: [] };
    o.total += Number(t.amount) || 0; o.payments.push(t);
    out.set(k, o);
  }
  return [...out.values()].map((o) => ({ ...o, payments: o.payments.sort((a, b) => b.date.localeCompare(a.date)) }));
}

export interface EmiPosition {
  emi: Emi; total: number; paid: number; outstanding: number; dueSoFar: number;
  /** positive = behind (owes more than due so far), negative = paid ahead */
  behind: number; billedCount: number; nextDate: string | null; payments: { tx: Transaction; amount: number }[];
}
export interface PartyPosition {
  key: string; name: string; phone: string; emis: EmiPosition[]; total: number; paid: number; outstanding: number;
  dueSoFar: number; behind: number; payments: Transaction[]; unallocated: number;
}

/**
 * Who owes what for EMIs taken on my cards. Payments can name an EMI (paid against that one first)
 * or just the person (spread over their EMIs, oldest first). Overpayment stays as credit.
 */
export function emiPositions(emis: Emi[], txs: Transaction[], asOf: string) {
  const byEmi = new Map<string, EmiPosition>();
  for (const e of emis) {
    const sched = emiSchedule(e, asOf);
    const next = sched.find((x) => !x.billed);
    byEmi.set(e.id, {
      emi: e, total: totalPayable(e), paid: 0, outstanding: 0, dueSoFar: dueBy(e, asOf), behind: 0,
      billedCount: sched.filter((x) => x.billed).length, nextDate: next ? next.date : null, payments: [],
    });
  }
  const parties = new Map<string, PartyPosition>();
  for (const e of emis) {
    if (!e.forWhom.trim()) continue;
    const k = partyKey(e.forWhom);
    const p = parties.get(k) ?? { key: k, name: e.forWhom.trim(), phone: '', emis: [], total: 0, paid: 0, outstanding: 0, dueSoFar: 0, behind: 0, payments: [], unallocated: 0 };
    if (e.phone && !p.phone) p.phone = e.phone;
    p.emis.push(byEmi.get(e.id)!);
    parties.set(k, p);
  }
  // payments up to asOf, oldest first
  const pays = txs.filter((t) => isEmiPayment(t) && t.date <= asOf)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  for (const p of parties.values()) p.emis.sort((a, b) => a.emi.purchaseDate.localeCompare(b.emi.purchaseDate) || a.emi.createdAt.localeCompare(b.emi.createdAt));

  const apply = (pos: EmiPosition, tx: Transaction, amt: number) => {
    const room = Math.max(0, pos.total - pos.paid);
    const used = Math.min(room, amt);
    if (used > 0) { pos.paid = r2(pos.paid + used); pos.payments.push({ tx, amount: used }); }
    return r2(amt - used);
  };
  for (const tx of pays) {
    const target = tx.refType === 'emi' ? byEmi.get(tx.refId) : undefined;
    // a payment for an EMI that's gone still counts for its person, if they have other EMIs
    const party = parties.get(partyKey(target ? target.emi.forWhom : tx.refType === 'emi' ? tx.payee : tx.refId || tx.payee));
    if (!party) continue;
    party.payments.push(tx);
    let left = Number(tx.amount) || 0;
    if (target) left = apply(target, tx, left);
    for (const pos of party.emis) { if (left <= 0) break; left = apply(pos, tx, left); }
    party.unallocated = r2(party.unallocated + left);
  }
  for (const pos of byEmi.values()) {
    pos.outstanding = r2(Math.max(0, pos.total - pos.paid));
    pos.behind = pos.emi.forWhom.trim() ? r2(pos.dueSoFar - pos.paid) : 0;
  }
  for (const p of parties.values()) {
    p.total = r2(p.emis.reduce((s, x) => s + x.total, 0));
    p.paid = r2(p.emis.reduce((s, x) => s + x.paid, 0));
    p.outstanding = r2(Math.max(0, p.total - p.paid - p.unallocated));
    p.dueSoFar = r2(p.emis.reduce((s, x) => s + x.dueSoFar, 0));
    p.behind = r2(p.dueSoFar - p.paid - p.unallocated);
    p.payments.sort((a, b) => b.date.localeCompare(a.date));
  }
  return { byEmi, parties };
}

export const TENURES = [3, 6, 9, 12, 18, 24, 36];
