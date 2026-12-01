import { useState } from 'react';
import { useInstallApp } from '../lib/install';
import { Icon } from './ui';

const DISMISSED_KEY = 'fairshare.installDismissed';

const wasDismissed = () => {
  try {
    return localStorage.getItem(DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
};

/** Dashboard card offering to install FairShare as an app (until installed or "Not now"). */
export function InstallCard() {
  const install = useInstallApp();
  const [dismissed, setDismissed] = useState(wasDismissed);
  if (!install || dismissed) return null;
  const notNow = () => {
    try {
      localStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      // ignore
    }
    setDismissed(true);
  };
  return (
    <div className="card mt-4 flex items-center gap-4 p-4">
      <img src="./icon.svg" alt="" className="h-12 w-12 shrink-0 rounded-2xl" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">Install FairShare</p>
        <p className="text-xs text-slate-500">Opens from your home screen like an app, and works offline.</p>
      </div>
      <div className="flex shrink-0 flex-col gap-1">
        <button className="btn-primary px-3 py-1.5" onClick={() => void install()}>
          Install
        </button>
        <button className="text-xs text-slate-500" onClick={notNow}>
          Not now
        </button>
      </div>
    </div>
  );
}

/** "Install app" as a menu item or plain button, when the browser offers it. */
export function InstallButton({ className = 'btn-ghost w-full justify-start', onDone }: { className?: string; onDone?: () => void }) {
  const install = useInstallApp();
  if (!install) return null;
  return (
    <button
      className={className}
      onClick={() => {
        onDone?.();
        void install();
      }}
    >
      <Icon name="download" /> Install app
    </button>
  );
}
