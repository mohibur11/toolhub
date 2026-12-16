# Hishab — Personal Finance & Investment Tracker (Bangladesh)

> One place for every taka: expenses, income, accounts, stocks, dividends,
> Sanchayapatra, Sukuk, bonds, FDR/DPS and more.
> Google Sheet = database. Google sign-in. Works offline, syncs silently.

---

## 1. Architecture

| Layer | Choice | Why |
|---|---|---|
| App type | **PWA** (installable on phone + desktop) | Offline, home-screen icon, no app store |
| Frontend | React + TypeScript + Vite | Fast, typed, mature |
| UI | Tailwind CSS + shadcn/ui + Framer Motion | Clean, smooth animations |
| Charts | Apache ECharts (or Recharts) | Rich chart types, smooth, mobile friendly |
| Local DB | IndexedDB via **Dexie** | App reads/writes locally first → instant UI, offline |
| Remote DB | **Google Sheets API v4** | Your spreadsheet in your own Drive |
| Auth | Google Identity Services (OAuth, `drive.file` scope) | App can only see the sheet it created — nothing else in your Drive |
| Offline | Service Worker (Workbox) + sync queue | Queue changes offline, push when online, no prompts |
| Hosting | **Toolhub** on GitHub Pages: source in `toolhub/hishab/`, build in `tools/hishab/` | Same pattern as FairShare; free |

No backend server. The browser talks to Google directly with your token.

### Data flow (local-first)
1. Every action writes to IndexedDB immediately (UI updates instantly).
2. Change is added to an `outbox` queue.
3. Sync engine pushes outbox to the Sheet whenever online (on reconnect, on focus, every ~30 s).
4. Pull: reads rows changed since last sync and merges.
5. Conflicts: last-write-wins per row using `updatedAt` (single user, multi-device → rare).
6. Small status dot in header: synced / syncing / offline (no popups).

### First login
- Sign in with Google → look up `hishabSpreadsheetId` in Drive app-data
  (or search by name among files the app created).
- If none: create **"Hishab — Finance DB"** spreadsheet with all tabs + headers,
  seed default categories, save its ID.
- Store a `schemaVersion` in the Meta tab so future updates can add columns safely.

---

## 2. Sheet schema (one tab per entity)

Every tab has common columns: `id (uuid) | createdAt | updatedAt | deleted (soft delete)`.

| Tab | Key columns |
|---|---|
| **Meta** | schemaVersion, baseCurrency (BDT), fiscalYearStart (July), lastSync |
| **Accounts** | name, type (bank / cash / bKash / Nagad / Rocket / credit card / BO account / loan / wallet), institution, accountNo (masked), openingBalance, currency, color, icon, archived |
| **Categories** | name, kind (expense / income), parent, icon, color, budgetable |
| **Transactions** | date, type (expense / income / transfer), amount, accountId, toAccountId, categoryId, payee, note, tags, attachmentUrl, recurringId |
| **Recurring** | template fields + frequency (daily/weekly/monthly/yearly), nextDate, autoPost (yes/ask) |
| **Budgets** | month, categoryId, limit, rollover |
| **Instruments** | symbol / name, kind (stock / mutual fund / bond / sukuk / sanchayapatra / FDR / DPS / gold / other), exchange (DSE/CSE), sector, faceValue |
| **Trades** | date, boAccountId, instrumentId, side (buy / sell / IPO / bonus / right), qty, price, commission, CDBL/other fees, note |
| **Prices** | instrumentId, date, price (manual entry first; auto-fetch later) |
| **Dividends** | instrumentId, recordDate, payDate, type (cash / stock bonus), ratePercent, gross, taxDeducted (AIT), net, accountId |
| **FixedIncome** | instrumentKind (Sanchayapatra type / Sukuk / T-bond / T-bill / FDR / DPS / Wage Earner / Premium bond), certificateNo, principal, rate, startDate, maturityDate, payoutFreq, taxRate, sourceTaxRate, bank, nominee |
| **FixedIncomePayouts** | fixedIncomeId, date, gross, tax, net, accountId (auto-generated schedule; mark as received) |
| **Loans** | lent / borrowed, person/institution, principal, rate, startDate, schedule, payments |
| **Goals** | name, target, deadline, linked accounts/investments |
| **Settings** | theme, language (EN / বাংলা), PIN lock, number format (lakh/crore), hidden balances |

Holdings, average cost, realized/unrealized P&L, balances, net worth are **calculated in the app**
(and optionally mirrored into a read-only "Summary" tab so the sheet itself is readable).

---

## 3. Features

