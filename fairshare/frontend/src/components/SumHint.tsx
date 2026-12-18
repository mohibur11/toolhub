import { amountParts, formatMoney, toMinor } from '@shared/money';

/** "= ৳465.00 · 3 amounts" under a money field when the user typed a sum ("120 45 300"). */
export function SumHint({ value, currency, className = '' }: { value: string; currency: string; className?: string }) {
  const parts = amountParts(value);
  if (!parts || parts.length < 2) return null;
  const minor = toMinor(value, currency);
  return (
    <p className={`mt-1 text-sm font-semibold tabular-nums text-brand-700 dark:text-brand-300 ${className}`}>
      {Number.isNaN(minor) ? 'Check the numbers' : `= ${formatMoney(minor, currency)}`}{' '}
      <span className="font-normal text-slate-400">· {parts.length} amounts</span>
    </p>
  );
}

/** Types " + " for phone keypads that have no space key, so a sum can be entered. */
export function PlusButton({ value, onChange, inputId }: { value: string; onChange: (v: string) => void; inputId?: string }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label="Add another amount"
      title="Add another amount"
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        if (value.trim()) onChange(`${value.trim()} + `);
        if (inputId) document.getElementById(inputId)?.focus();
      }}
      className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-xl font-semibold leading-none text-slate-400 hover:bg-slate-100 hover:text-brand-600 dark:hover:bg-slate-800"
    >
      +
    </button>
  );
}
