import { AmountInput } from './AmountInput';
import { useEffect, useMemo, useState } from 'react';
import { Button, Field, Input, Select, Segmented, Sheet } from './ui';
import { useToast } from './toast';
import { useFinance } from '@/lib/finance';
import { createLoan } from '@/lib/loans';
import { upsert } from '@/lib/repo';
import { parseAmount, today, money } from '@/lib/format';
import type { Loan, LoanDirection } from '@/lib/schema';

export function LoanForm({ open, onClose, editing, defaultDirection = 'lent' }: { open: boolean; onClose(): void; editing?: Loan | null; defaultDirection?: LoanDirection }) {
  const { accounts, balances, loans } = useFinance();
  const toast = useToast();
  const [direction, setDirection] = useState<LoanDirection>(defaultDirection);
  const [party, setParty] = useState('');
  const [phone, setPhone] = useState('');
  const [amount, setAmount] = useState('');
  const [accountId, setAccountId] = useState('');
  const [startDate, setStartDate] = useState(today());
  const [dueDate, setDueDate] = useState('');
  const [rate, setRate] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const people = useMemo(() => [...new Set(loans.map((l) => l.party))].sort(), [loans]);

  useEffect(() => {
    if (!open) return;
    setErr('');
    if (editing) {
      setDirection(editing.direction); setParty(editing.party); setPhone(editing.phone); setAmount(String(editing.principal));
      setAccountId(editing.accountId); setStartDate(editing.startDate); setDueDate(editing.dueDate);
      setRate(editing.ratePercent ? String(editing.ratePercent) : ''); setNote(editing.note);
    } else {
      setDirection(defaultDirection); setParty(''); setPhone(''); setAmount(''); setAccountId(accounts.find((a) => !a.archived)?.id ?? '');
      setStartDate(today()); setDueDate(''); setRate(''); setNote('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing]);

  // remember phone numbers per person
  useEffect(() => {
    if (editing || phone) return;
    const prev = loans.find((l) => l.party === party && l.phone);
    if (prev) setPhone(prev.phone);
  }, [party, loans, editing, phone]);

  async function save() {
    if (!party.trim()) return setErr('Who is it with?');
    const amt = parseAmount(amount);
    if (!editing && (!amt || amt <= 0)) return setErr('Enter an amount');
    const r = rate ? parseAmount(rate) : 0;
    if (editing) {
      await upsert<Loan>('loans', { id: editing.id, party: party.trim(), phone: phone.trim(), dueDate, ratePercent: r || 0, note: note.trim(), startDate });
      toast({ message: 'Loan updated' });
    } else {
      await createLoan({ direction, party: party.trim(), phone: phone.trim(), principal: amt, ratePercent: r || 0, startDate, dueDate, accountId, note: note.trim() });
      toast({ message: direction === 'lent' ? `Lent ${money(amt)} to ${party.trim()}` : `Borrowed ${money(amt)} from ${party.trim()}` });
    }
    onClose();
  }

  const lent = direction === 'lent';
  return (
    <Sheet open={open} onClose={onClose} title={editing ? 'Edit loan' : 'New loan'}
      footer={<Button className="w-full" size="lg" onClick={save}>{editing ? 'Save changes' : 'Save'}</Button>}>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="space-y-5">
        {!editing && (
          <Segmented<LoanDirection> value={direction} onChange={setDirection} options={[
            { value: 'lent', label: 'I lent money', tone: 'text-emerald-600 dark:text-emerald-400' },
            { value: 'borrowed', label: 'I borrowed money', tone: 'text-rose-600 dark:text-rose-400' },
          ]} />
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label={lent ? 'Lent to' : 'Borrowed from'}>
            <Input list="loan-people" value={party} onChange={(e) => setParty(e.target.value)} placeholder="Name or bank" />
            <datalist id="loan-people">{people.map((p) => <option key={p} value={p} />)}</datalist>
          </Field>
          <Field label="Phone"><Input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01XXXXXXXXX" /></Field>
        </div>

        {!editing && (
          <>
            <Field label="Amount"><AmountInput value={amount} onChange={(v) => setAmount(v)} placeholder="৳ 0" className="text-lg font-semibold" /></Field>
            <Field label={lent ? 'Money went from' : 'Money came into'} hint="Pick “Not tracked” for old loans or cash you don't track">
              <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                <option value="">Not tracked in an account</option>
                {accounts.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name} · {money(balances.get(a.id) ?? 0)}</option>)}
              </Select>
            </Field>
          </>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label="Date"><Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></Field>
          <Field label="Due date"><Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
        </div>
        <Field label="Interest % per year" hint="Leave empty for an interest-free loan"><Input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="0" /></Field>
        <Field label="Note"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. For hospital bill" /></Field>
        {err && <p className="text-sm font-medium text-rose-600">{err}</p>}
        <button type="submit" className="hidden" />
      </form>
    </Sheet>
  );
}
