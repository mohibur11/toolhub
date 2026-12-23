import { table } from './db';
import { upsert, softDelete, restore } from './repo';
import { categoryId } from './categories';
import type { BaseRow, Dividend, FixedIncome, FixedPayout, Instrument, Price, Trade, Transaction } from './schema';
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

/* ── Editing a share's details ───────────────────────────────────── */

export interface InstrumentPatch { symbol: string; name: string; sector: string; exchange: string }

/** DSE/CSE trading codes: letters, digits and & . - (e.g. 1JANATAMF, BATBC, BEXGSUKUK). */
export const cleanSymbol = (s: string) => s.trim().toUpperCase().replace(/\s+/g, '');
export const validSymbol = (s: string) => /^[A-Z0-9][A-Z0-9&.\-]{0,19}$/.test(s);

const live = async <T extends { deleted: boolean }>(t: 'trades' | 'dividends' | 'prices' | 'instruments' | 'transactions') => (await table<T & BaseRow>(t).toArray()).filter((r) => !r.deleted);

/** Dividend entries in Activity carry the code as payee and in the note: keep them in step with a new code. */
async function renameDividendEntries(instrumentId: string, from: string, to: string) {
  if (from === to) return;
  const divIds = new Set((await live<Dividend>('dividends')).filter((d) => d.instrumentId === instrumentId).map((d) => d.id));
  const word = new RegExp(`\\b${from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g');
  for (const t of await live<Transaction>('transactions')) {
    if (t.refType !== 'dividend' || !divIds.has(t.refId)) continue;
    await upsert<Transaction>('transactions', { id: t.id, payee: t.payee === from ? to : t.payee, note: t.note.replace(word, to) });
  }
}

/**
 * Save new details. When the new code belongs to another share already, nothing is saved and that share is
 * returned as `conflict` (the caller can offer mergeInstrument).
 */
export async function updateInstrument(id: string, p: InstrumentPatch): Promise<{ ok: true } | { conflict: Instrument } | { error: string }> {
  const symbol = cleanSymbol(p.symbol);
  if (!validSymbol(symbol)) return { error: 'Use the trading code as DSE lists it: letters and digits, no spaces (e.g. SQURPHARMA)' };
  const all = await live<Instrument>('instruments');
  const me = all.find((i) => i.id === id);
  if (!me) return { error: 'This share was removed' };
  const other = all.find((i) => i.id !== id && i.symbol === symbol);
  if (other) return { conflict: other };
  await upsert<Instrument>('instruments', { id, symbol, name: p.name.trim(), sector: p.sector, exchange: p.exchange || me.exchange || 'DSE' });
  await renameDividendEntries(id, me.symbol, symbol);
  return { ok: true };
}

/** Move one share's trades, dividends and prices into another (a duplicate made by a typo), then remove it. */
export async function mergeInstrument(fromId: string, intoId: string, p?: Partial<InstrumentPatch>) {
  const all = await live<Instrument>('instruments');
  const from = all.find((i) => i.id === fromId), into = all.find((i) => i.id === intoId);
  if (!from || !into || fromId === intoId) return null;
  const moved = { trades: 0, dividends: 0, prices: 0 };
  for (const t of (await live<Trade>('trades')).filter((x) => x.instrumentId === fromId)) { await upsert<Trade>('trades', { id: t.id, instrumentId: intoId }); moved.trades++; }
  for (const d of (await live<Dividend>('dividends')).filter((x) => x.instrumentId === fromId)) { await upsert<Dividend>('dividends', { id: d.id, instrumentId: intoId }); moved.dividends++; }
  await renameDividendEntries(intoId, from.symbol, into.symbol);
  const prices = await live<Price>('prices');
  const taken = new Set(prices.filter((x) => x.instrumentId === intoId).map((x) => x.date));
  for (const px of prices.filter((x) => x.instrumentId === fromId)) {
    // one price per share per day: the target's own price for a day wins
    if (!taken.has(px.date)) { await savePriceRow(intoId, px); moved.prices++; }
    await softDelete('prices', px.id);
  }
  const fill: Partial<Instrument> = {};
  const name = p?.name?.trim() || from.name, sector = p?.sector || from.sector;
  if (!into.name && name) fill.name = name;
  if (!into.sector && sector) fill.sector = sector;
  if (Object.keys(fill).length) await upsert<Instrument>('instruments', { id: intoId, ...fill });
  await softDelete('instruments', fromId);
  return moved;
}
const savePriceRow = (instrumentId: string, px: Price) =>
  upsert<Price>('prices', { id: `px-${instrumentId}-${px.date}`, instrumentId, date: px.date, price: px.price, source: px.source, deleted: false });
