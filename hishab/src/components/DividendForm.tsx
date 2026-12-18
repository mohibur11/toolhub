import { AmountInput } from './AmountInput';
import { useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button, Field, Input, Select, Segmented, Sheet } from './ui';
import { useToast } from './toast';
import { useFinance } from '@/lib/finance';
import { saveDividend, deleteDividend } from '@/lib/investActions';
import { DIV_TAX_KEY, getNum, qtyAt, setNum } from '@/lib/invest';
import { money, parseAmount, today } from '@/lib/format';
import type { Dividend } from '@/lib/schema';

export function DividendForm({ open, onClose, editing, instrumentId }: { open: boolean; onClose(): void; editing?: Dividend | null; instrumentId?: string }) {
  const f = useFinance();
  const toast = useToast();
  const [insId, setInsId] = useState('');
  const [type, setType] = useState<'cash' | 'stock'>('cash');
  const [rate, setRate] = useState('');
  const [recordDate, setRecordDate] = useState(today());
  const [payDate, setPayDate] = useState(today());
  const [shares, setShares] = useState('');
  const [gross, setGross] = useState('');
  const [taxPct, setTaxPct] = useState('');
  const [bonus, setBonus] = useState('');
  const [accountId, setAccountId] = useState('');
  const [touched, setTouched] = useState(false);
  const [err, setErr] = useState('');

  const ins = f.instrumentById.get(insId);
  const face = ins?.faceValue || 10;
  const options = useMemo(() => f.instruments.slice().sort((a, b) => a.symbol.localeCompare(b.symbol)), [f.instruments]);

  useEffect(() => {
    if (!open) return;
    setErr(''); setTouched(!!editing);
    if (editing) {
      setInsId(editing.instrumentId); setType(editing.type); setRate(String(editing.ratePercent || '')); setRecordDate(editing.recordDate);
      setPayDate(editing.payDate); setGross(String(editing.gross || '')); setBonus(String(editing.bonusShares || ''));
      setTaxPct(editing.gross ? String(Math.round((editing.tax / editing.gross) * 1000) / 10) : String(getNum(DIV_TAX_KEY, 10)));
      setAccountId(editing.accountId); setShares('');
    } else {
      setInsId(instrumentId ?? options[0]?.id ?? ''); setType('cash'); setRate(''); setRecordDate(today()); setPayDate(today());
      setGross(''); setBonus(''); setTaxPct(String(getNum(DIV_TAX_KEY, 10)));
      setAccountId(f.accounts.find((a) => a.kind === 'bo' && !a.archived)?.id ?? f.accounts[0]?.id ?? ''); setShares('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing]);

  // shares held on the record date
  useEffect(() => { if (open && insId) setShares(String(qtyAt(insId, recordDate, f.trades, f.dividends.filter((d) => d.id !== editing?.id)))); }, [open, insId, recordDate, f.trades, f.dividends, editing]);
  const sh = parseAmount(shares) || 0, r = parseAmount(rate) || 0;
  useEffect(() => {
    if (touched) return;
    if (type === 'cash') setGross(sh && r ? String(Math.round(sh * face * (r / 100) * 100) / 100) : '');
    else setBonus(sh && r ? String(Math.floor(sh * (r / 100))) : '');
  }, [sh, r, face, type, touched]);

  const g = parseAmount(gross) || 0, tp = parseAmount(taxPct) || 0;
  const tax = Math.round(g * tp) / 100;
  const net = g - tax;

  async function save() {
    if (!insId) return setErr('Pick the company');
    if (type === 'cash' && g <= 0) return setErr('Enter the dividend amount');
    if (type === 'stock' && !(parseAmount(bonus) > 0)) return setErr('Enter the bonus shares');
    await saveDividend({
      ...(editing ? { id: editing.id } : {}), instrumentId: insId, type, ratePercent: r, recordDate, payDate,
      gross: type === 'cash' ? g : 0, tax: type === 'cash' ? tax : 0, net: type === 'cash' ? net : 0,
      bonusShares: type === 'stock' ? Math.floor(parseAmount(bonus) || 0) : 0, accountId: type === 'cash' ? accountId : '', note: '',
    }, ins?.symbol ?? '');
    if (type === 'cash') setNum(DIV_TAX_KEY, tp);
    toast({ message: type === 'cash' ? `Dividend ${money(net)} recorded` : `${bonus} bonus shares added` });
    onClose();
  }

  async function remove() {
    if (!editing) return;
    const undo = await deleteDividend(editing);
    toast({ message: 'Dividend deleted', action: { label: 'Undo', run: () => void undo() } });
    onClose();
  }

  return (
    <Sheet open={open} onClose={onClose} title={editing ? 'Edit dividend' : 'Record a dividend'}
      footer={<div className="flex gap-2">{editing && <Button variant="danger" onClick={remove}><Trash2 size={16} /></Button>}<Button size="lg" className="flex-1" onClick={save}>Save</Button></div>}>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="space-y-5">
        {options.length === 0 ? <p className="text-sm text-slate-500">Record a share purchase first.</p> : null}
        <Segmented<'cash' | 'stock'> value={type} onChange={(v) => { setType(v); setTouched(false); }} options={[{ value: 'cash', label: 'Cash dividend' }, { value: 'stock', label: 'Stock (bonus)' }]} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Company">
            <Select value={insId} onChange={(e) => setInsId(e.target.value)}>{options.map((i) => <option key={i.id} value={i.id}>{i.symbol}</option>)}</Select>
          </Field>
          <Field label="Declared %" hint={type === 'cash' ? `of face value ৳${face}` : 'e.g. 10% = 1 per 10'}><Input inputMode="decimal" value={rate} onChange={(e) => { setTouched(false); setRate(e.target.value); }} placeholder="10" /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Record date"><Input type="date" value={recordDate} onChange={(e) => setRecordDate(e.target.value)} /></Field>
          <Field label={type === 'cash' ? 'Received on' : 'Credited on'}><Input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} /></Field>
        </div>
        <Field label="Shares on record date" hint="Worked out from your trades — change if needed"><Input inputMode="numeric" value={shares} onChange={(e) => { setTouched(false); setShares(e.target.value); }} /></Field>
        {type === 'cash' ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Gross dividend"><AmountInput value={gross} onChange={(v) => { setTouched(true); setGross(v); }} /></Field>
              <Field label="Tax deducted %" hint="AIT at source — check your rate"><Input inputMode="decimal" value={taxPct} onChange={(e) => setTaxPct(e.target.value)} /></Field>
            </div>
            <Field label="Received into">
              <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                <option value="">Not tracked in an account</option>
                {f.accounts.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </Select>
            </Field>
            <div className="grid grid-cols-3 gap-2 rounded-2xl bg-slate-50 p-3 text-center text-sm dark:bg-slate-800/60">
              <div><div className="text-xs text-slate-500">Gross</div><div className="tabular font-semibold">{money(g)}</div></div>
              <div><div className="text-xs text-slate-500">Tax</div><div className="tabular font-semibold">{money(tax)}</div></div>
              <div><div className="text-xs text-slate-500">You get</div><div className="tabular font-semibold text-emerald-600 dark:text-emerald-400">{money(net)}</div></div>
            </div>
          </>
        ) : (
          <Field label="Bonus shares received"><Input inputMode="numeric" value={bonus} onChange={(e) => { setTouched(true); setBonus(e.target.value); }} /></Field>
        )}
        {err && <p className="text-sm font-medium text-rose-600">{err}</p>}
        <button type="submit" className="hidden" />
      </form>
    </Sheet>
  );
}
