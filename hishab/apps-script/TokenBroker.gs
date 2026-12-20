/**
 * Hishab helper — lets the app renew Google access silently (no Google window on open),
 * and fetches DSE share prices for it (browsers can't read DSE's site directly).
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
var HELPER_VERSION = 2;
// The data feed behind DSE's own "Latest share price" page. Not an official API: it can change without notice.
var DSE_URL = 'https://www.dse.com.bd/api/live/snapshot';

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
  return json_({ app: 'Hishab token helper', ready: ok, version: HELPER_VERSION });
}

/**
 * Latest DSE prices, shrunk to what Hishab needs: { CODE: [lastTrade, close, yesterdayClose, sector] }.
 * Kept for a few minutes, so however many times the app asks, DSE gets at most one request per few minutes.
 * Shares and bonds only (treasury bond yields are left out).
 */
function dsePrices_() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('dse');
  if (hit) return JSON.parse(hit);
  var res;
  try {
    res = UrlFetchApp.fetch(DSE_URL, { muteHttpExceptions: true, headers: { Accept: 'application/json' } });
  } catch (err) {
    return { error: 'dse_unavailable', error_description: 'Could not reach DSE' };
  }
  if (res.getResponseCode() !== 200) return { error: 'dse_unavailable', error_description: 'DSE answered ' + res.getResponseCode() };
  var s;
  try { s = JSON.parse(res.getContentText()); } catch (err) { return { error: 'dse_changed', error_description: 'DSE sent something unexpected' }; }
  var p = s && s.prices, m = (s && s.market) || {};
  if (!p || !p.cols || !p.rows) return { error: 'dse_changed', error_description: 'DSE changed its data format' };
  var at = {};
  for (var i = 0; i < p.cols.length; i++) at[p.cols[i]] = i;
  if (at.code === undefined || at.ltp === undefined) return { error: 'dse_changed', error_description: 'DSE changed its data format' };
  var num = function (v) { var n = Number(v); return isFinite(n) ? n : 0; };
  var prices = {}, n = 0;
  for (var j = 0; j < p.rows.length; j++) {
    var r = p.rows[j];
    if (at.board !== undefined && r[at.board] === 'YIELDDBT') continue;
    prices[String(r[at.code])] = [num(r[at.ltp]), num(r[at.close]), num(r[at.ycp]), at.sector !== undefined ? String(r[at.sector] || '') : ''];
    n++;
  }
  var ses = m.session || p.session || {};
  var out = {
    source: 'dse', count: n, fetchedAt: new Date().toISOString(),
    tradeTime: (m.totals && m.totals.tradeTime) || '',
    session: { isOpen: !!ses.isOpen, phase: ses.phase || '', tradingDay: !!ses.tradingDay, date: ses.sessionDate || ses.date || '', opening: ses.opening || '', closing: ses.closing || '' },
    previousDate: (m.previousSession && m.previousSession.date) || '',
    prices: prices,
  };
  // a few minutes while trading, longer when the market is shut
  try { cache.put('dse', JSON.stringify(out), out.session.isOpen ? 180 : 900); } catch (err) { /* too big to cache: still answer */ }
  return out;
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
