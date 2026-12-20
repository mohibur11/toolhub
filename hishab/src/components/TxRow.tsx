import { motion } from 'framer-motion';
import { IconBadge } from './ui';
import { money, dayLabel } from '@/lib/format';
import { usePrefs } from '@/state/prefs';
import type { Account, Category, Loan, Transaction } from '@/lib/schema';
import { txLoanLabel } from '@/lib/loans';
import { parseTags } from '@/lib/tags';

export function TxRow({ t, account, toAccount, category, loan, onClick, showDate }: { t: Transaction; account?: Account; toAccount?: Account; category?: Category; loan?: Loan; onClick(): void; showDate?: boolean }) {
  const { hide } = usePrefs();
  const isTransfer = t.type === 'transfer';
  const isLoan = t.type === 'loan_in' || t.type === 'loan_out';
  const inflow = t.type === 'income' || t.type === 'loan_in';
  const isEmi = t.refType === 'emi' || t.refType === 'emi_party';
  const title = isEmi ? (t.type === 'loan_in' ? `EMI payment · ${t.payee}` : t.type === 'loan_out' ? `EMI for ${t.payee}` : category?.name ?? 'EMI') : isLoan || (t.refType === 'loan' && !category) ? txLoanLabel(t, loan) : isTransfer ? `${account?.name ?? '?'} → ${toAccount?.name ?? '?'}` : category?.name ?? 'Uncategorised';
  const tagText = parseTags(t.tags).map((x) => `#${x}`).join(' ');
  const sub = [showDate ? dayLabel(t.date) : '', isLoan ? '' : t.payee, isLoan && t.note === title ? '' : isEmi && t.type === 'loan_in' ? '' : t.note, tagText].filter(Boolean).join(' · ') || (isTransfer ? 'Transfer' : isEmi ? 'EMI' : isLoan ? 'Loan' : '');
  return (
    <motion.button layout whileTap={{ scale: 0.99 }} onClick={onClick}
      className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/60">
      <IconBadge icon={isLoan ? 'HandCoins' : isTransfer ? 'ArrowLeftRight' : category?.icon ?? 'Tag'} color={isLoan ? (inflow ? '#10b981' : '#f97316') : isTransfer ? '#0ea5e9' : category?.color ?? '#94a3b8'} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-medium">{title}</div>
        <div className="truncate text-xs text-slate-500 dark:text-slate-400">{sub}</div>
      </div>
      <div className="text-right">
        <div className={`tabular text-[15px] font-semibold ${inflow ? 'text-emerald-600 dark:text-emerald-400' : isTransfer ? 'text-sky-600 dark:text-sky-400' : 'text-slate-900 dark:text-slate-100'}`}>
          {isTransfer ? money(t.amount, { hide }) : inflow ? money(t.amount, { hide, sign: true }) : money(-t.amount, { hide })}
        </div>
        {!isTransfer && <div className="truncate text-[11px] text-slate-400">{account?.name ?? (isLoan ? 'Not tracked' : '')}</div>}
      </div>
    </motion.button>
  );
}
