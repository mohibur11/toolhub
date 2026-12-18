import { addMonths, monthsBetween } from './dates';
import type { FixedIncome, FixedPayout, PayoutFrequency } from './schema';

/** Defaults only — rates and tax change by government order, so every field stays editable. */
export const FIXED_KINDS: { value: string; label: string; group: string; freq: PayoutFrequency; years: number; icon: string }[] = [
  { value: 'sp_5y', label: '5-Year Bangladesh Sanchayapatra', group: 'Sanchayapatra', freq: 'at_maturity', years: 5, icon: 'Landmark' },
  { value: 'sp_3m', label: '3-Month Profit-Based Sanchayapatra', group: 'Sanchayapatra', freq: 'quarterly', years: 3, icon: 'Landmark' },
  { value: 'sp_paribar', label: 'Paribar Sanchayapatra', group: 'Sanchayapatra', freq: 'monthly', years: 5, icon: 'Users' },
  { value: 'sp_pensioner', label: 'Pensioner Sanchayapatra', group: 'Sanchayapatra', freq: 'quarterly', years: 5, icon: 'Landmark' },
  { value: 'wage_earner', label: 'Wage Earner Development Bond', group: 'Bonds', freq: 'half_yearly', years: 5, icon: 'Plane' },
  { value: 'usd_premium', label: 'US Dollar Premium Bond', group: 'Bonds', freq: 'half_yearly', years: 3, icon: 'Plane' },
  { value: 'usd_investment', label: 'US Dollar Investment Bond', group: 'Bonds', freq: 'half_yearly', years: 3, icon: 'Plane' },
  { value: 'sukuk', label: 'Govt Investment Sukuk (BGIS)', group: 'Bonds', freq: 'half_yearly', years: 5, icon: 'Moon' },
  { value: 'tbond', label: 'Treasury Bond', group: 'Bonds', freq: 'half_yearly', years: 5, icon: 'Building2' },
  { value: 'tbill', label: 'Treasury Bill', group: 'Bonds', freq: 'at_maturity', years: 1, icon: 'Building2' },
  { value: 'fdr', label: 'Fixed Deposit (FDR)', group: 'Bank', freq: 'at_maturity', years: 1, icon: 'PiggyBank' },
  { value: 'dps', label: 'DPS (monthly savings)', group: 'Bank', freq: 'at_maturity', years: 5, icon: 'PiggyBank' },
  { value: 'other', label: 'Other savings / investment', group: 'Other', freq: 'at_maturity', years: 1, icon: 'CircleEllipsis' },
];
export const kindInfo = (k: string) => FIXED_KINDS.find((x) => x.value === k) ?? FIXED_KINDS[FIXED_KINDS.length - 1];

export const FREQ_LABEL: Record<PayoutFrequency, string> = {
  monthly: 'Monthly', quarterly: 'Every 3 months', half_yearly: 'Every 6 months', yearly: 'Yearly', at_maturity: 'At maturity',
};
const FREQ_MONTHS: Record<PayoutFrequency, number> = { monthly: 1, quarterly: 3, half_yearly: 6, yearly: 12, at_maturity: 0 };

const round = (n: number) => Math.round(n * 100) / 100;

/** Number of DPS installments paid by `date` (one at start, then monthly). */
export function dpsInstallmentsBy(fi: FixedIncome, date: string) {
  if (date < fi.startDate) return 0;
  const end = fi.status === 'closed' && fi.closedDate && fi.closedDate < date ? fi.closedDate : date;
  const total = Math.max(1, monthsBetween(fi.startDate, fi.maturityDate));
  return Math.min(total, monthsBetween(fi.startDate, end < fi.maturityDate ? end : fi.maturityDate) + 1);
}

/** Money deposited into this instrument by `date`. */
export function depositedBy(fi: FixedIncome, date: string) {
  if (fi.kind === 'dps') return dpsInstallmentsBy(fi, date) * (Number(fi.installment) || 0);
  return date >= fi.startDate ? Number(fi.principal) || 0 : 0;
}

/** Value still held on `date` (deposits, until it is closed). */
export function valueAt(fi: FixedIncome, date: string) {
  if (fi.status === 'closed' && fi.closedDate && fi.closedDate <= date) return 0;
  return depositedBy(fi, date);
}

export interface ScheduledPayout { dueDate: string; gross: number; tax: number; net: number; received?: FixedPayout }

/** Expected profit payouts. Simple interest; the actual amount is confirmed when marked received. */
export function schedule(fi: FixedIncome, payouts: FixedPayout[]): ScheduledPayout[] {
  const rate = (Number(fi.ratePercent) || 0) / 100;
  const tax = (Number(fi.taxPercent) || 0) / 100;
  const byDate = new Map(payouts.filter((p) => p.fixedIncomeId === fi.id).map((p) => [p.dueDate, p]));
  const out: ScheduledPayout[] = [];
  const push = (dueDate: string, gross: number) => {
    const g = round(gross);
    out.push({ dueDate, gross: g, tax: round(g * tax), net: round(g - g * tax), received: byDate.get(dueDate) });
  };
  if (!fi.startDate || !fi.maturityDate) return out;
  const months = Math.max(0, monthsBetween(fi.startDate, fi.maturityDate));
  const step = FREQ_MONTHS[fi.payoutFrequency] || 0;
  if (fi.kind === 'dps') {
    const deposits = Math.max(1, months) * (Number(fi.installment) || 0);
    const gross = fi.maturityAmount ? fi.maturityAmount - deposits : deposits * rate * (months / 12) / 2;
    push(fi.maturityDate, Math.max(0, gross));
  } else if (!step) {
    push(fi.maturityDate, (Number(fi.principal) || 0) * rate * (months / 12));
  } else {
    for (let k = 1; k * step <= months; k++) push(addMonths(fi.startDate, k * step), (Number(fi.principal) || 0) * rate * (step / 12));
  }
  // payouts recorded on other dates (manual extras) still show
  for (const p of byDate.values()) if (!out.some((o) => o.dueDate === p.dueDate)) out.push({ dueDate: p.dueDate, gross: p.gross, tax: p.tax, net: p.net, received: p });
  return out.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}
