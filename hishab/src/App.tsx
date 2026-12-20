import { HashRouter, Route, Routes, Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from './state/auth';
import { Layout } from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Transactions from './pages/Transactions';
import Accounts from './pages/Accounts';
import Settings from './pages/Settings';
import Loans from './pages/Loans';
import Investments from './pages/Investments';
import Reports from './pages/Reports';
import Budgets from './pages/Budgets';
import RecurringPage from './pages/RecurringPage';
import EmiPage from './pages/EmiPage';
import Categories from './pages/Categories';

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
          <Route path="emi" element={<EmiPage />} />
          <Route path="investments" element={<Investments />} />
          <Route path="reports" element={<Reports />} />
          <Route path="budgets" element={<Budgets />} />
          <Route path="recurring" element={<RecurringPage />} />
          <Route path="categories" element={<Categories />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
