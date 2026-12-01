# FairShare

A Toolhub tool: a free Splitwise alternative. Track shared expenses on trips and events, then settle up with the fewest payments.

- **No server.** A React app (Vite + Tailwind) served by Toolhub's GitHub Pages. On phones it's **installed from Chrome** ("Install app" button, PWA): this is the recommended Android app. The same app can also be built as an Android APK (Capacitor), kept for a possible Play Store release.
- **Works offline.** Every change is saved on the device first and synced to Google when there's a connection.
- **Data in the users' own Google Drive.** Each group is a Google Sheet in its creator's Drive, shared only with the group's members. Nobody else, including the app's author, can see it.
- **Login:** Sign in with Google (any Gmail account).

Live at `https://mohibur11.github.io/toolhub/tools/fairshare/`.

## Features

- Groups with name, description and currency. Add members by email, then send them the invite link (share menu, WhatsApp or copy).
- Expenses split **equally**, by **exact amounts**, by **percent** or by **shares**, with one or **multiple payers**. Categories and notes.
- Balances per member, plus a **Settle up** plan with few payments. "Simplify debts" can be turned off for direct debts.
- **Record payments**. Balances update instantly.
- **Activity log** with restore for deleted expenses, edit history per expense, and **CSV export**.
- **Custom names**: anyone can set their own FairShare name; the group owner can rename members inside a group.
- **Hand over a group** to another member (the sheet moves to their Drive), **archive** or **delete** it (owner only).
- **Find groups shared with me**, and a **Google access** list showing anyone who can open the sheet without being a member.
- **Offline entry**: add, edit and delete expenses and payments, create groups, add or remove members and rename things with no connection. A chip in the top bar shows what's waiting; it syncs on its own when the connection is back.
- **Pull down to refresh** the groups list, a group or an expense (touch screens): sends waiting changes, then fetches the latest.
- **Install app** button (Chrome on Android and desktop). In the installed app and the website, the phone's back gesture closes an open dialog first.

## How it works

```
Browser (Toolhub Pages)                       Google, with the user's own sign-in
  React app ─────── Sheets API / Drive API ──▶  Group creator's Drive:
  (all logic runs here)                            "FairShare – <group>"  one Google Sheet per group,
                                                   shared (edit) with the members
                                                 Each user's Drive, hidden app data:
                                                   fairshare-index.json  my groups + my FairShare name
```

