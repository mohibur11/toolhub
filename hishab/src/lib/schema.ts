// Single source of truth for the spreadsheet layout.
// Every entity tab gets the common columns first; new columns can be appended
// later and ensureSchema() will add them to existing sheets automatically.

export type ColType = 'string' | 'number' | 'boolean' | 'json';
export type Col = [name: string, type: ColType];

export const SCHEMA_VERSION = 1;
export const SPREADSHEET_TITLE = 'Hishab — Finance DB';

const COMMON: Col[] = [
  ['id', 'string'],
  ['createdAt', 'string'],
  ['updatedAt', 'string'],
  ['deleted', 'boolean'],
];

interface TableDef {
  sheet: string;
  cols: Col[];
  /** extra Dexie indexes besides id, _dirty, updatedAt */
  indexes?: string[];
}

export const TABLES = {
  accounts: {
    sheet: 'Accounts',
    cols: [
      ['name', 'string'], ['kind', 'string'], ['provider', 'string'], ['accountNo', 'string'],
      ['openingBalance', 'number'], ['currency', 'string'], ['color', 'string'], ['icon', 'string'],
      ['archived', 'boolean'], ['note', 'string'], ['sort', 'number'], ['creditLimit', 'number'],
    ],
    indexes: ['kind'],
  },
  categories: {
    sheet: 'Categories',
    cols: [
      ['name', 'string'], ['kind', 'string'], ['parentId', 'string'], ['icon', 'string'],
      ['color', 'string'], ['archived', 'boolean'], ['sort', 'number'],
    ],
    indexes: ['kind'],
  },
  transactions: {
    sheet: 'Transactions',
    cols: [
      ['date', 'string'], ['type', 'string'], ['amount', 'number'], ['accountId', 'string'],
      ['toAccountId', 'string'], ['categoryId', 'string'], ['payee', 'string'], ['note', 'string'],
      ['tags', 'string'], ['attachmentUrl', 'string'], ['recurringId', 'string'], ['refType', 'string'], ['refId', 'string'],
    ],
    indexes: ['date', 'accountId', 'toAccountId', 'categoryId'],
  },
  recurring: {
    sheet: 'Recurring',
    cols: [
      ['type', 'string'], ['amount', 'number'], ['accountId', 'string'], ['toAccountId', 'string'],
      ['categoryId', 'string'], ['payee', 'string'], ['note', 'string'], ['frequency', 'string'],
      ['interval', 'number'], ['nextDate', 'string'], ['endDate', 'string'], ['autoPost', 'boolean'], ['active', 'boolean'],
    ],
  },
  budgets: {
    sheet: 'Budgets',
    cols: [['month', 'string'], ['categoryId', 'string'], ['limit', 'number'], ['rollover', 'boolean']],
    indexes: ['month'],
  },
  instruments: {
    sheet: 'Instruments',
    cols: [
      ['symbol', 'string'], ['name', 'string'], ['kind', 'string'], ['exchange', 'string'],
      ['sector', 'string'], ['faceValue', 'number'], ['note', 'string'],
    ],
    indexes: ['symbol'],
  },
  trades: {
    sheet: 'Trades',
    cols: [
      ['date', 'string'], ['accountId', 'string'], ['instrumentId', 'string'], ['side', 'string'],
      ['qty', 'number'], ['price', 'number'], ['commission', 'number'], ['otherFees', 'number'], ['note', 'string'],
    ],
    indexes: ['date', 'instrumentId'],
  },
  prices: {
    sheet: 'Prices',
    cols: [['instrumentId', 'string'], ['date', 'string'], ['price', 'number'], ['source', 'string']],
    indexes: ['instrumentId'],
  },
  dividends: {
    sheet: 'Dividends',
    cols: [
      ['instrumentId', 'string'], ['recordDate', 'string'], ['payDate', 'string'], ['type', 'string'],
      ['ratePercent', 'number'], ['bonusShares', 'number'], ['gross', 'number'], ['tax', 'number'],
      ['net', 'number'], ['accountId', 'string'], ['note', 'string'],
    ],
    indexes: ['instrumentId'],
  },
  fixedIncome: {
    sheet: 'FixedIncome',
    cols: [
      ['kind', 'string'], ['name', 'string'], ['certificateNo', 'string'], ['institution', 'string'],
      ['principal', 'number'], ['ratePercent', 'number'], ['startDate', 'string'], ['maturityDate', 'string'],
      ['payoutFrequency', 'string'], ['taxPercent', 'number'], ['accountId', 'string'], ['nominee', 'string'],
      ['status', 'string'], ['note', 'string'], ['installment', 'number'], ['maturityAmount', 'number'],
      ['closedDate', 'string'], ['closedAmount', 'number'],
    ],
  },
  fixedIncomePayouts: {
    sheet: 'FixedIncomePayouts',
    cols: [
      ['fixedIncomeId', 'string'], ['dueDate', 'string'], ['gross', 'number'], ['tax', 'number'],
      ['net', 'number'], ['received', 'boolean'], ['receivedDate', 'string'], ['transactionId', 'string'],
    ],
    indexes: ['fixedIncomeId', 'dueDate'],
  },
  loans: {
    sheet: 'Loans',
    cols: [
      ['direction', 'string'], ['party', 'string'], ['phone', 'string'], ['principal', 'number'], ['ratePercent', 'number'],
      ['startDate', 'string'], ['dueDate', 'string'], ['accountId', 'string'], ['status', 'string'], ['note', 'string'],
    ],
  },
  emis: {
    sheet: 'EMIs',
    cols: [
      ['cardAccountId', 'string'], ['item', 'string'], ['merchant', 'string'], ['purchaseDate', 'string'],
      ['principal', 'number'], ['tenure', 'number'], ['ratePercent', 'number'], ['installment', 'number'],
      ['fee', 'number'], ['firstDueDate', 'string'], ['forWhom', 'string'], ['phone', 'string'],
      ['categoryId', 'string'], ['status', 'string'], ['settledDate', 'string'], ['note', 'string'],
    ],
    indexes: ['cardAccountId'],
  },
  goals: {
    sheet: 'Goals',
    cols: [
      ['name', 'string'], ['target', 'number'], ['deadline', 'string'], ['linkedIds', 'json'],
      ['color', 'string'], ['icon', 'string'], ['note', 'string'],
    ],
  },
  settings: {
    sheet: 'Settings',
    cols: [['value', 'json']],
  },
} satisfies Record<string, TableDef>;

