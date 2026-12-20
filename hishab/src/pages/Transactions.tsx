import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Plus, Search, X } from 'lucide-react';
import { useFinance, monthTotals } from '@/lib/finance';
import { dayLabel, money, monthKey, monthLabel, shiftMonth, today } from '@/lib/format';
import { usePrefs } from '@/state/prefs';
import { useQuickAdd } from '@/components/Layout';
import { Button, Card, EmptyState, IconButton, Input, PageHeader, Select, Segmented, Skeleton } from '@/components/ui';
import { TxRow } from '@/components/TxRow';
import type { Transaction, TxType } from '@/lib/schema';
import { hasTag, parseTags, tagList, useCreatedTags } from '@/lib/tags';
import { cx } from '@/components/ui';

type Scope = 'month' | 'all';

export default function Transactions() {
  const f = useFinance();
  const { hide } = usePrefs();
  const { openTx } = useQuickAdd();
  const [month, setMonth] = useState(monthKey(today()));
  const [type, setType] = useState<'all' | TxType>('all');
  const [account, setAccount] = useState('');
  const [q, setQ] = useState('');
  // category and tag filters (also set by links: #/transactions?cat=<id>&tag=<name>)
  const [params, setParams] = useSearchParams();
  const cat = params.get('cat') ?? '';
  const tag = params.get('tag') ?? '';
  const [scope, setScope] = useState<Scope>(params.get('all') ? 'all' : 'month');
  const setFilter = (k: 'cat' | 'tag', v: string) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });
  const createdTags = useCreatedTags();
  const tags = useMemo(() => tagList(f.transactions, createdTags), [f.transactions, createdTags]);
  const catName = f.categoryById.get(cat)?.name;

  /** Every filter except the month: shared by the list and the totals. */
  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (t: Transaction) => {
      if (type !== 'all' && !(t.type === type || (type === 'transfer' && t.type.startsWith('loan')))) return false;
      if (account && t.accountId !== account && t.toAccountId !== account) return false;
      if (cat && t.categoryId !== cat) return false;
      if (tag && !hasTag(t, tag)) return false;
      if (s) {
        const hay = [t.note, t.payee, f.loanById.get(t.refId)?.party, f.categoryById.get(t.categoryId)?.name, f.accountById.get(t.accountId)?.name, String(t.amount), parseTags(t.tags).join(' ')].join(' ').toLowerCase();
        if (!hay.includes(s)) return false;
      }
      return true;
    };
  }, [f, type, account, cat, tag, q]);
  // "All time" applies while a category or tag is chosen; a search always looks at every month
  const allTimeView = scope === 'all' && !!(cat || tag);
  const allMonths = allTimeView || !!q.trim();
  const filtered = useMemo(() => f.transactions.filter((t) => (allMonths || t.date.startsWith(month)) && matches(t)), [f.transactions, month, allMonths, matches]);

  /** Totals for the chosen category / tag: this month and all time. */
  const sums = useMemo(() => {
    if (!cat && !tag) return null;
    const add = (list: Transaction[]) => list.reduce((a, t) => {
      if (t.type === 'expense') a.spent += t.amount; else if (t.type === 'income') a.received += t.amount;
      a.count++; return a;
    }, { spent: 0, received: 0, count: 0 });
    const all = f.transactions.filter(matches);
    return { month: add(all.filter((t) => t.date.startsWith(month))), all: add(all) };
  }, [f.transactions, matches, month, cat, tag]);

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
        {allTimeView ? <span className="h-10 w-10" /> : <IconButton label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft size={18} /></IconButton>}
        <div className="text-center">
          <div className="font-semibold">{allTimeView ? 'All time' : monthLabel(month)}</div>
          {allTimeView ? <div className="text-xs text-slate-500">every month, filtered below</div> : (
            <div className="tabular text-xs text-slate-500">
              <span className="text-emerald-600 dark:text-emerald-400">{money(totals.income, { hide, decimals: false })}</span>
              {' · '}
              <span className="text-rose-600 dark:text-rose-400">{money(-totals.expense, { hide, decimals: false })}</span>
            </div>
          )}
        </div>
        {allTimeView ? <span className="h-10 w-10" /> : <IconButton label="Next month" onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight size={18} /></IconButton>}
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

      <div className="mb-4 grid grid-cols-2 gap-3 sm:w-[32rem]">
        <Select aria-label="Category" value={cat} onChange={(e) => setFilter('cat', e.target.value)} className={cx(cat && 'ring-2 ring-brand-500')}>
          <option value="">All categories</option>
          {(['expense', 'income'] as const).map((k) => (
            <optgroup key={k} label={k === 'expense' ? 'Spending' : 'Income'}>
              {f.categories.filter((c) => c.kind === k && (!c.archived || c.id === cat)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </optgroup>
          ))}
        </Select>
        <Select aria-label="Tag" value={tags.find((t) => t.key === tag.toLowerCase())?.name ?? tag} onChange={(e) => setFilter('tag', e.target.value)} className={cx(tag && 'ring-2 ring-brand-500')}>
          <option value="">All tags</option>
          {tags.map((t) => <option key={t.key} value={t.name}>#{t.name} ({t.count})</option>)}
          {tag && !tags.some((t) => t.key === tag.toLowerCase()) && <option value={tag}>#{tag}</option>}
        </Select>
      </div>

      {sums && (
        <Card className="mb-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-slate-500">{[catName, tag && `#${tags.find((t) => t.key === tag.toLowerCase())?.name ?? tag}`].filter(Boolean).join(' + ')}</p>
              {(() => { const x = scope === 'all' ? sums.all : sums.month; return (
                <p className="tabular mt-1 text-lg font-semibold">
                  {x.spent > 0 || !x.received ? <span className="text-rose-600 dark:text-rose-400">{money(x.spent, { hide, decimals: false })} spent</span> : null}
                  {x.received > 0 && <span className="text-emerald-600 dark:text-emerald-400">{x.spent > 0 ? ' · ' : ''}{money(x.received, { hide, decimals: false })} received</span>}
                  <span className="text-sm font-normal text-slate-500"> · {x.count} {x.count === 1 ? 'entry' : 'entries'} {scope === 'all' ? 'in all' : `in ${monthLabel(month)}`}</span>
                </p>
              ); })()}
              <p className="tabular text-xs text-slate-400">{scope === 'all' ? `${monthLabel(month)}: ${money(sums.month.spent || sums.month.received, { hide, decimals: false })}` : `All time: ${money(sums.all.spent || sums.all.received, { hide, decimals: false })} (${sums.all.count})`}</p>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-44"><Segmented<Scope> value={scope} onChange={setScope} options={[{ value: 'month', label: 'Month' }, { value: 'all', label: 'All time' }]} /></div>
              <IconButton label="Clear category and tag" onClick={() => { setParams({}, { replace: true }); setScope('month'); }}><X size={16} /></IconButton>
            </div>
          </div>
        </Card>
      )}

      {!f.ready ? <Skeleton className="h-64" /> : groups.length === 0 ? (
        <Card><EmptyState icon="Inbox" title="Nothing here" text={q || cat || tag ? `No transactions match${allMonths ? '' : ` in ${monthLabel(month)}`}.` : 'No transactions in this month yet.'} action={<Button onClick={() => openTx()}><Plus size={16} /> Add transaction</Button>} /></Card>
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
