import { AmountInput } from './AmountInput';
import { useEffect, useMemo, useState } from 'react';
import { Button, Field, Input, Select, Segmented, Sheet } from './ui';
import { useToast } from './toast';
import { useFinance } from '@/lib/finance';
import { cleanSymbol, ensureInstrument, saveTrade, deleteTrade, validSymbol } from '@/lib/investActions';
import { COMMISSION_KEY, getNum, setNum, SECTORS } from '@/lib/invest';
import { money, parseAmount, today } from '@/lib/format';
import type { Trade, TradeSide } from '@/lib/schema';
import { Trash2 } from 'lucide-react';

export function TradeForm({ open, onClose, editing, preset }: { open: boolean; onClose(): void; editing?: Trade | null; preset?: { side?: TradeSide; symbol?: string } }) {
  const f = useFinance();
  const toast = useToast();
  const [side, setSide] = useState<TradeSide>('buy');
  const [symbol, setSymbol] = useState('');
  const [name, setName] = useState('');
  const [sector, setSector] = useState('');
  const [accountId, setAccountId] = useState('');
  const [date, setDate] = useState(today());
  const [qty, setQty] = useState('');
  const [price, setPrice] = useState('');
  const [commission, setCommission] = useState('');
  const [commTouched, setCommTouched] = useState(false);
  const [fees, setFees] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const pct = getNum(COMMISSION_KEY, 0.4);

  const boAccounts = useMemo(() => {
    const act = f.accounts.filter((a) => !a.archived);
    return [...act.filter((a) => a.kind === 'bo'), ...act.filter((a) => a.kind !== 'bo')];
  }, [f.accounts]);
  const known = f.instruments.find((i) => i.symbol === symbol.trim().toUpperCase());
  const holding = known ? f.holdings.get(known.id) : undefined;

  useEffect(() => {
    if (!open) return;
    setErr(''); setCommTouched(!!editing);
    if (editing) {
      const ins = f.instrumentById.get(editing.instrumentId);
      setSide(editing.side); setSymbol(ins?.symbol ?? ''); setName(ins?.name ?? ''); setSector(ins?.sector ?? '');
      setAccountId(editing.accountId); setDate(editing.date); setQty(String(editing.qty)); setPrice(String(editing.price));
      setCommission(String(editing.commission || '')); setFees(String(editing.otherFees || '')); setNote(editing.note);
    } else {
      setSide(preset?.side ?? 'buy'); setSymbol(preset?.symbol ?? ''); setName(''); setSector('');
      setAccountId(boAccounts[0]?.id ?? ''); setDate(today()); setQty(''); setPrice(''); setCommission(''); setFees(''); setNote('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing]);

  const q = parseAmount(qty) || 0, p = parseAmount(price) || 0;
  // auto commission (not on IPO) until the user types their own
  useEffect(() => {
    if (commTouched) return;
    setCommission(side === 'ipo' || !q || !p ? '' : String(Math.round(q * p * pct) / 100));
  }, [q, p, side, pct, commTouched]);
  const c = parseAmount(commission) || 0, o = parseAmount(fees) || 0;
  const total = side === 'sell' ? q * p - c - o : q * p + c + o;

  async function save() {
    if (!symbol.trim()) return setErr('Enter the company code, e.g. BRACBANK');
    if (!validSymbol(cleanSymbol(symbol))) return setErr('Use the trading code as DSE lists it: letters and digits, no spaces or quotes (e.g. GP, BRACBANK)');
    if (!q || q <= 0) return setErr('Enter the number of shares');
    if (!p || p <= 0) return setErr('Enter the price per share');
    if (side === 'sell' && holding && !editing && q > holding.qty) return setErr(`You hold only ${holding.qty} shares`);
    const ins = await ensureInstrument(cleanSymbol(symbol), { name: name.trim(), sector });
    await saveTrade({ ...(editing ? { id: editing.id } : {}), side, instrumentId: ins.id, accountId, date, qty: q, price: p, commission: c, otherFees: o, note: note.trim() });
    if (commTouched && side !== 'ipo' && q * p > 0 && c > 0) setNum(COMMISSION_KEY, Math.round((c / (q * p)) * 10000) / 100);
    toast({ message: `${side === 'sell' ? 'Sold' : side === 'ipo' ? 'IPO allotment' : side === 'right' ? 'Right shares' : 'Bought'} ${q} ${ins.symbol}` });
    onClose();
  }

  async function remove() {
    if (!editing) return;
    const undo = await deleteTrade(editing);
    toast({ message: 'Trade deleted', action: { label: 'Undo', run: () => void undo() } });
    onClose();
  }

  return (
    <Sheet open={open} onClose={onClose} title={editing ? 'Edit trade' : 'Record a trade'}
      footer={<div className="flex gap-2">{editing && <Button variant="danger" onClick={remove}><Trash2 size={16} /></Button>}<Button size="lg" className="flex-1" onClick={save}>Save</Button></div>}>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="space-y-5">
        <Segmented<TradeSide> value={side} onChange={setSide} options={[
          { value: 'buy', label: 'Buy', tone: 'text-emerald-600 dark:text-emerald-400' }, { value: 'sell', label: 'Sell', tone: 'text-rose-600 dark:text-rose-400' },
          { value: 'ipo', label: 'IPO' }, { value: 'right', label: 'Right' },
        ]} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Company code" hint={holding ? `You hold ${holding.qty} · avg ${money(holding.avgCost)}` : known?.name || undefined}>
            <Input list="symbols" value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} placeholder="BRACBANK" autoCapitalize="characters" />
            <datalist id="symbols">{f.instruments.map((i) => <option key={i.id} value={i.symbol}>{i.name}</option>)}</datalist>
          </Field>
          <Field label="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        </div>
        {!known && symbol.trim() && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Company name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Optional" /></Field>
            <Field label="Sector"><Select value={sector} onChange={(e) => setSector(e.target.value)}><option value="">—</option>{SECTORS.map((s) => <option key={s}>{s}</option>)}</Select></Field>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Shares"><Input inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="0" /></Field>
          <Field label="Price per share"><Input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="৳ 0.00" /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Commission" hint={side === 'ipo' ? undefined : `Auto ${pct}% — type to change`}><AmountInput value={commission} onChange={(v) => { setCommTouched(true); setCommission(v); }} placeholder="0" /></Field>
          <Field label="Other fees" hint="CDBL, transfer etc."><AmountInput value={fees} onChange={(v) => setFees(v)} placeholder="0" /></Field>
        </div>
        <Field label={side === 'sell' ? 'Money goes into' : 'Paid from'} hint="Usually your BO account">
          <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Not tracked in an account</option>
            {boAccounts.map((a) => <option key={a.id} value={a.id}>{a.name} · {money(f.balances.get(a.id) ?? 0)}</option>)}
          </Select>
        </Field>
        <Field label="Note"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" /></Field>
        <div className="flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3 dark:bg-slate-800/60">
          <span className="text-sm text-slate-500">{side === 'sell' ? 'You receive' : 'Total cost'}</span>
          <span className="tabular text-lg font-semibold">{money(total)}</span>
        </div>
        {err && <p className="text-sm font-medium text-rose-600">{err}</p>}
        <button type="submit" className="hidden" />
      </form>
    </Sheet>
  );
}
