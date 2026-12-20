import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Plus, MessageCircle, Trash2, AlertCircle } from 'lucide-react';
import { useFinance } from '@/lib/finance';
import { emiSchedule, type PartyPosition } from '@/lib/emi';
import { deleteEmiPayment } from '@/lib/emiActions';
import { dayLabel, money, monthKey, today } from '@/lib/format';
import { usePrefs } from '@/state/prefs';
import { EmiForm } from '@/components/EmiForm';
import { EmiDetail } from '@/components/EmiDetail';
import { EmiPaymentForm } from '@/components/EmiPaymentForm';
import { Button, Card, EmptyState, IconButton, PageHeader, Segmented, Skeleton, cx } from '@/components/ui';
import { useToast } from '@/components/toast';
import type { Emi } from '@/lib/schema';
import { cardUse } from '@/lib/cards';

type Tab = 'all' | 'people' | 'done';

export default function EmiPage() {
  const f = useFinance();
  const { hide } = usePrefs();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('all');
  const [form, setForm] = useState<{ open: boolean; editing: Emi | null; party?: string }>({ open: false, editing: null });
  const [detail, setDetail] = useState<string | null>(null);
  const [pay, setPay] = useState<{ open: boolean; party: string; emiId?: string }>({ open: false, party: '' });
  const t0 = today(), month = monthKey(t0);

  const positions = useMemo(() => f.emis.map((e) => f.emiByEmi.get(e.id)!).filter(Boolean), [f.emis, f.emiByEmi]);
  const running = positions.filter((p) => p.emi.status === 'active' && p.billedCount < p.emi.tenure);
  const done = positions.filter((p) => !(p.emi.status === 'active' && p.billedCount < p.emi.tenure));
  const thisMonth = running.reduce((s, p) => s + emiSchedule(p.emi, '9999-12-31').filter((x) => x.date.slice(0, 7) === month).reduce((a, x) => a + x.amount, 0), 0);
  const mineThisMonth = running.filter((p) => !p.emi.forWhom.trim()).reduce((s, p) => s + emiSchedule(p.emi, '9999-12-31').filter((x) => x.date.slice(0, 7) === month).reduce((a, x) => a + x.amount, 0), 0);
  const leftToBank = positions.reduce((s, p) => s + emiSchedule(p.emi, t0).filter((x) => !x.billed).reduce((a, x) => a + x.amount, 0), 0);
  const parties = [...f.emiParties.values()].sort((a, b) => b.behind - a.behind || b.outstanding - a.outstanding);
  const byCard = useMemo(() => {
    const m = new Map<string, typeof running>();
    for (const p of running) m.set(p.emi.cardAccountId, [...(m.get(p.emi.cardAccountId) ?? []), p]);
    return [...m.entries()];
  }, [running]);

  function remind(p: PartyPosition) {
    const text = `Assalamu alaikum ${p.name}, a gentle reminder about the EMI: ${money(Math.max(0, p.behind), { decimals: false })} is due so far (total left ${money(p.outstanding, { decimals: false })}). Thank you!`;
    const digits = p.phone.replace(/\D/g, ''); const intl = digits.startsWith('01') ? `88${digits}` : digits;
    window.open(`https://wa.me/${intl}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  }

  return (
    <div>
      <PageHeader title="EMI" subtitle="Card installments — yours and the ones others use" action={<Button onClick={() => setForm({ open: true, editing: null })}><Plus size={16} /> EMI</Button>} />

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card><p className="text-xs text-slate-500">Billed this month</p><p className="tabular mt-1 text-lg font-semibold">{money(thisMonth, { hide, decimals: false })}</p><p className="text-xs text-slate-400">yours {money(mineThisMonth, { hide, decimals: false })}</p></Card>
        <Card><p className="text-xs text-slate-500">Left to pay banks</p><p className="tabular mt-1 text-lg font-semibold">{money(leftToBank, { hide, decimals: false })}</p><p className="text-xs text-slate-400">{running.length} running</p></Card>
        <Card><p className="text-xs text-slate-500">Others owe you</p><p className="tabular mt-1 text-lg font-semibold text-emerald-600 dark:text-emerald-400">{money(f.emiReceivable, { hide, decimals: false })}</p><p className="text-xs text-slate-400">{(() => { const n = parties.filter((p) => p.outstanding > 0).length; return `${n} ${n === 1 ? 'person' : 'people'}`; })()}</p></Card>
        <Card><p className="text-xs text-slate-500">Behind right now</p><p className="tabular mt-1 text-lg font-semibold text-rose-600 dark:text-rose-400">{money(parties.reduce((s, p) => s + Math.max(0, p.behind), 0), { hide, decimals: false })}</p><p className="text-xs text-slate-400">due but not paid to you</p></Card>
      </div>

      {f.emiOrphans.length > 0 && (
        <Card className="mb-5 ring-amber-300/70 dark:ring-amber-500/30">
          <div className="flex items-start gap-3">
            <AlertCircle size={18} className="mt-0.5 shrink-0 text-amber-500" />
            <div className="min-w-0 flex-1 space-y-3">
              <div>
                <h2 className="font-semibold">Payments without an EMI</h2>
                <p className="text-sm text-slate-500">These were recorded for someone who has no EMI here any more (it was deleted). They still count in the account they went into. Add the EMI again and they count towards it, or delete them.</p>
              </div>
              {f.emiOrphans.map((o) => (
                <div key={o.key} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/50">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{o.name} <span className="tabular font-normal text-slate-500">· {money(o.total, { hide, decimals: false })}</span></span>
                    <Button size="sm" onClick={() => setForm({ open: true, editing: null, party: o.name })}><Plus size={14} /> Add EMI for {o.name}</Button>
                  </div>
                  {o.payments.map((t) => (
                    <div key={t.id} className="mt-1 flex items-center justify-between gap-2 text-sm">
                      <span className="min-w-0 truncate text-slate-600 dark:text-slate-300">{dayLabel(t.date)}{f.accountById.get(t.accountId) ? <span className="text-xs text-slate-400"> · into {f.accountById.get(t.accountId)!.name}</span> : null}</span>
                      <span className="flex items-center gap-1">
                        <span className="tabular text-emerald-600 dark:text-emerald-400">{money(t.amount, { hide })}</span>
                        <IconButton label="Delete payment" className="h-7 w-7" onClick={async () => { const undo = await deleteEmiPayment(t); toast({ message: 'Payment deleted', action: { label: 'Undo', run: () => void undo() } }); }}><Trash2 size={13} /></IconButton>
                      </span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}

      <div className="mb-4 sm:w-96"><Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'all', label: 'Running' }, { value: 'people', label: 'By person' }, { value: 'done', label: 'Finished' }]} /></div>

      {!f.ready ? <Skeleton className="h-48" /> : f.emis.length === 0 ? (
        <Card><EmptyState icon="CreditCard" title="No EMIs yet" text="Add EMIs on your credit cards — your own and the ones relatives use. Hishab shows what's billed each month, and who has paid you back." action={<Button onClick={() => setForm({ open: true, editing: null })}><Plus size={16} /> Add an EMI</Button>} /></Card>
      ) : tab === 'all' ? (
        running.length === 0 ? <Card><p className="py-8 text-center text-sm text-slate-400">No running EMIs</p></Card> : (
          <div className="space-y-5">
            {byCard.map(([cardId, list]) => (
              <section key={cardId}>
                <h2 className="mb-2 flex justify-between px-1 text-sm font-semibold text-slate-500 dark:text-slate-400">
                  <span>{f.accountById.get(cardId)?.name ?? 'Card'}</span>
                  <span className="tabular">
                    {money(list.reduce((s, p) => s + p.emi.installment, 0), { hide, decimals: false })} / month
                    {(() => { const u = cardUse(f.accountById.get(cardId), f.balances.get(cardId) ?? 0); return u ? <span className={cx('font-normal', u.available < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-400')}> · {u.available < 0 ? `${money(-u.available, { hide, decimals: false })} over limit` : `${money(u.available, { hide, decimals: false })} limit left`}</span> : null; })()}
                  </span>
                </h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  {list.map((p, i) => (
                    <motion.button key={p.emi.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}
                      onClick={() => setDetail(p.emi.id)} className="rounded-2xl bg-white p-4 text-left ring-1 ring-slate-200/70 transition hover:shadow-md dark:bg-slate-900 dark:ring-slate-800">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate font-medium">{p.emi.item}</div>
                          <div className="truncate text-xs text-slate-500">{p.nextDate ? `next ${dayLabel(p.nextDate)}` : 'all billed'}</div>
                        </div>
                        <div className="text-right">
                          <div className="tabular font-semibold">{money(p.emi.installment, { hide, decimals: false })}</div>
                          <div className="text-xs text-slate-400">{p.billedCount}/{p.emi.tenure}</div>
                        </div>
                      </div>
                      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-full rounded-full bg-amber-500" style={{ width: `${(p.billedCount / p.emi.tenure) * 100}%` }} /></div>
                      {p.emi.forWhom.trim() && (
                        <div className="mt-2 flex items-center justify-between text-xs">
                          <span className="rounded-full bg-violet-50 px-2 py-0.5 font-medium text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">for {p.emi.forWhom}</span>
                          {p.behind > 0.5 ? <span className="flex items-center gap-1 font-medium text-rose-600"><AlertCircle size={12} /> behind {money(p.behind, { hide, decimals: false })}</span>
                            : <span className="text-emerald-600 dark:text-emerald-400">up to date</span>}
                        </div>
                      )}
                    </motion.button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )
      ) : tab === 'people' ? (
        parties.length === 0 ? <Card><EmptyState icon="Users" title="Nobody else uses your cards" text="When you add an EMI “For someone else”, they show up here with what they owe and every payment they make." /></Card> : (
          <div className="space-y-4">
            {parties.map((p) => (
              <Card key={p.key} className="p-0">
                <div className="flex items-center gap-3 p-4">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-violet-50 text-sm font-semibold text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">{p.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{p.name}</div>
                    <div className="text-xs text-slate-500">{p.emis.length} EMI{p.emis.length > 1 ? 's' : ''} · paid {money(p.paid + p.unallocated, { hide, decimals: false })} of {money(p.total, { hide, decimals: false })}</div>
                  </div>
                  <div className="text-right">
                    <div className="tabular font-semibold">{money(p.outstanding, { hide, decimals: false })}</div>
                    <div className={cx('text-xs font-medium', p.behind > 0.5 ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400')}>{p.behind > 0.5 ? `behind ${money(p.behind, { hide, decimals: false })}` : p.behind < -0.5 ? `ahead ${money(-p.behind, { hide, decimals: false })}` : 'up to date'}</div>
                  </div>
                </div>
                <div className="mx-4 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div className="h-full rounded-full bg-violet-500" style={{ width: `${p.total ? Math.min(100, ((p.paid + p.unallocated) / p.total) * 100) : 0}%` }} />
                </div>
                <div className="flex flex-wrap gap-2 p-4">
                  <Button size="sm" onClick={() => setPay({ open: true, party: p.name })}><Plus size={14} /> Payment</Button>
                  {p.behind > 0.5 && <Button size="sm" variant="secondary" onClick={() => remind(p)}><MessageCircle size={14} /> Remind</Button>}
                  <Button size="sm" variant="ghost" onClick={() => setForm({ open: true, editing: null, party: p.name })}>+ EMI for {p.name.split(' ')[0]}</Button>
                </div>
                <div className="border-t border-slate-100 px-2 py-1 dark:border-slate-800">
                  {p.emis.map((x) => (
                    <button key={x.emi.id} onClick={() => setDetail(x.emi.id)} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60">
                      <span className="flex-1 truncate text-sm">{x.emi.item}<span className="block text-xs text-slate-500">{f.accountById.get(x.emi.cardAccountId)?.name} · {x.billedCount}/{x.emi.tenure} billed</span></span>
                      <span className="tabular text-right text-sm">{money(x.outstanding, { hide, decimals: false })}<span className="block text-xs text-slate-400">left</span></span>
                    </button>
                  ))}
                </div>
                {p.payments.length > 0 && (
                  <div className="border-t border-slate-100 px-4 py-3 dark:border-slate-800">
                    <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">Who paid when</h3>
                    {p.payments.slice(0, 8).map((t) => (
                      <div key={t.id} className="flex items-center gap-2 py-1 text-sm">
                        <span className="w-28 text-slate-500">{dayLabel(t.date)}</span>
                        <span className="flex-1 truncate text-xs text-slate-400">{f.accountById.get(t.accountId)?.name ?? 'Not tracked'}{t.refType === 'emi' && ` · ${f.emis.find((e) => e.id === t.refId)?.item ?? ''}`}</span>
                        <span className="tabular font-medium text-emerald-600 dark:text-emerald-400">{money(t.amount, { hide })}</span>
                        <IconButton label="Delete payment" className="h-7 w-7 opacity-50 hover:opacity-100" onClick={async () => { const undo = await deleteEmiPayment(t); toast({ message: 'Payment deleted', action: { label: 'Undo', run: () => void undo() } }); }}><Trash2 size={13} /></IconButton>
                      </div>
                    ))}
                    {p.unallocated > 0.5 && <p className="mt-1 text-xs text-emerald-600">{money(p.unallocated, { hide })} paid beyond all EMIs (credit).</p>}
                  </div>
                )}
              </Card>
            ))}
          </div>
        )
      ) : (
        done.length === 0 ? <Card><p className="py-8 text-center text-sm text-slate-400">No finished EMIs yet</p></Card> : (
          <Card className="p-2">
            {done.map((p) => (
              <button key={p.emi.id} onClick={() => setDetail(p.emi.id)} className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60">
                <span className="flex-1 truncate text-sm font-medium">{p.emi.item}<span className="block text-xs font-normal text-slate-500">{f.accountById.get(p.emi.cardAccountId)?.name}{p.emi.forWhom && ` · for ${p.emi.forWhom}`}{p.emi.status === 'settled' && ' · settled early'}</span></span>
                <span className="tabular text-sm">{money(p.total, { hide, decimals: false })}{p.emi.forWhom && p.outstanding > 0.5 && <span className="block text-xs text-rose-600">{money(p.outstanding, { hide, decimals: false })} unpaid</span>}</span>
              </button>
            ))}
          </Card>
        )
      )}

      <EmiForm open={form.open} editing={form.editing} presetParty={form.party} onClose={() => setForm((x) => ({ ...x, open: false }))} />
      <EmiDetail id={detail} onClose={() => setDetail(null)} onEdit={(e) => { setDetail(null); setForm({ open: true, editing: e }); }} onPay={(party, emiId) => { setDetail(null); setPay({ open: true, party, emiId }); }} />
      <EmiPaymentForm open={pay.open} party={pay.party} emiId={pay.emiId} onClose={() => setPay((x) => ({ ...x, open: false }))} />
    </div>
  );
}
