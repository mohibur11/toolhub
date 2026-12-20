import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { LayoutDashboard, ArrowLeftRight, Wallet, LineChart, PieChart, Settings, Plus, Eye, EyeOff, HandCoins, LayoutGrid, Target, Repeat, CreditCard, Tags } from 'lucide-react';
import { runRecurring } from '@/lib/recurring';
import { useToast } from './toast';
import { TransactionForm } from './TransactionForm';
import { SyncIndicator } from './SyncIndicator';
import { IconButton, Sheet, cx } from './ui';
import { useAuth } from '@/state/auth';
import { refreshDse } from '@/lib/dse';
import { usePrefs } from '@/state/prefs';
import type { Transaction, TxType } from '@/lib/schema';

interface QuickAdd { openTx(editing?: Transaction | null, type?: TxType): void }
const QuickCtx = createContext<QuickAdd>({ openTx: () => {} });
export const useQuickAdd = () => useContext(QuickCtx);

const NAV = [
  { to: '/', label: 'Home', icon: LayoutDashboard, end: true },
  { to: '/transactions', label: 'Activity', icon: ArrowLeftRight },
  { to: '/accounts', label: 'Accounts', icon: Wallet },
  { to: '/investments', label: 'Invest', icon: LineChart },
  { to: '/loans', label: 'Loans', icon: HandCoins },
  { to: '/emi', label: 'EMI', icon: CreditCard },
  { to: '/reports', label: 'Reports', icon: PieChart },
  { to: '/budgets', label: 'Budgets', icon: Target },
  { to: '/recurring', label: 'Repeating', icon: Repeat },
  { to: '/categories', label: 'Categories', icon: Tags },
  { to: '/settings', label: 'Settings', icon: Settings },
];
const MOBILE = [NAV[0], NAV[1], NAV[2]];
const MORE = NAV.slice(3);

export function Avatar({ size = 32 }: { size?: number }) {
  const { session } = useAuth();
  const u = session?.user;
  if (u?.picture) return <img src={u.picture} alt="" referrerPolicy="no-referrer" className="rounded-full" style={{ width: size, height: size }} />;
  return (
    <span className="inline-flex items-center justify-center rounded-full bg-brand-600 font-semibold text-white" style={{ width: size, height: size, fontSize: size * 0.42 }}>
      {(u?.name || 'G').slice(0, 1).toUpperCase()}
    </span>
  );
}

