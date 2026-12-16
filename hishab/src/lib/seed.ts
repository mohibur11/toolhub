import { bulkInsert } from './repo';
import type { Account, Category } from './schema';

type C = [name: string, icon: string, color: string];

const EXPENSE: C[] = [
  ['Groceries & Bazar', 'ShoppingBasket', '#16a34a'], ['Dining Out', 'UtensilsCrossed', '#f97316'],
  ['Rent', 'Home', '#6366f1'], ['Electricity', 'Zap', '#eab308'], ['Gas', 'Flame', '#ef4444'],
  ['Water', 'Droplets', '#0ea5e9'], ['Internet', 'Wifi', '#8b5cf6'], ['Mobile Recharge', 'Smartphone', '#14b8a6'],
  ['Transport', 'Car', '#3b82f6'], ['Health & Medicine', 'HeartPulse', '#e11d48'], ['Education', 'GraduationCap', '#7c3aed'],
  ['Shopping', 'ShoppingBag', '#db2777'], ['Family Support', 'Users', '#0891b2'], ['Household Help', 'Sparkles', '#65a30d'],
  ['Festival & Eid', 'Moon', '#a855f7'], ['Zakat & Charity', 'HandHeart', '#059669'], ['Entertainment', 'Clapperboard', '#f43f5e'],
  ['Personal Care', 'Scissors', '#ec4899'], ['Travel', 'Plane', '#06b6d4'], ['Subscriptions', 'Repeat', '#64748b'],
  ['Bank & Service Fees', 'Landmark', '#78716c'], ['Tax', 'Receipt', '#dc2626'], ['Gifts Given', 'Gift', '#f59e0b'],
  ['Other Expense', 'CircleEllipsis', '#94a3b8'],
];
const INCOME: C[] = [
  ['Salary', 'Briefcase', '#10b981'], ['Bonus', 'BadgePlus', '#22c55e'], ['Business', 'Store', '#0d9488'],
  ['Freelance', 'Laptop', '#06b6d4'], ['Rent Received', 'Building2', '#6366f1'], ['Profit & Interest', 'Percent', '#8b5cf6'],
  ['Dividend', 'TrendingUp', '#f59e0b'], ['Gifts Received', 'Gift', '#ec4899'], ['Refund', 'Undo2', '#64748b'],
  ['Other Income', 'CircleEllipsis', '#94a3b8'],
];

export async function seedDefaults() {
  const cats: Partial<Category>[] = [
    ...EXPENSE.map(([name, icon, color], i) => ({ name, icon, color, kind: 'expense' as const, parentId: '', archived: false, sort: i })),
    ...INCOME.map(([name, icon, color], i) => ({ name, icon, color, kind: 'income' as const, parentId: '', archived: false, sort: i })),
  ];
  await bulkInsert<Category>('categories', cats);
  await bulkInsert<Account>('accounts', [
    { name: 'Cash', kind: 'cash', provider: '', accountNo: '', openingBalance: 0, currency: 'BDT', color: '#10b981', icon: 'Wallet', archived: false, note: '', sort: 0 },
  ]);
}
