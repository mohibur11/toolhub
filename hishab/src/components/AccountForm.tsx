import { AmountInput } from './AmountInput';
import { useEffect, useState } from 'react';
import { Archive, ArchiveRestore, Trash2 } from 'lucide-react';
import { Button, Field, Input, Select, Sheet, IconBadge, cx } from './ui';
import { useToast } from './toast';
import { ACCOUNT_KINDS, COLORS, PROVIDERS } from './icons';
import { upsert, softDelete, restore } from '@/lib/repo';
import { parseAmount } from '@/lib/format';
import type { Account, AccountKind } from '@/lib/schema';

export function AccountForm({ open, onClose, editing, hasTransactions }: { open: boolean; onClose(): void; editing?: Account | null; hasTransactions?: boolean }) {
  const toast = useToast();
  const [kind, setKind] = useState<AccountKind>('bank');
  const [name, setName] = useState('');
  const [provider, setProvider] = useState('');
  const [accountNo, setAccountNo] = useState('');
  const [opening, setOpening] = useState('');
  const [limit, setLimit] = useState('');
  const [color, setColor] = useState(COLORS[3]);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!open) return;
    setErr('');
    if (editing) {
      setKind(editing.kind); setName(editing.name); setProvider(editing.provider); setAccountNo(editing.accountNo);
      setOpening(String(editing.kind === 'card' ? -(editing.openingBalance || 0) : editing.openingBalance ?? 0)); setColor(editing.color); setNote(editing.note);
      setLimit(editing.creditLimit ? String(editing.creditLimit) : '');
    } else {
      setKind('bank'); setName(''); setProvider(''); setAccountNo(''); setOpening(''); setColor('#3b82f6'); setNote(''); setLimit('');
    }
  }, [open, editing]);

  const kindInfo = ACCOUNT_KINDS.find((k) => k.value === kind)!;

  async function save() {
    if (!name.trim()) return setErr('Give the account a name');
    const entered = opening.trim() === '' ? 0 : parseAmount(opening.replace(/^−/, '-'));
    if (Number.isNaN(entered)) return setErr(kind === 'card' ? 'What you owe must be a number' : 'Opening balance must be a number');
    // a card's balance is money owed: entered as a plain amount, stored as a negative balance
    const ob = kind === 'card' ? -entered : entered;
    const lim = kind !== 'card' || limit.trim() === '' ? 0 : parseAmount(limit);
    if (Number.isNaN(lim) || lim < 0) return setErr('Credit limit must be a positive number');
    await upsert<Account>('accounts', {
      ...(editing ? { id: editing.id } : { sort: Date.now() % 1e9, archived: false }),
      kind, name: name.trim(), provider, accountNo: accountNo.trim(), openingBalance: ob,
      currency: 'BDT', color, icon: kindInfo.icon, note: note.trim(), creditLimit: lim,
    });
    toast({ message: editing ? 'Account updated' : 'Account added' });
    onClose();
  }

  async function toggleArchive() {
    if (!editing) return;
    await upsert<Account>('accounts', { id: editing.id, archived: !editing.archived });
    toast({ message: editing.archived ? 'Account restored' : 'Account archived' });
    onClose();
  }

  async function remove() {
    if (!editing) return;
    await softDelete('accounts', editing.id);
    toast({ message: 'Account deleted', action: { label: 'Undo', run: () => void restore('accounts', editing.id) } });
    onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={editing ? 'Edit account' : 'New account'}
      footer={
        <div className="flex gap-2">
          {editing && (
            <>
              <Button variant="secondary" onClick={toggleArchive} title={editing.archived ? 'Unarchive' : 'Archive'}>
                {editing.archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}
              </Button>
              {!hasTransactions && <Button variant="danger" onClick={remove} title="Delete"><Trash2 size={16} /></Button>}
            </>
          )}
          <Button className="flex-1" size="lg" onClick={save}>{editing ? 'Save changes' : 'Add account'}</Button>
        </div>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="space-y-5">
        <div>
          <span className="mb-2 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Type</span>
          <div className="grid grid-cols-4 gap-2">
            {ACCOUNT_KINDS.map((k) => (
              <button
                type="button"
                key={k.value}
                onClick={() => {
                  // card amounts are "you owe" (positive); others are balances: keep the same money when switching
                  if ((k.value === 'card') !== (kind === 'card') && opening.trim()) { const v = parseAmount(opening.replace(/^−/, '-')); if (!Number.isNaN(v)) setOpening(String(-v)); }
                  setKind(k.value); setColor(k.color); setProvider('');
                }}
                className={cx('flex flex-col items-center gap-1.5 rounded-2xl p-2 text-[11px] leading-tight transition', kind === k.value ? 'bg-brand-50 ring-2 ring-brand-500 dark:bg-brand-500/10' : 'hover:bg-slate-50 dark:hover:bg-slate-800')}
              >
                <IconBadge icon={k.icon} color={k.color} size={36} />
                <span className="text-slate-600 dark:text-slate-300">{k.label}</span>
              </button>
            ))}
          </div>
        </div>

        <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === 'mobile' ? 'e.g. bKash Personal' : kind === 'bo' ? 'e.g. LankaBangla BO' : 'e.g. DBBL Savings'} /></Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Provider">
            {PROVIDERS[kind] ? (
              <Select value={provider} onChange={(e) => setProvider(e.target.value)}>
                <option value="">—</option>
                {PROVIDERS[kind].map((p) => <option key={p}>{p}</option>)}
              </Select>
            ) : (
              <Input value={provider} onChange={(e) => setProvider(e.target.value)} placeholder="Optional" />
            )}
          </Field>
          <Field label="Account no." hint="Last 4 digits is enough"><Input value={accountNo} onChange={(e) => setAccountNo(e.target.value)} placeholder="•••• 1234" /></Field>
        </div>

        {kind === 'card' ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Credit limit" hint="The most the bank lets you spend">
              <AmountInput value={limit} onChange={(v) => setLimit(v)} placeholder="৳ 0" />
            </Field>
            <Field label="You owe on it now" hint="Today's card balance. 0 if paid off.">
              <AmountInput value={opening} onChange={(v) => setOpening(v)} placeholder="0" />
            </Field>
          </div>
        ) : (
          <Field label="Opening balance" hint={kind === 'loan' ? 'Use a negative number for money you owe' : 'Balance on the day you start tracking'}>
            <AmountInput value={opening} onChange={(v) => setOpening(v)} placeholder="0" />
          </Field>
        )}

        <div>
          <span className="mb-2 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Color</span>
          <div className="flex flex-wrap gap-2">
            {COLORS.map((c) => (
              <button type="button" key={c} onClick={() => setColor(c)} aria-label={c}
                className={cx('h-8 w-8 rounded-full transition', color === c ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-slate-900' : 'hover:scale-110')}
                style={{ background: c }} />
            ))}
          </div>
        </div>

        <Field label="Note"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" /></Field>
        {err && <p className="text-sm font-medium text-rose-600">{err}</p>}
        <button type="submit" className="hidden" />
      </form>
    </Sheet>
  );
}
