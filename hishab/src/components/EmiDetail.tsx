import { useState } from 'react';
import { AlertCircle, CheckCircle2, Circle, CircleDot, Pencil, Trash2, Lock, RotateCcw, X } from 'lucide-react';
import { Button, Field, Input, Sheet, IconButton, cx } from './ui';
import { useToast } from './toast';
import { useFinance } from '@/lib/finance';
import { coverage, emiSchedule, type CoverRow } from '@/lib/emi';
import { deleteEmi, settleEmi, reopenEmi } from '@/lib/emiActions';
import { dayLabel, money, today } from '@/lib/format';
import { usePrefs } from '@/state/prefs';
import type { Emi } from '@/lib/schema';

export function EmiDetail({ id, onClose, onEdit, onPay }: { id: string | null; onClose(): void; onEdit(e: Emi): void; onPay(party: string, emiId: string): void }) {
  const f = useFinance();
  const { hide } = usePrefs();
  const toast = useToast();
  const [settling, setSettling] = useState(false);
  const [sDate, setSDate] = useState(today());
  const pos = id ? f.emiByEmi.get(id) : undefined;
  if (!pos) return <Sheet open={false} onClose={onClose} title="">{null}</Sheet>;
  const e = pos.emi;
  const t0 = today();
  const sched = emiSchedule(e, t0);
  const other = !!e.forWhom.trim();
  const billedAmt = sched.filter((x) => x.billed).reduce((s, x) => s + x.amount, 0);
  const card = f.accountById.get(e.cardAccountId);
  const cover = other ? coverage(e, pos.paid, t0) : [];
  const who = e.forWhom.trim();
  const coverText = (x: CoverRow) => {
    const bank = x.billed ? 'Billed to card' : 'Upcoming';
    if (x.state === 'paid') return `${bank} · ${x.billed ? 'paid' : 'paid ahead'}`;
    if (x.state === 'part') return `${bank} · ${money(x.covered, { hide, decimals: false })} of ${money(x.amount, { hide, decimals: false })} paid`;
    return x.state === 'unpaid' ? `${bank} · not paid yet` : bank;
  };

  async function remove() {
    const { undo, payments } = await deleteEmi(e);
    toast({ message: payments ? `EMI and ${payments} payment${payments > 1 ? 's' : ''} deleted` : 'EMI deleted', action: { label: 'Undo', run: () => void undo() } });
    onClose();
  }

  return (
    <Sheet open={!!id} onClose={() => { setSettling(false); onClose(); }} title={e.item}
      footer={other && pos.outstanding > 0 ? <Button size="lg" className="w-full" onClick={() => onPay(e.forWhom, e.id)}>Record payment from {e.forWhom}</Button> : undefined}>
      <div className="space-y-5">
        <p className="-mt-2 text-sm text-slate-500">{[card?.name, e.merchant, dayLabel(e.purchaseDate), other && `for ${e.forWhom}`].filter(Boolean).join(' · ')}</p>

        <div className={cx('rounded-2xl p-5 text-white', other ? 'bg-gradient-to-br from-violet-600 to-fuchsia-700' : 'bg-gradient-to-br from-amber-500 to-orange-600')}>
          <p className="text-sm text-white/80">{e.status === 'settled' ? `Settled early ${dayLabel(e.settledDate)}` : `${pos.billedCount} of ${e.tenure} installments billed`}</p>
          <p className="tabular mt-1 text-3xl font-semibold">{money(e.installment, { hide })}<span className="text-base font-normal text-white/80"> / month</span></p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/25"><div className="h-full rounded-full bg-white" style={{ width: `${(pos.billedCount / e.tenure) * 100}%` }} /></div>
          <div className="mt-2 flex justify-between text-xs text-white/80"><span>{money(billedAmt, { hide, decimals: false })} billed</span><span>{money(pos.total, { hide, decimals: false })} total</span></div>
        </div>

        {other && (
          <div className="grid grid-cols-3 gap-2 text-center text-sm">
            <div className="rounded-xl bg-slate-50 p-2 dark:bg-slate-800/50"><div className="text-[11px] uppercase text-slate-500">Paid you</div><div className="tabular font-semibold text-emerald-600 dark:text-emerald-400">{money(pos.paid, { hide, decimals: false })}</div></div>
            <div className="rounded-xl bg-slate-50 p-2 dark:bg-slate-800/50"><div className="text-[11px] uppercase text-slate-500">Due so far</div><div className="tabular font-semibold">{money(pos.dueSoFar, { hide, decimals: false })}</div></div>
            <div className="rounded-xl bg-slate-50 p-2 dark:bg-slate-800/50"><div className="text-[11px] uppercase text-slate-500">{pos.behind > 0 ? 'Behind' : 'Ahead'}</div><div className={cx('tabular font-semibold', pos.behind > 0 ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400')}>{money(Math.abs(pos.behind), { hide, decimals: false })}</div></div>
          </div>
        )}

        {settling && (
          <div className="space-y-3 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200 dark:bg-slate-800/50 dark:ring-slate-700">
            <div className="flex items-center justify-between"><span className="text-sm font-semibold">Settle early</span><IconButton label="Cancel" onClick={() => setSettling(false)}><X size={16} /></IconButton></div>
            <p className="text-sm text-slate-500">All remaining installments are billed on this date.</p>
            <Field label="Date"><Input type="date" value={sDate} onChange={(ev) => setSDate(ev.target.value)} /></Field>
            <Button className="w-full" onClick={() => void settleEmi(e, sDate).then(() => { toast({ message: 'Marked as settled' }); setSettling(false); })}>Save</Button>
          </div>
        )}

        {other ? (
          <section>
            <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">Installments</h3>
            <p className="mb-2 text-xs text-slate-500">Your bank bills these to the card on fixed dates. {who} can pay you any amount, on any day: each payment fills them from the oldest.</p>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {cover.map((x) => (
                <div key={x.n} className="flex items-center gap-3 py-2" data-state={x.state}>
                  {x.state === 'paid' ? <CheckCircle2 size={17} className="shrink-0 text-emerald-500" />
                    : x.state === 'part' ? <CircleDot size={17} className="shrink-0 text-amber-500" />
                      : x.state === 'unpaid' ? <AlertCircle size={17} className="shrink-0 text-rose-500" />
                        : <Circle size={17} className="shrink-0 text-slate-300 dark:text-slate-600" />}
                  <span className="w-8 shrink-0 text-xs text-slate-400">{x.fee ? 'Fee' : `#${x.n}`}</span>
                  <span className="min-w-0 flex-1">
                    <span className={cx('block text-sm', x.date.slice(0, 7) === t0.slice(0, 7) && 'font-semibold')}>{dayLabel(x.date)}{x.date.slice(0, 7) === t0.slice(0, 7) && ' · this month'}</span>
                    <span className={cx('block text-xs', x.state === 'unpaid' ? 'text-rose-600 dark:text-rose-400' : x.state === 'part' ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400')}>{coverText(x)}</span>
                  </span>
                  <span className="tabular text-sm">{money(x.amount, { hide })}</span>
                </div>
              ))}
            </div>
          </section>
        ) : (
        <section>
          <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">Installments</h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {sched.map((x) => (
              <div key={x.n} className="flex items-center gap-3 py-2">
                {x.billed ? <CheckCircle2 size={17} className="text-emerald-500" /> : <Circle size={17} className="text-slate-300 dark:text-slate-600" />}
                <span className="w-8 text-xs text-slate-400">#{x.n}</span>
                <span className={cx('flex-1 text-sm', x.date.slice(0, 7) === t0.slice(0, 7) && 'font-semibold')}>{dayLabel(x.date)}{x.date.slice(0, 7) === t0.slice(0, 7) && ' · this month'}</span>
                <span className="tabular text-sm">{money(x.amount, { hide })}</span>
              </div>
            ))}
            {e.fee > 0 && <div className="flex items-center gap-3 py-2 text-sm text-slate-500"><span className="w-[17px]" /><span className="w-8" /><span className="flex-1">Processing fee</span><span className="tabular">{money(e.fee, { hide })}</span></div>}
          </div>
        </section>
        )}

        {other && pos.payments.length > 0 && (
          <section>
            <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">Payments from {who} for this EMI</h3>
            {pos.payments.map((p, i) => (
              <div key={i} className="flex justify-between gap-3 py-1.5 text-sm">
                <span className="min-w-0">
                  {dayLabel(p.tx.date)}
                  <span className="text-xs text-slate-400">
                    {f.accountById.get(p.tx.accountId) ? ` · into ${f.accountById.get(p.tx.accountId)!.name}` : ''}
                    {p.amount < p.tx.amount && ` · part of ${money(p.tx.amount, { hide, decimals: false })}`}
                  </span>
                </span>
                <span className="tabular shrink-0 text-emerald-600 dark:text-emerald-400">{money(p.amount, { hide })}</span>
              </div>
            ))}
          </section>
        )}

        <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
          <Button size="sm" variant="secondary" onClick={() => onEdit(e)}><Pencil size={14} /> Edit</Button>
          {e.status === 'settled'
            ? <Button size="sm" variant="secondary" onClick={() => void reopenEmi(e)}><RotateCcw size={14} /> Undo settle</Button>
            : pos.billedCount < e.tenure && <Button size="sm" variant="secondary" onClick={() => { setSDate(today()); setSettling(true); }}><Lock size={14} /> Settled early</Button>}
          <Button size="sm" variant="danger" onClick={() => void remove()}><Trash2 size={14} /> Delete</Button>
        </div>
      </div>
    </Sheet>
  );
}
