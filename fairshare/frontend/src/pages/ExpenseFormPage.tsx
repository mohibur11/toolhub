import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { CATEGORIES } from '@shared/categories';
import { currencyInfo, formatMoney, minorToInput, toMinor } from '@shared/money';
import { computeShares, SplitError, validatePayers } from '@shared/split';
import type { Expense, ExpenseInput, GroupDetail, Member, Payer, Share, SplitInput, SplitMethod } from '@shared/types';
import { useGroup, useGroupWrite } from '../api/hooks';
import { useMe } from '../auth/AuthContext';
import { useToast } from '../components/Toast';
import { PlusButton, SumHint } from '../components/SumHint';
import { AppBar, Avatar, ErrorState, ListSkeleton, Page } from '../components/ui';
import { todayIso } from '../lib/date';
import { newId } from '../lib/id';

const METHODS: { id: SplitMethod; label: string; hint: string }[] = [
  { id: 'EQUAL', label: 'Equally', hint: 'Split evenly between selected people' },
  {
    id: 'EXACT',
    label: 'Amounts',
    hint: 'Type amounts that are only for one person. What’s left is split equally between the ticked people.',
  },
  { id: 'PERCENT', label: 'Percent', hint: 'Enter a percentage for each person' },
  { id: 'SHARES', label: 'Shares', hint: 'e.g. a couple = 2 shares, a single = 1' },
];

export default function ExpenseFormPage() {
  const { groupId = '', expenseId } = useParams();
  const q = useGroup(groupId);
  const existing = expenseId ? q.data?.expenses.find((e) => e.id === expenseId) : undefined;
  const title = expenseId ? 'Edit expense' : 'Add expense';

  return (
    <>
      <AppBar back title={title} subtitle={q.data?.group.name} />
      <Page>
        {q.isLoading ? (
          <ListSkeleton />
        ) : !q.data ? (
          <ErrorState error={q.error ?? new Error('Group not found')} />
        ) : expenseId && !existing ? (
          <ErrorState error={new Error('Expense not found')} />
        ) : (
          <ExpenseForm d={q.data} existing={existing} />
        )}
      </Page>
    </>
  );
}

type Values = Record<string, string>;

function initialState(d: GroupDetail, me: string, e?: Expense) {
  const cur = d.group.currency;
  const active = d.members.filter((m) => m.active).map((m) => m.email);
  const values: Record<SplitMethod, Values> = { EQUAL: {}, EXACT: {}, PERCENT: {}, SHARES: {} };
  if (!e) {
    return {
      description: '',
      amount: '',
      date: todayIso(),
      category: 'general',
      notes: '',
      receiptFileId: '',
      multiPayer: false,
      payer: me,
      payerAmounts: {} as Values,
      method: 'EQUAL' as SplitMethod,
      included: new Set(active),
      values,
    };
  }
  // EXACT: the box holds the person's own amount (their equal part of the rest is added on top).
  const shareInput = (s: Share) => {
    if (e.splitMethod !== 'EXACT') return String(s.input ?? '');
    const own = s.input ?? s.shareMinor;
    return own > 0 ? minorToInput(own, cur) : '';
  };
  e.shares.forEach((s) => (values[e.splitMethod][s.email] = shareInput(s)));
  const restSharers = e.splitMethod === 'EXACT' ? e.shares.filter((s) => s.rest).map((s) => s.email) : [];
  return {
    description: e.description,
    amount: minorToInput(e.amountMinor, cur),
    date: e.date,
    category: e.category,
    notes: e.notes,
    receiptFileId: e.receiptFileId,
    multiPayer: e.payers.length > 1,
    payer: e.payers[0]?.email ?? me,
    payerAmounts: Object.fromEntries(e.payers.map((p) => [p.email, minorToInput(p.amountMinor, cur)])) as Values,
    method: e.splitMethod,
    // Ticked people: who splits equally (Equally), or who shares the rest (Amounts).
    included: new Set(e.splitMethod === 'EQUAL' ? e.shares.map((s) => s.email) : restSharers.length ? restSharers : active),
    values,
  };
}

