import { HashRouter, Route, Routes, Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from './state/auth';
import { Layout } from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Transactions from './pages/Transactions';
import Accounts from './pages/Accounts';
import Settings from './pages/Settings';
import ComingSoon from './pages/ComingSoon';
import Loans from './pages/Loans';

export default function App() {
  const { phase } = useAuth();
  if (phase === 'loading') return <div className="flex h-dvh items-center justify-center"><Loader2 className="animate-spin text-brand-600" /></div>;
  if (phase !== 'ready') return <Login />;
  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="transactions" element={<Transactions />} />
          <Route path="accounts" element={<Accounts />} />
          <Route path="loans" element={<Loans />} />
          <Route path="investments" element={<ComingSoon title="Investments" icon="TrendingUp" text="Stocks (DSE/CSE), dividends, Sanchayapatra, Sukuk, bonds, FDR & DPS — with profit/loss and payout schedules." />} />
          <Route path="reports" element={<ComingSoon title="Reports" icon="LineChart" text="Charts for net worth, cash flow, spending by category, portfolio mix and passive income." />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