export type TableName = keyof typeof TABLES;
export const TABLE_NAMES = Object.keys(TABLES) as TableName[];

export function columnsOf(t: TableName): Col[] {
  return [...COMMON, ...(TABLES[t].cols as Col[])];
}

export interface BaseRow {
  id: string;
  createdAt: string;
  updatedAt: string;
  deleted: boolean;
  /** local only: 1 = not yet pushed to the sheet */
  _dirty?: 0 | 1;
}

export type AccountKind = 'bank' | 'cash' | 'mobile' | 'card' | 'bo' | 'savings' | 'loan' | 'other';

export interface Account extends BaseRow {
  name: string; kind: AccountKind; provider: string; accountNo: string;
  openingBalance: number; currency: string; color: string; icon: string;
  archived: boolean; note: string; sort: number;
  /** credit cards only: the most the bank lets you owe on it (0 = not set) */
  creditLimit?: number;
}

export interface Category extends BaseRow {
  name: string; kind: 'expense' | 'income'; parentId: string; icon: string;
  color: string; archived: boolean; sort: number;
}

/** loan_out = money leaves you (lending, or repaying a debt); loan_in = money comes to you (borrowing, or being repaid) */
export type TxType = 'expense' | 'income' | 'transfer' | 'loan_out' | 'loan_in';

export interface Transaction extends BaseRow {
  date: string; type: TxType; amount: number; accountId: string; toAccountId: string;
  categoryId: string; payee: string; note: string; tags: string; attachmentUrl: string;
  recurringId: string; refType: string; refId: string;
}

export interface Setting extends BaseRow { value: unknown }

export type LoanDirection = 'lent' | 'borrowed';
export type LoanStatus = 'open' | 'settled' | 'written_off';

export interface Loan extends BaseRow {
  direction: LoanDirection; party: string; phone: string; principal: number; ratePercent: number;
  startDate: string; dueDate: string; accountId: string; status: LoanStatus; note: string;
}

export interface Instrument extends BaseRow {
  symbol: string; name: string; kind: string; exchange: string; sector: string; faceValue: number; note: string;
}
export type TradeSide = 'buy' | 'sell' | 'ipo' | 'right';
export interface Trade extends BaseRow {
  date: string; accountId: string; instrumentId: string; side: TradeSide; qty: number; price: number;
  commission: number; otherFees: number; note: string;
}
export interface Price extends BaseRow { instrumentId: string; date: string; price: number; source: string }
export interface Dividend extends BaseRow {
  instrumentId: string; recordDate: string; payDate: string; type: 'cash' | 'stock'; ratePercent: number;
  bonusShares: number; gross: number; tax: number; net: number; accountId: string; note: string;
}
export type PayoutFrequency = 'monthly' | 'quarterly' | 'half_yearly' | 'yearly' | 'at_maturity';
export interface FixedIncome extends BaseRow {
  kind: string; name: string; certificateNo: string; institution: string; principal: number; ratePercent: number;
  startDate: string; maturityDate: string; payoutFrequency: PayoutFrequency; taxPercent: number; accountId: string;
  nominee: string; status: 'active' | 'closed'; note: string; installment: number; maturityAmount: number;
  closedDate: string; closedAmount: number;
}
export interface FixedPayout extends BaseRow {
  fixedIncomeId: string; dueDate: string; gross: number; tax: number; net: number; received: boolean;
  receivedDate: string; transactionId: string;
}
export interface Budget extends BaseRow { month: string; categoryId: string; limit: number; rollover: boolean }
export type Frequency = 'daily' | 'weekly' | 'monthly' | 'yearly';
export interface Recurring extends BaseRow {
  type: 'expense' | 'income' | 'transfer'; amount: number; accountId: string; toAccountId: string; categoryId: string;
  payee: string; note: string; frequency: Frequency; interval: number; nextDate: string; endDate: string;
  autoPost: boolean; active: boolean;
}

export interface Emi extends BaseRow {
  cardAccountId: string; item: string; merchant: string; purchaseDate: string; principal: number; tenure: number;
  ratePercent: number; installment: number; fee: number; firstDueDate: string;
  /** '' = my own EMI; otherwise the relative/friend who uses the card and pays me back */
  forWhom: string; phone: string; categoryId: string; status: 'active' | 'settled'; settledDate: string; note: string;
}
