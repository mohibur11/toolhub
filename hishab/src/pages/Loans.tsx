import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Plus, Search, AlertCircle } from 'lucide-react';
import { useFinance } from '@/lib/finance';
import { isOverdue } from '@/lib/loans';
import { dayLabel, money, today } from '@/lib/format';
import { usePrefs } from '@/state/prefs';
import { LoanForm } from '@/components/LoanForm';
import { LoanDetail } from '@/components/LoanDetail';
import { Button, Card, EmptyState, Input, PageHeader, Segmented, Skeleton, cx } from '@/components/ui';
import type { Loan, LoanDirection } from '@/lib/schema';

type Tab = 'lent' | 'borrowed' | 'closed';

export default function Loans() {
  const f = useFinance();
  const { hide } = usePrefs();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>('lent');
  const [q, setQ] = useState('');
  const [form, setForm] = useState<{ open: boolean; editing: Loan | null; dir: LoanDirection }>({ open: false, editing: null, dir: 'lent' });
  const [detail, setDetail] = useState<Loan | null>(null);
  const t0 = today();

  // open a loan from a link (e.g. tapping a loan entry in Activity)
  useEffect(() => {
    const id = params.get('loan');
    if (id && f.ready) {
      const l = f.loanById.get(id);
      if (l) { setDetail(l); setTab(l.status !== 'open' ? 'closed' : l.direction); }
      params.delete('loan'); setParams(params, { replace: true });
    }
  }, [params, f.ready, f.loanById, setParams]);

  const groups = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = f.loans.filter((l) => {
      if (tab === 'closed' ? l.status === 'open' : l.status !== 'open' || l.direction !== tab) return false;
      return !s || [l.party, l.note, l.phone].join(' ').toLowerCase().includes(s);
    });
    const byPerson = new Map<string, Loan[]>();
    for (const l of list) byPerson.set(l.party, [...(byPerson.get(l.party) ?? []), l]);
    const out = [...byPerson.entries()].map(([party, loans]) => ({
      party,
      loans: loans.sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || b.startDate.localeCompare(a.startDate)),
      total: loans.reduce((n, l) => n + (f.loanSum.get(l.id)?.outstanding ?? 0), 0),
      overdue: loans.some((l) => isOverdue(l, f.loanSum.get(l.id)?.outstanding ?? 0, t0)),
    }));
    return out.sort((a, b) => Number(b.overdue) - Number(a.overdue) || b.total - a.total);
  }, [f, tab, q, t0]);

  const people = (dir: LoanDirection) => new Set(f.loans.filter((l) => l.direction === dir && l.status === 'open' && (f.loanSum.get(l.id)?.outstanding ?? 0) > 0).map((l) => l.party)).size;

  return (
    <div>
      <PageHeader title="Loans" subtitle="Money you lent and money you owe" action={<Button onClick={() => setForm({ open: true, editing: null, dir: tab === 'borrowed' ? 'borrowed' : 'lent' })}><Plus size={16} /> New</Button>} />

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Card><p className="text-xs text-slate-500">Others owe you</p><p className="tabular mt-1 text-xl font-semibold text-emerald-600 dark:text-emerald-400">{money(f.receivable, { hide, decimals: false })}</p><p className="text-xs text-slate-400">{people('lent')} people</p></Card>
        <Card><p className="text-xs text-slate-500">You owe</p><p className="tabular mt-1 text-xl font-semibold text-rose-600 dark:text-rose-400">{money(f.payable, { hide, decimals: false })}</p><p className="text-xs text-slate-400">{people('borrowed')} people</p></Card>
        <Card className="col-span-2 sm:col-span-1"><p className="text-xs text-slate-500">Net</p><p className="tabular mt-1 text-xl font-semibold">{money(f.receivable - f.payable, { hide, sign: true, decimals: false })}</p><p className="text-xs text-slate-400">{f.receivable >= f.payable ? 'in your favour' : 'you owe more than you are owed'}</p></Card>
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-[22rem_1fr]">
        <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'lent', label: 'Owed to me' }, { value: 'borrowed', label: 'I owe' }, { value: 'closed', label: 'Settled' }]} />
        <div className="relative">
          <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people…" className="pl-10" />
        </div>
      </div>

      {!f.ready ? <Skeleton className="h-48" /> : groups.length === 0 ? (
        <Card>
          <EmptyState icon="HandCoins" title={tab === 'closed' ? 'Nothing settled yet' : tab === 'lent' ? 'Nobody owes you' : 'You owe nobody'}
            text={tab === 'lent' ? 'Record money you lend to friends, family or colleagues and track every repayment.' : tab === 'borrowed' ? 'Track money you borrowed from people or banks, with due dates and interest.' : 'Fully repaid and written-off loans show up here.'}
            action={tab !== 'closed' ? <Button onClick={() => setForm({ open: true, editing: null, dir: tab })}><Plus size={16} /> {tab === 'lent' ? 'I lent money' : 'I borrowed money'}</Button> : undefined} />
        </Card>
      ) : (
        <div className="space-y-3">
          {groups.map((g, i) => (
            <motion.div key={g.party} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
              <Card className="p-2">
                <div className="flex items-center gap-3 px-2 py-2">
                  <span className={cx('flex h-10 w-10 items-center justify-center rounded-full text-sm font-semibold', tab === 'borrowed' ? 'bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400' : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400')}>
                    {g.party.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 truncate font-semibold">{g.party}{g.overdue && <AlertCircle size={14} className="text-rose-500" />}</div>
                    <div className="text-xs text-slate-500">{g.loans.length} {g.loans.length > 1 ? 'loans' : 'loan'}</div>
                  </div>
                  {tab !== 'closed' && <div className="tabular font-semibold">{money(g.total, { hide })}</div>}
                </div>
                {g.loans.map((l) => {
                  const s = f.loanSum.get(l.id)!;
                  const od = isOverdue(l, s.outstanding, t0);
                  return (
                    <button key={l.id} onClick={() => setDetail(l)} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 pl-[3.75rem] text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/60">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm">{l.note || (l.direction === 'lent' ? 'Lent' : 'Borrowed')} · {money(s.given, { hide, decimals: false })}</div>
                        <div className={cx('text-xs', od ? 'font-medium text-rose-600' : 'text-slate-500')}>
                          {dayLabel(l.startDate)}{l.dueDate ? ` · due ${dayLabel(l.dueDate)}` : ''}{od ? ' · overdue' : ''}{l.status === 'written_off' ? ' · written off' : l.status === 'settled' ? ' · settled' : ''}
                        </div>
                      </div>
                      <div className="w-20">
                        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div className={cx('h-full rounded-full', l.direction === 'lent' ? 'bg-emerald-500' : 'bg-rose-500')} style={{ width: `${s.given ? Math.min(100, (s.returned / s.given) * 100) : 0}%` }} />
                        </div>
                        <div className="tabular mt-1 text-right text-xs text-slate-500">{money(s.outstanding, { hide, decimals: false })} left</div>
                      </div>
                    </button>
                  );
                })}
              </Card>
            </motion.div>
          ))}
        </div>
      )}

      <LoanForm open={form.open} editing={form.editing} defaultDirection={form.dir} onClose={() => setForm((x) => ({ ...x, open: false }))} />
      <LoanDetail loan={detail} onClose={() => setDetail(null)} onEdit={(l) => { setDetail(null); setForm({ open: true, editing: l, dir: l.direction }); }} />
    </div>
  );
}
