import { CloudOff, RefreshCw, Check, AlertTriangle, KeyRound, HardDrive } from 'lucide-react';
import { motion } from 'framer-motion';
import { useSyncState, syncNow } from '@/lib/sync';
import { useAuth } from '@/state/auth';
import { timeAgo } from '@/lib/format';
import { canRenewInBackground } from '@/lib/google';
import { cx } from './ui';

export function SyncIndicator({ compact }: { compact?: boolean }) {
  const s = useSyncState();
  const { reconnect } = useAuth();

  const map = {
    idle: { icon: Check, text: s.pending ? `${s.pending} to sync` : 'Synced', cls: 'text-emerald-600 dark:text-emerald-400' },
    syncing: { icon: RefreshCw, text: 'Syncing', cls: 'text-sky-600 dark:text-sky-400' },
    offline: { icon: CloudOff, text: s.pending ? `Offline · ${s.pending} saved` : 'Offline', cls: 'text-slate-500' },
    'needs-auth': canRenewInBackground() ? { icon: RefreshCw, text: 'Syncing', cls: 'text-sky-600 dark:text-sky-400' } : { icon: KeyRound, text: 'Tap to reconnect', cls: 'text-amber-600 dark:text-amber-400' },
    error: { icon: AlertTriangle, text: 'Retrying…', cls: 'text-rose-600 dark:text-rose-400' },
    local: { icon: HardDrive, text: 'This device only', cls: 'text-slate-500' },
  }[s.status];
  const I = map.icon;

  const onClick = () => {
    if (s.status === 'needs-auth') void reconnect().catch(() => {});
    else if (s.status !== 'local') void syncNow();
  };

  return (
    <button
      onClick={onClick}
      title={`${map.text}${s.lastSync ? ` · last sync ${timeAgo(s.lastSync)}` : ''}${s.error ? ` · ${s.error}` : ''}`}
      className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition hover:bg-slate-100 dark:hover:bg-slate-800', map.cls)}
    >
      <motion.span animate={s.status === 'syncing' ? { rotate: 360 } : { rotate: 0 }} transition={s.status === 'syncing' ? { repeat: Infinity, duration: 1, ease: 'linear' } : { duration: 0 }} className="inline-flex">
        <I size={14} />
      </motion.span>
      {!compact && <span>{map.text}</span>}
    </button>
  );
}
