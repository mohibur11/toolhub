// Android app (Capacitor) set-up: the connection status, the back button, returning to the app, invite links,
// the share sheet, links to other sites, and saving files. The screens themselves are the same as the website's.
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Network } from '@capacitor/network';
import { Share } from '@capacitor/share';
import { SplashScreen } from '@capacitor/splash-screen';
import { queryClient } from '../api/queryClient';
import { setOnline } from '../offline/online';
import { sync } from '../offline/runtime';
import { closeTopDialog } from './back';

/** fairshare://g/<group id> (from the website's "Open in the app" button) opens that group. */
function openAppLink(url: string) {
  const m = /^fairshare:\/\/g\/([A-Za-z0-9_-]+)/.exec(url);
  if (m) window.location.hash = `#/g/${m[1]}`;
}

/** Other sites open outside the app: WhatsApp links in WhatsApp, the rest in an in-app browser tab. */
export function openExternal(url: string): void {
  if (/^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(url))
    window.location.href = url; // Android hands it to WhatsApp
  else void Browser.open({ url });
}

export async function init(): Promise<void> {
  document.documentElement.classList.add('native');

  const status = await Network.getStatus().catch(() => null);
  if (status) setOnline(status.connected);
  void Network.addListener('networkStatusChange', (s) => setOnline(s.connected));

  void App.addListener('backButton', ({ canGoBack }) => {
    if (closeTopDialog()) return;
    const home = window.location.hash === '' || window.location.hash === '#/';
    if (canGoBack && !home) window.history.back();
    else void App.minimizeApp();
  });
  // Back in the app: send waiting changes, and refresh what's on screen if it's more than a moment old.
  void App.addListener('resume', () => {
    void sync.kick().then(() => queryClient.refetchQueries({ type: 'active', stale: true }));
  });
  void App.addListener('appUrlOpen', ({ url }) => openAppLink(url));
  const launch = await App.getLaunchUrl().catch(() => undefined);
  if (launch?.url) openAppLink(launch.url);

  // Android's web view has no share sheet of its own: the invite dialog's "Share…" uses the system one.
  Object.defineProperty(navigator, 'share', {
    configurable: true,
    value: (d: ShareData) => Share.share({ title: d.title, text: d.text, url: d.url, dialogTitle: d.title }).then(() => undefined),
  });

  document.addEventListener(
    'click',
    (e) => {
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin === window.location.origin || !/^https?:$/.test(url.protocol)) return;
      e.preventDefault();
      openExternal(url.href);
    },
    true,
  );
}

/** The first screen is drawn: swap the launch screen for it. */
export function ready(): void {
  void SplashScreen.hide({ fadeOutDuration: 150 }).catch(() => undefined);
}

/** Save a text file (e.g. the CSV export) and offer it to other apps (Drive, Files, email…). */
export async function saveText(filename: string, text: string): Promise<void> {
  const { uri } = await Filesystem.writeFile({ path: filename, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
  await Share.share({ title: filename, files: [uri], dialogTitle: filename });
}
