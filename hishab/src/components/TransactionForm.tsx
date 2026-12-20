import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { motion } from 'framer-motion';
import { Button, Field, Input, Select, Segmented, Sheet, IconBadge, cx } from './ui';
import { useToast } from './toast';
import { useFinance } from '@/lib/finance';
import { upsert, softDelete, restore } from '@/lib/repo';
import { parseAmount, today, money, isSum, evalAmount } from '@/lib/format';
import type { Transaction, TxType } from '@/lib/schema';
import { cardUse, isOutflow } from '@/lib/cards';
import { LimitHint } from './CardLimit';
import { TagInput } from './TagInput';
import { COLORS } from './icons';
import { joinTags, parseTags, tagList, useCreatedTags } from '@/lib/tags';
import { saveCategory } from '@/lib/categories';

const LAST = 'hishab.lastTx';

export function TransactionForm({ open, onClose, editing, defaultType = 'expense' }: { open: boolean; onClose(): void; editing?: Transaction | null; defaultType?: TxType }) {
  const { accounts, categories, balances, transactions } = useFinance();
  const createdTags = useCreatedTags();
  const knownTags = useMemo(() => tagList(transactions, createdTags), [transactions, createdTags]);
  const toast = useToast();
  const amountRef = useRef<HTMLInputElement>(null);
  const active = accounts.filter((a) => !a.archived);

  const [type, setType] = useState<TxType>(defaultType);
  const [amount, setAmount] = useState('');
  const [accountId, setAccountId] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [date, setDate] = useState(today());
  const [payee, setPayee] = useState('');
  const [note, setNote] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [newCat, setNewCat] = useState<string | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!open) return;
    let last: Record<string, string> = {};
    try { last = JSON.parse(localStorage.getItem(LAST) || '{}'); } catch { /* ignore */ }
    if (editing) {
      setType(editing.type); setAmount(String(editing.amount)); setAccountId(editing.accountId);
      setToAccountId(editing.toAccountId); setCategoryId(editing.categoryId); setDate(editing.date);
      setPayee(editing.payee); setNote(editing.note); setTags(parseTags(editing.tags));
    } else {
      setType(defaultType); setAmount(''); setDate(today()); setPayee(''); setNote(''); setTags([]);
      setAccountId(last.accountId && active.some((a) => a.id === last.accountId) ? last.accountId : active[0]?.id ?? '');
      setToAccountId('');
      setCategoryId(last[`cat_${defaultType}`] ?? '');
    }
    setErr(''); setNewCat(null);
    setTimeout(() => amountRef.current?.focus(), 250);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing]);

  const cats = useMemo(() => categories.filter((c) => c.kind === type && !c.archived), [categories, type]);

  async function save() {
    const amt = parseAmount(amount);
    if (!amt || amt <= 0) return setErr('Enter an amount');
    if (!accountId) return setErr('Choose an account');
    if (type === 'transfer' && (!toAccountId || toAccountId === accountId)) return setErr('Choose a different destination account');
    if (type !== 'transfer' && !categoryId) return setErr('Pick a category');
    await upsert<Transaction>('transactions', {
      ...(editing ? { id: editing.id } : {}),
      type, amount: amt, accountId, toAccountId: type === 'transfer' ? toAccountId : '',
      categoryId: type === 'transfer' ? '' : categoryId, date, payee: payee.trim(),
      note: isSum(amount) && !note.includes(amount.trim()) ? [note.trim(), `(${amount.trim().replace(/\s*\+\s*$/, '')})`].filter(Boolean).join(' ') : note.trim(),
      tags: joinTags(tags), attachmentUrl: editing?.attachmentUrl ?? '', recurringId: editing?.recurringId ?? '',
      refType: editing?.refType ?? '', refId: editing?.refId ?? '',
    });
    try {
      const last = JSON.parse(localStorage.getItem(LAST) || '{}');
      localStorage.setItem(LAST, JSON.stringify({ ...last, accountId, ...(type !== 'transfer' ? { [`cat_${type}`]: categoryId } : {}) }));
    } catch { /* ignore */ }
    toast({ message: editing ? 'Transaction updated' : `${type === 'expense' ? 'Expense' : type === 'income' ? 'Income' : 'Transfer'} of ${money(amt)} saved` });
    onClose();
  }

  /** Quick add from the category grid: name only (icon and colour can be changed under Categories & tags). */
  async function addCategory() {
    if (type === 'transfer' || newCat === null) return;
    const r = await saveCategory({ name: newCat, kind: type === 'income' ? 'income' : 'expense', icon: 'Tag', color: COLORS[(cats.length * 5) % COLORS.length] });
    if (typeof r === 'string') return setErr(r);
    setErr(''); setNewCat(null); setCategoryId(r.id);
    toast({ message: `Category ${r.name} added` });
  }

  async function remove() {
    if (!editing) return;
    await softDelete('transactions', editing.id);
    toast({ message: 'Transaction deleted', action: { label: 'Undo', run: () => void restore('transactions', editing.id) } });
    onClose();
  }

  const tone = type === 'expense' ? 'text-rose-600 dark:text-rose-400' : type === 'income' ? 'text-emerald-600 dark:text-emerald-400' : 'text-sky-600 dark:text-sky-400';

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={editing ? 'Edit transaction' : 'New transaction'}
      footer={
        <div className="flex gap-2">
          {editing && <Button variant="danger" onClick={remove} aria-label="Delete"><Trash2 size={16} /></Button>}
          <Button className="flex-1" size="lg" onClick={save}>{editing ? 'Save changes' : 'Save'}</Button>
        </div>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="space-y-5">
        <Segmented<TxType>
          value={type}
          onChange={(v) => { setType(v); setCategoryId(''); }}
          options={[
            { value: 'expense', label: 'Expense', tone: 'text-rose-600 dark:text-rose-400' },
            { value: 'income', label: 'Income', tone: 'text-emerald-600 dark:text-emerald-400' },
            { value: 'transfer', label: 'Transfer', tone: 'text-sky-600 dark:text-sky-400' },
          ]}
        />

        <div className="py-2">
          <div className="flex items-baseline justify-center gap-2">
            <span className={cx('text-3xl font-semibold', tone)}>৳</span>
            <input
              ref={amountRef}
              inputMode="decimal"
              placeholder="0"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d.,+\-−\s০-৯]/g, ''))}
              className={cx('tabular w-full min-w-0 max-w-[16rem] bg-transparent text-center font-semibold tracking-tight outline-none placeholder:text-slate-300 dark:placeholder:text-slate-700', amount.length > 9 ? 'text-3xl' : 'text-5xl', tone)}
              aria-label="Amount"
            />
            <button type="button" tabIndex={-1} aria-label="Add another amount" title="Add another amount"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => { setAmount((a) => (a.trim() ? `${a.trim()} + ` : a)); amountRef.current?.focus(); }}
              className="flex h-9 w-9 shrink-0 items-center justify-center self-center rounded-xl bg-slate-100 text-slate-500 transition hover:text-brand-600 dark:bg-slate-800">
              <Plus size={18} />
            </button>
          </div>
          {isSum(amount) && (
            <p className="tabular mt-1 text-center text-sm font-semibold text-brand-700 dark:text-brand-400">
              {Number.isNaN(parseAmount(amount)) ? 'Check the numbers' : `= ${money(parseAmount(amount))}`} <span className="font-normal text-slate-400">· {evalAmount(amount).terms} amounts</span>
            </p>
          )}
        </div>

        {type !== 'transfer' && (
          <div>
            <span className="mb-2 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Category</span>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
              {cats.map((c) => (
                <motion.button
                  whileTap={{ scale: 0.94 }}
                  type="button"
                  key={c.id}
                  onClick={() => setCategoryId(c.id)}
                  className={cx(
                    'flex flex-col items-center gap-1.5 rounded-2xl p-2 text-center text-[11px] leading-tight transition',
                    categoryId === c.id ? 'bg-brand-50 ring-2 ring-brand-500 dark:bg-brand-500/10' : 'hover:bg-slate-50 dark:hover:bg-slate-800',
                  )}
                >
                  <IconBadge icon={c.icon} color={c.color} size={36} />
                  <span className="line-clamp-2 text-slate-600 dark:text-slate-300">{c.name}</span>
                </motion.button>
              ))}
              <button type="button" onClick={() => setNewCat('')} aria-label="New category"
                className="flex flex-col items-center gap-1.5 rounded-2xl p-2 text-center text-[11px] leading-tight text-slate-500 transition hover:bg-slate-50 dark:hover:bg-slate-800">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-slate-600"><Plus size={16} /></span>
                <span>New</span>
              </button>
            </div>
            {newCat !== null && (
              <div className="mt-2 flex gap-2">
                <Input autoFocus aria-label="New category name" value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder={`New ${type} category`}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void addCategory(); } else if (e.key === 'Escape') { e.stopPropagation(); setNewCat(null); } }} />
                <Button type="button" onClick={() => void addCategory()}>Add</Button>
              </div>
            )}
          </div>
        )}

        <div className={cx('grid gap-3', type === 'transfer' ? 'grid-cols-2' : 'grid-cols-1')}>
          <Field label={type === 'transfer' ? 'From' : type === 'income' ? 'Into account' : 'Paid from'}>
            <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              <option value="" disabled>Select account</option>
              {active.map((a) => <option key={a.id} value={a.id}>{a.name} · {money(balances.get(a.id) ?? 0)}</option>)}
            </Select>
            {isOutflow(type) && (() => {
              // when editing, this entry is already in the card's balance: don't count it twice
              const own = editing && !editing.deleted && editing.accountId === accountId && isOutflow(editing.type) ? Number(editing.amount) || 0 : 0;
              const amt = parseAmount(amount);
              return <LimitHint use={cardUse(accounts.find((a) => a.id === accountId), (balances.get(accountId) ?? 0) + own)} spend={Number.isNaN(amt) ? 0 : amt} />;
            })()}
          </Field>
          {type === 'transfer' && (
            <Field label="To">
              <Select value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}>
                <option value="" disabled>Select account</option>
                {active.filter((a) => a.id !== accountId).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </Select>
            </Field>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label={type === 'income' ? 'From (payer)' : 'Payee'}><Input value={payee} onChange={(e) => setPayee(e.target.value)} placeholder="Optional" /></Field>
        </div>
        <Field label="Note"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What was it for?" /></Field>
        <TagInput value={tags} onChange={setTags} known={knownTags} />

        {err && <p className="text-sm font-medium text-rose-600">{err}</p>}
        <button type="submit" className="hidden" />
      </form>
    </Sheet>
  );
}
