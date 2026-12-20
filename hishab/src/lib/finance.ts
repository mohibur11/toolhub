import { useMemo } from 'react';
import { useRows } from './repo';
import { today } from './format';
import { computeHoldings, qtyAt, tradeCash, type Holding } from './invest';
import { depositedBy, valueAt } from './fixed';
import { emiPositions, orphanEmiPayments } from './emi';
import type { Account, Category, Dividend, Emi, FixedIncome, FixedPayout, Instrument, Loan, Price, Trade, Transaction } from './schema';

export interface LoanSummary { given: number; returned: number; outstanding: number; interest: number; entries: Transaction[] }

export interface FinanceData {
  accounts: Account[]; transactions: Transaction[]; loans: Loan[]; trades: Trade[]; fixed: FixedIncome[]; emis: Emi[];
}

/** Account balances and loan positions as of the end of `date` (pure; used for today and for history). */
export function snapshot(d: FinanceData, date: string) {
  const balances = new Map<string, number>(d.accounts.map((a) => [a.id, Number(a.openingBalance) || 0]));
  const add = (id: string, v: number) => { if (id && balances.has(id)) balances.set(id, (balances.get(id) ?? 0) + v); };
  const loanById = new Map(d.loans.map((l) => [l.id, l]));
  const loanSum = new Map<string, LoanSummary>(d.loans.map((l) => [l.id, { given: 0, returned: 0, outstanding: 0, interest: 0, entries: [] }]));

  for (const t of d.transactions) {
    if (t.date > date) continue;
    const amt = Number(t.amount) || 0;
    switch (t.type) {
      case 'income': case 'loan_in': add(t.accountId, amt); break;
      case 'expense': case 'loan_out': add(t.accountId, -amt); break;
      case 'transfer': add(t.accountId, -amt); add(t.toAccountId, amt); break;
    }
    if (t.refType === 'loan') {
      const s = loanSum.get(t.refId), l = loanById.get(t.refId);
      if (!s || !l) continue;
      s.entries.push(t);
      if (t.type === 'income' || t.type === 'expense') { s.interest += amt; continue; }
      const isGive = l.direction === 'lent' ? t.type === 'loan_out' : t.type === 'loan_in';
      if (isGive) s.given += amt; else s.returned += amt;
    }
  }
  for (const t of d.trades) if (t.date <= date) add(t.accountId, tradeCash(t));
  for (const f of d.fixed) {
    if (!f.accountId) continue;
    add(f.accountId, -depositedBy(f, date));
    if (f.status === 'closed' && f.closedDate && f.closedDate <= date) add(f.accountId, Number(f.closedAmount) || 0);
  }

  let receivable = 0, payable = 0;
  for (const l of d.loans) {
    const s = loanSum.get(l.id)!;
    s.outstanding = l.status === 'written_off' ? 0 : Math.max(0, s.given - s.returned);
    if (l.direction === 'lent') receivable += s.outstanding; else payable += s.outstanding;
  }
  // relatives' EMIs on my cards: what they still owe me
  const emiPos = emiPositions(d.emis.filter((e) => e.purchaseDate <= date), d.transactions, date);
  let emiReceivable = 0;
  for (const p of emiPos.parties.values()) emiReceivable += p.outstanding;
  const cashTotal = d.accounts.filter((a) => !a.archived).reduce((s, a) => s + (balances.get(a.id) ?? 0), 0);
  const fixedValue = d.fixed.reduce((s, f) => s + valueAt(f, date), 0);
  return { balances, loanSum, receivable, payable, cashTotal, fixedValue, emiReceivable, emiPos };
}

/**
 * Shares held at the end of `date`, valued at the latest price known on or before that day
 * (DSE prices are saved daily); at cost for a share with no price yet.
 */
export function stockValueAt(trades: Trade[], dividends: Dividend[], prices: Price[], date: string) {
  const last = new Map<string, Price>();
  for (const p of prices) {
    if (p.date > date) continue;
    const c = last.get(p.instrumentId);
    if (!c || p.date > c.date || (p.date === c.date && p.updatedAt > c.updatedAt)) last.set(p.instrumentId, p);
  }
  const pos = new Map<string, { q: number; c: number }>();
  for (const t of trades.filter((x) => x.date <= date).sort((a, b) => a.date.localeCompare(b.date))) {
    const p = pos.get(t.instrumentId) ?? { q: 0, c: 0 };
    if (t.side === 'sell') { const avg = p.q ? p.c / p.q : 0; const s = Math.min(p.q, t.qty); p.c -= avg * s; p.q -= s; }
    else { p.q += t.qty; p.c += -tradeCash(t); }
    pos.set(t.instrumentId, p);
  }
  let v = 0;
  for (const [id, p] of pos) {
    if (p.q <= 0) continue;
    const lp = last.get(id);
    v += lp ? qtyAt(id, date, trades, dividends) * lp.price : p.c;
  }
  return v;
}

