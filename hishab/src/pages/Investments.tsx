import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Plus, RefreshCw, TrendingUp, TrendingDown, CalendarClock, Pencil } from 'lucide-react';
import { useFinance } from '@/lib/finance';
import { FIXED_KINDS, kindInfo, schedule, valueAt } from '@/lib/fixed';
import { savePrice } from '@/lib/investActions';
import { dayLabel, money, moneyCompact, parseAmount, timeAgo, today } from '@/lib/format';
import { refreshDse, useDse, type DseState } from '@/lib/dse';
import { addDays } from '@/lib/dates';
import { usePrefs } from '@/state/prefs';
import { Button, Card, EmptyState, IconBadge, Input, PageHeader, Segmented, Sheet, Skeleton, cx } from '@/components/ui';
import { useToast } from '@/components/toast';
import { BarChart, HBars, SERIES } from '@/components/charts';
import { TradeForm } from '@/components/TradeForm';
import { DividendForm } from '@/components/DividendForm';
import { StockDetail } from '@/components/StockDetail';
import { FixedForm } from '@/components/FixedForm';
import { FixedDetail } from '@/components/FixedDetail';
import type { Dividend, FixedIncome, Trade, TradeSide } from '@/lib/schema';

type Tab = 'overview' | 'stocks' | 'savings' | 'dividends';