- **Google permissions:** basic profile, `drive.file` (only files FairShare creates or that the user opens with it) and `drive.appdata` (its hidden settings file). Both Drive permissions are "non-sensitive", so Google doesn't need to review the app.
- **Creating a group** makes a spreadsheet at the top of the creator's My Drive and shares it with each member as Editor.
- **Joining:** with `drive.file`, FairShare can open a sheet someone shared with you only after you select it in Google's file picker (once per group). The invite link does that: it opens the group, the app asks Google's picker for that one sheet, and the user taps it.
- **Writes** go to the sheet in one request each. New rows are appended (safe when two people save at once); edits rewrite their row in place.
- **Sign-in:** Google access lasts about an hour. When the app starts, it gets a new one by sending the page to Google and back (no click). Mid-session, renewing needs a tap (browsers only allow Google's popup after a click), so a "Continue" banner appears when needed.
- **Offline and sync:** every change goes into an outbox on the device (IndexedDB) and shows at once. The last data read from Google is kept on the device too, so groups open instantly and offline. While the app is open, a sync engine sends waiting changes oldest first: after each save, when the connection returns, when the app comes back to the screen, and every minute. Each change runs the same action code as an online save, stamped with the time the change was made, and every action is safe to repeat (client IDs; a retried group creation finds the sheet the first try made). If someone else edited an expense after your offline edit, the later edit wins and you get a notice. Changes that are no longer valid wait in the sync list to retry or discard. Joining, handover, deleting a group and the access list need a connection.
- **Android app:** the same screens in a Capacitor shell. Sign-in uses Android's own Google sign-in, which renews access with no screen, so there's no "Continue" banner. The Android OAuth client is in the same Cloud project as the website's, so both see the same groups. Google's web file picker doesn't work inside the app (it needs a browser signed in to Google), so the app uses the picker built into Android's Google sign-in sheet (`pickFiles` in GoogleAuthPlugin.java: an authorization request for `drive.file` alone with `PICKER_OAUTH_TRIGGER`; Google returns `picked_file_ids`). Google shows an "Allow access" screen before that picker every time (its docs require the consent prompt; tried without it), which is why the app installed from Chrome, with the website's picker, is the recommended way on Android.
- **Handover:** the owner offers ownership; the member accepts in the app, which also moves the sheet into their Drive. Otherwise the old owner would keep access through their own Drive and couldn't leave.

All money is stored as integer minor units (paisa/cents). Split and settle logic lives in `shared/`.

## Layout inside Toolhub

```
toolhub/
  fairshare/                 this folder (source)
    shared/                  split.ts, settle.ts, money.ts, types.ts + Vitest tests
    frontend/                React app; "npm run build" writes to ../tools/fairshare/
      src/data/              the app's actions on a group sheet (+ in-memory Google fake and tests)
      src/offline/           outbox, sync engine, what-the-screen-shows overlay (+ tests)
      src/google/            sign-in, Drive/Sheets REST calls, file picker
      src/platform/          website vs Android app differences (back button, share sheet, files…)
      android/               Android project (Capacitor); GoogleAuthPlugin.java = native sign-in
      .env.android           settings baked into the Android build
    scripts/serve.mjs        local static server for the whole Toolhub site
  tools/fairshare/           committed build output, served at <site>/tools/fairshare/
  js/fairshare-config.js     runtime config: Google client ID + picker API key (no rebuild needed)
```

## One-time setup (Google Cloud)

All in one Google Cloud project (any Google account; it never sees user data).

1. **APIs & Services → Library:** enable **Google Sheets API**, **Google Drive API** and **Google Picker API**.
2. **Google Auth Platform → Branding:** app name, support email, homepage `https://mohibur11.github.io/toolhub/` and privacy policy `https://mohibur11.github.io/toolhub/tools/fairshare/privacy.html`. Then **Audience → Publish app** so any Gmail user can sign in.
3. **Google Auth Platform → Data Access → Add or remove scopes:** add `.../auth/drive.file` and `.../auth/drive.appdata` (both listed as non-sensitive).
4. **Google Auth Platform → Clients → Create client → Web application:**
   - Authorized JavaScript origins: `http://localhost:5173`, `https://mohibur11.github.io`
   - Authorized redirect URIs (exactly, with the trailing slash):
     - `https://mohibur11.github.io/toolhub/tools/fairshare/`
     - `http://localhost:5173/tools/fairshare/` (built app via `npm run serve`)
     - `http://localhost:5173/` (dev server via `npm run dev`)
5. **APIs & Services → Credentials → Create credentials → API key**, then edit it:
   - Application restrictions → Websites: `https://mohibur11.github.io/*`, `http://localhost:5173/*`, `https://docs.google.com/*` (the picker needs the last one)
   - API restrictions: **Google Picker API** and **Google Drive API**
6. Put the client ID and API key in **`js/fairshare-config.js`** in the Toolhub root, commit and push.
7. **For the Android app** (same project, so it sees the same groups):
   - **Google Auth Platform → Clients → Create client → Android:** package name `io.github.mohibur11.fairshare` and the SHA-1 of the signing key. Make one client per key: the debug key (`keytool -list -v -keystore %USERPROFILE%\.android\debug.keystore -alias androiddebugkey -storepass android`) and your release key.
   - Edit the API key from step 5 and add the website `https://localhost/*` (the app's own address, for the file picker).
   - The client ID and API key are also in `frontend/.env.android`; update it if they change.

## Changing the app

```bash
cd fairshare
npm install
npm test                 # split/settle logic + data-layer scenarios against an in-memory Google fake
npm run typecheck
npm run build            # rebuilds ../tools/fairshare/
npm run serve            # http://localhost:5173/tools/fairshare/ (uses js/fairshare-config.js)
npm run dev              # http://localhost:5173 with hot reload; needs frontend/.env.local (see .env.example)
```

Toolhub is served straight from the `main` branch with no CI build. **After source changes, run `npm run build` and commit `tools/fairshare/` together with the source.**

## Android app (APK, optional)

On Android, people install FairShare from Chrome (the website's "Install app" button); nothing to build. The APK below is kept for a possible Play Store release. Differences: it renews Google access with no "Continue" tap, but joining a shared group shows Google's "Allow access" screen each time.

```bash
cd fairshare
npm run build:android    # builds frontend/dist-android and copies it into frontend/android
npm run android:debug    # debug APK: frontend/android/app/build/outputs/apk/debug/app-debug.apk
npm run android:apk      # release APK: .../apk/release/ (signed once the key below is set up)
npm -w frontend run android:open   # open the project in Android Studio (optional)
```

Needs JDK 21 and the Android SDK (`ANDROID_HOME`). Install on a phone with `adb install -r <apk>`, or copy the APK over and open it.

**Release key** (once). Keep the file and its passwords safe and outside the repo: without them you can't publish updates, and users would have to uninstall first.

```bash
keytool -genkeypair -v -keystore C:/Users/<you>/keys/fairshare-release.jks -alias fairshare -keyalg RSA -keysize 2048 -validity 10000
```

Then add to `~/.gradle/gradle.properties` (on Windows `C:\Users\<you>\.gradle\gradle.properties`):

```
FAIRSHARE_KEYSTORE=C:/Users/<you>/keys/fairshare-release.jks
FAIRSHARE_KEYSTORE_PASSWORD=...
FAIRSHARE_KEY_ALIAS=fairshare
FAIRSHARE_KEY_PASSWORD=...
```

Register its SHA-1 (`keytool -list -v -keystore <file> -alias fairshare`) as a second Android client (setup step 7). Bump `versionCode` and `versionName` in `frontend/android/app/build.gradle` for each release.

**Invite links** point at the website. The APK still opens `fairshare://g/<id>` links, but the website no longer shows an "Open in the app" button.

**App icon and launch screen** are drawn from the logo by `npm -w frontend run android:icons`.

## A group's sheet

Tabs: `Meta` (group settings), `Members`, `Expenses`, `Payments`, `Activity`. Row 1 holds the headers, and the app reads and writes by header name, so older sheets get new columns added automatically. Columns like `paidBy`, `amount` and `splitSummary` are there so the sheet is readable on its own.

Members have edit access, so they can also change the sheet directly in Google Sheets. Please don't: balances can break. Google's version history (File → Version history) shows who changed what.

## Limits and notes

- **Google quotas** (free): Sheets API allows about 60 requests per minute per user and 300 per minute for the whole project. Opening a group is one read; saving is one read and one write. Plenty for groups of friends, but the dashboard reads every group, so very many groups can be slow.
- **Invites:** Google's own "shared with you" email often doesn't arrive, so send the invite link yourself.
- **First open of a group** needs one tap in Google's file picker. **Find groups shared with me** on the dashboard lists every FairShare sheet shared with you.
- Tested on Chrome (Windows, Android). iPhone/Safari and the installed-app mode haven't been tested yet.
- Sync runs while the app is open. A change made offline in an app that is then closed syncs the next time the app opens.
- Signing out with changes still waiting keeps them on the device; they sync the next time that account signs in there.
- Receipt photos and automatic backups from the earlier server version are gone. Each group is a normal Google Sheet in its owner's Drive (export CSV any time).

## Earlier version

FairShare first ran on a Google Apps Script server that stored every group in the app owner's Drive. That version's data isn't migrated. To retire it, archive the Apps Script deployment (script.google.com → the FairShare project → Deploy → Manage deployments → Archive).
