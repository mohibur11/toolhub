// What differs between the website and the Android app (Capacitor). The web versions live here; the Android
// versions are loaded from ./native only inside the app, so the website never runs them.
type Native = typeof import('./native');
let native: Native | null = null;

export const isNative = (): boolean =>
  typeof window !== 'undefined' && !!(window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();

export async function initPlatform(): Promise<void> {
  if (!isNative()) return;
  native = await import('./native');
  await native.init();
}

/** The first screen is on display. */
export function platformReady(): void {
  native?.ready();
}

/** Save a text file: a download on the website, the share sheet in the Android app. */
export async function saveTextFile(filename: string, text: string, mime: string): Promise<void> {
  if (native) return native.saveText(filename, '﻿' + text);
  const blob = new Blob(['﻿' + text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
