import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowDownLeft, ArrowUpRight, ChevronRight, Plus, PiggyBank } from 'lucide-react';
import { useFinance, monthTotals } from '@/lib/finance';
import { money, moneyCompact, today, monthKey, monthLabel } from '@/lib/format';
import { usePrefs } from '@/state/prefs';
import { useAuth } from '@/state/auth';
import { useQuickAdd } from '@/components/Layout';
import { Card, IconBadge, Skeleton, EmptyState, Button } from '@/components/ui';
import { TxRow } from '@/components/TxRow';
import { isOverdue } from '@/lib/loans';
import { emiSchedule } from '@/lib/emi';
import { useRows } from '@/lib/repo';
import { dueManual, postNow } from '@/lib/recurring';
import type { Budget, Recurring } from '@/lib/schema';

const greet = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

export default function Dashboard() {
  const f = useFinance();
  const { hide } = usePrefs();
  const { session } = useAuth();
  const { openTx } = useQuickAdd();
  const month = monthKey(today());
  const m = useMemo(() => monthTotals(f.transactions, month), [f.transactions, month]);
  const topCats = useMemo(() => [...m.byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5), [m]);
  const recurring = useRows<Recurring>('recurring');
  const due = dueManual(recurring ?? []);
  const budgets = useRows<Budget>('budgets');
  const budgetRows = (budgets ?? []).filter((b) => b.month === month && b.limit > 0).map((b) => ({ ...b, spent: m.byCat.get(b.categoryId) ?? 0 })).sort((a, b) => b.spent / b.limit - a.spent / a.limit);
  const emiRunning = f.emis.filter((e) => e.status === 'active' && (f.emiByEmi.get(e.id)?.billedCount ?? 0) < e.tenure);
  const emiThisMonth = emiRunning.reduce((s, e) => s + emiSchedule(e, '9999-12-31').filter((x) => x.date.startsWith(month)).reduce((a, x) => a + x.amount, 0), 0);
  const emiBehind = [...f.emiParties.values()].filter((p) => p.behind > 0.5);
  const overdueCount = f.loans.filter((l) => isOverdue(l, f.loanSum.get(l.id)?.outstanding ?? 0, today())).length;
  const savingsRate = m.income > 0 ? Math.round((m.net / m.income) * 100) : null;

  if (!f.ready) return <div className="space-y-4"><Skeleton className="h-8 w-48" /><Skeleton className="h-40" /><div className="grid grid-cols-2 gap-3"><Skeleton className="h-24" /><Skeleton className="h-24" /></div></div>;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-slate-500 dark:text-slate-400">{greet()},</p>
        <h1 className="text-2xl font-semibold tracking-tight">{session?.user.name?.split(' ')[0] ?? 'there'}</h1>
      </div>

      {/* Net worth */}
      <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }}
        className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-600 via-emerald-600 to-teal-700 p-6 text-white shadow-xl shadow-emerald-700/20">
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10 blur-2xl" />
        <p className="text-sm text-emerald-50/80">Net worth</p>
        <p className="tabular mt-1 text-4xl font-semibold tracking-tight">{money(f.netWorth, { hide, decimals: false })}</p>
        <p className="mt-1 text-sm text-emerald-50/80">
          {f.accounts.filter((a) => !a.archived).length} accounts{f.investments ? ` · invested ${moneyCompact(f.investments, hide)}` : ''}{f.receivable || f.payable ? ` · loans ${money(f.receivable - f.payable, { hide, sign: true, decimals: false })}` : ''}
        </p>
        <div className="mt-5 flex gap-2">
          <button onClick={() => openTx(null, 'expense')} className="rounded-xl bg-white/15 px-3.5 py-2 text-sm font-medium backdrop-blur transition hover:bg-white/25">− Expense</button>
          <button onClick={() => openTx(null, 'income')} className="rounded-xl bg-white/15 px-3.5 py-2 text-sm font-medium backdrop-blur transition hover:bg-white/25">+ Income</button>
          <button onClick={() => openTx(null, 'transfer')} className="rounded-xl bg-white/15 px-3.5 py-2 text-sm font-medium backdrop-blur transition hover:bg-white/25">⇄ Transfer</button>
        </div>
      </motion.div>

      {/* This month */}
      <div>
        <h2 className="mb-3 text-sm font-semibold text-slate-500 dark:text-slate-400">{monthLabel(month)}</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Stat label="Income" value={moneyCompact(m.income, hide)} icon={<ArrowDownLeft size={16} />} tone="emerald" />
          <Stat label="Spent" value={moneyCompact(m.expense, hide)} icon={<ArrowUpRight size={16} />} tone="rose" />
          <Stat className="col-span-2 sm:col-span-1" label="Saved" value={moneyCompact(m.net, hide)} icon={<PiggyBank size={16} />} tone="sky" extra={savingsRate !== null ? `${savingsRate}% of income` : undefined} />
        </div>
      </div>

      {due.length > 0 && (
        <Card className="ring-amber-300 dark:ring-amber-700/60">
          <div className="mb-1 flex items-center justify-between"><h2 className="font-semibold">Waiting for you</h2><Link to="/recurring" className="text-sm text-brand-600 dark:text-brand-400">Repeating</Link></div>
          {due.slice(0, 4).map((r) => (
            <div key={r.id} className="flex items-center gap-3 py-1.5">
              <span className="flex-1 truncate text-sm">{r.payee || f.categoryById.get(r.categoryId)?.name} · {money(r.amount, { hide })}</span>
              <Button size="sm" onClick={() => void postNow(r)}>Add</Button>
            </div>
          ))}
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Recent */}
        <Card className="lg:col-span-3">
          <div className="mb-2 flex items-center justify-between px-2">
            <h2 className="font-semibold">Recent activity</h2>
            <Link to="/transactions" className="flex items-center text-sm text-brand-600 dark:text-brand-400">See all <ChevronRight size={16} /></Link>
          </div>
          {f.transactions.length === 0 ? (
            <EmptyState icon="Inbox" title="No transactions yet" text="Add your first expense or income — it takes three taps." action={<Button onClick={() => openTx()}><Plus size={16} /> Add transaction</Button>} />
          ) : (
            f.transactions.filter((t) => t.date <= today()).slice(0, 7).map((t) => (
              <TxRow key={t.id} t={t} account={f.accountById.get(t.accountId)} toAccount={f.accountById.get(t.toAccountId)} category={f.categoryById.get(t.categoryId)} loan={f.loanById.get(t.refId)} onClick={() => openTx(t)} showDate />
            ))
          )}
        </Card>

        <div className="space-y-6 lg:col-span-2">
          {/* Top spending */}
          <Card>
            <h2 className="mb-3 font-semibold">Where it went</h2>
            {topCats.length === 0 ? <p className="py-6 text-center text-sm text-slate-400">No spending this month yet</p> : (
              <div className="space-y-3">
                {topCats.map(([cid, amt], i) => {
                  const c = f.categoryById.get(cid);
                  const pct = m.expense ? (amt / m.expense) * 100 : 0;
                  return (
                    <div key={cid}>
                      <div className="mb-1 flex items-center justify-between text-sm">
                        <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: c?.color }} />{c?.name ?? '—'}</span>
                        <span className="tabular text-slate-500">{money(amt, { hide, decimals: false })}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <motion.div className="h-full rounded-full" style={{ background: c?.color }} initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ delay: 0.1 + i * 0.06, duration: 0.6, ease: 'easeOut' }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Budgets */}
          {budgetRows.length > 0 && (
            <Card>
              <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Budgets</h2><Link to="/budgets" className="flex items-center text-sm text-brand-600 dark:text-brand-400">All <ChevronRight size={16} /></Link></div>
              <div className="space-y-3">
                {budgetRows.slice(0, 4).map((b) => (
                  <div key={b.id}>
                    <div className="mb-1 flex justify-between text-sm"><span>{f.categoryById.get(b.categoryId)?.name}</span><span className="tabular text-slate-500">{money(b.spent, { hide, decimals: false })} / {money(b.limit, { hide, decimals: false })}</span></div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className={`h-full rounded-full ${b.spent > b.limit ? 'bg-rose-500' : b.spent > b.limit * 0.85 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${Math.min(100, (b.spent / b.limit) * 100)}%` }} /></div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* EMI */}
          {emiRunning.length > 0 && (
            <Card>
              <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">EMI</h2><Link to="/emi" className="flex items-center text-sm text-brand-600 dark:text-brand-400">Open <ChevronRight size={16} /></Link></div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-amber-50 p-3 dark:bg-amber-500/10"><p className="text-xs text-amber-800 dark:text-amber-300">Billed this month</p><p className="tabular font-semibold text-amber-800 dark:text-amber-300">{money(emiThisMonth, { hide, decimals: false })}</p></div>
                <div className="rounded-xl bg-violet-50 p-3 dark:bg-violet-500/10"><p className="text-xs text-violet-800 dark:text-violet-300">Others owe you</p><p className="tabular font-semibold text-violet-800 dark:text-violet-300">{money(f.emiReceivable, { hide, decimals: false })}</p></div>
              </div>
              {emiBehind.length > 0 && <p className="mt-3 text-xs font-medium text-rose-600">{emiBehind.map((p) => p.name).join(', ')} {emiBehind.length > 1 ? 'are' : 'is'} behind on EMI payments</p>}
            </Card>
          )}

          {/* Loans */}
          {(f.receivable > 0 || f.payable > 0) && (
            <Card>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-semibold">Loans</h2>
                <Link to="/loans" className="flex items-center text-sm text-brand-600 dark:text-brand-400">Open <ChevronRight size={16} /></Link>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-emerald-50 p-3 dark:bg-emerald-500/10"><p className="text-xs text-emerald-700 dark:text-emerald-300">Owed to you</p><p className="tabular font-semibold text-emerald-700 dark:text-emerald-300">{money(f.receivable, { hide, decimals: false })}</p></div>
                <div className="rounded-xl bg-rose-50 p-3 dark:bg-rose-500/10"><p className="text-xs text-rose-700 dark:text-rose-300">You owe</p><p className="tabular font-semibold text-rose-700 dark:text-rose-300">{money(f.payable, { hide, decimals: false })}</p></div>
              </div>
              {overdueCount > 0 && <p className="mt-3 text-xs font-medium text-rose-600">{overdueCount} overdue — consider a gentle reminder</p>}
            </Card>
          )}

          {/* Accounts */}
          <Card>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-semibold">Accounts</h2>
              <Link to="/accounts" className="flex items-center text-sm text-brand-600 dark:text-brand-400">Manage <ChevronRight size={16} /></Link>
            </div>
            {f.accounts.filter((a) => !a.archived).slice(0, 6).map((a) => (
              <div key={a.id} className="flex items-center gap-3 py-2">
                <IconBadge icon={a.icon} color={a.color} size={34} />
                <span className="flex-1 truncate text-sm font-medium">{a.name}</span>
                <span className="tabular text-sm font-semibold">{money(f.balances.get(a.id) ?? 0, { hide, decimals: false })}</span>
              </div>
            ))}
          </Card>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, icon, tone, extra, className = '' }: { label: string; value: string; icon: React.ReactNode; tone: 'emerald' | 'rose' | 'sky'; extra?: string; className?: string }) {
  const t = { emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400', rose: 'bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400', sky: 'bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-400' }[tone];
  return (
    <Card className={className}>
      <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400"><span className={`flex h-7 w-7 items-center justify-center rounded-lg ${t}`}>{icon}</span>{label}</div>
      <div className="tabular mt-2 text-xl font-semibold tracking-tight">{value}</div>
      {extra && <div className="text-xs text-slate-400">{extra}</div>}
    </Card>
  );
}
