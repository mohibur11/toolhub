// "Install app" on the website. Chrome (Android and desktop) offers to install FairShare as an app with its own icon
// and window. It announces that with a beforeinstallprompt event, often before the page has drawn, so this module is
// imported first thing in main.tsx. Chrome's own small install bar is replaced by FairShare's button.
import { useSyncExternalStore } from 'react';

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    emit();
  });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

async function install(): Promise<boolean> {
  const e = deferred;
  if (!e) return false;
  deferred = null; // Chrome allows each prompt once
  emit();
  await e.prompt();
  const choice = await e.userChoice.catch(() => null);
  return choice?.outcome === 'accepted';
}

/** Install FairShare as an app, or null when the browser doesn't offer it (already installed, not supported). */
export function useInstallApp(): (() => Promise<boolean>) | null {
  const available = useSyncExternalStore(
    subscribe,
    () => !!deferred,
    () => false,
  );
  return available ? install : null;
}