function ExpenseForm({ d, existing }: { d: GroupDetail; existing?: Expense }) {
  const me = useMe();
  const navigate = useNavigate();
  const toast = useToast();
  const add = useGroupWrite(d.group.id, 'addExpense');
  const update = useGroupWrite(d.group.id, 'updateExpense');
  const cur = d.group.currency;
  const symbol = currencyInfo(cur).symbol;
  const members = d.members.filter((m) => m.active);
  const init = useMemo(() => initialState(d, me.email, existing), []); // eslint-disable-line react-hooks/exhaustive-deps

  const [description, setDescription] = useState(init.description);
  const [amount, setAmount] = useState(init.amount);
  const [date, setDate] = useState(init.date);
  const [category, setCategory] = useState(init.category);
  const [notes, setNotes] = useState(init.notes);
  const [multiPayer, setMultiPayer] = useState(init.multiPayer);
  const [payer, setPayer] = useState(init.payer);
  const [payerAmounts, setPayerAmounts] = useState<Values>(init.payerAmounts);
  const [method, setMethod] = useState<SplitMethod>(init.method);
  const [included, setIncluded] = useState<Set<string>>(init.included);
  const [values, setValues] = useState(init.values);
  const [showCategories, setShowCategories] = useState(false);
  const [showNotes, setShowNotes] = useState(!!init.notes);

  const amountMinor = toMinor(amount, cur);
  const amountOk = Number.isInteger(amountMinor) && amountMinor > 0;

  // Shares default to 1 per person the first time "Shares" is chosen.
  useEffect(() => {
    if (method === 'SHARES' && Object.keys(values.SHARES).length === 0)
      setValues((v) => ({ ...v, SHARES: Object.fromEntries(members.map((m) => [m.email, '1'])) }));
  }, [method]); // eslint-disable-line react-hooks/exhaustive-deps

  const payers: Payer[] = multiPayer
    ? members.map((m) => ({ email: m.email, amountMinor: payerAmounts[m.email] ? toMinor(payerAmounts[m.email], cur) : 0 }))
    : [{ email: payer, amountMinor: amountOk ? amountMinor : 0 }];

  const splitInputs: SplitInput[] =
    method === 'EQUAL'
      ? members.filter((m) => included.has(m.email)).map((m) => ({ email: m.email }))
      : members.map((m) => {
          const raw = values[method][m.email] ?? '';
          const value = raw === '' ? 0 : method === 'EXACT' ? toMinor(raw, cur) : Number(raw);
          return method === 'EXACT' && included.has(m.email) ? { email: m.email, value, rest: true } : { email: m.email, value };
        });

  // Live validation using the exact same logic the server runs.
  const { shares, error } = useMemo(() => {
    if (!amountOk) return { shares: [] as Share[], error: amount ? 'Enter a valid amount' : '' };
    try {
      validatePayers(amountMinor, payers);
      return { shares: computeShares(amountMinor, method, splitInputs), error: '' };
    } catch (e) {
      return { shares: [] as Share[], error: e instanceof SplitError ? e.message : String(e) };
    }
  }, [amountMinor, amountOk, amount, JSON.stringify(payers), method, JSON.stringify(splitInputs)]); // eslint-disable-line react-hooks/exhaustive-deps

  const shareOf = (email: string) => shares.find((s) => s.email === email)?.shareMinor ?? 0;

  // Amounts: what's left of the total after everyone's own amounts, and who shares it.
  const exactLeft =
    method === 'EXACT' && amountOk ? amountMinor - splitInputs.reduce((a, s) => a + (Number.isFinite(s.value) ? (s.value ?? 0) : 0), 0) : 0;
  const restCount = members.filter((m) => included.has(m.email)).length;

  /** A problem with the split, explained right under it (the same check also blocks saving). */
  const remaining = (() => {
    if (!amountOk) return null;
    if (method === 'EXACT') {
      if (exactLeft < 0) return `The amounts are ${formatMoney(-exactLeft, cur)} more than the total. Lower some of them.`;
      if (exactLeft > 0 && restCount === 0)
        return `${formatMoney(exactLeft, cur)} isn't assigned yet. Tick who shares it, or type more amounts.`;
      return null;
    }
    if (method === 'PERCENT') {
      const left = Math.round((100 - splitInputs.reduce((a, s) => a + (s.value ?? 0), 0)) * 100) / 100;
      return left === 0 ? null : left > 0 ? `${left}% still to assign.` : `${-left}% over 100%. Lower some percentages.`;
    }
    return null;
  })();

  const payerRemaining =
    multiPayer && amountOk ? amountMinor - payers.reduce((a, p) => a + (Number.isFinite(p.amountMinor) ? p.amountMinor : 0), 0) : 0;
  // Problems already explained next to the field don't need repeating above the Save button.
  const explainedInline = !!remaining || payerRemaining !== 0;

  const canSave = !!description.trim() && amountOk && !error;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    const input: ExpenseInput = {
      description: description.trim(),
      category,
      amountMinor,
      date,
      splitMethod: method,
      payers: payers.filter((p) => p.amountMinor > 0),
      splitInputs,
      notes,
      receiptFileId: '',
    };
    if (existing) {
      update.mutate({ expenseId: existing.id, expense: input }, { onSuccess: () => toast.success('Expense updated') });
      navigate(`/g/${d.group.id}/expense/${existing.id}`, { replace: true });
    } else {
      add.mutate({ expense: input, clientId: newId() }, { onSuccess: () => toast.success('Expense saved') });
      navigate(`/g/${d.group.id}`, { replace: true });
    }
  };

  const cat = CATEGORIES.find((c) => c.id === category) ?? CATEGORIES[0];

  return (
    <form onSubmit={submit} className="space-y-4">
      {/* Description + amount */}
      <div className="card space-y-4 p-4">
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => setShowCategories((s) => !s)}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-2xl dark:bg-slate-800"
            aria-label={`Category: ${cat.label}`}
            title={cat.label}
          >
            {cat.emoji}
          </button>
          <input
            className="input h-12 text-base"
            placeholder="What was it for?"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={120}
            required
            autoFocus={!existing}
          />
        </div>
        {showCategories && (
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
            {CATEGORIES.map((c) => (
              <button
                type="button"
                key={c.id}
                onClick={() => {
                  setCategory(c.id);
                  setShowCategories(false);
                }}
                className={`flex flex-col items-center gap-1 rounded-xl p-2 text-[11px] ${category === c.id ? 'bg-brand-100 text-brand-800 dark:bg-brand-900/50 dark:text-brand-200' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}
              >
                <span className="text-xl">{c.emoji}</span>
                <span className="line-clamp-1">{c.label.split(' ')[0]}</span>
              </button>
            ))}
          </div>
        )}
        <div className="flex gap-3">
          <div className="relative flex-1">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-lg font-semibold text-slate-400">{symbol}</span>
            <input
              id="expense-amount"
              className="input h-14 pl-10 pr-12 text-2xl font-bold"
              style={{ paddingLeft: `${1.25 + symbol.length * 0.7}rem` }}
              inputMode="decimal"
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
            <PlusButton value={amount} onChange={setAmount} inputId="expense-amount" />
          </div>
          <input
            type="date"
            className="input h-14 w-40"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
            aria-label="Date"
          />
        </div>
        <SumHint value={amount} currency={cur} />
      </div>

      {/* Paid by */}
      <div className="card p-4">
        <div className="mb-3 flex items-center justify-between">
          <span className="label mb-0">Paid by</span>
          <button
            type="button"
            className="text-xs font-semibold text-brand-700 dark:text-brand-400"
            onClick={() => setMultiPayer((m) => !m)}
          >
            {multiPayer ? 'Single payer' : 'Multiple people paid'}
          </button>
        </div>
        {!multiPayer ? (
          <div className="flex flex-wrap gap-2">
            {members.map((m) => (
              <PersonPill key={m.email} m={m} me={me.email} selected={payer === m.email} onClick={() => setPayer(m.email)} />
            ))}
          </div>
        ) : (
          <div className="space-y-2">
            {members.map((m) => (
              <PersonRow key={m.email} m={m} me={me.email}>
                <AmountInput
                  prefix={symbol}
                  value={payerAmounts[m.email] ?? ''}
                  onChange={(v) => setPayerAmounts((p) => ({ ...p, [m.email]: v }))}
                />
              </PersonRow>
            ))}
            {amountOk && payerRemaining !== 0 && (
              <Note tone="warn">
                {payerRemaining > 0
                  ? `${formatMoney(payerRemaining, cur)} of the total isn't covered by a payer yet.`
                  : `The paid amounts are ${formatMoney(-payerRemaining, cur)} more than the total.`}
              </Note>
            )}
          </div>
        )}
      </div>

      {/* Split */}
      <div className="card p-4">
        <span className="label">Split</span>
        <div className="mb-2 grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          {METHODS.map((m) => (
            <button
              type="button"
              key={m.id}
              onClick={() => setMethod(m.id)}
              className={`rounded-lg py-2 text-xs font-semibold transition ${method === m.id ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-600 dark:text-white' : 'text-slate-500'}`}
            >
              {m.label}
            </button>
          ))}
        </div>
        <p className="mb-3 text-xs text-slate-500">{METHODS.find((m) => m.id === method)!.hint}</p>

        {(method === 'EQUAL' || method === 'EXACT') && (
          <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            <span>{method === 'EXACT' ? 'Shares the rest' : ''}</span>
            <span className="flex items-center gap-3">
              {method === 'EXACT' && <span>Just theirs</span>}
              <button
                type="button"
                className="text-xs normal-case tracking-normal text-brand-700 dark:text-brand-400"
                onClick={() => setIncluded(included.size === members.length ? new Set() : new Set(members.map((m) => m.email)))}
              >
                {included.size === members.length ? 'Tick none' : 'Tick all'}
              </button>
            </span>
          </div>
        )}

        <div className="space-y-2">
          {members.map((m) => (
            <PersonRow
              key={m.email}
              m={m}
              me={me.email}
              sub={amountOk && shareOf(m.email) > 0 ? `owes ${formatMoney(shareOf(m.email), cur)}` : undefined}
              lead={
                method === 'EXACT' && (
                  <input
                    type="checkbox"
                    className="h-5 w-5 shrink-0 rounded accent-brand-600"
                    checked={included.has(m.email)}
                    onChange={(e) => {
                      const next = new Set(included);
                      if (e.target.checked) next.add(m.email);
                      else next.delete(m.email);
                      setIncluded(next);
                    }}
                    aria-label={`${m.displayName} shares the rest`}
                  />
                )
              }
            >
              {method === 'EQUAL' ? (
                <input
                  type="checkbox"
                  className="h-5 w-5 rounded accent-brand-600"
                  checked={included.has(m.email)}
                  onChange={(e) => {
                    const next = new Set(included);
                    if (e.target.checked) next.add(m.email);
                    else next.delete(m.email);
                    setIncluded(next);
                  }}
                  aria-label={`Include ${m.displayName}`}
                />
              ) : (
                <AmountInput
                  prefix={method === 'EXACT' ? symbol : undefined}
                  suffix={method === 'PERCENT' ? '%' : method === 'SHARES' ? 'sh' : undefined}
                  value={values[method][m.email] ?? ''}
                  onChange={(v) => setValues((all) => ({ ...all, [method]: { ...all[method], [m.email]: v } }))}
                />
              )}
            </PersonRow>
          ))}
        </div>
        {remaining && <Note tone="warn">{remaining}</Note>}
        {method === 'EXACT' && amountOk && !remaining && (
          <Note>
            {exactLeft === 0 ? (
              <NoteRow label="Assigned to individual amounts" value={`All ${formatMoney(amountMinor, cur)}`} />
            ) : (
              <>
                <NoteRow label="Left to share" value={formatMoney(exactLeft, cur)} />
                <NoteRow
                  label={`Split equally between ${restCount === 1 ? '1 person' : `${restCount} people`}`}
                  value={`${exactLeft % restCount ? '≈ ' : ''}${formatMoney(Math.round(exactLeft / restCount), cur)} each`}
                  accent
                />
              </>
            )}
          </Note>
        )}
        {method === 'EQUAL' && amountOk && included.size > 0 && (
          <Note>
            <NoteRow
              label={`Split equally between ${included.size === 1 ? '1 person' : `${included.size} people`}`}
              value={`${amountMinor % included.size ? '≈ ' : ''}${formatMoney(Math.round(amountMinor / included.size), cur)} each`}
              accent
            />
          </Note>
        )}
      </div>

      {/* Extras */}
      <div className="card space-y-3 p-4">
        {showNotes ? (
          <textarea
            className="input"
            rows={2}
            maxLength={1000}
            placeholder="Notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        ) : (
          <button type="button" className="text-sm font-medium text-brand-700 dark:text-brand-400" onClick={() => setShowNotes(true)}>
            + Add notes
          </button>
        )}
      </div>

      {error && !explainedInline && <Note tone="warn">{error}</Note>}

      <div className="sticky bottom-[calc(1rem+env(safe-area-inset-bottom))] z-10">
        <button
          type="submit"
          className="btn-primary w-full py-3.5 text-base shadow-md shadow-slate-900/10 dark:shadow-black/30"
          disabled={!canSave}
        >
          {existing ? 'Save changes' : 'Save expense'}
        </button>
      </div>
    </form>
  );
}

