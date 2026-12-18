import { AmountInput } from './AmountInput';
import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Circle, Clock, Pencil, Trash2, Lock, RotateCcw, X } from 'lucide-react';
import { Button, Field, Input, Select, Sheet, IconButton, cx } from './ui';
import { useToast } from './toast';
import { useFinance } from '@/lib/finance';
import { schedule, kindInfo, FREQ_LABEL, depositedBy, dpsInstallmentsBy, type ScheduledPayout } from '@/lib/fixed';
import { markReceived, unmarkReceived, closeFixed, reopenFixed, deleteFixed } from '@/lib/investActions';
import { dayLabel, money, parseAmount, today } from '@/lib/format';
import { usePrefs } from '@/state/prefs';
import type { FixedIncome } from '@/lib/schema';

export function FixedDetail({ id, onClose, onEdit }: { id: string | null; onClose(): void; onEdit(fi: FixedIncome): void }) {
  const f = useFinance();
  const { hide } = usePrefs();
  const toast = useToast();
  const fi = id ? f.fixed.find((x) => x.id === id) : undefined;
  const sched = useMemo(() => (fi ? schedule(fi, f.payouts) : []), [fi, f.payouts]);
  const [marking, setMarking] = useState<ScheduledPayout | null>(null);
  const [closing, setClosing] = useState(false);
  const [form, setForm] = useState({ gross: '', tax: '', date: today(), accountId: '', amount: '' });
  const t0 = today();

  if (!fi) return <Sheet open={false} onClose={onClose} title="">{null}</Sheet>;
  const k = kindInfo(fi.kind);
  const deposited = depositedBy(fi, t0 < fi.maturityDate ? t0 : fi.maturityDate);
  const received = sched.filter((s) => s.received);
  const gotNet = received.reduce((s, p) => s + (p.received?.net ?? 0), 0);
  const gotTax = received.reduce((s, p) => s + (p.received?.tax ?? 0), 0);
  const expectedLeft = sched.filter((s) => !s.received).reduce((s, p) => s + p.net, 0);
  const closed = fi.status === 'closed';

  function startMark(p: ScheduledPayout) {
    setClosing(false);
    setForm({ ...form, gross: String(p.gross), tax: String(p.tax), date: p.dueDate <= t0 ? p.dueDate : t0, accountId: fi!.accountId || f.accounts[0]?.id || '' });
    setMarking(p);
  }
  async function saveMark() {
    if (!marking || !fi) return;
    const g = parseAmount(form.gross) || 0, t = parseAmount(form.tax) || 0;
    await markReceived(fi, marking, { gross: g, tax: t, net: g - t, date: form.date, accountId: form.accountId });
    toast({ message: `Profit ${money(g - t)} recorded` });
    setMarking(null);
  }
  function startClose() {
    setMarking(null);
    setForm({ ...form, amount: String(deposited), date: fi!.maturityDate <= t0 ? fi!.maturityDate : t0, accountId: fi!.accountId });
    setClosing(true);
  }
  async function saveClose() {
    if (!fi) return;
    await closeFixed(fi, form.date, parseAmount(form.amount) || 0);
    toast({ message: fi.maturityDate <= form.date ? 'Marked as matured' : 'Marked as encashed' });
    setClosing(false);
  }
  async function remove() {
    if (!fi) return;
    const undo = await deleteFixed(fi, f.payouts);
    toast({ message: 'Deleted', action: { label: 'Undo', run: () => void undo() } });
    onClose();
  }

  return (
    <Sheet open={!!id} onClose={() => { setMarking(null); setClosing(false); onClose(); }} title={fi.name}>
      <div className="space-y-5">
        <p className="-mt-2 text-sm text-slate-500">{[k.label !== fi.name ? k.label : '', fi.institution, fi.certificateNo && `No. ${fi.certificateNo}`].filter(Boolean).join(' · ')}</p>

        <div className="rounded-2xl bg-gradient-to-br from-teal-600 to-emerald-700 p-5 text-white">
          <p className="text-sm text-white/80">{closed ? `Closed ${dayLabel(fi.closedDate)}` : fi.kind === 'dps' ? `Deposited · ${dpsInstallmentsBy(fi, t0)} installments` : 'Invested'}</p>
          <p className="tabular mt-1 text-3xl font-semibold">{money(closed ? fi.closedAmount : deposited, { hide })}</p>
          <div className="mt-4 grid grid-cols-3 gap-2 text-xs text-white/80">
            <div><div>Rate</div><div className="text-sm font-semibold text-white">{fi.ratePercent || 0}%</div></div>
            <div><div>Profit received</div><div className="tabular text-sm font-semibold text-white">{money(gotNet, { hide, decimals: false })}</div></div>
            <div><div>Still expected</div><div className="tabular text-sm font-semibold text-white">{money(closed ? 0 : expectedLeft, { hide, decimals: false })}</div></div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-sm">
          {[['Started', dayLabel(fi.startDate)], ['Matures', dayLabel(fi.maturityDate)], ['Profit paid', FREQ_LABEL[fi.payoutFrequency]], ['Tax deducted so far', money(gotTax, { hide })],
            ...(fi.nominee ? [['Nominee', fi.nominee]] : []), ...(fi.kind === 'dps' ? [['Installment', money(fi.installment)]] : [])]
            .map(([a, b]) => <div key={a} className="rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/50"><div className="text-[11px] uppercase tracking-wide text-slate-500">{a}</div><div className="tabular truncate font-medium">{b}</div></div>)}
        </div>

        <AnimatePresence>
          {(marking || closing) && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
              <div className="space-y-3 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200 dark:bg-slate-800/50 dark:ring-slate-700">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">{marking ? `Profit due ${dayLabel(marking.dueDate)}` : 'Close — matured or encashed'}</span>
                  <IconButton label="Cancel" onClick={() => { setMarking(null); setClosing(false); }}><X size={16} /></IconButton>
                </div>
                {marking ? (
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Gross profit"><AmountInput value={form.gross} onChange={(v) => setForm({ ...form, gross: v })} /></Field>
                    <Field label="Tax deducted"><AmountInput value={form.tax} onChange={(v) => setForm({ ...form, tax: v })} /></Field>
                  </div>
                ) : (
                  <Field label="Principal returned" hint="Profit is recorded separately in the schedule"><AmountInput value={form.amount} onChange={(v) => setForm({ ...form, amount: v })} /></Field>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Date"><Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
                  <Field label="Into account">
                    <Select value={form.accountId} onChange={(e) => setForm({ ...form, accountId: e.target.value })} disabled={closing}>
                      <option value="">Not tracked</option>
                      {f.accounts.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </Select>
                  </Field>
                </div>
                {marking && <p className="tabular text-sm text-slate-500">You get <b className="text-slate-900 dark:text-white">{money((parseAmount(form.gross) || 0) - (parseAmount(form.tax) || 0))}</b></p>}
                <Button className="w-full" onClick={() => void (marking ? saveMark() : saveClose())}>Save</Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <section>
          <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">Profit schedule</h3>
          {sched.length === 0 && <p className="py-3 text-sm text-slate-400">Add a rate and maturity date to see the schedule.</p>}
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {sched.map((p) => {
              const due = !p.received && p.dueDate <= t0;
              return (
                <div key={p.dueDate} className="flex items-center gap-3 py-2.5">
                  {p.received ? <CheckCircle2 size={18} className="text-emerald-500" /> : due ? <Clock size={18} className="text-amber-500" /> : <Circle size={18} className="text-slate-300 dark:text-slate-600" />}
                  <div className="flex-1 text-sm">
                    <div>{dayLabel(p.dueDate)}</div>
                    <div className="text-xs text-slate-500">{p.received ? `Received ${dayLabel(p.received.receivedDate)} · tax ${money(p.received.tax)}` : due ? 'Due — not marked yet' : 'Expected'}</div>
                  </div>
                  <span className={cx('tabular text-sm font-medium', p.received && 'text-emerald-600 dark:text-emerald-400')}>{money(p.received ? p.received.net : p.net, { hide })}</span>
                  {!closed && (p.received
                    ? <button className="text-xs text-slate-400 hover:text-rose-600" onClick={() => void unmarkReceived(fi, p.dueDate).then(() => toast({ message: 'Marked as not received' }))}>Undo</button>
                    : <Button size="sm" variant={due ? 'primary' : 'secondary'} onClick={() => startMark(p)}>Received</Button>)}
                </div>
              );
            })}
          </div>
        </section>

        <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
          <Button size="sm" variant="secondary" onClick={() => onEdit(fi)}><Pencil size={14} /> Edit</Button>
          {closed
            ? <Button size="sm" variant="secondary" onClick={() => void reopenFixed(fi)}><RotateCcw size={14} /> Reopen</Button>
            : <Button size="sm" variant="secondary" onClick={startClose}><Lock size={14} /> Matured / encashed</Button>}
          <Button size="sm" variant="danger" onClick={() => void remove()}><Trash2 size={14} /> Delete</Button>
        </div>
      </div>
    </Sheet>
  );
}
