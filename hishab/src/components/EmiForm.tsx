import { AmountInput } from './AmountInput';
import { useEffect, useMemo, useState } from 'react';
import { Button, Field, Input, Select, Segmented, Sheet, cx } from './ui';
import { useToast } from './toast';
import { useFinance } from '@/lib/finance';
import { saveEmi } from '@/lib/emiActions';
import { calcInstallment, totalPayable, TENURES } from '@/lib/emi';
import { cardUse } from '@/lib/cards';
import { LimitHint } from './CardLimit';
import { addMonths } from '@/lib/dates';
import { money, parseAmount, today } from '@/lib/format';
import type { Emi } from '@/lib/schema';

export function EmiForm({ open, onClose, editing, presetParty }: { open: boolean; onClose(): void; editing?: Emi | null; presetParty?: string }) {
  const f = useFinance();
  const toast = useToast();
  const cards = useMemo(() => {
    const act = f.accounts.filter((a) => !a.archived);
    return [...act.filter((a) => a.kind === 'card'), ...act.filter((a) => a.kind !== 'card')];
  }, [f.accounts]);
  const people = useMemo(() => [...new Set([...f.emis.map((e) => e.forWhom.trim()), ...f.loans.map((l) => l.party)].filter(Boolean))].sort(), [f.emis, f.loans]);
  const expenseCats = f.categories.filter((c) => c.kind === 'expense' && !c.archived);

  const [who, setWho] = useState<'me' | 'other'>('me');
  const [forWhom, setForWhom] = useState('');
  const [phone, setPhone] = useState('');
  const [cardAccountId, setCard] = useState('');
  const [item, setItem] = useState('');
  const [merchant, setMerchant] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(today());
  const [principal, setPrincipal] = useState('');
  const [tenure, setTenure] = useState(12);
  const [rate, setRate] = useState('0');
  const [fee, setFee] = useState('');
  const [installment, setInstallment] = useState('');
  const [instTouched, setInstTouched] = useState(false);
  const [firstDueDate, setFirstDue] = useState(addMonths(today(), 1));
  const [categoryId, setCategoryId] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!open) return;
    setErr('');
    if (editing) {
      setWho(editing.forWhom.trim() ? 'other' : 'me'); setForWhom(editing.forWhom); setPhone(editing.phone); setCard(editing.cardAccountId);
      setItem(editing.item); setMerchant(editing.merchant); setPurchaseDate(editing.purchaseDate); setPrincipal(String(editing.principal));
      setTenure(editing.tenure); setRate(String(editing.ratePercent || 0)); setFee(editing.fee ? String(editing.fee) : '');
      setInstallment(String(editing.installment)); setInstTouched(true); setFirstDue(editing.firstDueDate); setCategoryId(editing.categoryId); setNote(editing.note);
    } else {
      setWho(presetParty ? 'other' : 'me'); setForWhom(presetParty ?? ''); setPhone(''); setCard(cards[0]?.id ?? ''); setItem(''); setMerchant('');
      setPurchaseDate(today()); setPrincipal(''); setTenure(12); setRate('0'); setFee(''); setInstallment(''); setInstTouched(false);
      setFirstDue(addMonths(today(), 1)); setCategoryId(expenseCats.find((c) => c.name === 'Shopping')?.id ?? expenseCats[0]?.id ?? ''); setNote('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing]);

  // remember the phone of a known person
  useEffect(() => {
    if (editing || phone || !forWhom) return;
    const known = f.emis.find((e) => e.forWhom.trim().toLowerCase() === forWhom.trim().toLowerCase() && e.phone)?.phone
      ?? f.loans.find((l) => l.party.toLowerCase() === forWhom.trim().toLowerCase() && l.phone)?.phone;
    if (known) setPhone(known);
  }, [forWhom, f.emis, f.loans, editing, phone]);

  const p = parseAmount(principal) || 0, r = parseAmount(rate) || 0;
  useEffect(() => { if (!instTouched) setInstallment(p ? String(calcInstallment(p, tenure, r)) : ''); }, [p, tenure, r, instTouched]);
  const inst = parseAmount(installment) || 0, fe = parseAmount(fee) || 0;
  const total = inst * tenure + fe;

  async function save() {
    if (!cardAccountId) return setErr('Choose the card (add it in Accounts as a Credit card first)');
    if (!item.trim()) return setErr('What was bought?');
    if (!(p > 0)) return setErr('Enter the purchase amount');
    if (!(inst > 0)) return setErr('Enter the monthly installment');
    if (who === 'other' && !forWhom.trim()) return setErr('Who is this EMI for?');
    if (who === 'me' && !categoryId) return setErr('Pick a category');
    await saveEmi({
      ...(editing ? { id: editing.id } : { status: 'active', settledDate: '' }),
      cardAccountId, item: item.trim(), merchant: merchant.trim(), purchaseDate, principal: p, tenure, ratePercent: r,
      installment: inst, fee: fe, firstDueDate, forWhom: who === 'other' ? forWhom.trim() : '', phone: who === 'other' ? phone.trim() : '',
      categoryId: who === 'me' ? categoryId : '', note: note.trim(),
    });
    toast({ message: editing ? 'EMI updated' : `EMI added: ${money(inst)} × ${tenure}` });
    onClose();
  }

  return (
    <Sheet open={open} onClose={onClose} title={editing ? 'Edit EMI' : 'New EMI'} footer={<Button size="lg" className="w-full" onClick={save}>Save</Button>}>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="space-y-5">
        <Segmented<'me' | 'other'> value={who} onChange={setWho} options={[{ value: 'me', label: 'For me' }, { value: 'other', label: 'For someone else' }]} />
        {who === 'other' && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Who uses it" hint="They pay you back">
              <Input list="emi-people" value={forWhom} onChange={(e) => setForWhom(e.target.value)} placeholder="e.g. Rafiq Mama" />
              <datalist id="emi-people">{people.map((x) => <option key={x} value={x} />)}</datalist>
            </Field>
            <Field label="Phone"><Input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01XXXXXXXXX" /></Field>
          </div>
        )}
        <Field label="Card">
          <Select value={cardAccountId} onChange={(e) => setCard(e.target.value)}>
            {cards.length === 0 && <option value="">Add a credit card in Accounts first</option>}
            {cards.map((a) => <option key={a.id} value={a.id}>{a.name}{a.kind !== 'card' ? ' (not a card)' : ''}</option>)}
          </Select>
          {/* the bank blocks the whole EMI on the card; it frees up as installments are paid */}
          <LimitHint use={cardUse(f.accountById.get(cardAccountId), (f.balances.get(cardAccountId) ?? 0) + (editing && !editing.deleted && editing.cardAccountId === cardAccountId ? totalPayable(editing) : 0))} spend={total} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="What was bought"><Input value={item} onChange={(e) => setItem(e.target.value)} placeholder="e.g. Fridge" /></Field>
          <Field label="Shop"><Input value={merchant} onChange={(e) => setMerchant(e.target.value)} placeholder="e.g. Walton Plaza" /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Price"><AmountInput value={principal} onChange={(v) => setPrincipal(v)} placeholder="৳ 0" className="text-lg font-semibold" /></Field>
          <Field label="Bought on" hint={purchaseDate > today() ? 'This date is in the future: use the day you bought it' : undefined}><Input type="date" value={purchaseDate} onChange={(e) => { setPurchaseDate(e.target.value); if (e.target.value) setFirstDue(addMonths(e.target.value, 1)); }} /></Field>
        </div>
        <div>
          <span className="mb-2 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Months</span>
          <div className="flex flex-wrap gap-2">
            {TENURES.map((t) => (
              <button type="button" key={t} onClick={() => setTenure(t)} className={cx('h-9 min-w-12 rounded-xl px-3 text-sm font-medium ring-1 transition', tenure === t ? 'bg-brand-600 text-white ring-brand-600' : 'ring-slate-200 hover:bg-slate-50 dark:ring-slate-700 dark:hover:bg-slate-800')}>{t}</button>
            ))}
            <Input inputMode="numeric" className="h-9 w-20" value={TENURES.includes(tenure) ? '' : String(tenure)} placeholder="Other" onChange={(e) => { const v = parseInt(e.target.value); if (v > 0) setTenure(v); }} />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Interest %" hint="0 for 0% EMI"><Input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} /></Field>
          <Field label="Fee" hint="Processing"><AmountInput value={fee} onChange={(v) => setFee(v)} placeholder="0" /></Field>
          <Field label="Per month"><AmountInput value={installment} onChange={(v) => { setInstTouched(true); setInstallment(v); }} /></Field>
        </div>
        <Field label="First installment billed on" hint="Usually your next statement date"><Input type="date" value={firstDueDate} onChange={(e) => setFirstDue(e.target.value)} /></Field>
        {who === 'me' && (
          <Field label="Category"><Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>{expenseCats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        )}
        <Field label="Note"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" /></Field>
        <div className="rounded-2xl bg-slate-50 p-4 text-sm dark:bg-slate-800/60">
          <div className="flex justify-between"><span className="text-slate-500">{money(inst)} × {tenure} months{fe ? ` + ${money(fe)} fee` : ''}</span><b className="tabular">{money(total)}</b></div>
          {who === 'other' && forWhom.trim() && <p className="mt-1 text-slate-500">{forWhom.trim()} will owe you this, and pays you back whenever they can.</p>}
          {total - p > 0.5 && <p className="mt-1 text-slate-500">That's {money(total - p)} more than the price in interest and fees.</p>}
        </div>
        {err && <p className="text-sm font-medium text-rose-600">{err}</p>}
        <button type="submit" className="hidden" />
      </form>
    </Sheet>
  );
}
