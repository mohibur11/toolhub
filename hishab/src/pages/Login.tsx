import { motion } from 'framer-motion';
import { Loader2, ShieldCheck, WifiOff, Sheet as SheetIcon, LineChart } from 'lucide-react';
import { useAuth } from '@/state/auth';
import { GOOGLE_CLIENT_ID, IN_TOOLHUB, TOOLHUB_URL } from '@/lib/config';
import { Button } from '@/components/ui';

export default function Login() {
  const { signIn, useLocal, step, error, phase } = useAuth();
  const busy = phase === 'working' || !!step;

  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden px-5">
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[32rem] w-[32rem] -translate-x-1/2 rounded-full bg-brand-400/20 blur-3xl dark:bg-brand-500/10" />
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }} className="relative w-full max-w-sm">
        <img src="./icon.svg" alt="" className="mx-auto mb-6 h-16 w-16 drop-shadow-lg" />
        <h1 className="text-center text-3xl font-semibold tracking-tight">Hishab</h1>
        <p className="mt-2 text-center text-slate-500 dark:text-slate-400">Every taka, every investment — in one calm place.</p>

        <div className="mt-8 space-y-3">
          {[
            { i: SheetIcon, t: 'Your data lives in your own Google Sheet' },
            { i: WifiOff, t: 'Works offline, syncs on its own' },
            { i: LineChart, t: 'Stocks, dividends, Sanchayapatra, Sukuk & more' },
            { i: ShieldCheck, t: 'The app can only see the sheet it creates' },
          ].map(({ i: I, t }) => (
            <div key={t} className="flex items-center gap-3 text-sm text-slate-600 dark:text-slate-300">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800"><I size={16} className="text-brand-600" /></span>
              {t}
            </div>
          ))}
        </div>

        <div className="mt-8 space-y-3">
          {GOOGLE_CLIENT_ID ? (
            <Button size="lg" variant="secondary" className="w-full" onClick={() => void signIn()} disabled={busy}>
              {busy ? <Loader2 size={18} className="animate-spin" /> : <GoogleG />}
              {busy ? step || 'Working…' : 'Continue with Google'}
            </Button>
          ) : (
            <div className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-800 ring-1 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-900">
              Google sign-in isn't set up yet. Put the client ID in <code className="font-mono">js/hishab-config.js</code> in Toolhub, or <code className="font-mono">VITE_GOOGLE_CLIENT_ID</code> in <code className="font-mono">.env</code> for local dev (see README).
            </div>
          )}
          <Button variant="ghost" className="w-full" onClick={() => void useLocal()} disabled={busy}>
            Try it without an account
          </Button>
          {error && <p className="text-center text-sm text-rose-600">{error}</p>}
          <p className="text-center text-xs text-slate-400">Guest data stays on this device only and doesn't sync.</p>
          <p className="flex justify-center gap-4 pt-2 text-xs text-slate-500">
            <a href="./privacy.html" className="hover:text-brand-600">Privacy policy</a>
            {IN_TOOLHUB && <a href={TOOLHUB_URL} className="hover:text-brand-600">← All tools</a>}
          </p>
        </div>
      </motion.div>
    </div>
  );
}

function GoogleG() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
