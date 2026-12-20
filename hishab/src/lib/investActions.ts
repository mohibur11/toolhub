import { table } from './db';
import { upsert, softDelete, restore } from './repo';
import { categoryId } from './categories';
import type { Dividend, FixedIncome, FixedPayout, Instrument, Price, Trade, Transaction } from './schema';
import type { ScheduledPayout } from './fixed';

const txBase = { toAccountId: '', tags: '', attachmentUrl: '', recurringId: '' };

export async function ensureInstrument(symbol: string, extra: Partial<Instrument> = {}) {
  const sym = symbol.trim().toUpperCase();
  const all = await table<Instrument>('instruments').toArray();
  const found = all.find((i) => !i.deleted && i.symbol === sym);
  if (found) {
    const patch: Partial<Instrument> = {};
    if (extra.name && !found.name) patch.name = extra.name;
    if (extra.sector && !found.sector) patch.sector = extra.sector;
    return Object.keys(patch).length ? upsert<Instrument>('instruments', { id: found.id, ...patch }) : found;
  }
  return upsert<Instrument>('instruments', {
    symbol: sym, name: extra.name ?? '', kind: extra.kind ?? 'stock', exchange: extra.exchange ?? 'DSE',
    sector: extra.sector ?? '', faceValue: extra.faceValue ?? 10, note: '',
  });
}

export const saveTrade = (t: Partial<Trade>) => upsert<Trade>('trades', t);

export async function savePrice(instrumentId: string, price: number, date: string) {
  // one price per instrument per day: deterministic id keeps devices from duplicating.
  // 'manual' wins over DSE for that day (see lib/dse.ts)
  return upsert<Price>('prices', { id: `px-${instrumentId}-${date}`, instrumentId, date, price, source: 'manual', deleted: false });
}

export async function saveDividend(d: Partial<Dividend> & { instrumentId: string }, symbol: string) {
  const div = await upsert<Dividend>('dividends', d);
  const txId = `div-${div.id}`;
  if (div.type === 'cash' && div.net > 0) {
    await upsert<Transaction>('transactions', {
      ...txBase, id: txId, type: 'income', amount: div.net, accountId: div.accountId, date: div.payDate || div.recordDate,
      categoryId: await categoryId('Dividend', 'income', 'TrendingUp', '#f59e0b'), payee: symbol,
      note: `${symbol} cash dividend ${div.ratePercent}%`, refType: 'dividend', refId: div.id, deleted: false,
    });
  } else if (await table('transactions').get(txId)) {
    await softDelete('transactions', txId);
  }
  return div;
}

export async function deleteDividend(d: Dividend) {
  await softDelete('dividends', d.id);
  const txId = `div-${d.id}`;
  const had = !!(await table('transactions').get(txId));
  if (had) await softDelete('transactions', txId);
  return async () => { await restore('dividends', d.id); if (had) await restore('transactions', txId); };
}

export async function deleteTrade(t: Trade) {
  await softDelete('trades', t.id);
  return () => restore('trades', t.id);
}

/* ── Savings instruments ─────────────────────────────────────────── */

export const saveFixed = (f: Partial<FixedIncome>) => upsert<FixedIncome>('fixedIncome', f);

export async function markReceived(fi: FixedIncome, p: ScheduledPayout, e: { gross: number; tax: number; net: number; date: string; accountId: string }) {
  const id = `fp-${fi.id}-${p.dueDate}`, txId = `fptx-${fi.id}-${p.dueDate}`;
  await upsert<FixedPayout>('fixedIncomePayouts', {
    id, fixedIncomeId: fi.id, dueDate: p.dueDate, gross: e.gross, tax: e.tax, net: e.net, received: true,
    receivedDate: e.date, transactionId: txId, deleted: false,
  });
  await upsert<Transaction>('transactions', {
    ...txBase, id: txId, type: 'income', amount: e.net, accountId: e.accountId, date: e.date,
    categoryId: await categoryId('Profit & Interest', 'income', 'Percent', '#8b5cf6'), payee: fi.institution || fi.name,
    note: `${fi.name} profit`, refType: 'fixed', refId: fi.id, deleted: false,
  });
}

export async function unmarkReceived(fi: FixedIncome, dueDate: string) {
  await softDelete('fixedIncomePayouts', `fp-${fi.id}-${dueDate}`);
  await softDelete('transactions', `fptx-${fi.id}-${dueDate}`);
}

export const closeFixed = (fi: FixedIncome, date: string, amount: number) =>
  upsert<FixedIncome>('fixedIncome', { id: fi.id, status: 'closed', closedDate: date, closedAmount: amount });
export const reopenFixed = (fi: FixedIncome) =>
  upsert<FixedIncome>('fixedIncome', { id: fi.id, status: 'active', closedDate: '', closedAmount: 0 });

export async function deleteFixed(fi: FixedIncome, payouts: FixedPayout[]) {
  const mine = payouts.filter((p) => p.fixedIncomeId === fi.id);
  await softDelete('fixedIncome', fi.id);
  for (const p of mine) { await softDelete('fixedIncomePayouts', p.id); if (p.transactionId) await softDelete('transactions', p.transactionId); }
  return async () => {
    await restore('fixedIncome', fi.id);
    for (const p of mine) { await restore('fixedIncomePayouts', p.id); if (p.transactionId) await restore('transactions', p.transactionId); }
  };
}
