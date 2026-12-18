import { AmountInput } from '@/components/AmountInput';
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Copy, Plus, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { motion } from 'framer-motion';
import { useRows, upsert, softDelete } from '@/lib/repo';
import { useFinance, monthTotals } from '@/lib/finance';
import { money, monthKey, monthLabel, parseAmount, shiftMonth, today } from '@/lib/format';
import { usePrefs } from '@/state/prefs';
import { Button, Card, EmptyState, IconBadge, IconButton, Input, PageHeader, Select, Sheet, Skeleton, cx } from '@/components/ui';
import { useToast } from '@/components/toast';
import type { Budget } from '@/lib/schema';

const budgetId = (month: string, cat: string) => `bud-${month}-${cat}`;

export default function Budgets() {
  const f = useFinance();
  const budgets = useRows<Budget>('budgets');
  const { hide } = usePrefs();
  const toast = useToast();
  const [month, setMonth] = useState(monthKey(today()));
  const [edit, setEdit] = useState<{ open: boolean; categoryId: string; limit: string }>({ open: false, categoryId: '', limit: '' });

  const spent = useMemo(() => monthTotals(f.transactions, month).byCat, [f.transactions, month]);
  const mine = useMemo(() => (budgets ?? []).filter((b) => b.month === month && b.limit > 0), [budgets, month]);
  const prev = useMemo(() => (budgets ?? []).filter((b) => b.month === shiftMonth(month, -1) && b.limit > 0), [budgets, month]);
  const rows = mine.map((b) => ({ b, cat: f.categoryById.get(b.categoryId), spent: spent.get(b.categoryId) ?? 0 }))
    .sort((a, b) => b.spent / b.b.limit - a.spent / a.b.limit);
  const totalLimit = mine.reduce((s, b) => s + b.limit, 0);
  const totalSpent = rows.reduce((s, r) => s + r.spent, 0);
  const unbudgeted = [...spent.entries()].filter(([c]) => !mine.some((b) => b.categoryId === c)).reduce((s, [, v]) => s + v, 0);
  const isCurrent = month === monthKey(today());
  const dayShare = isCurrent ? new Date().getDate() / new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate() : 1;

  async function save() {
    const v = parseAmount(edit.limit);
    if (!edit.categoryId) return;
    if (!(v > 0)) { await softDelete('budgets', budgetId(month, edit.categoryId)); toast({ message: 'Budget removed' }); }
    else { await upsert<Budget>('budgets', { id: budgetId(month, edit.categoryId), month, categoryId: edit.categoryId, limit: v, rollover: false, deleted: false }); toast({ message: 'Budget saved' }); }
    setEdit({ open: false, categoryId: '', limit: '' });
  }
  async function copyPrev() {
    for (const b of prev) await upsert<Budget>('budgets', { id: budgetId(month, b.categoryId), month, categoryId: b.categoryId, limit: b.limit, rollover: false, deleted: false });
    toast({ message: `Copied ${prev.length} budgets from ${monthLabel(shiftMonth(month, -1))}` });
  }

  const expenseCats = f.categories.filter((c) => c.kind === 'expense' && !c.archived);

  return (
    <div>
      <PageHeader title="Budgets" subtitle="Set a monthly limit per category" action={<Button onClick={() => setEdit({ open: true, categoryId: '', limit: '' })}><Plus size={16} /> Budget</Button>} />
      <div className="mb-4 flex items-center justify-between rounded-2xl bg-white p-2 ring-1 ring-slate-200/70 dark:bg-slate-900 dark:ring-slate-800">
        <IconButton label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft size={18} /></IconButton>
        <span className="font-semibold">{monthLabel(month)}</span>
        <IconButton label="Next month" onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight size={18} /></IconButton>
      </div>

      {!budgets ? <Skeleton className="h-40" /> : mine.length === 0 ? (
        <Card>
          <EmptyState icon="PiggyBank" title="No budgets this month" text="Pick the categories you want to keep an eye on, like bazar, dining out or shopping, and set a monthly limit."
            action={<div className="flex flex-wrap justify-center gap-2">
              <Button onClick={() => setEdit({ open: true, categoryId: '', limit: '' })}><Plus size={16} /> Set a budget</Button>
              {prev.length > 0 && <Button variant="secondary" onClick={() => void copyPrev()}><Copy size={16} /> Copy last month</Button>}
            </div>} />
        </Card>
      ) : (
        <div className="space-y-4">
          <Card>
            <div className="flex items-end justify-between">
              <div><p className="text-xs text-slate-500">Spent of budget</p><p className="tabular text-2xl font-semibold">{money(totalSpent, { hide, decimals: false })} <span className="text-base font-normal text-slate-400">/ {money(totalLimit, { hide, decimals: false })}</span></p></div>
              <p className={cx('tabular text-sm font-semibold', totalSpent > totalLimit ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400')}>{totalSpent > totalLimit ? `${money(totalSpent - totalLimit, { hide, decimals: false })} over` : `${money(totalLimit - totalSpent, { hide, decimals: false })} left`}</p>
            </div>
            <Bar pct={totalLimit ? totalSpent / totalLimit : 0} marker={isCurrent ? dayShare : undefined} />
            {unbudgeted > 0 && <p className="mt-2 text-xs text-slate-500">Plus {money(unbudgeted, { hide, decimals: false })} in categories without a budget.</p>}
          </Card>
          <Card className="p-2">
            {rows.map(({ b, cat, spent: s }) => {
              const pct = s / b.limit;
              const over = pct > 1, warn = !over && pct > (isCurrent ? Math.max(0.85, dayShare + 0.15) : 0.9);
              return (
                <button key={b.id} onClick={() => setEdit({ open: true, categoryId: b.categoryId, limit: String(b.limit) })} className="block w-full rounded-xl px-2 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60">
                  <div className="flex items-center gap-3">
                    <IconBadge icon={cat?.icon ?? 'Tag'} color={cat?.color ?? '#94a3b8'} size={34} />
                    <span className="flex-1 truncate font-medium">{cat?.name ?? '—'}</span>
                    {over ? <span className="flex items-center gap-1 text-xs font-semibold text-rose-600"><AlertTriangle size={13} /> Over</span>
                      : warn ? <span className="flex items-center gap-1 text-xs font-semibold text-amber-600"><AlertTriangle size={13} /> Close</span>
                      : <CheckCircle2 size={15} className="text-emerald-500" />}
                    <span className="tabular w-36 text-right text-sm"><b>{money(s, { hide, decimals: false })}</b> <span className="text-slate-400">/ {money(b.limit, { hide, decimals: false })}</span></span>
                  </div>
                  <div className="pl-[46px]"><Bar pct={pct} marker={isCurrent ? dayShare : undefined} thin /></div>
                </button>
              );
            })}
          </Card>
          {isCurrent && <p className="px-1 text-xs text-slate-400">The thin line marks how far through the month we are.</p>}
        </div>
      )}

      <Sheet open={edit.open} onClose={() => setEdit({ ...edit, open: false })} title="Monthly budget" footer={<Button size="lg" className="w-full" onClick={save}>Save</Button>}>
        <div className="space-y-4">
          <Select value={edit.categoryId} onChange={(e) => setEdit({ ...edit, categoryId: e.target.value, limit: String(mine.find((b) => b.categoryId === e.target.value)?.limit ?? '') })}>
            <option value="" disabled>Choose a category</option>
            {expenseCats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <AmountInput placeholder="৳ limit for the month" value={edit.limit} onChange={(v) => setEdit({ ...edit, limit: v })} />
          {edit.categoryId && <p className="text-sm text-slate-500">Spent in {monthLabel(month)}: {money(spent.get(edit.categoryId) ?? 0, { hide })}. Leave empty to remove the budget.</p>}
        </div>
      </Sheet>
    </div>
  );
}

function Bar({ pct, marker, thin }: { pct: number; marker?: number; thin?: boolean }) {
  const color = pct > 1 ? 'bg-rose-500' : pct > 0.85 ? 'bg-amber-500' : 'bg-emerald-500';
  return (
    <div className={cx('relative mt-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800', thin ? 'h-1.5' : 'h-2.5')}>
      <motion.div className={cx('h-full rounded-full', color)} initial={{ width: 0 }} animate={{ width: `${Math.min(100, pct * 100)}%` }} transition={{ duration: 0.6 }} />
      {marker !== undefined && <span className="absolute top-0 h-full w-0.5 bg-slate-400/70" style={{ left: `${marker * 100}%` }} />}
    </div>
  );
}
