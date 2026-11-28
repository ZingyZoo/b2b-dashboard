// Reads the management sheet with a Google service account that has READ-ONLY access (scope spreadsheets.readonly).
// No packages: the sign-in token is made with Node's own crypto. The key lives only in the Render environment.
import crypto from 'node:crypto';

const SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const b64u = (x) => Buffer.from(x).toString('base64url');

export function makeJwt(sa, now = Math.floor(Date.now() / 1000)) {
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64u(JSON.stringify({ iss: sa.client_email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3300 }));
  const sig = crypto.sign('RSA-SHA256', Buffer.from(head + '.' + claim), sa.private_key).toString('base64url');
  return head + '.' + claim + '.' + sig;
}

let cached = { token: '', exp: 0 };
export async function accessToken(sa, fetchFn = fetch) {
  const now = Date.now();
  if (cached.token && cached.exp > now + 60000) return cached.token;
  const r = await fetchFn(TOKEN_URL, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: makeJwt(sa) }) });
  if (!r.ok) throw new Error('Google refused the service account sign-in (HTTP ' + r.status + '). Check GOOGLE_SERVICE_ACCOUNT_JSON.');
  const j = await r.json();
  cached = { token: j.access_token, exp: now + (j.expires_in || 3000) * 1000 };
  return cached.token;
}

// Returns { "<tab name>": [[row], ...] } for the tabs that exist; tabs that do not exist are simply absent.
export async function readTabs(sa, sheetId, tabs, fetchFn = fetch, formulaTabs = []) {
  const token = await accessToken(sa, fetchFn);
  const auth = { headers: { authorization: 'Bearer ' + token } };
  const base = 'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(sheetId);
  const meta = await fetchFn(base + '?fields=sheets.properties.title', auth);
  if (!meta.ok) throw new Error('The sheet could not be opened (HTTP ' + meta.status + '). Is it shared with the service account e-mail (Viewer), and is SHEET_ID right?');
  const have = new Set(((await meta.json()).sheets || []).map((s) => s.properties.title));
  const want = tabs.filter((t) => have.has(t));
  if (!want.length) return {};
  const qs = want.map((t) => 'ranges=' + encodeURIComponent("'" + t.replace(/'/g, "''") + "'!A1:AZ3000")).join('&');
  const r = await fetchFn(base + '/values:batchGet?majorDimension=ROWS&valueRenderOption=FORMATTED_VALUE&' + qs, auth);
  if (!r.ok) throw new Error('The tabs could not be read (HTTP ' + r.status + ').');
  const out = {};
  ((await r.json()).valueRanges || []).forEach((v, i) => { out[want[i]] = v.values || []; });
  // some tabs are read a second time as formulas (which cells are calculated and which are typed): stored as "<tab> (formulas)"
  const fx = formulaTabs.filter((t) => have.has(t));
  if (fx.length) {
    const q2 = fx.map((t) => 'ranges=' + encodeURIComponent("'" + t.replace(/'/g, "''") + "'!A1:AZ3000")).join('&');
    const r2 = await fetchFn(base + '/values:batchGet?majorDimension=ROWS&valueRenderOption=FORMULA&' + q2, auth);
    if (r2.ok) ((await r2.json()).valueRanges || []).forEach((v, i) => { out[fx[i] + ' (formulas)'] = v.values || []; });
  }
  return out;
}
