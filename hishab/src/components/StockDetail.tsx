import { useState } from 'react';
import { Check, Pencil, X } from 'lucide-react';
import { Button, Field, IconButton, Input, Select, Sheet, cx } from './ui';
import { useToast } from './toast';
import { useFinance } from '@/lib/finance';
import { cleanSymbol, mergeInstrument, savePrice, updateInstrument, validSymbol } from '@/lib/investActions';
import { SECTORS } from '@/lib/invest';
import { refreshDse, useDse } from '@/lib/dse';
import type { ReactNode } from 'react';

const SIDE: Record<string, string> = {
  buy: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400',
  ipo: 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300',
  right: 'bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300',
  sell: 'bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400',
};
function Chip({ children, tone }: { children: ReactNode; tone?: 'warn' }) {
  return <span className={cx('rounded-full px-2 py-0.5 text-xs font-medium', tone === 'warn' ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300')}>{children}</span>;
}
import { dayLabel, money, parseAmount, today } from '@/lib/format';
import { usePrefs } from '@/state/prefs';
import type { Dividend, Instrument, Trade, TradeSide } from '@/lib/schema';

export function StockDetail({ instrumentId, onClose, onTrade, onEditTrade, onDividend, onEditDividend }: {
  instrumentId: string | null; onClose(): void; onTrade(side: TradeSide, symbol: string): void; onEditTrade(t: Trade): void;
  onDividend(instrumentId: string): void; onEditDividend(d: Dividend): void;
}) {
  const f = useFinance();
  const { hide } = usePrefs();
  const toast = useToast();
  const [editPrice, setEditPrice] = useState(false);
  const [px, setPx] = useState('');
  // editing the share's own details (code, name, sector, exchange)
  const [info, setInfo] = useState<{ symbol: string; name: string; sector: string; exchange: string } | null>(null);
  const [conflict, setConflict] = useState<Instrument | null>(null);
  const [err, setErr] = useState('');
  const [allTrades, setAllTrades] = useState(false);
  const dse = useDse();
  const h = instrumentId ? f.holdings.get(instrumentId) : undefined;
  if (!h) return <Sheet open={false} onClose={onClose} title="">{null}</Sheet>;
  const ins = h.instrument;
  const up = h.unrealized >= 0;
  const close = () => { setEditPrice(false); setInfo(null); setConflict(null); setErr(''); setAllTrades(false); onClose(); };
  // today's change, when DSE's price is the one shown
  const q = dse.quotes[ins.symbol.toUpperCase()];
  const quote = q && q.ycp > 0 && Math.abs(q.price - h.price) < 0.005 ? { pct: ((q.price - q.ycp) / q.ycp) * 100 } : null;

  async function saveInfo() {
    if (!info) return;
    setErr('');
    const r = await updateInstrument(ins.id, info);
    if ('error' in r) return setErr(r.error);
    if ('conflict' in r) return setConflict(r.conflict);
    const renamed = cleanSymbol(info.symbol) !== ins.symbol;
    toast({ message: renamed ? `${ins.symbol} is now ${cleanSymbol(info.symbol)}` : 'Share details saved' });
    setInfo(null);
    if (renamed) void refreshDse(); // the new code may have a DSE price
  }
  async function merge() {
    if (!conflict || !info) return;
    const moved = await mergeInstrument(ins.id, conflict.id, info);
    toast({ message: moved ? `Moved ${moved.trades} trade${moved.trades === 1 ? '' : 's'}${moved.dividends ? ` and ${moved.dividends} dividend${moved.dividends === 1 ? '' : 's'}` : ''} into ${conflict.symbol}` : 'Nothing to move' });
    close();
  }

  async function savePx() {
    const v = parseAmount(px);
    if (!(v > 0)) return;
    await savePrice(ins.id, v, today());
    toast({ message: `${ins.symbol} price set to ${money(v)}` });
    setEditPrice(false);
  }

  return (
    <Sheet open={!!instrumentId} onClose={close} title={ins.symbol}
      footer={<div className="grid grid-cols-3 gap-2">
        <Button variant="secondary" onClick={() => onTrade('buy', ins.symbol)}>Buy</Button>
        <Button variant="secondary" onClick={() => onTrade('sell', ins.symbol)} disabled={!h.qty}>Sell</Button>
        <Button variant="secondary" onClick={() => onDividend(ins.id)}>Dividend</Button>
      </div>}>
      <div className="space-y-5">
        {info ? (
          <form onSubmit={(e) => { e.preventDefault(); void saveInfo(); }} className="space-y-3 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200 dark:bg-slate-800/50 dark:ring-slate-700">
            <div className="flex items-center justify-between"><span className="text-sm font-semibold">Share details</span><IconButton label="Cancel editing" onClick={() => { setInfo(null); setConflict(null); setErr(''); }}><X size={16} /></IconButton></div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Trading code" hint="As DSE lists it"><Input autoFocus value={info.symbol} autoCapitalize="characters" onChange={(e) => { setConflict(null); setInfo({ ...info, symbol: e.target.value.toUpperCase() }); }} /></Field>
              <Field label="Exchange"><Select value={info.exchange} onChange={(e) => setInfo({ ...info, exchange: e.target.value })}><option>DSE</option><option>CSE</option></Select></Field>
            </div>
            <Field label="Company name"><Input value={info.name} onChange={(e) => setInfo({ ...info, name: e.target.value })} placeholder="e.g. Square Pharmaceuticals PLC" /></Field>
            <Field label="Sector"><Select value={info.sector} onChange={(e) => setInfo({ ...info, sector: e.target.value })}><option value="">—</option>{[...new Set([...SECTORS, info.sector].filter(Boolean))].map((s) => <option key={s}>{s}</option>)}</Select></Field>
            {conflict ? (
              <div className="rounded-xl bg-amber-50 p-3 text-sm ring-1 ring-amber-200 dark:bg-amber-500/10 dark:ring-amber-500/30">
                <p><b>{conflict.symbol}</b> is already one of your shares{(() => { const c = f.holdings.get(conflict.id); return c?.qty ? ` (${c.qty} held)` : ''; })()}. Move {ins.symbol}'s {h.trades.length} trade{h.trades.length === 1 ? '' : 's'}{h.dividends.length ? `, ${h.dividends.length} dividend${h.dividends.length === 1 ? '' : 's'}` : ''} and saved prices into it? {ins.symbol} is then removed.</p>
                <div className="mt-2 flex gap-2"><Button type="button" size="sm" onClick={() => void merge()}>Move into {conflict.symbol}</Button><Button type="button" size="sm" variant="secondary" onClick={() => setConflict(null)}>Cancel</Button></div>
              </div>
            ) : <Button type="submit" className="w-full">Save details</Button>}
            {err && <p className="text-sm font-medium text-rose-600">{err}</p>}
          </form>
        ) : (
          <div className="flex items-start gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-[11px] font-bold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">{ins.symbol.slice(0, 4)}</span>
            <div className="min-w-0 flex-1">
              <p className={cx('leading-snug', ins.name ? 'font-semibold' : 'pt-0.5 text-sm text-slate-400')}>{ins.name || 'Add the company name'}</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {ins.sector && <Chip>{ins.sector}</Chip>}
                <Chip>{ins.exchange || 'DSE'}</Chip>
                {!validSymbol(ins.symbol) && <Chip tone="warn">Check the code: DSE won't find it</Chip>}
              </div>
            </div>
            <button className="flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 text-sm font-medium text-brand-600 ring-1 ring-slate-200 transition hover:bg-slate-50 dark:text-brand-400 dark:ring-slate-700 dark:hover:bg-slate-800"
              onClick={() => { setErr(''); setConflict(null); setInfo({ symbol: ins.symbol, name: ins.name, sector: ins.sector, exchange: ins.exchange || 'DSE' }); }}>
              <Pencil size={13} /> Edit details
            </button>
          </div>
        )}

        <div className="rounded-2xl bg-gradient-to-br from-indigo-600 to-blue-700 p-5 text-white shadow-lg shadow-indigo-700/20">
          {h.qty > 0 ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-white/75">Market value</p>
                  <p className="tabular mt-0.5 truncate text-3xl font-semibold">{money(h.marketValue, { hide })}</p>
                </div>
                <span className={cx('tabular shrink-0 rounded-full px-2.5 py-1 text-sm font-semibold', up ? 'bg-emerald-400/25 text-emerald-50' : 'bg-rose-400/30 text-rose-50')}>
                  {up ? '▲' : '▼'} {Math.abs(h.unrealizedPct).toFixed(2)}%
                </span>
              </div>
              <p className="tabular mt-1 text-sm text-white/80">{money(h.unrealized, { hide, sign: true, decimals: false })} {up ? 'profit' : 'loss'} on {money(h.cost, { hide, decimals: false })} invested</p>
            </>
          ) : (
            <>
              <p className="text-sm text-white/75">Sold out · realised</p>
              <p className="tabular mt-0.5 text-3xl font-semibold">{money(h.realized, { hide, sign: true })}</p>
              <p className="mt-1 text-sm text-white/80">{h.trades.length} trade{h.trades.length === 1 ? '' : 's'}{h.dividendNet ? ` · ${money(h.dividendNet, { hide, decimals: false })} in dividends` : ''}</p>
            </>
          )}
          <div className="mt-4 rounded-xl bg-white/10 px-3 py-2.5 text-sm">
            {editPrice ? (
              <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); void savePx(); }}>
                <span className="text-white/75">Price</span>
                <Input autoFocus inputMode="decimal" aria-label="New price" value={px} onChange={(e) => setPx(e.target.value)} className="h-9 flex-1 text-slate-900" />
                <Button size="sm" type="submit" aria-label="Save price" className="bg-white text-indigo-700 hover:bg-white/90"><Check size={14} /></Button>
                <button type="button" aria-label="Cancel" onClick={() => setEditPrice(false)} className="rounded-lg p-1.5 text-white/75 hover:bg-white/10"><X size={16} /></button>
              </form>
            ) : (
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-white/75">Price</span>
                    <span className="tabular text-base font-semibold">{money(h.price)}</span>
                    {quote && <span className={cx('tabular text-xs font-medium', quote.pct >= 0 ? 'text-emerald-200' : 'text-rose-200')}>{quote.pct >= 0 ? '+' : '−'}{Math.abs(quote.pct).toFixed(2)}% today</span>}
                  </div>
                  <div className="truncate text-xs text-white/65">{h.hasPrice ? `as of ${dayLabel(h.priceDate)}` : 'No price yet: using your average cost'}</div>
                </div>
                <button className="flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-sm font-medium text-white hover:bg-white/10" onClick={() => { setPx(h.hasPrice ? String(h.price) : ''); setEditPrice(true); }}><Pencil size={13} /> Update</button>
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {([
            ['Shares', String(h.qty), ''],
            ['Avg cost', money(h.avgCost), ''],
            ['Invested', money(h.cost, { hide, decimals: false }), ''],
            ['Realised P/L', money(h.realized, { hide, sign: true, decimals: false }), h.realized > 0 ? 'good' : h.realized < 0 ? 'bad' : ''],
            ['Dividends', money(h.dividendNet, { hide, decimals: false }), h.dividendNet > 0 ? 'good' : ''],
            ['Bonus shares', String(h.bonusShares), ''],
          ] as const).map(([k, v, tone]) => (
            <div key={k} className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/50">
              <div className="text-[10.5px] font-medium uppercase tracking-wide text-slate-500">{k}</div>
              <div className={cx('tabular mt-0.5 truncate font-semibold', tone === 'good' && 'text-emerald-600 dark:text-emerald-400', tone === 'bad' && 'text-rose-600 dark:text-rose-400')}>{v}</div>
            </div>
          ))}
        </div>

        <section>
          <h3 className="mb-1.5 flex items-center justify-between text-xs font-medium uppercase tracking-wide text-slate-500">
            <span>Trades <span className="ml-1 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-800">{h.trades.length}</span></span>
            <span className="normal-case tracking-normal text-slate-400">tap one to edit</span>
          </h3>
          <div className="overflow-hidden rounded-2xl ring-1 ring-slate-200/70 dark:ring-slate-800">
            {(allTrades ? h.trades : h.trades.slice(0, 5)).map((t) => {
              const cost = t.qty * t.price + (t.side === 'sell' ? -1 : 1) * (t.commission + t.otherFees);
              return (
                <button key={t.id} onClick={() => onEditTrade(t)} className="flex w-full items-center gap-3 border-b border-slate-100 px-3 py-2.5 text-left transition last:border-b-0 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60">
                  <span className={cx('w-12 shrink-0 rounded-md py-0.5 text-center text-[10.5px] font-bold uppercase', SIDE[t.side])}>{t.side}</span>
                  <span className="min-w-0 flex-1">
                    <span className="tabular block truncate text-sm font-medium">{t.qty} × {money(t.price)}</span>
                    <span className="block text-xs text-slate-500">{dayLabel(t.date)}</span>
                  </span>
                  <span className={cx('tabular shrink-0 text-sm font-semibold', t.side === 'sell' && 'text-emerald-600 dark:text-emerald-400')}>{t.side === 'sell' ? '+' : ''}{money(Math.abs(cost), { hide, decimals: false })}</span>
                </button>
              );
            })}
          </div>
          {h.trades.length > 5 && (
            <button onClick={() => setAllTrades((v) => !v)} className="mt-2 w-full rounded-xl py-1.5 text-sm font-medium text-brand-600 hover:bg-slate-50 dark:text-brand-400 dark:hover:bg-slate-800">
              {allTrades ? 'Show fewer' : `Show all ${h.trades.length} trades`}
            </button>
          )}
        </section>
        {h.dividends.length > 0 && (
          <section>
            <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-500">Dividends <span className="ml-1 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] dark:bg-slate-800">{h.dividends.length}</span></h3>
            <div className="overflow-hidden rounded-2xl ring-1 ring-slate-200/70 dark:ring-slate-800">
              {h.dividends.map((d) => (
                <button key={d.id} onClick={() => onEditDividend(d)} className="flex w-full items-center gap-3 border-b border-slate-100 px-3 py-2.5 text-left transition last:border-b-0 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60">
                  <span className={cx('w-12 shrink-0 rounded-md py-0.5 text-center text-[10.5px] font-bold uppercase', d.type === 'cash' ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300' : 'bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300')}>{d.type === 'cash' ? 'cash' : 'bonus'}</span>
                  <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{d.ratePercent}%</span><span className="block text-xs text-slate-500">{dayLabel(d.payDate || d.recordDate)}</span></span>
                  <span className="tabular shrink-0 text-sm font-semibold text-emerald-600 dark:text-emerald-400">{d.type === 'cash' ? money(d.net, { hide }) : `+${d.bonusShares} shares`}</span>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </Sheet>
  );
}
