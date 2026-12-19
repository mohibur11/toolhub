/**
 * Hishab token helper — lets the app renew Google access silently (no Google window on open).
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

function doPost(e) {
  var body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json_({ error: 'bad_request' }); }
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
  return json_({ app: 'Hishab token helper', ready: ok });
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
