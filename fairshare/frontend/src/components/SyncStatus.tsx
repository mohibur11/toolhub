// The sync chip in the app bar and the list of waiting changes it opens. Hidden while everything is synced.
import { useState } from 'react';
import { useOnline } from '../offline/online';
import { outbox, sync, useOutbox, useSyncPhase } from '../offline/runtime';
import { relativeTime } from '../lib/date';
import { Icon, Modal, Spinner } from './ui';

const chip = 'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition active:scale-95';

export function SyncStatus() {
  const ops = useOutbox();
  const phase = useSyncPhase();
  const online = useOnline();
  const [open, setOpen] = useState(false);
  const failed = ops.filter((o) => o.status === 'failed').length;
  const waiting = ops.length - failed;
  const offline = !online || phase === 'offline';
  if (!ops.length && !offline) return null;

  let body;
  if (failed) body = <span className={`${chip} bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300`}>{failed} not synced</span>;
  else if (offline)
    body = (
      <span className={`${chip} bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300`}>
        <Icon name="cloudOff" className="h-3.5 w-3.5" /> Offline{waiting ? ` · ${waiting}` : ''}
      </span>
    );
  else if (phase === 'syncing')
    body = (
      <span className={`${chip} bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-300`}>
        <Spinner className="h-3 w-3" /> Syncing
      </span>
    );
  else if (phase === 'signin')
    body = <span className={`${chip} bg-amber-50 text-amber-800 dark:bg-amber-400/10 dark:text-amber-200`}>Sign in to sync</span>;
  else body = <span className={`${chip} bg-amber-50 text-amber-800 dark:bg-amber-400/10 dark:text-amber-200`}>{waiting} waiting</span>;

  return (
    <>
      <button onClick={() => setOpen(true)} aria-label="Sync status" className="shrink-0">
        {body}
      </button>
      <SyncSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function SyncSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ops = useOutbox();
  const phase = useSyncPhase();
  const online = useOnline();
  const offline = !online || phase === 'offline';
  const failed = ops.some((o) => o.status === 'failed');

  return (
    <Modal open={open} onClose={onClose} title="Changes on this device">
      <p className="mb-4 text-sm text-slate-500">
        {offline
          ? 'You are offline. Everything you add or change is saved on this device and goes to the group’s Google Sheet as soon as you’re back online.'
          : phase === 'signin'
            ? 'Your Google sign-in timed out. Tap Continue at the top to renew it, and these changes will sync.'
            : ops.length
              ? 'These changes are saved on this device and are being sent to the group’s Google Sheet.'
              : 'Everything is synced.'}
      </p>
      {ops.length > 0 && (
        <ul className="card divide-y divide-slate-100 dark:divide-slate-800">
          {ops.map((o) => (
            <li key={o.id} className="px-4 py-3">
              <div className="flex items-start gap-3">
                <span
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                    o.status === 'failed'
                      ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-300'
                      : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                  }`}
                >
                  <Icon name={o.status === 'failed' ? 'alert' : 'cloudOff'} className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{o.label}</p>
                  <p className="text-xs text-slate-500">
                    {relativeTime(o.ts)} · {o.status === 'failed' ? 'couldn’t sync' : 'waiting to sync'}
                  </p>
                  {o.error && <p className="mt-1 text-xs text-rose-700 dark:text-rose-300">{o.error.message}</p>}
                </div>
              </div>
              {o.status === 'failed' && (
                <div className="mt-2 flex justify-end gap-2">
                  <button
                    className="btn-ghost py-1.5 text-xs"
                    onClick={() =>
                      confirm(
                        o.action === 'createGroup'
                          ? `Discard "${o.label}"? The group and everything added to it on this device will be removed.`
                          : `Discard "${o.label}"? It won't be saved to the group.`,
                      ) && outbox.discard(o.id)
                    }
                  >
                    Discard
                  </button>
                  <button
                    className="btn-secondary py-1.5 text-xs"
                    onClick={() => {
                      outbox.retry(o.id);
                      void sync.kick();
                    }}
                  >
                    Try again
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {ops.length > 0 && !offline && !failed && (
        <button className="btn-secondary mt-4 w-full" disabled={phase === 'syncing'} onClick={() => void sync.kick()}>
          {phase === 'syncing' ? <Spinner className="h-4 w-4" /> : <Icon name="refresh" className="h-4 w-4" />} Sync now
        </button>
      )}
    </Modal>
  );
}

/** " · saving…" after something not yet in the group's sheet: "waiting to sync" offline, red if it failed. */
export function SyncNote({ item }: { item: { pending?: boolean; syncFailed?: boolean } }) {
  const online = useOnline();
  const phase = useSyncPhase();
  if (item.syncFailed) return <span className="text-rose-600 dark:text-rose-400"> · couldn’t sync</span>;
  if (!item.pending) return null;
  return <> · {online && phase !== 'offline' ? 'saving…' : 'waiting to sync'}</>;
}
