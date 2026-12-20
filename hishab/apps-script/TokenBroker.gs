/**
 * Hishab helper — lets the app renew Google access silently (no Google window on open),
 * and keeps a copy of DSE share prices for it (see setupDse below).
 *
 * The browser can't keep a long-lived Google sign-in by itself. This tiny script, running under
 * YOUR Google account, swaps the one-time sign-in code for a refresh token, and later swaps that
 * refresh token for fresh 1-hour access tokens. It stores nothing: the refresh token stays on the
 * user's own device. The client secret lives only in this script's Script properties.
 *
 * Setup: see hishab/README.md, "Part D: background sign-in".
 * Script properties needed: CLIENT_ID, CLIENT_SECRET (from the Hishab web client in Google Cloud).
 * Deploy as Web app → Execute as: Me → Who has access: Anyone.
 */

var TOKEN_URL = 'https://oauth2.googleapis.com/token';
var HELPER_VERSION = 3;

function doPost(e) {
  var body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json_({ error: 'bad_request' }); }
  if (body.action === 'dse_prices') return json_(dsePrices_());
  var props = PropertiesService.getScriptProperties();
  var clientId = props.getProperty('CLIENT_ID'), secret = props.getProperty('CLIENT_SECRET');
  if (!clientId || !secret) return json_({ error: 'not_configured', error_description: 'Set CLIENT_ID and CLIENT_SECRET in Script properties' });

  if (body.action === 'exchange' && body.code) {
    // Popup sign-in: Google accepts the page origin or the special "postmessage" as redirect_uri.
    var tries = [body.redirect_uri, 'postmessage'].filter(function (x) { return !!x; });
    var out = null;
    for (var i = 0; i < tries.length; i++) {
      out = token_({ grant_type: 'authorization_code', code: body.code, redirect_uri: tries[i], client_id: clientId, client_secret: secret });
      if (out.error !== 'redirect_uri_mismatch') break;
    }
    return json_(pick_(out));
  }
  if (body.action === 'refresh' && body.refresh_token) {
    return json_(pick_(token_({ grant_type: 'refresh_token', refresh_token: body.refresh_token, client_id: clientId, client_secret: secret })));
  }
  return json_({ error: 'unknown_action' });
}

/** Opening the URL in a browser shows this, so you can check the deployment works. */
function doGet() {
  var ok = !!PropertiesService.getScriptProperties().getProperty('CLIENT_SECRET');
  var props = PropertiesService.getScriptProperties();
  return json_({
    app: 'Hishab token helper', ready: ok, version: HELPER_VERSION,
    dse: { setUp: !!props.getProperty('DSE_SHEET_ID'), lastFetch: props.getProperty('DSE_FETCHED') ? new Date(Number(props.getProperty('DSE_FETCHED'))).toISOString() : null, error: props.getProperty('DSE_ERROR') || null },
  });
}

/* ── DSE share prices ─────────────────────────────────────────────────────────────────────────
 * DSE's new website refuses programs (403), but it still publishes a plain price file, quotes.txt,
 * on its old server. A timer fetches it every 10 minutes while DSE trades (every 2 hours otherwise)
 * into a sheet in your Drive, "Hishab — DSE prices", and Hishab reads that copy through doPost.
 * Run setupDse() once from the editor to create the sheet and start the timer.
 */
var QUOTES_URL = 'https://old.dsebd.org/datafile/quotes.txt';
var DSE_SHEET_NAME = 'Hishab — DSE prices';
var TZ = 'Asia/Dhaka';

/** Run once (Run ▶ setupDse): creates the sheet, starts the 10-minute timer, fetches right away. */
function setupDse() {
  var ss = dseSheet_(true);
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'updateDse') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('updateDse').timeBased().everyMinutes(10).create();
  var r = updateDse(true);
  Logger.log('DSE prices sheet: ' + ss.getUrl() + '  ·  ' + JSON.stringify(r));
}