export function Layout() {
  const [tx, setTx] = useState<{ open: boolean; editing: Transaction | null; type: TxType }>({ open: false, editing: null, type: 'expense' });
  const navigate = useNavigate();
  const [more, setMore] = useState(false);
  const openTx = useCallback((editing: Transaction | null = null, type: TxType = 'expense') => {
    if (editing?.refType === 'loan') { navigate(`/loans?loan=${editing.refId}`); return; }
    if (editing?.refType === 'dividend' || editing?.refType === 'fixed') { navigate('/investments'); return; }
    if (editing?.refType === 'emi' || editing?.refType === 'emi_party') { navigate('/emi'); return; }
    setTx({ open: true, editing, type });
  }, [navigate]);
  const close = useCallback(() => setTx((t) => ({ ...t, open: false })), []);
  const loc = useLocation();
  const { hide, toggleHide } = usePrefs();
  const toast = useToast();

  // post due repeating entries (salary, rent, DPS…) on open and when the app comes back
  useEffect(() => {
    const run = () => runRecurring().then((n) => { if (n) toast({ message: `${n} repeating ${n > 1 ? 'entries' : 'entry'} added` }); }).catch(() => {});
    const t = setTimeout(run, 800);
    const onVis = () => { if (document.visibilityState === 'visible') run(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', onVis); };
  }, [toast]);

  // share prices from DSE: checked every minute while open; refreshDse decides if it's time (5 min trading, hourly otherwise)
  useEffect(() => {
    const run = () => { if (document.visibilityState === 'visible') void refreshDse(); };
    const t = setTimeout(run, 1500);
    const iv = setInterval(run, 60_000);
    document.addEventListener('visibilitychange', run);
    window.addEventListener('online', run);
    return () => { clearTimeout(t); clearInterval(iv); document.removeEventListener('visibilitychange', run); window.removeEventListener('online', run); };
  }, []);

  return (
    <QuickCtx.Provider value={{ openTx }}>
      <div className="flex min-h-dvh">
        {/* Sidebar (desktop) */}
        <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-slate-200/70 bg-white/70 px-4 py-5 backdrop-blur lg:flex dark:border-slate-800 dark:bg-slate-950/70">
          <Link to="/" className="mb-8 flex items-center gap-2.5 px-2">
            <img src="./icon.svg" alt="" className="h-8 w-8" />
            <span className="text-lg font-semibold tracking-tight">Hishab</span>
          </Link>
          <nav className="flex flex-1 flex-col gap-1">
            {NAV.map(({ to, label, icon: I, end }) => (
              <NavLink key={to} to={to} end={end} className={({ isActive }) => cx('relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition', isActive ? 'text-brand-700 dark:text-brand-400' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-900')}>
                {({ isActive }) => (
                  <>
                    {isActive && <motion.span layoutId="side-active" className="absolute inset-0 rounded-xl bg-brand-50 dark:bg-brand-500/10" transition={{ type: 'spring', bounce: 0.2, duration: 0.4 }} />}
                    <I size={18} className="relative" />
                    <span className="relative">{label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </nav>
          <button onClick={() => openTx()} className="mb-4 flex h-11 items-center justify-center gap-2 rounded-xl bg-brand-600 text-sm font-medium text-white shadow-lg shadow-brand-600/25 transition hover:bg-brand-700 active:scale-[0.98]">
            <Plus size={18} /> Add transaction
          </button>
          <div className="flex items-center justify-between rounded-xl px-1">
            <SyncIndicator />
            <IconButton label={hide ? 'Show balances' : 'Hide balances'} onClick={toggleHide}>{hide ? <EyeOff size={16} /> : <Eye size={16} />}</IconButton>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top bar (mobile) */}
          <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200/60 bg-slate-50/80 px-4 pt-[env(safe-area-inset-top)] backdrop-blur-lg lg:hidden dark:border-slate-800/60 dark:bg-slate-950/80">
            <Link to="/" className="flex h-14 items-center gap-2">
              <img src="./icon.svg" alt="" className="h-7 w-7" />
              <span className="font-semibold tracking-tight">Hishab</span>
            </Link>
            <div className="flex items-center gap-1">
              <SyncIndicator />
              <IconButton label={hide ? 'Show balances' : 'Hide balances'} onClick={toggleHide}>{hide ? <EyeOff size={17} /> : <Eye size={17} />}</IconButton>
              <Link to="/settings" aria-label="Settings" className="ml-1"><Avatar size={30} /></Link>
            </div>
          </header>

          <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-5 pb-32 sm:px-6 lg:px-10 lg:pt-10 lg:pb-12">
            {/* fade the new page in; no exit animation, so a page can never be left waiting invisible */}
            <motion.div key={loc.pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
              <Outlet />
            </motion.div>
          </main>
        </div>

        {/* Bottom nav (mobile) */}
        <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/70 bg-white/90 backdrop-blur-lg lg:hidden dark:border-slate-800 dark:bg-slate-950/90">
          <div className="relative mx-auto grid h-16 max-w-md grid-cols-5 items-center">
            {MOBILE.slice(0, 2).map((n) => <MobileLink key={n.to} {...n} />)}
            <div className="flex justify-center">
              <motion.button whileTap={{ scale: 0.9 }} onClick={() => openTx()} aria-label="Add transaction"
                className="-mt-8 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-xl shadow-brand-600/30">
                <Plus size={26} />
              </motion.button>
            </div>
            {MOBILE.slice(2).map((n) => <MobileLink key={n.to} {...n} />)}
            <button onClick={() => setMore(true)} className={cx('flex flex-col items-center gap-0.5 text-[11px] font-medium transition', MORE.some((m) => loc.pathname.startsWith(m.to)) ? 'text-brand-600 dark:text-brand-400' : 'text-slate-500')}>
              <LayoutGrid size={21} />
              More
            </button>
          </div>
        </nav>
      </div>
      <Sheet open={more} onClose={() => setMore(false)} title="More">
        <div className="grid grid-cols-3 gap-3 pb-2">
          {MORE.map(({ to, label, icon: I }) => (
            <Link key={to} to={to} onClick={() => setMore(false)} className="flex flex-col items-center gap-2 rounded-2xl bg-slate-50 p-4 text-sm font-medium transition active:scale-95 dark:bg-slate-800/60">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-400"><I size={20} /></span>
              {label}
            </Link>
          ))}
        </div>
      </Sheet>
      <TransactionForm open={tx.open} onClose={close} editing={tx.editing} defaultType={tx.type} />
    </QuickCtx.Provider>
  );
}

function MobileLink({ to, label, icon: I, end }: { to: string; label: string; icon: typeof Plus; end?: boolean }) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) => cx('flex flex-col items-center gap-0.5 text-[11px] font-medium transition', isActive ? 'text-brand-600 dark:text-brand-400' : 'text-slate-500')}>
      <I size={21} />
      {label}
    </NavLink>
  );
}

export function Page({ children }: { children: ReactNode }) { return <>{children}</>; }
