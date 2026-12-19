// Production config comes from Toolhub's js/hishab-config.js (editable without rebuilding).
// Local dev falls back to .env (VITE_GOOGLE_CLIENT_ID).
// The last config seen is kept on the device, so the app still starts with no connection.
declare global {
  interface Window { HISHAB_CONFIG?: { googleClientId?: string; tokenHelperUrl?: string } }
}

const CONFIG_KEY = 'hishab.config';

function runtimeConfig(): { googleClientId?: string; tokenHelperUrl?: string } {
  try {
    if (window.HISHAB_CONFIG) {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(window.HISHAB_CONFIG));
      return window.HISHAB_CONFIG;
    }
    return JSON.parse(localStorage.getItem(CONFIG_KEY) ?? '{}');
  } catch {
    return window.HISHAB_CONFIG ?? {};
  }
}

const filled = (v: string | undefined) => (v && !v.startsWith('PASTE') ? v.trim() : undefined);

export const GOOGLE_CLIENT_ID: string =
  filled(runtimeConfig().googleClientId) ?? ((import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? '').trim();

/** Apps Script "token helper" (apps-script/TokenBroker.gs). When set, sign-in renews silently in the background. */
export const TOKEN_HELPER_URL: string =
  filled(runtimeConfig().tokenHelperUrl) ?? ((import.meta.env.VITE_TOKEN_HELPER_URL as string | undefined) ?? '').trim();

export const SCOPES = [
  'openid',
  'email',
  'profile',
  // Only files this app creates — the app can never see the rest of your Drive.
  'https://www.googleapis.com/auth/drive.file',
].join(' ');

/** True when served from Toolhub (<site>/tools/hishab/), so we can link back to the homepage. */
export const IN_TOOLHUB = /\/tools\/hishab\/?/.test(window.location.pathname);
export const TOOLHUB_URL = '../../';