export default function Investments() {
  const f = useFinance();
  const { hide } = usePrefs();
  const [tab, setTab] = useState<Tab>('overview');
  const [trade, setTrade] = useState<{ open: boolean; editing: Trade | null; side?: TradeSide; symbol?: string }>({ open: false, editing: null });
  const [div, setDiv] = useState<{ open: boolean; editing: Dividend | null; instrumentId?: string }>({ open: false, editing: null });
  const [stock, setStock] = useState<string | null>(null);
  const [fixedForm, setFixedForm] = useState<{ open: boolean; editing: FixedIncome | null }>({ open: false, editing: null });
  const [fixedId, setFixedId] = useState<string | null>(null);
  const [prices, setPrices] = useState(false);
  const t0 = today();
  const dse = useDse();
  const heldKey = f.held.map((h) => h.instrument.symbol).join(',');
  useEffect(() => { if (heldKey) void refreshDse(); }, [heldKey]);
  const todayChange = useMemo(() => {
    let d = 0, base = 0;
    for (const h of f.held) {
      const q = dse.quotes[h.instrument.symbol.toUpperCase()];
      if (!q || !(q.ycp > 0) || Math.abs(q.price - h.price) > 0.005) continue;
      d += h.qty * (q.price - q.ycp); base += h.qty * q.ycp;
    }
    return base ? { amount: d, pct: (d / base) * 100 } : null;
  }, [f.held, dse.quotes]);

  const pnl = f.stocksValue - f.stocksCost;
  const realized = useMemo(() => [...f.holdings.values()].reduce((s, h) => s + h.realized, 0), [f.holdings]);
  const divNet = useMemo(() => f.dividends.filter((d) => d.type === 'cash').reduce((s, d) => s + d.net, 0), [f.dividends]);
  const activeFixed = f.fixed.filter((x) => x.status === 'active');

  const upcoming = useMemo(() => {
    const until = addDays(t0, 90);
    const items: { date: string; label: string; amount: number; fixedId: string; kind: 'profit' | 'maturity' }[] = [];
    for (const fi of activeFixed) {
      for (const p of schedule(fi, f.payouts)) if (!p.received && p.dueDate <= until) items.push({ date: p.dueDate, label: fi.name, amount: p.net, fixedId: fi.id, kind: 'profit' });
      if (fi.maturityDate <= until) items.push({ date: fi.maturityDate, label: `${fi.name} matures`, amount: 0, fixedId: fi.id, kind: 'maturity' });
    }
    return items.sort((a, b) => a.date.localeCompare(b.date));
  }, [activeFixed, f.payouts, t0]);

  const allocation = useMemo(() => {
    const byGroup = new Map<string, number>();
    if (f.stocksValue > 0) byGroup.set('Shares', f.stocksValue);
    for (const fi of activeFixed) {
      const g = kindInfo(fi.kind).group;
      const label = g === 'Bank' ? 'FDR & DPS' : g;
      byGroup.set(label, (byGroup.get(label) ?? 0) + valueAt(fi, t0));
    }
    const order = ['Shares', 'Sanchayapatra', 'Bonds', 'FDR & DPS', 'Other'];
    return order.filter((k) => byGroup.get(k)).map((k) => ({ label: k, value: byGroup.get(k)!, color: SERIES[order.indexOf(k)] }));
  }, [f.stocksValue, activeFixed, t0]);

  const sectors = useMemo(() => {
    const m = new Map<string, number>();
    for (const h of f.held) m.set(h.instrument.sector || 'Other', (m.get(h.instrument.sector || 'Other') ?? 0) + h.marketValue);
    const list = [...m.entries()].sort((a, b) => b[1] - a[1]);
    const top = list.slice(0, 7).map(([label, value], i) => ({ label, value, color: SERIES[i] }));
    const rest = list.slice(7).reduce((s, [, v]) => s + v, 0);
    return rest ? [...top, { label: 'Other sectors', value: rest, color: 'var(--viz-axis)' }] : top;
  }, [f.held]);

  const divYears = useMemo(() => {
    const m = new Map<string, { net: number; tax: number }>();
    for (const d of f.dividends) if (d.type === 'cash') {
      const y = (d.payDate || d.recordDate).slice(0, 4);
      const cur = m.get(y) ?? { net: 0, tax: 0 };
      cur.net += d.net; cur.tax += d.tax; m.set(y, cur);
    }
    const ys = [...m.keys()].sort();
    return { labels: ys, net: ys.map((y) => m.get(y)!.net), tax: ys.map((y) => m.get(y)!.tax) };
  }, [f.dividends]);

  const sold = [...f.holdings.values()].filter((h) => h.qty === 0 && h.trades.length > 0);

  const addButton = tab === 'savings'
    ? <Button onClick={() => setFixedForm({ open: true, editing: null })}><Plus size={16} /> Add</Button>
    : tab === 'dividends'
      ? <Button onClick={() => setDiv({ open: true, editing: null })} disabled={!f.instruments.length}><Plus size={16} /> Dividend</Button>
      : <Button onClick={() => setTrade({ open: true, editing: null })}><Plus size={16} /> Trade</Button>;

  return (
    <div>
      <PageHeader title="Investments" subtitle="Shares, Sanchayapatra, bonds, FDR & DPS" action={addButton} />
      <div className="mb-5 sm:w-[30rem]">
        <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'overview', label: 'Overview' }, { value: 'stocks', label: 'Shares' }, { value: 'savings', label: 'Savings' }, { value: 'dividends', label: 'Dividends' }]} />
      </div>

      {!f.ready ? <Skeleton className="h-64" /> : tab === 'overview' ? (
        <div className="space-y-5">
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 to-violet-700 p-6 text-white shadow-xl shadow-indigo-700/20">
            <p className="text-sm text-white/80">Total investments</p>
            <p className="tabular mt-1 text-4xl font-semibold tracking-tight">{money(f.investments, { hide, decimals: false })}</p>
            <div className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <div><p className="text-white/70">Shares</p><p className="tabular font-semibold">{moneyCompact(f.stocksValue, hide)}</p></div>
              <div><p className="text-white/70">Unrealised P/L</p><p className="tabular font-semibold">{money(pnl, { hide, sign: true, decimals: false })}</p></div>
              <div><p className="text-white/70">Savings & bonds</p><p className="tabular font-semibold">{moneyCompact(f.fixedValue, hide)}</p></div>
              <div><p className="text-white/70">Dividends (all time)</p><p className="tabular font-semibold">{moneyCompact(divNet, hide)}</p></div>
            </div>
          </div>

          {f.investments === 0 && !f.fixed.length && !f.trades.length ? (
            <Card><EmptyState icon="TrendingUp" title="Start your portfolio" text="Record a share purchase, or add a Sanchayapatra, Sukuk, bond, FDR or DPS. Old ones can be added with “Not tracked in an account”."
              action={<div className="flex gap-2"><Button onClick={() => setTrade({ open: true, editing: null })}>Add shares</Button><Button variant="secondary" onClick={() => setFixedForm({ open: true, editing: null })}>Add savings</Button></div>} /></Card>
          ) : (
            <div className="grid gap-5 lg:grid-cols-2">
              <Card><h2 className="mb-4 font-semibold">Where your money is invested</h2><HBars items={allocation} hide={hide} /></Card>
              <Card>
                <h2 className="mb-3 flex items-center gap-2 font-semibold"><CalendarClock size={18} className="text-slate-400" /> Next 90 days</h2>
                {upcoming.length === 0 ? <p className="py-6 text-center text-sm text-slate-400">No profit payouts or maturities coming up</p> : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {upcoming.slice(0, 8).map((u, i) => (
                      <button key={i} onClick={() => setFixedId(u.fixedId)} className="flex w-full items-center gap-3 py-2.5 text-left">
                        <span className={cx('w-16 text-xs font-medium', u.date < t0 ? 'text-amber-600' : 'text-slate-500')}>{dayLabel(u.date)}</span>
                        <span className="flex-1 truncate text-sm">{u.label}</span>
                        {u.kind === 'profit' ? <span className="tabular text-sm font-medium text-emerald-600 dark:text-emerald-400">{money(u.amount, { hide, decimals: false })}</span> : <span className="text-xs text-slate-500">Maturity</span>}
                      </button>
                    ))}
                  </div>
                )}
              </Card>
              {sectors.length > 0 && <Card><h2 className="mb-4 font-semibold">Shares by sector</h2><HBars items={sectors} hide={hide} /></Card>}
              {divYears.labels.length > 0 && (
                <Card><h2 className="mb-3 font-semibold">Dividends per year</h2>
                  <BarChart labels={divYears.labels} hide={hide} series={[{ name: 'Received (after tax)', color: SERIES[2], values: divYears.net }, { name: 'Tax deducted', color: SERIES[1], values: divYears.tax }]} />
                </Card>
              )}
            </div>
          )}
        </div>
      ) : tab === 'stocks' ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Market value" value={money(f.stocksValue, { hide, decimals: false })} />
            <Stat label="Invested (cost)" value={money(f.stocksCost, { hide, decimals: false })} />
            <Stat label="Unrealised" value={money(pnl, { hide, sign: true, decimals: false })} tone={pnl >= 0 ? 'good' : 'bad'} />
            <Stat label="Realised" value={money(realized, { hide, sign: true, decimals: false })} tone={realized >= 0 ? 'good' : 'bad'} />
          </div>
          {f.held.length === 0 ? (
            <Card><EmptyState icon="LineChart" title="No shares yet" text="Record a buy or an IPO allotment. Hishab works out your average cost, profit and loss." action={<Button onClick={() => setTrade({ open: true, editing: null })}><Plus size={16} /> Record a buy</Button>} /></Card>
          ) : (
            <Card className="p-2">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-2 py-1">
                <div className="min-w-0 text-xs">
                  <DseLine dse={dse} />
                  {todayChange && (
                    <span className={cx('tabular ml-1 font-medium', todayChange.amount >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>
                      · today {money(todayChange.amount, { hide, sign: true, decimals: false })} ({todayChange.pct >= 0 ? '+' : '−'}{Math.abs(todayChange.pct).toFixed(2)}%)
                    </span>
                  )}
                </div>
                <div className="flex gap-1">
                  {dse.status !== 'off' && <Button size="sm" variant="ghost" aria-label="Refresh DSE prices" disabled={dse.status === 'loading'} onClick={() => void refreshDse({ force: true })}><RefreshCw size={14} className={dse.status === 'loading' ? 'animate-spin' : ''} /> DSE</Button>}
                  <Button size="sm" variant="ghost" onClick={() => setPrices(true)}><Pencil size={14} /> Type prices</Button>
                </div>
              </div>
              {f.held.map((h, i) => {
                const up = h.unrealized >= 0;
                return (
                  <motion.button key={h.instrument.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.02 }}
                    onClick={() => setStock(h.instrument.id)} className="flex w-full items-center gap-3 rounded-xl px-2 py-3 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/60">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-[11px] font-bold text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300">{h.instrument.symbol.slice(0, 4)}</span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{h.instrument.symbol}{h.instrument.name && <span className="font-normal text-slate-400"> · {h.instrument.name}</span>}</div>
                      <div className="tabular truncate text-xs text-slate-500">{h.qty} @ {money(h.avgCost)}</div>
                      <div className="tabular truncate text-xs text-slate-500">
                        now {money(h.price)}{!h.hasPrice && ' (cost)'}
                        {(() => {
                          const q = dse.quotes[h.instrument.symbol.toUpperCase()];
                          if (!q || !(q.ycp > 0) || Math.abs(q.price - h.price) > 0.005) return null;
                          const pct = ((q.price - q.ycp) / q.ycp) * 100;
                          return <span className={pct > 0.004 ? 'text-emerald-600 dark:text-emerald-400' : pct < -0.004 ? 'text-rose-600 dark:text-rose-400' : ''}> · {pct >= 0 ? '+' : '−'}{Math.abs(pct).toFixed(1)}% today</span>;
                        })()}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="tabular font-semibold">{money(h.marketValue, { hide, decimals: false })}</div>
                      <div className={cx('tabular flex items-center justify-end gap-1 text-xs font-medium', up ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>
                        {up ? <TrendingUp size={12} /> : <TrendingDown size={12} />}{Math.abs(h.unrealizedPct).toFixed(1)}%
                      </div>
                    </div>
                  </motion.button>
                );
              })}
            </Card>
          )}
          {sold.length > 0 && (
            <Card className="p-2">
              <h3 className="px-2 py-1 text-xs font-medium uppercase tracking-wide text-slate-500">Sold out</h3>
              {sold.map((h) => (
                <button key={h.instrument.id} onClick={() => setStock(h.instrument.id)} className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60">
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{h.instrument.symbol}{h.instrument.name && <span className="font-normal text-slate-400"> · {h.instrument.name}</span>}</span>
                  <span className={cx('tabular text-sm font-medium', h.realized >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>{money(h.realized, { hide, sign: true, decimals: false })}</span>
                </button>
              ))}
            </Card>
          )}
        </div>
      ) : tab === 'savings' ? (
        <div className="space-y-5">
          {f.fixed.length === 0 ? (
            <Card><EmptyState icon="PiggyBank" title="No savings instruments yet" text="Add Sanchayapatra, Sukuk, Treasury bonds, Wage Earner bonds, FDR or DPS. Hishab builds the profit schedule and reminds you of maturity." action={<Button onClick={() => setFixedForm({ open: true, editing: null })}><Plus size={16} /> Add one</Button>} /></Card>
          ) : (
            [...new Set(FIXED_KINDS.map((k) => k.group)), 'Closed'].map((g) => {
              const items = g === 'Closed' ? f.fixed.filter((x) => x.status === 'closed') : activeFixed.filter((x) => kindInfo(x.kind).group === g);
              if (!items.length) return null;
              return (
                <section key={g}>
                  <h2 className="mb-2 px-1 text-sm font-semibold text-slate-500 dark:text-slate-400">{g === 'Bank' ? 'FDR & DPS' : g}</h2>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {items.map((fi) => {
                      const next = schedule(fi, f.payouts).find((p) => !p.received);
                      const v = fi.kind === 'dps' ? undefined : fi.principal;
                      return (
                        <button key={fi.id} onClick={() => setFixedId(fi.id)} className={cx('flex items-center gap-3 rounded-2xl bg-white p-4 text-left ring-1 ring-slate-200/70 transition hover:shadow-md dark:bg-slate-900 dark:ring-slate-800', fi.status === 'closed' && 'opacity-60')}>
                          <IconBadge icon={kindInfo(fi.kind).icon} color="#0d9488" size={42} />
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-medium">{fi.name}</div>
                            <div className="truncate text-xs text-slate-500">
                              {fi.status === 'closed' ? `Closed ${dayLabel(fi.closedDate)}` : `${fi.ratePercent}% · matures ${dayLabel(fi.maturityDate)}`}
                              {fi.status === 'active' && next && ` · next ${dayLabel(next.dueDate)}`}
                            </div>
                          </div>
                          <div className="tabular text-right font-semibold">{v !== undefined ? money(v, { hide, decimals: false }) : money(fi.installment, { hide, decimals: false })}{v === undefined && <div className="text-[11px] font-normal text-slate-500">/ month</div>}</div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })
          )}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Stat label="Received (after tax)" value={money(divNet, { hide, decimals: false })} tone="good" />
            <Stat label="Tax deducted" value={money(f.dividends.reduce((s, d) => s + (d.tax || 0), 0), { hide, decimals: false })} />
            <Stat label="Bonus shares" value={String(f.dividends.reduce((s, d) => s + (d.bonusShares || 0), 0))} />
          </div>
          {f.dividends.length === 0 ? (
            <Card><EmptyState icon="TrendingUp" title="No dividends yet" text="Record cash and stock dividends. Hishab works out your shares on the record date, the tax and what you received." /></Card>
          ) : (
            <Card className="p-2">
              {f.dividends.slice().sort((a, b) => (b.payDate || b.recordDate).localeCompare(a.payDate || a.recordDate)).map((d) => (
                <button key={d.id} onClick={() => setDiv({ open: true, editing: d })} className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60">
                  <span className="w-20 truncate text-sm font-semibold">{f.instrumentById.get(d.instrumentId)?.symbol}</span>
                  <span className="flex-1 text-sm text-slate-500">{d.ratePercent}% {d.type} · {dayLabel(d.payDate || d.recordDate)}</span>
                  <span className="tabular text-sm font-medium text-emerald-600 dark:text-emerald-400">{d.type === 'cash' ? money(d.net, { hide }) : `+${d.bonusShares}`}</span>
                </button>
              ))}
            </Card>
          )}
        </div>
      )}

      <TradeForm open={trade.open} editing={trade.editing} preset={{ side: trade.side, symbol: trade.symbol }} onClose={() => setTrade((x) => ({ ...x, open: false }))} />
      <DividendForm open={div.open} editing={div.editing} instrumentId={div.instrumentId} onClose={() => setDiv((x) => ({ ...x, open: false }))} />
      <StockDetail instrumentId={stock} onClose={() => setStock(null)}
        onTrade={(side, symbol) => { setStock(null); setTrade({ open: true, editing: null, side, symbol }); }}
        onEditTrade={(t) => { setStock(null); setTrade({ open: true, editing: t }); }}
        onDividend={(id) => { setStock(null); setDiv({ open: true, editing: null, instrumentId: id }); }}
        onEditDividend={(d) => { setStock(null); setDiv({ open: true, editing: d }); }} />
      <FixedForm open={fixedForm.open} editing={fixedForm.editing} onClose={() => setFixedForm((x) => ({ ...x, open: false }))} />
      <FixedDetail id={fixedId} onClose={() => setFixedId(null)} onEdit={(fi) => { setFixedId(null); setFixedForm({ open: true, editing: fi }); }} />
      <PriceSheet open={prices} onClose={() => setPrices(false)} />
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'good' | 'bad' }) {
  return (
    <Card><p className="text-xs text-slate-500">{label}</p>
      <p className={cx('tabular mt-1 text-lg font-semibold', tone === 'good' && 'text-emerald-600 dark:text-emerald-400', tone === 'bad' && 'text-rose-600 dark:text-rose-400')}>{value}</p>
    </Card>
  );
}

/** Where the prices come from, and how fresh they are. */
function DseLine({ dse }: { dse: DseState }) {
  const when = dse.tradeTime.replace(/, \d{4} at/, ',');
  switch (dse.status) {
    case 'off': return <span className="text-slate-500">Prices you typed</span>;
    case 'old-helper': return <span className="font-medium text-amber-600 dark:text-amber-400" title="Paste the new apps-script/TokenBroker.gs and deploy a new version (README, Part D)">Update the Hishab helper to get DSE prices</span>;
    case 'not-set-up': return <span className="font-medium text-amber-600 dark:text-amber-400" title="In the helper script, run setupDse once (README, Part D, D8)">DSE prices: run setupDse in the helper once</span>;
    case 'loading': return <span className="text-slate-500">Getting DSE prices…</span>;
    case 'error': return <span className="text-amber-600 dark:text-amber-400" title={dse.error}>DSE unavailable{dse.at ? ` · prices from ${timeAgo(dse.at)}` : ''}</span>;
    case 'ok': return <span className="text-slate-500">{dse.isOpen ? `DSE live · ${timeAgo(dse.asOf || dse.at)}` : `DSE${when ? ` · ${when}` : ''}`}</span>;
    default: return <span className="text-slate-500">DSE prices</span>;
  }
}

function PriceSheet({ open, onClose }: { open: boolean; onClose(): void }) {
  const f = useFinance();
  const toast = useToast();
  const [vals, setVals] = useState<Record<string, string>>({});
  async function save() {
    let n = 0;
    for (const h of f.held) {
      const v = parseAmount(vals[h.instrument.id] ?? '');
      if (v > 0 && v !== h.price) { await savePrice(h.instrument.id, v, today()); n++; }
    }
    toast({ message: n ? `${n} price${n > 1 ? 's' : ''} updated` : 'No changes' });
    setVals({}); onClose();
  }
  return (
    <Sheet open={open} onClose={onClose} title="Today's prices" footer={<Button size="lg" className="w-full" onClick={save}>Save prices</Button>}>
      <p className="mb-4 text-sm text-slate-500">Hishab gets prices from DSE by itself. Type one only to correct it (or for a share DSE doesn't list): your price counts for today. Leave blank to keep the current one.</p>
      <div className="space-y-2">
        {f.held.map((h) => (
          <div key={h.instrument.id} className="flex items-center gap-3">
            <span className="w-28 truncate font-medium">{h.instrument.symbol}</span>
            <span className="tabular w-24 text-right text-xs text-slate-500">{h.hasPrice ? money(h.price) : 'not set'}</span>
            <Input inputMode="decimal" className="h-10 flex-1" placeholder="New price" value={vals[h.instrument.id] ?? ''} onChange={(e) => setVals({ ...vals, [h.instrument.id]: e.target.value })} />
          </div>
        ))}
      </div>
    </Sheet>
  );
}