/** Timer: fetch quotes.txt and store it. Returns what it did (for the log). */
function updateDse(force) {
  var props = PropertiesService.getScriptProperties();
  var now = new Date();
  var last = Number(props.getProperty('DSE_FETCHED') || 0);
  if (force !== true && !inDseHours_(now) && now.getTime() - last < 2 * 3600 * 1000) return { skipped: true };
  var res;
  try { res = UrlFetchApp.fetch(QUOTES_URL, { muteHttpExceptions: true, followRedirects: true }); }
  catch (err) { props.setProperty('DSE_ERROR', 'Could not reach DSE'); return { error: 'unreachable' }; }
  if (res.getResponseCode() !== 200) { props.setProperty('DSE_ERROR', 'DSE answered ' + res.getResponseCode()); return { error: res.getResponseCode() }; }
  var q = parseQuotes_(res.getContentText());
  if (!q.date || q.codes.length < 100) { props.setProperty('DSE_ERROR', 'DSE price file looked wrong'); return { error: 'format', count: q.codes.length }; }

  var ss = dseSheet_(true);
  var latest = readTab_(ss, 'Latest');
  // a new trading day: yesterday's last prices become "Previous" and go into the history
  if (latest.date && latest.date < q.date) {
    writeTab_(ss, 'Previous', latest.date, latest.fetched, latest.rows);
    var daily = tab_(ss, 'Daily');
    if (daily.getLastRow() === 0) daily.getRange(1, 1, 1, 3).setValues([['Date', 'Code', 'Price']]);
    var hist = latest.rows.map(function (r) { return [latest.date, r[0], r[1]]; });
    if (hist.length) daily.getRange(daily.getLastRow() + 1, 1, hist.length, 3).setValues(hist);
  }
  var rows = q.codes.map(function (c) { return [c, q.prices[c]]; });
  writeTab_(ss, 'Latest', q.date, now.toISOString(), rows);
  props.setProperty('DSE_FETCHED', String(now.getTime()));
  props.deleteProperty('DSE_ERROR');
  CacheService.getScriptCache().remove('dse');
  return { date: q.date, count: rows.length };
}

/** quotes.txt: a "Date:DD-MM-YYYY" header, then "CODE   price" lines. The header's time is a 12-hour clock
 *  without AM/PM and is when the file was written, so only the date is used. */
function parseQuotes_(text) {
  var m = String(text).match(/Date:\s*(\d{2})-(\d{2})-(\d{4})/);
  var out = { date: m ? m[3] + '-' + m[2] + '-' + m[1] : '', codes: [], prices: {} };
  String(text).split(/\r?\n/).forEach(function (line) {
    var r = line.trim().match(/^([A-Z0-9][A-Z0-9&.\-]*)\s+(\d+(?:\.\d+)?)$/);
    if (r && out.prices[r[1]] === undefined) { out.codes.push(r[1]); out.prices[r[1]] = Number(r[2]); }
  });
  return out;
}

/** Sun–Thu, 09:50–14:50 Dhaka: from just before the open until after the close. */
function inDseHours_(d) {
  var day = Number(Utilities.formatDate(d, TZ, 'u')); // 1 = Monday … 7 = Sunday
  var hm = Utilities.formatDate(d, TZ, 'HH:mm');
  return (day === 7 || day <= 4) && hm >= '09:50' && hm <= '14:50';
}

