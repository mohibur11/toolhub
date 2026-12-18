import { useState } from 'react';
import { Plus, Repeat, Pause, Play } from 'lucide-react';
import { useRows, upsert } from '@/lib/repo';
import { useFinance } from '@/lib/finance';
import { describe, dueManual, postNow, skipNext } from '@/lib/recurring';
import { dayLabel, money } from '@/lib/format';
import { usePrefs } from '@/state/prefs';
import { RecurringForm } from '@/components/RecurringForm';
import { Button, Card, EmptyState, IconBadge, IconButton, PageHeader, Skeleton, cx } from '@/components/ui';
import { useToast } from '@/components/toast';
import type { Recurring } from '@/lib/schema';

export default function RecurringPage() {
  const list = useRows<Recurring>('recurring');
  const f = useFinance();
  const { hide } = usePrefs();
  const toast = useToast();
  const [form, setForm] = useState<{ open: boolean; editing: Recurring | null }>({ open: false, editing: null });
  const items = (list ?? []).slice().sort((a, b) => Number(b.active) - Number(a.active) || a.nextDate.localeCompare(b.nextDate));
  const due = dueManual(items);
  const monthly = items.filter((r) => r.active).reduce((s, r) => {
    const per = r.frequency === 'monthly' ? 1 / r.interval : r.frequency === 'yearly' ? 1 / (12 * r.interval) : r.frequency === 'weekly' ? 52 / 12 / r.interval : 30 / r.interval;
    return s + (r.type === 'expense' ? -1 : r.type === 'income' ? 1 : 0) * r.amount * per;
  }, 0);

  return (
    <div>
      <PageHeader title="Repeating" subtitle="Salary, rent, bills, DPS installments, subscriptions" action={<Button onClick={() => setForm({ open: true, editing: null })}><Plus size={16} /> New</Button>} />
      {items.length > 0 && (
        <Card className="mb-5"><p className="text-xs text-slate-500">Net effect per month</p><p className={cx('tabular mt-1 text-xl font-semibold', monthly >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>{money(monthly, { hide, sign: true, decimals: false })}</p></Card>
      )}
      {due.length > 0 && (
        <Card className="mb-5 ring-amber-300 dark:ring-amber-700">
          <h2 className="mb-2 font-semibold">Waiting for you</h2>
          {due.map((r) => (
            <div key={r.id} className="flex items-center gap-3 py-2">
              <span className="flex-1 text-sm">{r.payee || f.categoryById.get(r.categoryId)?.name} · {money(r.amount, { hide })}<span className="block text-xs text-slate-500">due {dayLabel(r.nextDate)}</span></span>
              <Button size="sm" variant="ghost" onClick={() => void skipNext(r).then(() => toast({ message: 'Skipped this time' }))}>Skip</Button>
              <Button size="sm" onClick={() => void postNow(r).then(() => toast({ message: 'Added' }))}>Add</Button>
            </div>
          ))}
        </Card>
      )}
      {!list ? <Skeleton className="h-40" /> : items.length === 0 ? (
        <Card><EmptyState icon="Repeat" title="Nothing repeating yet" text="Add your salary, rent, utility bills, DPS installment or subscriptions once — Hishab adds them on the right date, even if you were offline." action={<Button onClick={() => setForm({ open: true, editing: null })}><Plus size={16} /> Add one</Button>} /></Card>
      ) : (
        <Card className="p-2">
          {items.map((r) => {
            const c = f.categoryById.get(r.categoryId);
            return (
              <div key={r.id} className={cx('flex items-center gap-3 rounded-xl px-2 py-2.5', !r.active && 'opacity-50')}>
                <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setForm({ open: true, editing: r })}>
                  <IconBadge icon={r.type === 'transfer' ? 'ArrowLeftRight' : c?.icon ?? 'Repeat'} color={r.type === 'transfer' ? '#0ea5e9' : c?.color ?? '#64748b'} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{r.payee || c?.name || 'Transfer'}</div>
                    <div className="truncate text-xs text-slate-500">{describe(r)} · {r.active ? `next ${dayLabel(r.nextDate)}` : 'paused'}{!r.autoPost && ' · asks first'}</div>
                  </div>
                  <span className={cx('tabular font-semibold', r.type === 'income' && 'text-emerald-600 dark:text-emerald-400')}>{money(r.type === 'expense' ? -r.amount : r.amount, { hide, sign: r.type === 'income' })}</span>
                </button>
                <IconButton label={r.active ? 'Pause' : 'Resume'} onClick={() => void upsert<Recurring>('recurring', { id: r.id, active: !r.active })}>{r.active ? <Pause size={15} /> : <Play size={15} />}</IconButton>
              </div>
            );
          })}
        </Card>
      )}
      <div className="hidden"><Repeat /></div>
      <RecurringForm open={form.open} editing={form.editing} onClose={() => setForm((x) => ({ ...x, open: false }))} />
    </div>
  );
}
