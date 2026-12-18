import { forwardRef, useRef, type InputHTMLAttributes } from 'react';
import { Plus } from 'lucide-react';
import { Input, cx } from './ui';
import { evalAmount, isSum, money } from '@/lib/format';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> & { value: string; onChange(v: string): void };

/**
 * Money field that adds up as you type: "120 45 300" → = ৳ 465 (space or + adds, - subtracts).
 * The + button types a plus for phone keypads that have no space key. The total is what gets saved.
 */
export const AmountInput = forwardRef<HTMLInputElement, Props>(function AmountInput({ value, onChange, className, ...p }, ref) {
  const inner = useRef<HTMLInputElement | null>(null);
  const sum = isSum(value);
  const r = sum ? evalAmount(value) : null;
  return (
    <div>
      <div className="relative">
        <Input
          {...p}
          ref={(el) => { inner.current = el; if (typeof ref === 'function') ref(el); else if (ref) ref.current = el; }}
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/[^\d.,+\-−\s৳০-৯]/g, ''))}
          className={cx('pr-11', className)}
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label="Add another amount"
          title="Add another amount"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => { onChange(value.trim() ? `${value.trim()} + ` : value); inner.current?.focus(); }}
          className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-brand-600 dark:hover:bg-slate-800"
        >
          <Plus size={16} />
        </button>
      </div>
      {sum && (
        <p className="tabular mt-1 text-sm font-semibold text-brand-700 dark:text-brand-400">
          {r?.ok ? `= ${money(r.value)}` : 'Check the numbers'} <span className="font-normal text-slate-400">· {r?.terms} amounts</span>
        </p>
      )}
    </div>
  );
});