/** What Hishab asks for: { CODE: [last, close, yesterday, ''] } plus the trading day. Served from the sheet. */
function dsePrices_() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('dse');
  if (hit) return JSON.parse(hit);
  var props = PropertiesService.getScriptProperties();
  var ss = dseSheet_(false);
  if (!ss) return { error: 'dse_not_set_up', error_description: 'Run setupDse once in the Hishab helper script' };
  var latest = readTab_(ss, 'Latest'), prev = readTab_(ss, 'Previous');
  if (!latest.date) return { error: 'dse_unavailable', error_description: props.getProperty('DSE_ERROR') || 'No DSE prices yet' };
  var now = new Date();
  var today = Utilities.formatDate(now, TZ, 'yyyy-MM-dd');
  var hm = Utilities.formatDate(now, TZ, 'HH:mm');
  var day = Number(Utilities.formatDate(now, TZ, 'u'));
  var isOpen = latest.date === today && (day === 7 || day <= 4) && hm >= '10:00' && hm < '14:20';
  var ycp = {};
  prev.rows.forEach(function (r) { ycp[r[0]] = Number(r[1]) || 0; });
  var prices = {};
  latest.rows.forEach(function (r) {
    var p = Number(r[1]) || 0;
    // the file holds the last trade while DSE trades and the closing price after it
    prices[r[0]] = [p, isOpen ? 0 : p, ycp[r[0]] || 0, ''];
  });
  var fetched = latest.fetched ? new Date(latest.fetched) : now;
  var out = {
    source: 'dse', count: latest.rows.length, fetchedAt: fetched.toISOString(),
    tradeTime: Utilities.formatDate(fetched, TZ, "MMM d, yyyy 'at' h:mm a"),
    session: { isOpen: isOpen, phase: isOpen ? 'open' : 'closed', tradingDay: latest.date === today, date: latest.date, opening: '10:00', closing: '14:20' },
    previousDate: prev.date || '',
    prices: prices,
  };
  cache.put('dse', JSON.stringify(out), 300);
  return out;
}

function dseSheet_(create) {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('DSE_SHEET_ID');
  if (id) { try { return SpreadsheetApp.openById(id); } catch (err) { /* deleted: make a new one */ } }
  if (!create) return null;
  var ss = SpreadsheetApp.create(DSE_SHEET_NAME);
  ss.setSpreadsheetTimeZone(TZ);
  ss.getSheets()[0].setName('Latest');
  props.setProperty('DSE_SHEET_ID', ss.getId());
  return ss;
}
function tab_(ss, name) { return ss.getSheetByName(name) || ss.insertSheet(name); }

/** Tab layout: B1 = DSE trading day, B2 = when fetched, row 4 = headers, prices from row 5. */
function writeTab_(ss, name, date, fetched, rows) {
  var sh = tab_(ss, name);
  sh.clearContents();
  sh.getRange(1, 2, 2, 1).setNumberFormat('@'); // keep the date and time as typed (no time-zone shifts)
  sh.getRange(1, 1, 4, 2).setValues([['DSE date', date], ['Fetched', fetched], ['', ''], ['Code', 'Price']]);
  if (rows.length) sh.getRange(5, 1, rows.length, 2).setValues(rows);
}
function readTab_(ss, name) {
  var sh = ss.getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return { date: '', fetched: '', rows: [] };
  var head = sh.getRange(1, 2, 2, 1).getValues();
  var date = head[0][0] instanceof Date ? Utilities.formatDate(head[0][0], TZ, 'yyyy-MM-dd') : String(head[0][0] || '');
  var fetched = head[1][0] instanceof Date ? head[1][0].toISOString() : String(head[1][0] || '');
  var n = sh.getLastRow() - 4;
  var rows = n > 0 ? sh.getRange(5, 1, n, 2).getValues().filter(function (r) { return r[0]; }).map(function (r) { return [String(r[0]), Number(r[1]) || 0]; }) : [];
  return { date: date, fetched: fetched, rows: rows };
}

function token_(payload) {
  var res = UrlFetchApp.fetch(TOKEN_URL, { method: 'post', payload: payload, muteHttpExceptions: true });
  try { return JSON.parse(res.getContentText()); } catch (err) { return { error: 'bad_response' }; }
}

/** Only what the app needs goes back. */
function pick_(o) {
  return {
    access_token: o.access_token, expires_in: o.expires_in, refresh_token: o.refresh_token, scope: o.scope,
    error: o.error, error_description: o.error_description,
  };
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
