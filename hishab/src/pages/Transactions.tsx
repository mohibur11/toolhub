import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Search } from 'lucide-react';
import { useFinance, monthTotals } from '@/lib/finance';
import { dayLabel, money, monthKey, monthLabel, shiftMonth, today } from '@/lib/format';
import { usePrefs } from '@/state/prefs';
import { useQuickAdd } from '@/components/Layout';
import { Button, Card, EmptyState, IconButton, Input, PageHeader, Select, Segmented, Skeleton } from '@/components/ui';
import { TxRow } from '@/components/TxRow';
import type { TxType } from '@/lib/schema';

export default function Transactions() {
  const f = useFinance();
  const { hide } = usePrefs();
  const { openTx } = useQuickAdd();
  const [month, setMonth] = useState(monthKey(today()));
  const [type, setType] = useState<'all' | TxType>('all');
  const [account, setAccount] = useState('');
  const [q, setQ] = useState('');

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return f.transactions.filter((t) => {
      if (!s && !t.date.startsWith(month)) return false;
      if (type !== 'all' && !(t.type === type || (type === 'transfer' && t.type.startsWith('loan')))) return false;
      if (account && t.accountId !== account && t.toAccountId !== account) return false;
      if (s) {
        const hay = [t.note, t.payee, f.loanById.get(t.refId)?.party, f.categoryById.get(t.categoryId)?.name, f.accountById.get(t.accountId)?.name, String(t.amount)].join(' ').toLowerCase();
        if (!hay.includes(s)) return false;
      }
      return true;
    });
  }, [f, month, type, account, q]);

  const groups = useMemo(() => {
    const m = new Map<string, typeof filtered>();
    for (const t of filtered) m.set(t.date, [...(m.get(t.date) ?? []), t]);
    return [...m.entries()];
  }, [filtered]);

  const totals = useMemo(() => monthTotals(f.transactions, month), [f.transactions, month]);

  return (
    <div>
      <PageHeader title="Activity" action={<Button className="hidden lg:inline-flex" onClick={() => openTx()}><Plus size={16} /> Add</Button>} />

      <div className="mb-4 flex items-center justify-between rounded-2xl bg-white p-2 ring-1 ring-slate-200/70 dark:bg-slate-900 dark:ring-slate-800">
        <IconButton label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft size={18} /></IconButton>
        <div className="text-center">
          <div className="font-semibold">{monthLabel(month)}</div>
          <div className="tabular text-xs text-slate-500">
            <span className="text-emerald-600 dark:text-emerald-400">{money(totals.income, { hide, decimals: false })}</span>
            {' · '}
            <span className="text-rose-600 dark:text-rose-400">{money(-totals.expense, { hide, decimals: false })}</span>
          </div>
        </div>
        <IconButton label="Next month" onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight size={18} /></IconButton>
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_auto_12rem]">
        <div className="relative">
          <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search all notes, payees, amounts…" className="pl-10" />
        </div>
        <div className="sm:w-72">
          <Segmented<'all' | TxType> value={type} onChange={setType} options={[{ value: 'all', label: 'All' }, { value: 'expense', label: 'Out' }, { value: 'income', label: 'In' }, { value: 'transfer', label: 'Moves' }]} />
        </div>
        <Select value={account} onChange={(e) => setAccount(e.target.value)}>
          <option value="">All accounts</option>
          {f.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </Select>
      </div>

      {!f.ready ? <Skeleton className="h-64" /> : groups.length === 0 ? (
        <Card><EmptyState icon="Inbox" title="Nothing here" text={q ? 'No transactions match your search.' : 'No transactions in this month yet.'} action={<Button onClick={() => openTx()}><Plus size={16} /> Add transaction</Button>} /></Card>
      ) : (
        <div className="space-y-4">
          {groups.map(([date, items]) => {
            const net = items.reduce((s, t) => s + (t.type === 'income' ? t.amount : t.type === 'expense' ? -t.amount : 0), 0);
            return (
              <Card key={date} className="p-2">
                <div className="flex items-center justify-between px-2 pt-1 pb-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span>{dayLabel(date)}</span>
                  <span className="tabular">{money(net, { hide, sign: true, decimals: false })}</span>
                </div>
                {items.map((t) => (
                  <TxRow key={t.id} t={t} account={f.accountById.get(t.accountId)} toAccount={f.accountById.get(t.toAccountId)} category={f.categoryById.get(t.categoryId)} loan={f.loanById.get(t.refId)} onClick={() => openTx(t)} />
                ))}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
