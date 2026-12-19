// ── Hishab runtime config (see hishab/README.md, "Part B: Google Cloud setup") ──
// Safe to publish: the client ID only names Hishab's Google sign-in app. It belongs to Hishab's own
// Google Cloud project, so users see Hishab (not FairShare) on Google's sign-in screen.
// Edit and push — no rebuild needed.
window.HISHAB_CONFIG = {
  // Google Cloud Console (project "Hishab") → Google Auth Platform → Clients → OAuth 2.0 Client ID (Web)
  googleClientId: "131575261309-ooequ24krhbs070hteq2ltfqed49ende.apps.googleusercontent.com",
  // Apps Script token helper (hishab/README.md, "Part D: background sign-in"). Safe to publish: it holds
  // no secret, only swaps a user's own sign-in code / refresh token with Google.
  tokenHelperUrl: "https://script.google.com/macros/s/AKfycbzKOUhJ_cScXs321EpLx_Yj9_MBg1Wec9gbC9tK1-zETNwk8a372Aw8wpkCK-3rVtfhyA/exec",
};
