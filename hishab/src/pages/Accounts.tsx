import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Plus } from 'lucide-react';
import { useFinance } from '@/lib/finance';
import { money } from '@/lib/format';
import { usePrefs } from '@/state/prefs';
import { AccountForm } from '@/components/AccountForm';
import { LimitBar } from '@/components/CardLimit';
import { cardUse } from '@/lib/cards';
import { ACCOUNT_KINDS } from '@/components/icons';
import { Button, Card, IconBadge, PageHeader, Skeleton } from '@/components/ui';
import type { Account } from '@/lib/schema';

export default function Accounts() {
  const f = useFinance();
  const { hide } = usePrefs();
  const [form, setForm] = useState<{ open: boolean; editing: Account | null }>({ open: false, editing: null });
  const [showArchived, setShowArchived] = useState(false);

  const used = useMemo(() => new Set(f.transactions.flatMap((t) => [t.accountId, t.toAccountId])), [f.transactions]);
  const groups = useMemo(() => ACCOUNT_KINDS.map((k) => ({
    ...k,
    items: f.accounts.filter((a) => a.kind === k.value && (showArchived || !a.archived)),
  })).filter((g) => g.items.length), [f.accounts, showArchived]);

  const assets = f.accounts.filter((a) => !a.archived).reduce((s, a) => { const b = f.balances.get(a.id) ?? 0; return b > 0 ? s + b : s; }, 0);
  const debts = f.accounts.filter((a) => !a.archived).reduce((s, a) => { const b = f.balances.get(a.id) ?? 0; return b < 0 ? s + b : s; }, 0);
  const archivedCount = f.accounts.filter((a) => a.archived).length;

  return (
    <div>
      <PageHeader title="Accounts" subtitle="Banks, cash, mobile wallets, cards & BO accounts" action={<Button onClick={() => setForm({ open: true, editing: null })}><Plus size={16} /> New</Button>} />

      <div className="mb-6 grid grid-cols-3 gap-3">
        <Card><p className="text-xs text-slate-500">Total</p><p className="tabular mt-1 text-lg font-semibold">{money(f.cashTotal, { hide, decimals: false })}</p></Card>
        <Card><p className="text-xs text-slate-500">You have</p><p className="tabular mt-1 text-lg font-semibold text-emerald-600 dark:text-emerald-400">{money(assets, { hide, decimals: false })}</p></Card>
        <Card><p className="text-xs text-slate-500">You owe</p><p className="tabular mt-1 text-lg font-semibold text-rose-600 dark:text-rose-400">{money(debts, { hide, decimals: false })}</p></Card>
      </div>

      {!f.ready ? <Skeleton className="h-64" /> : (
        <div className="space-y-6">
          {groups.map((g) => (
            <section key={g.value}>
              <h2 className="mb-2 flex items-center justify-between px-1 text-sm font-semibold text-slate-500 dark:text-slate-400">
                <span>{g.label}</span>
                <span className="tabular">{money(g.items.reduce((s, a) => s + (f.balances.get(a.id) ?? 0), 0), { hide, decimals: false })}</span>
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {g.items.map((a, i) => {
                  const bal = f.balances.get(a.id) ?? 0;
                  const use = cardUse(a, bal);
                  return (
                    <motion.button key={a.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }} whileTap={{ scale: 0.98 }}
                      onClick={() => setForm({ open: true, editing: a })}
                      className={`rounded-2xl bg-white p-4 text-left ring-1 ring-slate-200/70 transition hover:shadow-md dark:bg-slate-900 dark:ring-slate-800 ${a.archived ? 'opacity-50' : ''}`}>
                      <div className="flex items-center gap-3">
                        <IconBadge icon={a.icon} color={a.color} size={44} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium">{a.name}</div>
                          <div className="truncate text-xs text-slate-500">{[a.provider, a.accountNo && `•• ${a.accountNo.slice(-4)}`, a.archived && 'Archived'].filter(Boolean).join(' · ') || g.label}</div>
                        </div>
                        <div className={`tabular font-semibold ${bal < 0 ? 'text-rose-600 dark:text-rose-400' : ''}`}>{money(bal, { hide })}</div>
                      </div>
                      {use && <LimitBar use={use} hide={hide} className="mt-3" />}
                      {a.kind === 'card' && !use && !a.archived && <p className="mt-2 text-[11px] text-slate-400">Tap to set the credit limit</p>}
                    </motion.button>
                  );
                })}
              </div>
            </section>
          ))}
          {archivedCount > 0 && (
            <button onClick={() => setShowArchived((s) => !s)} className="mx-auto block text-sm text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">
              {showArchived ? 'Hide archived' : `Show ${archivedCount} archived`}
            </button>
          )}
        </div>
      )}

      <AccountForm open={form.open} editing={form.editing} hasTransactions={form.editing ? used.has(form.editing.id) : false} onClose={() => setForm((x) => ({ ...x, open: false }))} />
    </div>
  );
}
