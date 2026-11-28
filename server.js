// Read-only dashboard. No packages. Everything secret comes from environment settings (Render), never from the code.
import http from 'node:http';
import crypto from 'node:crypto';
import { readTabs } from './google.js';
import { buildReport } from './completeness.js';
import { renderPage, loginPage, CSS, PAGES } from './page.js';
import { customersReport, ordersReport, stockReport, shipmentsReport, pricingReport, dealsReport, activityReport } from './sections.js';
import { makeCookieValue, readCookieValue, parseCookies, cookie, allowedList, isAllowed, loginUrl, emailFromCode } from './auth.js';

const env = process.env;
const cfg = { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET, baseUrl: String(env.BASE_URL || '').replace(/\/+$/, ''),
  secret: env.SESSION_SECRET, sheetId: env.SHEET_ID, shipSheetId: env.SHIPMENTS_SHEET_ID || '', allowed: allowedList(env.ALLOWED_EMAILS) };
let sa = null;
try { sa = env.GOOGLE_SERVICE_ACCOUNT_JSON ? JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON) : null; } catch { sa = null; }
const missing = Object.entries({ GOOGLE_CLIENT_ID: cfg.clientId, GOOGLE_CLIENT_SECRET: cfg.clientSecret, BASE_URL: cfg.baseUrl, SHEET_ID: cfg.sheetId,
  ALLOWED_EMAILS: cfg.allowed.length ? 'x' : '', GOOGLE_SERVICE_ACCOUNT_JSON: sa && sa.client_email && sa.private_key ? 'x' : '' }).filter(([, v]) => !v).map(([k]) => k);
if (!cfg.secret || cfg.secret.length < 32) missing.push('SESSION_SECRET (at least 32 characters)');

const TABS = ['4 Stock', 'Boxes', 'Samples', 'Pricing all tiers', 'QBO mapping', 'Product details', '1 Pending approval', '2 Approved customers', 'Blocked customers', 'Held orders', 'Invoice log', 'Special deals', 'Log'];
let cache = { at: 0, data: null, when: '' };
export function buildAll(tabs, shipTabs) {
  return { completeness: buildReport(tabs), customers: customersReport(tabs), orders: ordersReport(tabs), stock: stockReport(tabs), shipments: shipmentsReport(shipTabs || {}), pricing: pricingReport(tabs), deals: dealsReport(tabs), activity: activityReport(tabs) };
}
async function getData(force) {
  const now = Date.now();
  if (cache.data && (!force || now - cache.at < 15000) && now - cache.at < 120000) return cache;   // at most one read per 15 s; fresh for 2 min
  const tabs = await readTabs(sa, cfg.sheetId, TABS);
  let ship = {};
  if (cfg.shipSheetId) { try { ship = await readTabs(sa, cfg.shipSheetId, ['New shipments']); } catch (e) { console.log('shipments sheet not readable'); } }
  cache = { at: now, data: buildAll(tabs, ship), when: new Date(now).toLocaleString('en-GB', { timeZone: 'Europe/Bratislava' }) };
  return cache;
}

const SECURITY = {
  'content-security-policy': "default-src 'none'; style-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'strict-transport-security': 'max-age=31536000; includeSubDomains', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
  'cache-control': 'no-store', 'x-frame-options': 'DENY',
};
const send = (res, code, body, type = 'text/html; charset=utf-8', extra = {}) => { res.writeHead(code, { 'content-type': type, ...SECURITY, ...extra }); res.end(body); };
const redirect = (res, to, extra = {}) => { res.writeHead(302, { location: to, ...SECURITY, ...extra }); res.end(); };

export const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (req.method !== 'GET') return send(res, 405, 'Read only', 'text/plain');
    const p = url.pathname;
    if (p === '/health') return send(res, 200, JSON.stringify({ ok: true, service: 'b2b-dashboard', configured: missing.length === 0, missing }), 'application/json');
    if (missing.length) return send(res, 503, loginPage('Not configured yet. Missing settings: ' + missing.join(', ')));
    if (p === '/app.css') return send(res, 200, CSS, 'text/css; charset=utf-8', { 'cache-control': 'public, max-age=86400, immutable' });
    const ck = parseCookies(req.headers.cookie);
    if (p === '/login') {
      const state = crypto.randomBytes(24).toString('base64url');
      return redirect(res, loginUrl(cfg, state), { 'set-cookie': cookie('st', makeCookieValue(cfg.secret, { s: state, exp: Date.now() + 600000 }), 600) });
    }
    if (p === '/auth/callback') {
      const st = readCookieValue(cfg.secret, ck.st);
      const clearSt = cookie('st', '', 0);
      if (!st || !url.searchParams.get('code') || st.s !== url.searchParams.get('state')) return send(res, 400, loginPage('The sign-in did not work. Please try again.'), undefined, { 'set-cookie': clearSt });
      const email = await emailFromCode(cfg, url.searchParams.get('code'));
      if (!isAllowed(email, cfg.allowed)) { console.log('login refused'); return send(res, 403, loginPage('This Google account is not allowed.'), undefined, { 'set-cookie': clearSt }); }
      console.log('login ok');
      return redirect(res, '/', { 'set-cookie': [clearSt, cookie('sid', makeCookieValue(cfg.secret, { e: email, exp: Date.now() + 8 * 3600000 }), 8 * 3600)] });
    }
    if (p === '/logout') return redirect(res, '/', { 'set-cookie': cookie('sid', '', 0) });
    const sess = readCookieValue(cfg.secret, ck.sid);
    if (!sess || !isAllowed(sess.e, cfg.allowed)) return send(res, 200, loginPage(''));
    const page = p === '/' ? 'overview' : p.slice(1);
    if (PAGES.some(([k]) => k === page)) {
      const c = await getData(url.searchParams.get('refresh') === '1');
      return send(res, 200, renderPage(page, { data: c.data, show: url.searchParams.get('show'), q: url.searchParams.get('q'), user: sess.e, fetchedAt: c.when }));
    }
    return send(res, 404, 'Not found', 'text/plain');
  } catch (e) {
    console.log('error:', String(e.message || e).slice(0, 200));
    return send(res, 500, loginPage('Something went wrong while reading the sheet: ' + String(e.message || e).slice(0, 200)));
  }
});
if (process.argv[1] && process.argv[1].endsWith('server.js')) server.listen(env.PORT || 10000, () => console.log('b2b-dashboard listening'));
