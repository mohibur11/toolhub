import { useState } from 'react';
import { Check, Pencil } from 'lucide-react';
import { Button, Input, Sheet, cx } from './ui';
import { useToast } from './toast';
import { useFinance } from '@/lib/finance';
import { savePrice } from '@/lib/investActions';
import { dayLabel, money, parseAmount, today } from '@/lib/format';
import { usePrefs } from '@/state/prefs';
import type { Dividend, Trade, TradeSide } from '@/lib/schema';

export function StockDetail({ instrumentId, onClose, onTrade, onEditTrade, onDividend, onEditDividend }: {
  instrumentId: string | null; onClose(): void; onTrade(side: TradeSide, symbol: string): void; onEditTrade(t: Trade): void;
  onDividend(instrumentId: string): void; onEditDividend(d: Dividend): void;
}) {
  const f = useFinance();
  const { hide } = usePrefs();
  const toast = useToast();
  const [editPrice, setEditPrice] = useState(false);
  const [px, setPx] = useState('');
  const h = instrumentId ? f.holdings.get(instrumentId) : undefined;
  if (!h) return <Sheet open={false} onClose={onClose} title="">{null}</Sheet>;
  const ins = h.instrument;
  const up = h.unrealized >= 0;

  async function savePx() {
    const v = parseAmount(px);
    if (!(v > 0)) return;
    await savePrice(ins.id, v, today());
    toast({ message: `${ins.symbol} price set to ${money(v)}` });
    setEditPrice(false);
  }

  return (
    <Sheet open={!!instrumentId} onClose={() => { setEditPrice(false); onClose(); }} title={ins.symbol}
      footer={<div className="grid grid-cols-3 gap-2">
        <Button variant="secondary" onClick={() => onTrade('buy', ins.symbol)}>Buy</Button>
        <Button variant="secondary" onClick={() => onTrade('sell', ins.symbol)} disabled={!h.qty}>Sell</Button>
        <Button variant="secondary" onClick={() => onDividend(ins.id)}>Dividend</Button>
      </div>}>
      <div className="space-y-5">
        <p className="-mt-2 text-sm text-slate-500">{[ins.name, ins.sector, ins.exchange].filter(Boolean).join(' · ')}</p>

        <div className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/50">
          <div className="flex items-end justify-between">
            <div>
              <p className="text-xs text-slate-500">Market value</p>
              <p className="tabular text-3xl font-semibold">{money(h.marketValue, { hide })}</p>
            </div>
            <div className={cx('tabular text-right text-sm font-semibold', up ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>
              {money(h.unrealized, { hide, sign: true })}<div className="text-xs">{up ? '▲' : '▼'} {Math.abs(h.unrealizedPct).toFixed(2)}%</div>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2 border-t border-slate-200 pt-3 text-sm dark:border-slate-700">
            <span className="text-slate-500">Price</span>
            {editPrice ? (
              <form className="flex flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); void savePx(); }}>
                <Input autoFocus inputMode="decimal" value={px} onChange={(e) => setPx(e.target.value)} className="h-9" />
                <Button size="sm" type="submit"><Check size={14} /></Button>
              </form>
            ) : (
              <>
                <span className="tabular font-semibold">{money(h.price)}</span>
                <span className="text-xs text-slate-400">{h.hasPrice ? `on ${dayLabel(h.priceDate)}` : 'not set — using your cost'}</span>
                <button className="ml-auto flex items-center gap-1 text-sm font-medium text-brand-600 dark:text-brand-400" onClick={() => { setPx(h.hasPrice ? String(h.price) : ''); setEditPrice(true); }}><Pencil size={13} /> Update</button>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 text-sm">
          {[['Shares', String(h.qty)], ['Avg cost', money(h.avgCost)], ['Invested', money(h.cost, { hide, decimals: false })],
            ['Realised P/L', money(h.realized, { hide, sign: true, decimals: false })], ['Dividends', money(h.dividendNet, { hide, decimals: false })], ['Bonus shares', String(h.bonusShares)]]
            .map(([k, v]) => <div key={k} className="rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/50"><div className="text-[11px] uppercase tracking-wide text-slate-500">{k}</div><div className="tabular truncate font-medium">{v}</div></div>)}
        </div>

        <section>
          <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">Trades</h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {h.trades.map((t) => (
              <button key={t.id} onClick={() => onEditTrade(t)} className="flex w-full items-center gap-3 py-2.5 text-left">
                <span className={cx('w-12 rounded-md px-1.5 py-0.5 text-center text-[11px] font-semibold uppercase', t.side === 'sell' ? 'bg-rose-50 text-rose-600 dark:bg-rose-500/10' : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400')}>{t.side}</span>
                <span className="flex-1 text-sm">{t.qty} × {money(t.price)}<span className="block text-xs text-slate-500">{dayLabel(t.date)}</span></span>
                <span className="tabular text-sm font-medium">{money(Math.abs(t.qty * t.price + (t.side === 'sell' ? -1 : 1) * (t.commission + t.otherFees)), { hide, decimals: false })}</span>
              </button>
            ))}
          </div>
        </section>
        {h.dividends.length > 0 && (
          <section>
            <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">Dividends</h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {h.dividends.map((d) => (
                <button key={d.id} onClick={() => onEditDividend(d)} className="flex w-full items-center gap-3 py-2.5 text-left">
                  <span className="flex-1 text-sm">{d.ratePercent}% {d.type === 'cash' ? 'cash' : 'stock'}<span className="block text-xs text-slate-500">{dayLabel(d.payDate || d.recordDate)}</span></span>
                  <span className="tabular text-sm font-medium text-emerald-600 dark:text-emerald-400">{d.type === 'cash' ? money(d.net, { hide }) : `+${d.bonusShares} shares`}</span>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </Sheet>
  );
}
