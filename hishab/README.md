# Hishab

A Toolhub tool: a personal finance tracker for Bangladesh. Track every taka (expenses, income, bank /
cash / bKash / card / BO accounts, money you lent and borrowed) and, in later phases, stocks, dividends,
Sanchayapatra, Sukuk, bonds, FDR and DPS. See `PLAN.md` for the roadmap.

- **No server.** A React app (Vite + Tailwind) served by Toolhub's GitHub Pages, installable on phones (PWA).
- **Your data lives in your own Google Sheet**, "Hishab — Finance DB", created in your Drive on first sign-in.
- **Works offline.** Every change is saved on the device first and synced to the sheet in the background.
- **Login:** Sign in with Google, or "Try it without an account" (guest mode, this device only).

Live (once published): `https://mohibur11.github.io/toolhub/tools/hishab/`

**Built so far:**
- **Amounts add up as you type:** `120 45 300` (space or + adds, - subtracts) shows = ৳465 live and saves ৳465;
  a + button helps on phone keypads without a space key
- Sign-in, auto-created sheet, offline use with background sync, dark mode, JSON backup, CSV export
- Accounts, expenses / income / transfers, dashboard
- **Categories & tags:** add, edit (icon, colour), hide or delete your own categories (also straight from the entry
  form); each entry has one category and any number of tags (`Family, Trip`, kept by name in the sheet's `tags`
  column); create, rename or delete tags everywhere at once. Activity filters by category, tag or both, with the
  total spent / received for the month or all time
- **Loans & lent money:** who owes you, whom you owe, repayments, interest, due dates, WhatsApp reminders
- **Shares (DSE/CSE):** buy / sell / IPO / right, average cost with commission, realised and unrealised profit and loss,
  cash and stock (bonus) dividends with tax at source, sector split. Edit a share's trading code, company name, sector
  and exchange any time; changing the code to one you already have merges the two (trades, dividends, prices)
- **DSE prices by themselves:** the helper copies DSE's price file into a sheet every 10 minutes while DSE trades
  (Part D, D8) and Hishab picks it up; the close after the bell; today's change per share; each day's price saved, so
  net worth over time uses real prices. A price you type wins for that day. Shares DSE doesn't list keep typed prices
- **Sanchayapatra, Sukuk, bonds, FDR, DPS:** profit schedule, "mark received" (posts the income), maturity and encashment,
  next-90-days view
- **Reports:** net worth over time, money in vs out, spending by category, passive income, each with a table view
- **EMI on credit cards:** your own and ones relatives use; monthly schedule, what's billed this month, early settlement;
  for relatives: they pay you any amount on any day (for one EMI or spread oldest-first) into any account, or straight
  into the card; each installment shows paid / part paid / not paid yet; due-so-far vs paid, behind/ahead, WhatsApp reminder.
  Deleting someone's last EMI deletes their payments too (Undo brings all back); payments left without an EMI (from
  older versions) show on the EMI page, to add the EMI again (they re-link by name) or delete them
- **Credit card limits:** set each card's limit; Accounts shows used vs available with a bar, and expense / EMI forms warn
  before you go over it
- **Budgets** per category per month, and **repeating entries** (salary, rent, bills, DPS) that post on their own

---

## Layout inside Toolhub

Hishab follows the same pattern as FairShare:

```
toolhub/
  hishab/                    this folder (source)
    src/                     React app
    public/privacy.html      privacy policy (Google's consent screen links to it)
    scripts/serve.mjs        local server for the whole Toolhub site
  tools/hishab/              committed build output, served at <site>/tools/hishab/
  js/hishab-config.js        runtime config: Google client ID (no rebuild needed to change it)
  js/tools.js                homepage entry
```

---

## Part A: Move Hishab into Toolhub (one time)

Today the source is in `D:\Personal Work\Claude Code\Hishab`. Toolhub is the git repo at
`D:\Personal Work\Claude Code\ToolsHub\toolhub`.

