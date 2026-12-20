import { AlertTriangle } from 'lucide-react';
import { money } from '@/lib/format';
import { useTone, type CardUse } from '@/lib/cards';
import { cx } from './ui';

const BAR = { emerald: 'bg-emerald-500', amber: 'bg-amber-500', rose: 'bg-rose-500' } as const;

/** Used / available bar for a credit card with a limit. */
export function LimitBar({ use, hide, className }: { use: CardUse; hide?: boolean; className?: string }) {
  const tone = useTone(use.pct);
  return (
    <div className={className}>
      <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" role="meter" aria-label="Card limit used" aria-valuemin={0} aria-valuemax={use.limit} aria-valuenow={use.used}>
        <div className={cx('h-full rounded-full transition-all', BAR[tone])} style={{ width: `${Math.max(use.used > 0 ? 2 : 0, use.pct * 100)}%` }} />
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-slate-500">
        <span className="tabular">{money(use.used, { hide, decimals: false })} used</span>
        {use.available >= 0
          ? <span className="tabular">{money(use.available, { hide, decimals: false })} available of {money(use.limit, { hide, decimals: false })}</span>
          : <span className="tabular font-medium text-rose-600 dark:text-rose-400">{money(-use.available, { hide, decimals: false })} over the {money(use.limit, { hide, decimals: false })} limit</span>}
      </div>
    </div>
  );
}

/** One line under a card picker: what's left on the card, and a warning when `spend` goes over it. */
export function LimitHint({ use, spend = 0 }: { use: CardUse | null; spend?: number }) {
  if (!use) return null;
  const left = use.available - Math.max(0, spend);
  const over = left < 0;
  return (
    <span className={cx('mt-1 flex items-center gap-1 text-xs', over ? 'font-medium text-rose-600 dark:text-rose-400' : 'text-slate-400')}>
      {over && <AlertTriangle size={12} />}
      {!over
        ? `${money(use.available, { decimals: false })} available on this card · limit ${money(use.limit, { decimals: false })}`
        : spend > 0
          ? `Goes ${money(-left, { decimals: false })} over this card's limit (${money(Math.max(0, use.available), { decimals: false })} available)`
          : `Already ${money(-left, { decimals: false })} over this card's limit`}
    </span>
  );
}
