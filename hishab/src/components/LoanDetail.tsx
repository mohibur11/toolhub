import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Pencil, Trash2, MessageCircle, CheckCircle2, RotateCcw, Ban, X } from 'lucide-react';
import { Button, Field, Input, Select, Segmented, Sheet, IconButton, cx } from './ui';
import { useToast } from './toast';
import { useFinance } from '@/lib/finance';
import { addLoanEntry, deleteLoan, isOverdue, setLoanStatus, shareReminder, txLoanLabel, cashType } from '@/lib/loans';
import { softDelete, restore } from '@/lib/repo';
import { dayLabel, money, parseAmount, today } from '@/lib/format';
import { usePrefs } from '@/state/prefs';
import type { Loan } from '@/lib/schema';

export function LoanDetail({ loan, onClose, onEdit }: { loan: Loan | null; onClose(): void; onEdit(l: Loan): void }) {
  const f = useFinance();
  const { hide } = usePrefs();
  const toast = useToast();
  const [mode, setMode] = useState<null | 'repay' | 'give'>(null);
  const [amount, setAmount] = useState('');
  const [interest, setInterest] = useState('');
  const [date, setDate] = useState(today());
  const [accountId, setAccountId] = useState('');

  const l = loan ? f.loanById.get(loan.id) ?? loan : null;
  const s = l ? f.loanSum.get(l.id) : undefined;

  useEffect(() => { setMode(null); }, [loan?.id]);
  useEffect(() => {
    if (!mode || !l) return;
    setAmount(mode === 'repay' && s ? String(s.outstanding) : ''); setInterest(''); setDate(today());
    setAccountId(l.accountId || f.accounts.find((a) => !a.archived)?.id || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // auto settle / reopen
  useEffect(() => {
    if (!l || !s) return;
    if (l.status === 'open' && s.given > 0 && s.outstanding <= 0) void setLoanStatus(l, 'settled');
    if (l.status === 'settled' && s.outstanding > 0) void setLoanStatus(l, 'open');
  }, [l, s]);

  if (!l || !s) return <Sheet open={false} onClose={onClose} title="">{null}</Sheet>;

  const lent = l.direction === 'lent';
  const pct = s.given ? Math.min(100, (s.returned / s.given) * 100) : 0;
  const overdue = isOverdue(l, s.outstanding, today());

  async function saveEntry() {
    if (!l) return;
    const amt = parseAmount(amount) || 0;
    const int = parseAmount(interest) || 0;
    if (amt <= 0 && int <= 0) return;
    await addLoanEntry(l, { event: mode === 'give' ? 'give' : 'repay', amount: amt, interest: int, date, accountId });
    toast({ message: mode === 'give' ? 'Added to the loan' : `Repayment of ${money(amt + int)} recorded` });
    setMode(null);
  }

  async function remove() {
    if (!l || !s) return;
    const undo = await deleteLoan(l, s.entries);
    toast({ message: 'Loan deleted', action: { label: 'Undo', run: () => void undo() } });
    onClose();
  }

  const entries = s.entries.slice().sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

  return (
    <Sheet open={!!loan} onClose={onClose} title={l.party}
      footer={l.status !== 'written_off' && !mode ? (
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={() => setMode('give')}>{lent ? 'Lend more' : 'Borrow more'}</Button>
          <Button className="flex-1" onClick={() => setMode('repay')} disabled={s.outstanding <= 0}>{lent ? 'Got money back' : 'Paid back'}</Button>
        </div>
      ) : undefined}>
      <div className="space-y-5">
        <div className={cx('rounded-2xl p-5 text-white', lent ? 'bg-gradient-to-br from-emerald-600 to-teal-700' : 'bg-gradient-to-br from-rose-500 to-orange-600')}>
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm text-white/80">{l.status === 'written_off' ? 'Written off' : l.status === 'settled' ? 'Fully settled' : lent ? `${l.party} owes you` : `You owe ${l.party}`}</p>
              <p className="tabular mt-1 text-3xl font-semibold">{money(s.outstanding, { hide })}</p>
            </div>
            {overdue && <span className="rounded-full bg-white/20 px-2.5 py-1 text-xs font-semibold">Overdue</span>}
          </div>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/20">
            <motion.div className="h-full rounded-full bg-white" initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.6 }} />
          </div>
          <div className="mt-2 flex justify-between text-xs text-white/80">
            <span>{money(s.returned, { hide })} {lent ? 'returned' : 'repaid'}</span>
            <span>of {money(s.given, { hide })}</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-sm">
          <Info label="Started" value={dayLabel(l.startDate)} />
          <Info label="Due" value={l.dueDate ? dayLabel(l.dueDate) : '—'} tone={overdue ? 'text-rose-600' : undefined} />
          {l.ratePercent > 0 && <Info label="Interest" value={`${l.ratePercent}% / year`} />}
          {s.interest > 0 && <Info label={lent ? 'Interest earned' : 'Interest paid'} value={money(s.interest, { hide })} />}
          {l.phone && <Info label="Phone" value={l.phone} />}
          {l.note && <Info label="Note" value={l.note} />}
        </div>

        <AnimatePresence>
          {mode && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
              <div className="space-y-3 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200 dark:bg-slate-800/50 dark:ring-slate-700">
                <div className="flex items-center justify-between">
                  <Segmented<'repay' | 'give'> value={mode} onChange={setMode} options={[{ value: 'repay', label: lent ? 'Got back' : 'Paid back' }, { value: 'give', label: lent ? 'Lend more' : 'Borrow more' }]} />
                  <IconButton label="Cancel" onClick={() => setMode(null)}><X size={16} /></IconButton>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Amount"><Input autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="৳ 0" /></Field>
                  <Field label="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
                </div>
                {mode === 'repay' && (
                  <Field label="Plus interest (optional)" hint={lent ? 'Recorded as income' : 'Recorded as an expense'}>
                    <Input inputMode="decimal" value={interest} onChange={(e) => setInterest(e.target.value)} placeholder="৳ 0" />
                  </Field>
                )}
                <Field label={cashType(l, mode) === 'loan_in' ? 'Money came into' : 'Money went from'}>
                  <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                    <option value="">Not tracked in an account</option>
                    {f.accounts.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </Select>
                </Field>
                <Button className="w-full" onClick={() => void saveEntry()}>Save</Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div>
          <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">History</h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {entries.length === 0 && <p className="py-4 text-center text-sm text-slate-400">No entries yet</p>}
            {entries.map((t) => {
              const inflow = t.type === 'loan_in' || t.type === 'income';
              return (
                <div key={t.id} className="group flex items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{txLoanLabel(t, l)}</div>
                    <div className="text-xs text-slate-500">{dayLabel(t.date)} · {f.accountById.get(t.accountId)?.name ?? 'Not tracked'}</div>
                  </div>
                  <span className={cx('tabular text-sm font-semibold', inflow ? 'text-emerald-600 dark:text-emerald-400' : '')}>{money(inflow ? t.amount : -t.amount, { hide, sign: true })}</span>
                  <IconButton label="Delete entry" className="h-8 w-8 opacity-60 hover:opacity-100" onClick={async () => {
                    await softDelete('transactions', t.id);
                    toast({ message: 'Entry deleted', action: { label: 'Undo', run: () => void restore('transactions', t.id) } });
                  }}><Trash2 size={14} /></IconButton>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
          {lent && s.outstanding > 0 && <Button size="sm" variant="secondary" onClick={() => void shareReminder(l, s.outstanding)}><MessageCircle size={14} /> Send reminder</Button>}
          <Button size="sm" variant="secondary" onClick={() => onEdit(l)}><Pencil size={14} /> Edit</Button>
          {l.status === 'open' && <Button size="sm" variant="secondary" onClick={() => void setLoanStatus(l, 'written_off').then(() => toast({ message: 'Marked as written off' }))}><Ban size={14} /> Write off</Button>}
          {l.status === 'open' && s.outstanding > 0 && <Button size="sm" variant="secondary" onClick={() => void addLoanEntry(l, { event: 'repay', amount: s.outstanding, date: today(), accountId: '' , note: 'Settled (not tracked)' }).then(() => toast({ message: 'Marked as settled' }))}><CheckCircle2 size={14} /> Settled</Button>}
          {l.status === 'written_off' && <Button size="sm" variant="secondary" onClick={() => void setLoanStatus(l, 'open')}><RotateCcw size={14} /> Reopen</Button>}
          <Button size="sm" variant="danger" onClick={() => void remove()}><Trash2 size={14} /> Delete</Button>
        </div>
      </div>
    </Sheet>
  );
}

function Info({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/50">
      <div className="text-[11px] uppercase tracking-wide text-slate-500">{label}</div>
      <div className={cx('truncate font-medium', tone)}>{value}</div>
    </div>
  );
}
