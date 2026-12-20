import { AmountInput } from './AmountInput';
import { useEffect, useMemo, useState } from 'react';
import { Button, Field, Input, Select, Sheet } from './ui';
import { useToast } from './toast';
import { useFinance } from '@/lib/finance';
import { recordEmiPayment } from '@/lib/emiActions';
import { partyKey } from '@/lib/emi';
import { money, parseAmount, today } from '@/lib/format';

export function EmiPaymentForm({ open, onClose, party, emiId }: { open: boolean; onClose(): void; party: string; emiId?: string }) {
  const f = useFinance();
  const toast = useToast();
  const pos = f.emiParties.get(partyKey(party));
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today());
  const [accountId, setAccountId] = useState('');
  const [target, setTarget] = useState('');
  const [note, setNote] = useState('');
  const active = useMemo(() => (pos?.emis ?? []).filter((x) => x.outstanding > 0), [pos]);

  useEffect(() => {
    if (!open) return;
    setAmount(pos && pos.behind > 0 ? String(Math.round(pos.behind)) : ''); setDate(today()); setTarget(emiId ?? ''); setNote('');
    setAccountId(f.accounts.find((a) => a.kind === 'mobile' && !a.archived)?.id ?? f.accounts.find((a) => !a.archived)?.id ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function save() {
    const amt = parseAmount(amount);
    if (!(amt > 0)) return;
    await recordEmiPayment({ party: pos?.name ?? party, emiId: target || undefined, amount: amt, date, accountId, note });
    toast({ message: `${money(amt)} from ${pos?.name ?? party} recorded` });
    onClose();
  }

  return (
    <Sheet open={open} onClose={onClose} title={`Payment from ${pos?.name ?? party}`} footer={<Button size="lg" className="w-full" onClick={save}>Save payment</Button>}>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="space-y-5">
        {pos && (
          <div className="grid grid-cols-3 gap-2 rounded-2xl bg-slate-50 p-3 text-center text-sm dark:bg-slate-800/60">
            <div><div className="text-xs text-slate-500">Still owes</div><div className="tabular font-semibold">{money(pos.outstanding, { decimals: false })}</div></div>
            <div><div className="text-xs text-slate-500">Due so far</div><div className="tabular font-semibold">{money(pos.dueSoFar, { decimals: false })}</div></div>
            <div><div className="text-xs text-slate-500">{pos.behind > 0 ? 'Behind' : 'Ahead'}</div><div className={`tabular font-semibold ${pos.behind > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>{money(Math.abs(pos.behind), { decimals: false })}</div></div>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount" hint="Any amount, even part of an installment"><AmountInput autoFocus value={amount} onChange={setAmount} placeholder="৳ 0" className="text-lg font-semibold" /></Field>
          <Field label="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        </div>
        <Field label="Received into" hint="Where the money arrived: bKash, cash, bank… or the card itself if they paid the card bill directly">
          <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Not tracked in an account</option>
            {f.accounts.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
        </Field>
        {active.length > 1 && (
          <Field label="For which EMI" hint="Automatic fills the oldest unpaid installment first">
            <Select value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Automatic (oldest first)</option>
              {active.map((x) => <option key={x.emi.id} value={x.emi.id}>{x.emi.item} · {money(x.outstanding, { decimals: false })} left</option>)}
            </Select>
          </Field>
        )}
        <Field label="Note"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" /></Field>
        <button type="submit" className="hidden" />
      </form>
    </Sheet>
  );
}