### Core (MVP)
- Google sign-in, auto-create sheet, offline + silent sync
- Accounts with live balances (bank, cash, mobile wallets, cards, BO)
- Quick-add expense/income/transfer (≤ 3 taps; remembers last account & category)
- Categories & sub-categories (Bangladesh-friendly defaults: bazar, rent, utilities, gas/electricity, mobile recharge, rickshaw/CNG/Uber, school fees, Eid/festival, zakat/sadaqah…)
- Search, filter, tags
- Dashboard: net worth, this month's in/out, cash-flow, top categories
- Export: CSV, Excel (.xlsx, multi-tab), PDF report, full JSON backup + restore

### Investments
- **Stocks (DSE/CSE):** buy/sell/IPO/bonus/right entries, holdings, average cost (incl. commission), realized & unrealized P&L, sector allocation
- **Dividends:** cash & stock dividends, AIT deducted, yield-on-cost, dividend calendar, yearly dividend income
- **Sanchayapatra / Sukuk / Bonds / FDR / DPS:** auto-generated profit/coupon schedule, maturity alerts, tax deducted at source, "mark as received" posts income into the right account
- **Passive income hub:** every dividend, profit, coupon, interest, rent in one place → monthly passive income vs expenses ("freedom ratio")
- Portfolio overview: allocation by asset class, XIRR / overall return, invested vs current value

### Planning & insight
- Monthly budgets with progress bars and gentle warnings
- Recurring transactions (salary, rent, DPS installment, subscriptions) — auto-post
- Upcoming: bills, maturities, coupon dates, IPO results (reminders/notifications)
- Goals (Hajj, house, emergency fund) with progress
- **Zakat calculator** using your actual assets (cash, gold, investments, receivables)
- **Tax-year helper** (Bangladesh FY July–June): income summary, tax-deducted-at-source totals, investment allowance/rebate-eligible investments — a worksheet to help with the return
- **Loans & lent money** (built): who owes you and whom you owe, grouped by person; partial repayments,
  "lend/borrow more", interest split into income/expense, due dates + overdue flags, WhatsApp reminder,
  write-off, settled history. Outstanding loans count in net worth. Old loans can be "not tracked in an account".

### Charts
- Net worth over time (area)
- Income vs expense per month (bar)
- Spending by category (donut + drill-down)
- Cash-flow sankey (income → categories)
- Daily spending calendar heatmap
- Portfolio allocation (donut/treemap), sector exposure
- Holding P&L (bar), dividend income per year (bar)
- Passive income trend (line), budget vs actual

### Comfort & polish
- Light / dark theme, smooth transitions, skeleton loaders, haptic-style micro-animations
- Mobile-first bottom nav + floating "+" button; desktop sidebar
- English / বাংলা toggle, ৳ with lakh/crore formatting (1,00,000)
- Privacy: hide-balances toggle, optional PIN / device biometric lock
- Receipt photo → saved to your Drive, linked in the row
- Undo snackbar instead of "are you sure?" dialogs

### Later / nice-to-have
- Auto stock price update (DSE data via a small Google Apps Script fetcher, since browsers can't call DSE directly)
- SMS/bank-statement CSV import with auto-categorize rules
- Multi-currency (USD/remittance)
- Shared/family mode (share the sheet)

---

## 4. Build phases

| Phase | Deliverable |
|---|---|
| 0. Setup | Google Cloud project, OAuth Client ID, enable Sheets + Drive API, repo scaffold |
| 1. Foundation | Auth, sheet bootstrap, Dexie models, sync engine, offline PWA shell |
| 2. Money basics | Accounts, categories, transactions, transfers, dashboard |
| 3. Stocks | Instruments, trades, holdings, P&L, dividends |
| 4. Fixed income | Sanchayapatra, Sukuk, bonds, FDR, DPS, payout schedules, reminders |
| 5. Insight | All charts, budgets, recurring, goals, passive-income hub |
| 6. Extras | Export/import, zakat, tax helper, বাংলা, PIN lock |
| 7. Polish | Animations, performance, testing, deploy |

---

## 5. What you need to do (one-time)
1. Create a Google Cloud project (free) → enable **Google Sheets API** and **Google Drive API**.
2. Create an **OAuth Client ID (Web)** and add the hosting URL + `http://localhost:5173`.
3. Paste the Client ID into `.env` (`VITE_GOOGLE_CLIENT_ID=...`).

Note: rates for Sanchayapatra, tax at source, dividend AIT etc. change by government order,
so they are **editable settings / per-entry fields**, never hard-coded.
