import { useSyncExternalStore } from 'react';
import { TOKEN_HELPER_URL } from './config';
import { table } from './db';
import { upsert } from './repo';
import type { Instrument, Price } from './schema';

/* Share prices from DSE, through the Apps Script helper (browsers can't read DSE's site directly).
 * A timer in the helper copies DSE's published price file (quotes.txt) into a sheet every 10 minutes
 * while DSE trades; Hishab reads that copy. Everything here fails soft: the last saved prices stay,
 * and typed prices always work. */

export interface DseAnswer {
  source: 'dse'; count: number; fetchedAt: string; tradeTime: string; previousDate: string;
  session: { isOpen: boolean; phase: string; tradingDay: boolean; date: string; opening: string; closing: string };
  /** CODE → [last trade, close, yesterday's close, DSE sector] */
  prices: Record<string, [number, number, number, string]>;
  error?: string; error_description?: string;
}

export type DseStatus = 'off' | 'idle' | 'loading' | 'ok' | 'error' | 'old-helper' | 'not-set-up';
export interface DseState {
  status: DseStatus;
  /** when Hishab last got an answer (ms) */
  at: number;
  /** when Hishab last asked, answer or not (ms): failures wait as long as successes */
  tried: number;
  /** when the helper last fetched DSE (ms): how fresh the prices are */
  asOf: number;
  tradeTime: string;
  isOpen: boolean;
  /** symbol → price used and yesterday's close, for "today" change */
  quotes: Record<string, { price: number; ycp: number }>;
  /** symbols DSE doesn't list (CSE-only, typos): not asked about again until the next regular refresh */
  missing: string[];
  error: string;
}

const KEY = 'hishab.dse';
const blank: DseState = { status: TOKEN_HELPER_URL ? 'idle' : 'off', at: 0, tried: 0, asOf: 0, tradeTime: '', isOpen: false, quotes: {}, missing: [], error: '' };
let state: DseState = load();
const subs = new Set<() => void>();
function load(): DseState {
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s) return { ...blank, ...s, status: s.status === 'loading' ? 'idle' : s.status }; } catch { /* ignore */ }
  return blank;
}
function set(p: Partial<DseState>) {
  state = { ...state, ...p };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ }
  subs.forEach((f) => f());
}
export const useDse = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state);
export const getDse = () => state;

/** DSE sector names → Hishab's sector list */
export const DSE_SECTORS: Record<string, string> = {
  Bank: 'Bank', 'Financial In': 'NBFI', Insurance: 'Insurance', PharmaChem: 'Pharmaceuticals', FuelPower: 'Fuel & Power',
  Telecom: 'Telecom', Engineering: 'Engineering', FoodAllied: 'Food & Allied', Textile: 'Textile', Cement: 'Cement',
  Ceramic: 'Ceramics', IT: 'IT', Tannery: 'Tannery', PaperPrint: 'Paper', ServRealEst: 'Services & Real Estate',
  TravelLeisur: 'Travel & Leisure', Misc: 'Miscellaneous', Jute: 'Jute', MutFund: 'Mutual Fund',
  CorpBond: 'Bond', Debenture: 'Bond', TBond: 'Bond',
};

/** Dhaka is UTC+6 all year. True from just before the open until shortly after the close, Sunday–Thursday. */
export function inTradingHours(now = Date.now()) {
  const d = new Date(now + 6 * 3600e3);
  const day = d.getUTCDay(), min = d.getUTCHours() * 60 + d.getUTCMinutes();
  return day >= 0 && day <= 4 && min >= 9 * 60 + 55 && min <= 14 * 60 + 45;
}
/** How often to ask: every 5 minutes while DSE trades, hourly otherwise (the helper caches, so DSE sees far fewer). */
export const refreshEvery = (now = Date.now()) => (inTradingHours(now) ? 5 : 60) * 60_000;

/**
 * The price that counts and the day it belongs to.
 * Trading: the last trade. Closed: DSE's official close. Not traded today: yesterday's close, on its own day.
 */