export function useFinance() {
  const accounts = useRows<Account>('accounts');
  const categories = useRows<Category>('categories');
  const transactions = useRows<Transaction>('transactions');
  const loansRaw = useRows<Loan>('loans');
  const instruments = useRows<Instrument>('instruments');
  const trades = useRows<Trade>('trades');
  const prices = useRows<Price>('prices');
  const dividends = useRows<Dividend>('dividends');
  const fixedRaw = useRows<FixedIncome>('fixedIncome');
  const payouts = useRows<FixedPayout>('fixedIncomePayouts');
  const emisRaw = useRows<Emi>('emis');

  return useMemo(() => {
    const ready = !!(accounts && categories && transactions && loansRaw && instruments && trades && prices && dividends && fixedRaw && payouts && emisRaw);
    const acc = (accounts ?? []).slice().sort((a, b) => (a.sort - b.sort) || a.name.localeCompare(b.name));
    const cats = (categories ?? []).slice().sort((a, b) => (a.sort - b.sort) || a.name.localeCompare(b.name));
    const txs = (transactions ?? []).slice().sort((a, b) => (b.date.localeCompare(a.date)) || b.createdAt.localeCompare(a.createdAt));
    const loans = (loansRaw ?? []).slice();
    const fixed = (fixedRaw ?? []).slice().sort((a, b) => a.maturityDate.localeCompare(b.maturityDate));
    const emis = (emisRaw ?? []).slice().sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate));
    const data: FinanceData = { accounts: acc, transactions: txs, loans, trades: trades ?? [], fixed, emis };
    const snap = snapshot(data, '9999-12-31');
    const todaySnap = snapshot(data, today());

    const holdings = computeHoldings(instruments ?? [], trades ?? [], dividends ?? [], prices ?? []);
    const held: Holding[] = [...holdings.values()].filter((h) => h.qty > 0).sort((a, b) => b.marketValue - a.marketValue);
    const stocksValue = held.reduce((s, h) => s + h.marketValue, 0);
    const stocksCost = held.reduce((s, h) => s + h.cost, 0);
    const fixedValue = todaySnap.fixedValue;

    // the EMI page lists every EMI, even one dated in the future; net worth counts one only from its purchase date
    const allEmi = emiPositions(emis, txs, today());
    const netWorth = snap.cashTotal + snap.receivable - snap.payable + todaySnap.emiReceivable + stocksValue + fixedValue;

    return {
      ready, data,
      accounts: acc, categories: cats, transactions: txs, loans,
      loanById: new Map(loans.map((l) => [l.id, l])), loanSum: snap.loanSum,
      receivable: snap.receivable, payable: snap.payable, balances: snap.balances, cashTotal: snap.cashTotal,
      instruments: instruments ?? [], trades: trades ?? [], prices: prices ?? [], dividends: dividends ?? [],
      holdings, held, stocksValue, stocksCost, fixed, payouts: payouts ?? [], fixedValue,
      investments: stocksValue + fixedValue,
      emis, emiByEmi: allEmi.byEmi, emiParties: allEmi.parties, emiReceivable: todaySnap.emiReceivable,
      emiOrphans: orphanEmiPayments(emis, txs),
      netWorth,
      accountById: new Map(acc.map((a) => [a.id, a])),
      categoryById: new Map(cats.map((c) => [c.id, c])),
      instrumentById: new Map((instruments ?? []).map((i) => [i.id, i])),
    };
  }, [accounts, categories, transactions, loansRaw, instruments, trades, prices, dividends, fixedRaw, payouts, emisRaw]);
}

export type Finance = ReturnType<typeof useFinance>;

export function monthTotals(txs: Transaction[], month: string) {
  let income = 0, expense = 0;
  const byCat = new Map<string, number>();
  for (const t of txs) {
    if (!t.date.startsWith(month)) continue;
    if (t.type === 'income') income += t.amount;
    else if (t.type === 'expense') { expense += t.amount; byCat.set(t.categoryId, (byCat.get(t.categoryId) ?? 0) + t.amount); }
  }
  return { income, expense, net: income - expense, byCat };
}

/** Income that arrives without work: dividends, savings profit, loan interest, rent. */
export const PASSIVE_CATEGORY_NAMES = ['Dividend', 'Profit & Interest', 'Rent Received'];
export function isPassive(t: Transaction, categoryName?: string) {
  return t.type === 'income' && (['dividend', 'fixed', 'loan'].includes(t.refType) || PASSIVE_CATEGORY_NAMES.includes(categoryName ?? ''));
}
