import { AmountInput } from './AmountInput';
import { useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button, Field, Input, Select, Segmented, Sheet, IconBadge, cx } from './ui';
import { useToast } from './toast';
import { useFinance } from '@/lib/finance';
import { upsert, softDelete, restore } from '@/lib/repo';
import { parseAmount, today } from '@/lib/format';
import type { Frequency, Recurring } from '@/lib/schema';

type T = Recurring['type'];

export function RecurringForm({ open, onClose, editing }: { open: boolean; onClose(): void; editing?: Recurring | null }) {
  const f = useFinance();
  const toast = useToast();
  const [type, setType] = useState<T>('expense');
  const [amount, setAmount] = useState('');
  const [accountId, setAccountId] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [payee, setPayee] = useState('');
  const [note, setNote] = useState('');
  const [frequency, setFrequency] = useState<Frequency>('monthly');
  const [interval, setInterval] = useState('1');
  const [nextDate, setNextDate] = useState(today());
  const [endDate, setEndDate] = useState('');
  const [autoPost, setAutoPost] = useState(true);
  const [err, setErr] = useState('');
  const active = f.accounts.filter((a) => !a.archived);
  const cats = useMemo(() => f.categories.filter((c) => c.kind === (type === 'income' ? 'income' : 'expense') && !c.archived), [f.categories, type]);

  useEffect(() => {
    if (!open) return;
    setErr('');
    if (editing) {
      setType(editing.type); setAmount(String(editing.amount)); setAccountId(editing.accountId); setToAccountId(editing.toAccountId);
      setCategoryId(editing.categoryId); setPayee(editing.payee); setNote(editing.note); setFrequency(editing.frequency);
      setInterval(String(editing.interval || 1)); setNextDate(editing.nextDate); setEndDate(editing.endDate); setAutoPost(editing.autoPost);
    } else {
      setType('expense'); setAmount(''); setAccountId(active[0]?.id ?? ''); setToAccountId(''); setCategoryId(''); setPayee(''); setNote('');
      setFrequency('monthly'); setInterval('1'); setNextDate(today()); setEndDate(''); setAutoPost(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing]);

  async function save() {
    const amt = parseAmount(amount);
    if (!(amt > 0)) return setErr('Enter an amount');
    if (!accountId) return setErr('Choose an account');
    if (type === 'transfer' && (!toAccountId || toAccountId === accountId)) return setErr('Choose a different destination account');
    if (type !== 'transfer' && !categoryId) return setErr('Pick a category');
    await upsert<Recurring>('recurring', {
      ...(editing ? { id: editing.id } : {}), type, amount: amt, accountId, toAccountId: type === 'transfer' ? toAccountId : '',
      categoryId: type === 'transfer' ? '' : categoryId, payee: payee.trim(), note: note.trim(), frequency,
      interval: Math.max(1, parseInt(interval) || 1), nextDate, endDate, autoPost, active: true,
    });
    toast({ message: editing ? 'Saved' : 'Repeating entry added' });
    onClose();
  }
  async function remove() {
    if (!editing) return;
    await softDelete('recurring', editing.id);
    toast({ message: 'Deleted (past entries kept)', action: { label: 'Undo', run: () => void restore('recurring', editing.id) } });
    onClose();
  }

  return (
    <Sheet open={open} onClose={onClose} title={editing ? 'Edit repeating entry' : 'New repeating entry'}
      footer={<div className="flex gap-2">{editing && <Button variant="danger" onClick={remove}><Trash2 size={16} /></Button>}<Button size="lg" className="flex-1" onClick={save}>Save</Button></div>}>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="space-y-5">
        <Segmented<T> value={type} onChange={(v) => { setType(v); setCategoryId(''); }} options={[{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }, { value: 'transfer', label: 'Transfer' }]} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount"><AmountInput value={amount} onChange={(v) => setAmount(v)} placeholder="৳ 0" className="text-lg font-semibold" /></Field>
          <Field label={type === 'income' ? 'From (payer)' : 'Payee'}><Input value={payee} onChange={(e) => setPayee(e.target.value)} placeholder={type === 'income' ? 'e.g. Employer' : 'e.g. Landlord'} /></Field>
        </div>
        {type !== 'transfer' && (
          <div>
            <span className="mb-2 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Category</span>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
              {cats.map((c) => (
                <button type="button" key={c.id} onClick={() => setCategoryId(c.id)}
                  className={cx('flex flex-col items-center gap-1.5 rounded-2xl p-2 text-center text-[11px] leading-tight transition', categoryId === c.id ? 'bg-brand-50 ring-2 ring-brand-500 dark:bg-brand-500/10' : 'hover:bg-slate-50 dark:hover:bg-slate-800')}>
                  <IconBadge icon={c.icon} color={c.color} size={34} /><span className="line-clamp-2 text-slate-600 dark:text-slate-300">{c.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <div className={cx('grid gap-3', type === 'transfer' ? 'grid-cols-2' : 'grid-cols-1')}>
          <Field label={type === 'income' ? 'Into account' : type === 'transfer' ? 'From' : 'Paid from'}>
            <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>{active.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
          </Field>
          {type === 'transfer' && <Field label="To"><Select value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}><option value="" disabled>Select</option>{active.filter((a) => a.id !== accountId).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>}
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Every"><Input inputMode="numeric" value={interval} onChange={(e) => setInterval(e.target.value)} /></Field>
          <div className="col-span-2"><Field label="Repeat"><Select value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}><option value="daily">Day(s)</option><option value="weekly">Week(s)</option><option value="monthly">Month(s)</option><option value="yearly">Year(s)</option></Select></Field></div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Next date"><Input type="date" value={nextDate} onChange={(e) => setNextDate(e.target.value)} /></Field>
          <Field label="Ends (optional)"><Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} /></Field>
        </div>
        <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/60">
          <input type="checkbox" checked={autoPost} onChange={(e) => setAutoPost(e.target.checked)} className="mt-0.5 h-5 w-5 accent-emerald-600" />
          <span className="text-sm"><b>Add automatically</b><span className="block text-slate-500">On the date, Hishab adds it for you. Turn off for bills whose amount changes: you'll get a reminder to confirm instead.</span></span>
        </label>
        <Field label="Note"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" /></Field>
        {err && <p className="text-sm font-medium text-rose-600">{err}</p>}
        <button type="submit" className="hidden" />
      </form>
    </Sheet>
  );
}
