import { useState } from 'react';
import { ExternalLink, Download, LogOut, RefreshCw, Monitor, Sun, Moon, Tags, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/state/auth';
import { usePrefs, type Theme } from '@/state/prefs';
import { useSyncState, syncNow } from '@/lib/sync';
import { sheetUrl } from '@/lib/sheets';
import { timeAgo } from '@/lib/format';
import { IN_TOOLHUB, TOOLHUB_URL } from '@/lib/config';
import { table } from '@/lib/db';
import { TABLE_NAMES } from '@/lib/schema';
import { Avatar } from '@/components/Layout';
import { Button, Card, PageHeader, Segmented, Sheet } from '@/components/ui';

export default function Settings() {
  const { session, spreadsheetId, signOut } = useAuth();
  const { theme, setTheme, hide, toggleHide } = usePrefs();
  const sync = useSyncState();
  const [confirm, setConfirm] = useState(false);
  const local = session?.mode === 'local';

  async function exportJson() {
    const data: Record<string, unknown[]> = {};
    for (const t of TABLE_NAMES) data[t] = (await table(t).toArray()).map(({ _dirty, ...r }) => { void _dirty; return r; });
    const blob = new Blob([JSON.stringify({ app: 'Hishab', exportedAt: new Date().toISOString(), data }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `hishab-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Settings" />

      <Card className="flex items-center gap-4">
        <Avatar size={52} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{session?.user.name}</div>
          <div className="truncate text-sm text-slate-500">{local ? 'Guest — data on this device only' : session?.user.email}</div>
        </div>
      </Card>

      {!local && (
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-semibold">Google Sheet sync</h2>
              <p className="text-sm text-slate-500">
                {sync.status === 'syncing' ? 'Syncing now…' : `Last synced ${timeAgo(sync.lastSync)}`}
                {sync.pending > 0 && ` · ${sync.pending} change${sync.pending > 1 ? 's' : ''} waiting`}
              </p>
              {sync.error && sync.status === 'error' && <p className="mt-1 text-xs text-rose-600">{sync.error}</p>}
            </div>
            <Button variant="secondary" size="sm" onClick={() => void syncNow()}><RefreshCw size={14} /> Sync</Button>
          </div>
          {spreadsheetId && (
            <a href={sheetUrl(spreadsheetId)} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-sm font-medium text-brand-600 dark:text-brand-400">
              Open my Hishab sheet <ExternalLink size={14} />
            </a>
          )}
        </Card>
      )}

      <Link to="/categories" className="block">
        <Card className="flex items-center gap-3 transition hover:shadow-md">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300"><Tags size={18} /></span>
          <div className="min-w-0 flex-1"><h2 className="font-semibold">Categories & tags</h2><p className="text-sm text-slate-500">Add, rename or hide categories; create, rename or delete tags</p></div>
          <ChevronRight size={18} className="text-slate-400" />
        </Card>
      </Link>

      <Card className="space-y-4">
        <h2 className="font-semibold">Appearance</h2>
        <Segmented<Theme> value={theme} onChange={setTheme} options={[{ value: 'system', label: 'Auto' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
        <div className="hidden"><Monitor /><Sun /><Moon /></div>
        <label className="flex cursor-pointer items-center justify-between">
          <span className="text-sm">Hide balances</span>
          <input type="checkbox" checked={hide} onChange={toggleHide} className="h-5 w-5 accent-emerald-600" />
        </label>
      </Card>

      <Card className="space-y-3">
        <h2 className="font-semibold">Your data</h2>
        <p className="text-sm text-slate-500">Download a full backup. Excel, CSV and PDF reports are coming in a later phase.</p>
        <Button variant="secondary" onClick={() => void exportJson()}><Download size={16} /> Backup (JSON)</Button>
      </Card>

      <Button variant="danger" className="w-full" onClick={() => setConfirm(true)}><LogOut size={16} /> {local ? 'Leave guest mode' : 'Sign out'}</Button>
      <p className="flex justify-center gap-3 text-center text-xs text-slate-400">
        <span>Hishab v0.9.1</span>·<a href="./privacy.html" className="hover:text-brand-600">Privacy</a>
        {IN_TOOLHUB && <>·<a href={TOOLHUB_URL} className="hover:text-brand-600">All tools</a></>}
      </p>

      <Sheet open={confirm} onClose={() => setConfirm(false)} title={local ? 'Leave guest mode?' : 'Sign out?'}
        footer={<div className="flex gap-2"><Button variant="secondary" className="flex-1" onClick={() => setConfirm(false)}>Cancel</Button><Button variant="danger" className="flex-1" onClick={() => void signOut()}>{local ? 'Delete & leave' : 'Sign out'}</Button></div>}>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {local
            ? 'Guest data only lives on this device. Leaving will permanently delete it. Download a backup first if you want to keep it.'
            : sync.pending > 0
              ? `${sync.pending} change(s) haven't reached your sheet yet. We'll try to sync before signing out; anything left unsynced will be lost from this device.`
              : 'Your data is safe in your Google Sheet. This device’s copy will be cleared.'}
        </p>
      </Sheet>
    </div>
  );
}