function PersonPill({ m, me, selected, onClick }: { m: Member; me: string; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-sm transition ${
        selected ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
      }`}
    >
      <Avatar name={m.displayName} email={m.email} pictureUrl={m.pictureUrl} size={26} />
      {m.email === me ? 'You' : m.displayName.split(' ')[0]}
    </button>
  );
}

/** Calm info panel under a section: neutral grey for information, soft amber for something to fix. */
function Note({ tone = 'info', children }: { tone?: 'info' | 'warn'; children: React.ReactNode }) {
  const look =
    tone === 'warn'
      ? 'bg-amber-50 text-amber-900 ring-amber-200/80 dark:bg-amber-400/10 dark:text-amber-100 dark:ring-amber-300/20'
      : 'bg-slate-50 text-slate-700 ring-slate-200/80 dark:bg-slate-800/60 dark:text-slate-200 dark:ring-slate-700/60';
  return (
    <div
      role={tone === 'warn' ? 'alert' : undefined}
      className={`mt-3 space-y-1.5 rounded-xl px-3.5 py-3 text-sm leading-snug ring-1 ${look}`}
    >
      {children}
    </div>
  );
}

function NoteRow({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-slate-500 dark:text-slate-400">{label}</span>
      <span className={`shrink-0 font-semibold tabular-nums ${accent ? 'text-brand-700 dark:text-brand-300' : ''}`}>{value}</span>
    </div>
  );
}

function PersonRow({
  m,
  me,
  sub,
  lead,
  children,
}: {
  m: Member;
  me: string;
  sub?: string;
  lead?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3">
      {lead}
      <Avatar name={m.displayName} email={m.email} pictureUrl={m.pictureUrl} size={32} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{m.email === me ? 'You' : m.displayName}</p>
        {sub && <p className="text-xs text-slate-500">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

function AmountInput({
  value,
  onChange,
  prefix,
  suffix,
}: {
  value: string;
  onChange: (v: string) => void;
  prefix?: string;
  suffix?: string;
}) {
  return (
    <div className="relative w-32">
      {prefix && <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">{prefix}</span>}
      <input
        className={`input py-2 text-right ${prefix ? 'pl-8' : ''} ${suffix ? 'pr-9' : ''}`}
        inputMode="decimal"
        placeholder="0"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {suffix && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">{suffix}</span>}
    </div>
  );
}