export function pickPrice(q: [number, number, number, string], a: Pick<DseAnswer, 'session' | 'previousDate'>) {
  const [ltp, close, ycp] = q;
  const traded = ltp > 0 || close > 0;
  const price = a.session.isOpen ? ltp || ycp : close || ltp || ycp;
  const date = traded ? a.session.date : a.previousDate || a.session.date;
  return { price: Math.round(price * 100) / 100, ycp, date };
}

let running: Promise<void> | null = null;
const ANSWER_KEY = 'hishab.dse.answer';
/** The helper's last full answer (~16 KB): a share added later is priced from it without asking again. */
let lastAnswer: DseAnswer | null = (() => { try { return JSON.parse(localStorage.getItem(ANSWER_KEY) || 'null'); } catch { return null; } })();

/** Fetch DSE prices and save them for every share you track. Quiet: errors only show in the state. */
export function refreshDse(opts: { force?: boolean } = {}): Promise<void> {
  running ??= run(opts).finally(() => { running = null; });
  return running;
}

async function run({ force = false }: { force?: boolean }) {
  if (!TOKEN_HELPER_URL) { if (state.status !== 'off') set({ status: 'off' }); return; }
  const instruments = (await table<Instrument>('instruments').toArray()).filter((i) => !i.deleted && i.symbol);
  if (!instruments.length) return;
  const unknown = instruments.some((i) => { const s = i.symbol.trim().toUpperCase(); return !state.quotes[s] && !state.missing.includes(s); });
  const due = force || Date.now() - state.tried >= refreshEvery();
  if (!due) {
    // a share added since the last answer: price it from that answer, no new request
    // (prices carry DSE's own trading day, so an older answer still saves them on the right date)
    if (unknown && lastAnswer) await apply(lastAnswer, instruments, state.tried, state.at, state.status === 'loading' ? 'ok' : state.status);
    if (!unknown || lastAnswer || Date.now() - state.tried < 60_000) return;
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;

  const tried = Date.now();
  set({ status: 'loading', tried });
  let a: DseAnswer;
  try {
    const res = await fetch(TOKEN_HELPER_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'dse_prices' }) });
    a = await res.json();
  } catch {
    set({ status: 'error', error: 'Could not reach the Hishab helper' });
    return;
  }
  if (a.error === 'unknown_action') { set({ status: 'old-helper', error: '' }); return; }
  if (a.error === 'dse_not_set_up') { set({ status: 'not-set-up', error: '' }); return; }
  if (a.error || !a.prices || !a.session) { set({ status: 'error', error: a.error_description || a.error || 'DSE prices unavailable' }); return; }
  lastAnswer = a;
  try { localStorage.setItem(ANSWER_KEY, JSON.stringify(a)); } catch { /* ignore */ }
  await apply(a, instruments, tried, Date.now());
}

/** Save the price that counts for each tracked share, fill empty sectors, and update the on-screen state. */
async function apply(a: DseAnswer, instruments: Instrument[], tried: number, at = state.at, status: DseStatus = 'ok') {
  const quotes: DseState['quotes'] = {}, missing: string[] = [];
  const prices = table<Price>('prices');
  for (const ins of instruments) {
    const sym = ins.symbol.trim().toUpperCase();
    const q = a.prices[sym];
    if (!q) { missing.push(sym); continue; }
    const { price, ycp, date } = pickPrice(q, a);
    if (!(price > 0) || !date) { missing.push(sym); continue; }
    quotes[sym] = { price, ycp };
    const id = `px-${ins.id}-${date}`;
    const cur = await prices.get(id);
    // a price you typed for that day wins over DSE; an unchanged one isn't written again
    if (cur && !cur.deleted && (cur.source === 'manual' || (cur.source === 'dse' && cur.price === price))) {
      if (cur.source === 'manual') quotes[sym] = { price: cur.price, ycp };
    } else {
      await upsert<Price>('prices', { id, instrumentId: ins.id, date, price, source: 'dse', deleted: false });
    }
    const sector = DSE_SECTORS[q[3]];
    if (!ins.sector && sector) await upsert<Instrument>('instruments', { id: ins.id, sector });
  }
  set({ status, at, tried, asOf: Date.parse(a.fetchedAt) || at, tradeTime: a.tradeTime, isOpen: a.session.isOpen, quotes, missing, ...(status === 'ok' ? { error: '' } : {}) });
}
