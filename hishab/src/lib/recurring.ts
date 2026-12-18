import { table } from './db';
import { upsert } from './repo';
import { addDays, addMonths } from './dates';
import { today } from './format';
import type { Frequency, Recurring, Transaction } from './schema';

export const FREQ_NAMES: Record<Frequency, string> = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' };

export function nextAfter(date: string, freq: Frequency, interval = 1) {
  const n = Math.max(1, interval || 1);
  switch (freq) {
    case 'daily': return addDays(date, n);
    case 'weekly': return addDays(date, 7 * n);
    case 'yearly': return addMonths(date, 12 * n);
    default: return addMonths(date, n);
  }
}

export function describe(r: Recurring) {
  const every = r.interval > 1 ? `Every ${r.interval} ${FREQ_NAMES[r.frequency]}s` : `Every ${FREQ_NAMES[r.frequency]}`;
  return every;
}

/** Deterministic id: the same occurrence posted from two devices merges into one row. */
export const occurrenceId = (r: Recurring, date: string) => `rec-${r.id}-${date}`;

export async function postOccurrence(r: Recurring, date: string) {
  const id = occurrenceId(r, date);
  if (await table('transactions').get(id)) return false;
  await upsert<Transaction>('transactions', {
    id, date, type: r.type, amount: r.amount, accountId: r.accountId, toAccountId: r.type === 'transfer' ? r.toAccountId : '',
    categoryId: r.type === 'transfer' ? '' : r.categoryId, payee: r.payee, note: r.note, tags: '', attachmentUrl: '',
    recurringId: r.id, refType: 'recurring', refId: r.id, deleted: false,
  });
  return true;
}

/** Post every automatic occurrence that is due (catching up after days offline). Returns how many were posted. */
export async function runRecurring() {
  const t0 = today();
  const all = (await table<Recurring>('recurring').toArray()).filter((r) => !r.deleted && r.active && r.autoPost && r.nextDate && r.nextDate <= t0);
  let posted = 0;
  for (const r of all) {
    let d = r.nextDate, guard = 0;
    while (d <= t0 && (!r.endDate || d <= r.endDate) && guard++ < 500) {
      if (await postOccurrence(r, d)) posted++;
      d = nextAfter(d, r.frequency, r.interval);
    }
    await upsert<Recurring>('recurring', { id: r.id, nextDate: d, active: !r.endDate || d <= r.endDate });
  }
  return posted;
}

/** Manual ones waiting for a tap. */
export function dueManual(list: Recurring[]) {
  const t0 = today();
  return list.filter((r) => r.active && !r.autoPost && r.nextDate && r.nextDate <= t0);
}

export async function postNow(r: Recurring) {
  await postOccurrence(r, r.nextDate);
  const d = nextAfter(r.nextDate, r.frequency, r.interval);
  await upsert<Recurring>('recurring', { id: r.id, nextDate: d, active: !r.endDate || d <= r.endDate });
}
export async function skipNext(r: Recurring) {
  const d = nextAfter(r.nextDate, r.frequency, r.interval);
  await upsert<Recurring>('recurring', { id: r.id, nextDate: d, active: !r.endDate || d <= r.endDate });
}
