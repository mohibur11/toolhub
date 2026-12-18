import { AmountInput } from './AmountInput';
import { useEffect, useState } from 'react';
import { Button, Field, Input, Select, Sheet } from './ui';
import { useToast } from './toast';
import { useFinance } from '@/lib/finance';
import { saveFixed } from '@/lib/investActions';
import { FIXED_KINDS, FREQ_LABEL, kindInfo } from '@/lib/fixed';
import { addMonths } from '@/lib/dates';
import { money, parseAmount, today } from '@/lib/format';
import type { FixedIncome, PayoutFrequency } from '@/lib/schema';

export function FixedForm({ open, onClose, editing }: { open: boolean; onClose(): void; editing?: FixedIncome | null }) {
  const f = useFinance();
  const toast = useToast();
  const [kind, setKind] = useState('sp_5y');
  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('');
  const [certificateNo, setCertificateNo] = useState('');
  const [principal, setPrincipal] = useState('');
  const [installment, setInstallment] = useState('');
  const [maturityAmount, setMaturityAmount] = useState('');
  const [rate, setRate] = useState('');
  const [startDate, setStartDate] = useState(today());
  const [maturityDate, setMaturityDate] = useState('');
  const [freq, setFreq] = useState<PayoutFrequency>('at_maturity');
  const [taxPct, setTaxPct] = useState('10');
  const [accountId, setAccountId] = useState('');
  const [nominee, setNominee] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const dps = kind === 'dps';

  useEffect(() => {
    if (!open) return;
    setErr('');
    if (editing) {
      setKind(editing.kind); setName(editing.name); setInstitution(editing.institution); setCertificateNo(editing.certificateNo);
      setPrincipal(String(editing.principal || '')); setInstallment(String(editing.installment || '')); setMaturityAmount(String(editing.maturityAmount || ''));
      setRate(String(editing.ratePercent || '')); setStartDate(editing.startDate); setMaturityDate(editing.maturityDate);
      setFreq(editing.payoutFrequency); setTaxPct(String(editing.taxPercent ?? '')); setAccountId(editing.accountId);
      setNominee(editing.nominee); setNote(editing.note);
    } else {
      const k = kindInfo('sp_5y');
      setKind(k.value); setName(''); setInstitution(''); setCertificateNo(''); setPrincipal(''); setInstallment(''); setMaturityAmount('');
      setRate(''); setStartDate(today()); setMaturityDate(addMonths(today(), k.years * 12)); setFreq(k.freq); setTaxPct('10');
      setAccountId(f.accounts.find((a) => a.kind === 'bank' && !a.archived)?.id ?? ''); setNominee(''); setNote('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing]);

  function changeKind(v: string) {
    const k = kindInfo(v);
    setKind(v); setFreq(k.freq);
    if (startDate) setMaturityDate(addMonths(startDate, k.years * 12));
  }

  async function save() {
    const p = parseAmount(principal) || 0, inst = parseAmount(installment) || 0;
    if (dps ? inst <= 0 : p <= 0) return setErr(dps ? 'Enter the monthly installment' : 'Enter the amount invested');
    if (!startDate || !maturityDate || maturityDate <= startDate) return setErr('Maturity date must be after the start date');
    await saveFixed({
      ...(editing ? { id: editing.id } : { status: 'active', closedDate: '', closedAmount: 0 }),
      kind, name: name.trim() || kindInfo(kind).label, institution: institution.trim(), certificateNo: certificateNo.trim(),
      principal: dps ? 0 : p, installment: dps ? inst : 0, maturityAmount: parseAmount(maturityAmount) || 0,
      ratePercent: parseAmount(rate) || 0, startDate, maturityDate, payoutFrequency: freq, taxPercent: parseAmount(taxPct) || 0,
      accountId, nominee: nominee.trim(), note: note.trim(),
    });
    toast({ message: editing ? 'Saved' : `${name.trim() || kindInfo(kind).label} added` });
    onClose();
  }

  const groups = [...new Set(FIXED_KINDS.map((k) => k.group))];

  return (
    <Sheet open={open} onClose={onClose} title={editing ? 'Edit savings instrument' : 'Add savings / bond'}
      footer={<Button size="lg" className="w-full" onClick={save}>Save</Button>}>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="space-y-5">
        <Field label="Type">
          <Select value={kind} onChange={(e) => changeKind(e.target.value)}>
            {groups.map((g) => <optgroup key={g} label={g}>{FIXED_KINDS.filter((k) => k.group === g).map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</optgroup>)}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Name / label"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder={kindInfo(kind).label} /></Field>
          <Field label={dps || kind === 'fdr' ? 'Bank' : 'Bought from'}><Input value={institution} onChange={(e) => setInstitution(e.target.value)} placeholder="e.g. Sonali Bank" /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {dps
            ? <Field label="Monthly installment"><AmountInput value={installment} onChange={(v) => setInstallment(v)} placeholder="৳ 0" /></Field>
            : <Field label="Amount invested"><AmountInput value={principal} onChange={(v) => setPrincipal(v)} placeholder="৳ 0" /></Field>}
          <Field label="Profit rate % / year" hint="From your certificate"><Input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="0" /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Start date"><Input type="date" value={startDate} onChange={(e) => { setStartDate(e.target.value); if (e.target.value) setMaturityDate(addMonths(e.target.value, kindInfo(kind).years * 12)); }} /></Field>
          <Field label="Maturity date"><Input type="date" value={maturityDate} onChange={(e) => setMaturityDate(e.target.value)} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Profit paid"><Select value={freq} onChange={(e) => setFreq(e.target.value as PayoutFrequency)}>{Object.entries(FREQ_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
          <Field label="Tax at source %" hint="Check your current rate"><Input inputMode="decimal" value={taxPct} onChange={(e) => setTaxPct(e.target.value)} /></Field>
        </div>
        {(dps || freq === 'at_maturity') && (
          <Field label="Maturity amount (optional)" hint="If the bank told you the exact amount you'll get"><AmountInput value={maturityAmount} onChange={(v) => setMaturityAmount(v)} placeholder="৳ 0" /></Field>
        )}
        <Field label={dps ? 'Installments paid from' : 'Paid from / profit goes to'} hint="“Not tracked” for old certificates bought before you used Hishab">
          <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Not tracked in an account</option>
            {f.accounts.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name} · {money(f.balances.get(a.id) ?? 0)}</option>)}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Certificate / account no."><Input value={certificateNo} onChange={(e) => setCertificateNo(e.target.value)} placeholder="Optional" /></Field>
          <Field label="Nominee"><Input value={nominee} onChange={(e) => setNominee(e.target.value)} placeholder="Optional" /></Field>
        </div>
        <Field label="Note"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" /></Field>
        {err && <p className="text-sm font-medium text-rose-600">{err}</p>}
        <button type="submit" className="hidden" />
      </form>
    </Sheet>
  );
}