**A1. Copy the source folder** (everything except `node_modules` and `dist`). In PowerShell:

```powershell
robocopy "D:\Personal Work\Claude Code\Hishab" "D:\Personal Work\Claude Code\ToolsHub\toolhub\hishab" /E /XD node_modules dist dev-dist
```

**A2. Create `toolhub/js/hishab-config.js`** with this content (you'll paste the real client ID in Part B, step 5):

```js
// ── Hishab runtime config (see hishab/README.md, "Part B: Google Cloud setup") ──
// Safe to publish: the client ID only names Hishab's Google sign-in app. It belongs to Hishab's own
// Google Cloud project, so users see Hishab (not FairShare) on Google's sign-in screen.
// Edit and push — no rebuild needed.
window.HISHAB_CONFIG = {
  // Google Cloud Console (project "Hishab") → Google Auth Platform → Clients → OAuth 2.0 Client ID (Web)
  googleClientId: "PASTE_YOUR_CLIENT_ID_HERE",
};
```

**A3. Add Hishab to the homepage.** In `toolhub/js/tools.js`, add this entry to the `TOOLS` array
(the `id` is permanent, because the admin panel's show/hide setting remembers tools by `id`):

```js
  {
    id: "hishab",
    icon: "📒",
    name: "Hishab",
    description: "Track every taka: expenses, income, bank and bKash accounts, loans you gave and took, and investments. Works offline; data lives in your own Google Sheet.",
    url: "tools/hishab/",
  },
```

No Firestore or rules change is needed. Hishab shows up in the admin panel's show/hide list automatically.

**A4. (Optional) Mention it in Toolhub's README**, under "Built tools", like FairShare:

> **Hishab** (personal finance tracker) is a React app. Its source is in **`hishab/`**; `npm run build:toolhub`
> there writes the static site into `tools/hishab/`, which is committed. No server: each user's data is a Google
> Sheet in their own Drive. Its Google client ID lives in **`js/hishab-config.js`**. Setup: **`hishab/README.md`**.

---

## Part B: Google Cloud setup (one time, about 15 minutes, free)

Hishab gets **its own** Google Cloud project, like EasyApply, rather than reusing FairShare's. Two reasons:
- The consent screen then belongs to Hishab, not FairShare.
- With the `drive.file` permission, Google lets every app in the same project see the files any of them created.
  A separate project keeps your finance sheet invisible to FairShare.

Use the Google account you want to own the project (your normal Gmail is fine). Users' data never goes to this account.

### B1. Create the project

1. Open <https://console.cloud.google.com/>.
2. At the top left, click the **project picker** (it shows the current project's name, for example "FairShare") →
   **New project**.
3. Project name: **Hishab**. Organization / Location: leave as "No organization". Click **Create**.
4. Wait for the notification bell to say it's done, then make sure the project picker now shows **Hishab**.
   Everything below must be done inside this project.

### B2. Turn on the two Google APIs Hishab uses

1. Left menu (☰) → **APIs & Services → Library**.
2. Search **Google Sheets API** → open it → **Enable**.
3. Go back to the Library, search **Google Drive API** → open it → **Enable**.

Hishab doesn't use the Google Picker API, so you don't need it here (FairShare does).

### B3. Set up the sign-in (consent) screen: in detail

This is the screen Google shows when someone clicks "Continue with Google". Google now calls this area the
**Google Auth Platform**. It has five pages in its left menu: **Overview, Branding, Audience, Clients, Data Access**.

**B3.1 Start the wizard**

1. Left menu (☰) → **APIs & Services → OAuth consent screen**. (Or go straight to
   <https://console.cloud.google.com/auth/overview>.) This opens the Google Auth Platform.
2. It says **"Google Auth Platform not configured yet"**. Click **Get started**.
3. The wizard has four short steps:
   1. **App information**
      - App name: **Hishab**
      - User support email: pick your Gmail from the list
      - Click **Next**
   2. **Audience**: choose **External** (Internal only appears for Google Workspace organisations and would
      block normal Gmail users). Click **Next**.
   3. **Contact information**: type your email (Google sends notices about the project here). Click **Next**.
   4. **Finish**: tick **"I agree to the Google API Services: User Data Policy"** → **Continue** → **Create**.

You land on the Overview page. The rest is filled in on the other pages of the left menu.

**B3.2 Branding page** (left menu → **Branding**)

Fill in only these fields, then click **Save** at the bottom:

| Field | What to enter |
|---|---|
| App name | `Hishab` (already filled) |
| User support email | your Gmail (already filled) |
| App logo | **Leave empty.** Uploading a logo makes Google require a brand review before the screen works for everyone. |
| Application home page | `https://mohibur11.github.io/toolhub/tools/hishab/` |
| Application privacy policy link | `https://mohibur11.github.io/toolhub/tools/hishab/privacy.html` |
| Application terms of service link | leave empty |
| Authorized domains | click **+ Add domain** → `mohibur11.github.io` |
| Developer contact information | your email (already filled) |

The privacy policy page ships with Hishab (`public/privacy.html`), so after Part C it's live at that address.

**B3.3 Data Access page: the permissions Hishab asks for** (left menu → **Data Access**)

1. Click **Add or remove scopes**. A panel opens on the right with a long table.
2. Tick these four rows (use the **Filter** box to find each one quickly):

   | Scope | Shown as | Why Hishab needs it |
   |---|---|---|
   | `openid` | Associate you with your personal info on Google | sign-in |
   | `.../auth/userinfo.email` | See your primary Google Account email address | show who is signed in |
   | `.../auth/userinfo.profile` | See your personal info, including any personal info you've made publicly available | name and photo |
   | `.../auth/drive.file` | See, edit, create, and delete only the specific Google Drive files you use with this app | create and update the Hishab sheet |

   `drive.file` is not in the table by default once you filter "drive". If you don't see it, scroll to the
   bottom of the panel → **Manually add scopes** → paste `https://www.googleapis.com/auth/drive.file` →
   **Add to table**, then tick it.
3. Click **Update** at the bottom of the panel.
4. Check that all four now appear under **"Your non-sensitive scopes"**. If anything lands under "sensitive"
   or "restricted", you ticked a wrong row (for example the full `.../auth/drive`). Remove it, because those need a
   paid security review.
5. Click **Save**.

**B3.4 Audience page: who may sign in** (left menu → **Audience**)

The app starts in **Testing** mode. You have two choices:

- **Recommended: Publish it.** Under "Publishing status", click **Publish app** → **Confirm**. The status becomes
  **In production**. Because Hishab only uses non-sensitive scopes, Google doesn't review anything, and any Gmail user can sign in right away.
- **Or keep it private while testing.** Leave it in Testing and, under **Test users**, click **+ Add users** and add
  your own Gmail (up to 100 people). Anyone not on the list sees "Access blocked: Hishab has not completed the
  Google verification process".

**B3.5 What users will see** (so nothing surprises you)

- Google shows **"Sign in to continue to mohibur11.github.io"** instead of "Hishab" until the app's branding
  is verified. That's normal for unverified apps and harmless. FairShare and EasyApply look the same.
- The permission screen lists "see, edit, create and delete only the specific Google Drive files you use with this
  app". That's `drive.file`: Hishab can't see any other file in the user's Drive.
- **Optional, free: show the name "Hishab".** Go to **Branding → Verify branding** (or the **Verification Center** page).
  Google checks that the home page links the privacy policy (the login screen does) and that you own the domain. For a
  `github.io` address, that check uses Google Search Console. It takes a few days. Skipping it changes nothing
  functionally.

### B4. Create the web sign-in client

1. Left menu → **Clients** → **+ Create client**.
2. Application type: **Web application**. Name: `Hishab web`.
3. **Authorized JavaScript origins** → **+ Add URI**, add both (no path, no trailing slash):
   - `https://mohibur11.github.io`
   - `http://localhost:5173`
4. **Authorized redirect URIs**: leave empty. Hishab signs in with Google's popup, which needs no redirect address.
5. Click **Create**. A dialog shows the **Client ID**, ending in `.apps.googleusercontent.com`. Copy it.
   (There's also a client secret. Hishab doesn't use it: never put it in the code.)

New clients can take **5 minutes to a few hours** to start working. If sign-in says `invalid_client` or
`origin_mismatch` right after creating it, wait and try again.

### B5. Paste the client ID

- **For the live site:** in `toolhub/js/hishab-config.js`, replace `PASTE_YOUR_CLIENT_ID_HERE` with the client ID.
- **For local development** (`npm run dev`): in `toolhub/hishab/`, copy `.env.example` to `.env`
  (PowerShell: `Copy-Item .env.example .env`) and set `VITE_GOOGLE_CLIENT_ID=` to the same client ID.

The client ID is safe to publish: it only names the sign-in app. `.env` is git-ignored anyway.

---

## Part C: Build, test locally, publish

From `toolhub/hishab/`:

```bash
npm install
npm run build:toolhub    # writes the site to ../tools/hishab/
npm run serve            # whole Toolhub at http://localhost:5173 → open /tools/hishab/
```

On `http://localhost:5173/tools/hishab/`:
1. Click **Continue with Google**, choose your account and allow access.
2. Wait for the steps "Creating your Hishab sheet…" → "Syncing your data…".
3. Open **Settings → Open my Hishab sheet**: it opens "Hishab — Finance DB" with tabs Meta, Accounts,
   Categories, Transactions, Loans and more.
4. Add an expense in the app. Within a few seconds it appears as a new row in the Transactions tab.

Then commit the source, the build, the config and the homepage entry together, and push:

```bash
cd ..        # toolhub/
git add hishab tools/hishab js/hishab-config.js js/tools.js
git commit -m "Hishab: personal finance tracker"
git push
```

GitHub Pages updates in about a minute: `https://mohibur11.github.io/toolhub/tools/hishab/`.
On a phone, open it in Chrome → menu → **Install app / Add to Home screen**.

Toolhub is served straight from the `main` branch with no CI, so **after any source change, run
`npm run build:toolhub` and commit `tools/hishab/` together with the source.**

---

## Part D: Background sign-in (no Google window when you open the app)

Google gives a browser app access for about an hour at a time. Without help, renewing it means showing
Google's window. A tiny **token helper**, a Google Apps Script running under your own Google account (free),
renews it silently instead. You sign in once per device; after that, sync just happens.

It stores nothing. Your long-lived sign-in (a "refresh token") stays on your own device. The client secret lives
only in the script's settings, never in this repo.

**D1. Get the client secret**
1. <https://console.cloud.google.com/> → project **Hishab** → **Google Auth Platform → Clients** → open **Hishab web**.
2. Under **Client secrets**, copy the secret. If none is shown (Google shows a secret only once), click
   **Add secret** and copy the new one.

**D2. Create the script**
1. Open <https://script.google.com/> → **New project**. Rename it (top left) to `Hishab token helper`.
2. Delete the sample code, paste everything from **`apps-script/TokenBroker.gs`** in this folder, and click **Save** (💾).

**D3. Give it the two settings**
1. Left sidebar → **Project Settings** (⚙️) → scroll to **Script properties** → **Add script property**:
   - `CLIENT_ID` = your client ID (the one in `js/hishab-config.js`)
   - `CLIENT_SECRET` = the secret from D1
2. Click **Save script properties**.

**D4. Publish it as a web app**
1. Top right **Deploy → New deployment**. Click the ⚙️ next to "Select type" → **Web app**.
2. Description: `v1`. **Execute as: Me**. **Who has access: Anyone**. Click **Deploy**.
3. Google asks you to authorise it: **Authorize access** → choose your account → **Advanced** →
   **Go to Hishab token helper (unsafe)** → **Allow**. ("Unsafe" only means Google hasn't reviewed your own script.
   The permission it asks for is "Connect to an external service", which it needs to talk to Google's sign-in server.)
4. Copy the **Web app URL** (it ends in `/exec`).

**D5. Check it.** Open that URL in your browser. You should see `{"app":"Hishab token helper","ready":true}`.
If `ready` is `false`, recheck the Script properties in D3.

**D6. Tell Hishab where it is.** In `toolhub/js/hishab-config.js`, add the URL:
```js
window.HISHAB_CONFIG = {
  googleClientId: "…apps.googleusercontent.com",
  tokenHelperUrl: "https://script.google.com/macros/s/…/exec",
};
```
Commit and push. No rebuild needed.

**D7. Sign in once more on each device.** In Hishab: **Settings → Sign out → Continue with Google**. Google asks you
to allow access again; that's what sets up the background renewal for that device. From then on, Hishab opens
straight to your data and syncs silently, even after days closed.

*Changing the script later:* **Deploy → Manage deployments → ✏️ → Version: New version → Deploy** keeps the same URL.

**D8. DSE share prices (same helper, v3).** DSE's new website refuses programs (403), and browsers can't read DSE
from another site, so the helper keeps a copy of DSE's published price file (`old.dsebd.org/datafile/quotes.txt`)
in a sheet in your Drive, **"Hishab — DSE prices"**: tab *Latest* (refreshed every 10 minutes while DSE trades,
Sun–Thu 09:50–14:50 Dhaka, every 2 hours otherwise), tab *Previous* (the last trading day's closing prices, for
today's change) and tab *Daily* (every trading day's closing prices, kept as history). Hishab reads that copy
through the helper. DSE sees about 40 small requests a day however many devices you use.
1. Open the script, replace all its code with **`apps-script/TokenBroker.gs`**, Save.
2. In the toolbar pick the function **`setupDse`** and click **Run** ▶. Google asks for two more permissions
   (see, edit, create and delete your spreadsheets: for the price sheet; run when you're not present: for the timer):
   **Review permissions** → your account → **Advanced** → **Go to Hishab token helper (unsafe)** → **Allow**.
   The log shows the new sheet's link. Running it again is safe (one timer, same sheet).
3. *Deploy → Manage deployments → ✏️ → Version: New version → Deploy* (same URL). The web app URL now shows
   `"version":3` and `"dse":{"setUp":true,…}`.
The price file holds the last trade while DSE trades and the close after it, with no sectors: share sectors stay as you
set them. If DSE stops publishing the file, the helper notes the error (shown by the web app URL), Hishab says
"DSE unavailable" and keeps the last prices; typed prices always work.
*Without the helper,* Hishab still works: it never opens Google by itself, and the sync chip shows "Tap to reconnect"
when access runs out.

## Changing the app

```bash
npm run dev              # http://localhost:5173 with hot reload (uses .env for the client ID)
npm run build:toolhub    # rebuild ../tools/hishab/
npm run serve            # test the built app inside Toolhub
npm run build            # standalone build into dist/ (any static host)
```

## Troubleshooting sign-in

| What you see | Cause and fix |
|---|---|
| "Google sign-in isn't set up yet" on the login page | `js/hishab-config.js` still has `PASTE_…`, or `.env` is missing in dev. |
| `Error 400: origin_mismatch` / `redirect_uri_mismatch` | The address bar's origin isn't in **B4** step 3. Add it exactly (`https://mohibur11.github.io`, no path). Wait a few minutes. |
| `Error 401: invalid_client` | Wrong client ID pasted, or the client is brand new: wait up to a few hours. |
| "Access blocked: Hishab has not completed the Google verification process" | App is in **Testing** and this Gmail isn't a test user. Add it in **B3.4**, or click **Publish app**. |
| "Google hasn't verified this app" warning | A sensitive scope slipped in. Recheck **B3.3**: only the four non-sensitive scopes. |
| Sign-in window flashes and closes, nothing happens | The browser blocked the popup. Allow popups for the site and try again. |
| Sync chip says "Retrying…" and Settings shows "Google Sheets API has not been used in project…" | **B2** wasn't done in the Hishab project. Enable both APIs and wait a minute. |
| Sync chip says "Tap to reconnect" | Google access lasts about an hour. Set up the token helper (Part D) so it renews silently, or tap once to renew. |
| Sign-in fails with `not_configured` | The token helper's Script properties are missing (Part D, D3). |
| Sign-in fails with `invalid_client` / `unauthorized_client` | The helper's CLIENT_ID / CLIENT_SECRET don't belong to the same Hishab web client. Recheck D1 and D3. |

## How sync works

- Every change is written to IndexedDB on the device first, so the screen updates instantly and works offline.
- Changed rows are marked "dirty" and pushed to the sheet in the background: after edits, on reconnect,
  when you come back to the tab, and every 60 seconds.
- Each sync also reads the sheet, so edits from another device, or made directly in the sheet, show up.
- Conflicts: per row, the newer `updatedAt` wins. Deletes are soft (`deleted = TRUE`), so undo works.
- When the app gets new columns or tabs, they're added to existing sheets automatically.
- Loans: every money movement is a transaction (`loan_out` / `loan_in`) linked to the loan, so account balances
  stay right. Outstanding loans count in net worth (owed to you +, you owe −).
- Shares: account balances include each trade's cash (price × shares ± commission and fees). Cash dividends and savings
  profit are income transactions linked to their source, so they show in Activity and reports.
- Savings instruments take their amount out of the chosen account on the start date (DPS: each installment), and
  put the principal back when marked matured or encashed.
- EMI: the purchase goes on the card for the full amount owed to the bank (installments + fee). My own EMI is an expense;
  one for a relative is money they owe me (it counts in net worth until they pay). Their payments are `loan_in`
  transactions linked to the EMI or to the person.
- Card limit: used = what you owe on the card (its negative balance), so an EMI blocks its full amount until its
  installments are paid, the way banks do. Over-limit entries are warned about, not blocked.
- Repeating entries use a fixed id per date (`rec-<id>-<date>`), so two devices posting the same bill never duplicate it.
- Net worth = account balances + money owed to you − money you owe + shares at your latest prices + savings instruments.

## Project layout

```
src/
  lib/schema.ts     sheet tabs & columns (single source of truth)
  lib/sheets.ts     Google Sheets / Drive calls: find, create, migrate, read, write
  lib/sync.ts       local-first sync engine + status
  lib/db.ts         IndexedDB (Dexie), one database per Google account
  lib/repo.ts       upsert / soft delete / live queries
  lib/google.ts     Google sign-in; silent renewal through the token helper
  lib/dse.ts        DSE prices through the helper: when to ask, which price counts, saving them
apps-script/TokenBroker.gs  the helper: sign-in renewal + DSE price copy (Part D)
  lib/config.ts     client ID from js/hishab-config.js or .env
  lib/finance.ts    balances, net worth, month totals, loan summaries
  lib/loans.ts      lend / borrow / repay logic, reminders
  lib/invest.ts     holdings, average cost, P/L from trades & dividends
  lib/fixed.ts      Sanchayapatra / bond / FDR / DPS kinds and payout schedules
  lib/investActions.ts  saving trades, prices, dividends, payouts
  lib/emi.ts        EMI schedule, installments, who-paid-what allocation
  lib/recurring.ts  repeating entries engine (catches up after time offline)
  state/            auth + preferences
  components/       UI kit, layout, forms
  components/charts.tsx  small SVG charts (area, bars, horizontal bars, table view)
  pages/            Dashboard, Activity, Accounts, Investments, Loans, Reports, Budgets, Repeating, Settings
public/privacy.html privacy policy
scripts/serve.mjs   local server for the whole Toolhub site
```
