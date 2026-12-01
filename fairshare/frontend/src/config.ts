// Production config comes from toolhub's js/fairshare-config.js (editable without rebuilding).
// Local dev falls back to frontend/.env.local.
// The last settings seen are kept on the device, so the app still starts with no connection.
const CONFIG_KEY = 'fairshare.config';
function runtimeConfig(): NonNullable<typeof window.FAIRSHARE_CONFIG> {
  try {
    if (window.FAIRSHARE_CONFIG) {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(window.FAIRSHARE_CONFIG));
      return window.FAIRSHARE_CONFIG;
    }
    return JSON.parse(localStorage.getItem(CONFIG_KEY) ?? '{}');
  } catch {
    return window.FAIRSHARE_CONFIG ?? {};
  }
}
const runtime = runtimeConfig();
const filled = (v: string | undefined) => (v && !v.startsWith('PASTE') ? v.trim() : undefined);

export const GOOGLE_CLIENT_ID = filled(runtime.googleClientId) ?? (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined);
/** Browser API key, used only by Google's file picker. */
export const GOOGLE_API_KEY = filled(runtime.googleApiKey) ?? (import.meta.env.VITE_GOOGLE_API_KEY as string | undefined);
/** Cloud project number (the start of the client ID). The picker needs it to let FairShare open the picked sheet. */
export const GOOGLE_APP_ID = GOOGLE_CLIENT_ID?.match(/^(\d+)-/)?.[1] ?? '';

/** The public website, for invite links from the Android app (whose own address is https://localhost). */
const PUBLIC_APP_URL = (import.meta.env.VITE_PUBLIC_APP_URL as string | undefined)?.trim();

/** Address of this app, used for invite links and as Google's sign-in return address (web). */
export const APP_URL = PUBLIC_APP_URL || window.location.origin + window.location.pathname.replace(/index\.html$/, '');

/** Link back to the Toolhub homepage (app is served from <site>/tools/fairshare/). */
export const TOOLHUB_URL = PUBLIC_APP_URL ? new URL('../../', PUBLIC_APP_URL).href : '../../';
