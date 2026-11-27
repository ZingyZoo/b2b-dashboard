// Sign in with Google, only for the e-mail addresses in ALLOWED_EMAILS. The session is a signed, HttpOnly cookie.
import crypto from 'node:crypto';

const sign = (secret, data) => crypto.createHmac('sha256', secret).update(data).digest('base64url');
const eq = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };

export function makeCookieValue(secret, payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return body + '.' + sign(secret, body);
}
export function readCookieValue(secret, value, now = Date.now()) {
  if (!value || value.indexOf('.') < 0) return null;
  const [body, sig] = value.split('.');
  if (!eq(sig || '', sign(secret, body))) return null;
  try { const p = JSON.parse(Buffer.from(body, 'base64url').toString()); return p.exp && p.exp > now ? p : null; } catch { return null; }
}
export function parseCookies(header) {
  const out = {};
  String(header || '').split(';').forEach((p) => { const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}
export const cookie = (name, value, maxAgeSec) =>
  name + '=' + encodeURIComponent(value) + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + maxAgeSec;

export const allowedList = (s) => String(s || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
export const isAllowed = (email, list) => !!email && list.includes(String(email).toLowerCase());

export function loginUrl(cfg, state) {
  const q = new URLSearchParams({ client_id: cfg.clientId, redirect_uri: cfg.baseUrl + '/auth/callback', response_type: 'code',
    scope: 'openid email', state, prompt: 'select_account' });
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + q;
}
// Exchanges the code for the verified e-mail address of the person (read from Google directly over TLS).
export async function emailFromCode(cfg, code, fetchFn = fetch) {
  const t = await fetchFn('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: cfg.clientId, client_secret: cfg.clientSecret, redirect_uri: cfg.baseUrl + '/auth/callback', grant_type: 'authorization_code' }) });
  if (!t.ok) return null;
  const { access_token } = await t.json();
  const u = await fetchFn('https://openidconnect.googleapis.com/v1/userinfo', { headers: { authorization: 'Bearer ' + access_token } });
  if (!u.ok) return null;
  const j = await u.json();
  return j.email_verified ? String(j.email).toLowerCase() : null;
}
