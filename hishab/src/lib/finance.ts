import { useMemo } from 'react';
import { useRows } from './repo';
import type { Account, Category, Loan, Transaction } from './schema';

export interface LoanSummary { given: number; returned: number; outstanding: number; interest: number; entries: Transaction[] }

export function useFinance() {
  const accounts = useRows<Account>('accounts');
  const categories = useRows<Category>('categories');
  const transactions = useRows<Transaction>('transactions');
  const loansRaw = useRows<Loan>('loans');

  return useMemo(() => {
    const ready = !!(accounts && categories && transactions && loansRaw);
    const acc = (accounts ?? []).slice().sort((a, b) => (a.sort - b.sort) || a.name.localeCompare(b.name));
    const cats = (categories ?? []).slice().sort((a, b) => (a.sort - b.sort) || a.name.localeCompare(b.name));
    const txs = (transactions ?? []).slice().sort((a, b) => (b.date.localeCompare(a.date)) || b.createdAt.localeCompare(a.createdAt));
    const loans = (loansRaw ?? []).slice();
    const loanById = new Map(loans.map((l) => [l.id, l]));

    const balances = new Map<string, number>(acc.map((a) => [a.id, Number(a.openingBalance) || 0]));
    const add = (id: string, v: number) => { if (id) balances.set(id, (balances.get(id) ?? 0) + v); };
    const loanSum = new Map<string, LoanSummary>(loans.map((l) => [l.id, { given: 0, returned: 0, outstanding: 0, interest: 0, entries: [] }]));

    for (const t of txs) {
      const amt = Number(t.amount) || 0;
      switch (t.type) {
        case 'income': add(t.accountId, amt); break;
        case 'expense': add(t.accountId, -amt); break;
        case 'transfer': add(t.accountId, -amt); add(t.toAccountId, amt); break;
        case 'loan_in': add(t.accountId, amt); break;
        case 'loan_out': add(t.accountId, -amt); break;
      }
      if (t.refType === 'loan') {
        const s = loanSum.get(t.refId);
        const l = loanById.get(t.refId);
        if (!s || !l) continue;
        s.entries.push(t);
        if (t.type === 'income' || t.type === 'expense') { s.interest += amt; continue; }
        const isGive = l.direction === 'lent' ? t.type === 'loan_out' : t.type === 'loan_in';
        if (isGive) s.given += amt; else s.returned += amt;
      }
    }
    let receivable = 0, payable = 0;
    for (const l of loans) {
      const s = loanSum.get(l.id)!;
      s.outstanding = l.status === 'written_off' ? 0 : Math.max(0, s.given - s.returned);
      if (l.direction === 'lent') receivable += s.outstanding; else payable += s.outstanding;
    }

    const cashTotal = acc.filter((a) => !a.archived).reduce((s, a) => s + (balances.get(a.id) ?? 0), 0);
    const netWorth = cashTotal + receivable - payable;
    const accountById = new Map(acc.map((a) => [a.id, a]));
    const categoryById = new Map(cats.map((c) => [c.id, c]));

    return { ready, accounts: acc, categories: cats, transactions: txs, loans, loanById, loanSum, receivable, payable, balances, cashTotal, netWorth, accountById, categoryById };
  }, [accounts, categories, transactions, loansRaw]);
}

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
