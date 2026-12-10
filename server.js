// The dashboard. Reads the sheets with a read-only key. Changes (stock, special offers, prices) are only SENT to the sheet's own web app, which checks them again,
// writes them into the normal tabs and pushes them to Shopify. No packages. Everything secret comes from environment settings (Render), never from the code.
import http from 'node:http';
import crypto from 'node:crypto';
import { readTabs } from './google.js';
import { buildReport } from './completeness.js';
import { renderPage, loginPage, CSS, PAGES } from './page.js';
import { customersReport, ordersReport, stockReport, skuReport, mappingReport, shipmentsReport, pricingReport, dealsReport, activityReport } from './sections.js';
import { makeCookieValue, readCookieValue, parseCookies, cookie, allowedList, isAllowed, loginUrl, emailFromCode } from './auth.js';
import { parseForm, csrfFor, csrfOk, sameOrigin, checkStock, checkWarehouse, checkDeal, dealSentence, checkDealKey, checkPrices, resolveCustomer, resolveProduct, checkRules, checkPriceEdit, RULE_FIELDS } from './actions.js';
import { callSheet, webappUrlOk } from './webapp.js';

const env = process.env;
const cfg = { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET, baseUrl: String(env.BASE_URL || '').replace(/\/+$/, ''),
  secret: env.SESSION_SECRET, sheetId: env.SHEET_ID, shipSheetId: env.SHIPMENTS_SHEET_ID || '', allowed: allowedList(env.ALLOWED_EMAILS),
  webappUrl: env.SHEET_WEBAPP_URL || '', dashToken: env.SHEET_DASHBOARD_TOKEN || '', writers: allowedList(env.WRITE_EMAILS) };
const writeReady = () => webappUrlOk(cfg.webappUrl) && cfg.dashToken.length >= 32;
const writeWhy = (email, hasKey) => !webappUrlOk(cfg.webappUrl) ? 'Editing is off: SHEET_WEBAPP_URL is missing or is not a Google web app address (it must end with /exec).' : cfg.dashToken.length < 32 ? 'Editing is off: SHEET_DASHBOARD_TOKEN is missing or too short.' : !isAllowed(email, cfg.writers) ? 'Editing is off: your e-mail address is not in WRITE_EMAILS.' : !hasKey ? 'Editing is off for this session: sign out and sign in again.' : '';
const canWrite = (email) => writeReady() && isAllowed(email, cfg.allowed) && isAllowed(email, cfg.writers);
let sa = null;
try { sa = env.GOOGLE_SERVICE_ACCOUNT_JSON ? JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON) : null; } catch { sa = null; }
const missing = Object.entries({ GOOGLE_CLIENT_ID: cfg.clientId, GOOGLE_CLIENT_SECRET: cfg.clientSecret, BASE_URL: cfg.baseUrl, SHEET_ID: cfg.sheetId,
  ALLOWED_EMAILS: cfg.allowed.length ? 'x' : '', GOOGLE_SERVICE_ACCOUNT_JSON: sa && sa.client_email && sa.private_key ? 'x' : '' }).filter(([, v]) => !v).map(([k]) => k);
if (!cfg.secret || cfg.secret.length < 32) missing.push('SESSION_SECRET (at least 32 characters)');

const TABS = ['4 Stock', 'Boxes', 'Samples', 'Pricing all tiers', 'QBO mapping', 'Product details', '1 Pending approval', '2 Approved customers', 'Blocked customers', 'Held orders', 'Invoice log', 'Special deals', 'Price rules', 'Product groups', 'Customer groups', 'Warehouses', 'Warehouse SKU mapping', 'Log'];
let cache = { at: 0, data: null, when: '' };
export function buildAll(tabs, shipTabs) {
  return { completeness: buildReport(tabs), customers: customersReport(tabs), orders: ordersReport(tabs), stock: stockReport(tabs), skus: skuReport(tabs), mapping: mappingReport(tabs), shipments: shipmentsReport(shipTabs || {}), pricing: pricingReport(tabs), deals: dealsReport(tabs), activity: activityReport(tabs) };
}
export const testHooks = { setSheetReader: null, setFetch: null };
async function getData(force) {
  const now = Date.now();
  if (cache.data && (!force || now - cache.at < 15000) && now - cache.at < 120000) return cache;   // at most one read per 15 s; fresh for 2 min
  const reader = testHooks.setSheetReader || ((id, tabs) => readTabs(sa, id, tabs, fetch, id === cfg.sheetId ? ['Pricing all tiers'] : []));
  const tabs = await reader(cfg.sheetId, TABS);
  let ship = {};
  if (cfg.shipSheetId) { try { ship = await reader(cfg.shipSheetId, ['New shipments']); } catch (e) { console.log('shipments sheet not readable'); } }
  cache = { at: now, data: buildAll(tabs, ship), when: new Date(now).toLocaleString('en-GB', { timeZone: 'Europe/Bratislava' }) };
  return cache;
}

const SECURITY = {
  'content-security-policy': "default-src 'none'; style-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'strict-transport-security': 'max-age=31536000; includeSubDomains', 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin',
  'cache-control': 'no-store', 'x-frame-options': 'DENY',
};
const send = (res, code, body, type = 'text/html; charset=utf-8', extra = {}) => { res.writeHead(code, { 'content-type': type, ...SECURITY, ...extra }); res.end(body); };
const redirect = (res, to, extra = {}) => { res.writeHead(303, { location: to, ...SECURITY, ...extra }); res.end(); };
function readBody(req, limit = 20000) {
  return new Promise((resolve, reject) => {
    let n = 0; const parts = [];
    req.on('data', (c) => { n += c.length; if (n > limit) { reject(Object.assign(new Error('too large'), { code: 413 })); req.destroy(); } else parts.push(c); });
    req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')));
    req.on('error', reject);
  });
}
const flashCookie = (k, m) => cookie('fl', makeCookieValue(cfg.secret, { k, m: String(m).slice(0, 300), exp: Date.now() + 60000 }), 60);

// ---------- what each change does: check it, say it in one sentence, and the call to the sheet ----------
const known = (list, key, v) => list.some((x) => x[key] === v);
const ACTIONS = {
  '/stock/save': { back: '/stock', kind: 'dash.stock.set', prepare(f, d) {
    const c = checkStock(f); if (!c.ok) return c;
    const it = d.stock.list.find((x) => x.sku === c.sku); if (!it) return { ok: false, error: 'This SKU is not in the Stock tab.' };
    if (String(c.expected) === c.qty) return { ok: false, error: 'Nothing to change: the quantity is already ' + c.qty + '.' };
    return { ok: true, sentence: 'Change the stock of ' + it.product + ' (' + it.variant + ', ' + c.sku + ') from ' + c.expected + ' to ' + c.qty + '?', lines: [],
      fields: { sku: c.sku, qty: c.qty, expected: c.expected }, payload: { sku: c.sku, qty: c.qty, expected: c.expected } };
  } },
  '/skus/save': { back: '/skus', kind: 'dash.warehouse.set', prepare(f, d) {
    const it = d.skus.list.find((x) => x.sku === f.sku); if (!it) return { ok: false, error: 'This SKU is not in the Stock tab.' };
    if (!d.skus.setup) return { ok: false, error: 'The warehouse tabs do not exist yet. In the sheet run the menu "Warehouses: set up the warehouse list and the partner SKU mapping" once.' };
    const c = checkWarehouse(f, d.skus.own, d.skus.warehouses); if (!c.ok) return c;
    if (c.warehouse && !it.isBox) return { ok: false, error: 'Only full boxes (SKU ending with -BOX) can ship from another warehouse. ' + it.sku + ' stays in the own warehouse.' };
    if (c.warehouse === it.warehouse && (!c.warehouse || c.partnerSku === it.partnerSku)) return { ok: false, error: 'Nothing to change: this box already has this warehouse' + (c.warehouse ? ' and partner SKU' : '') + '.' };
    const lines = [];
    if (c.warehouse) { lines.push('Partner SKU: ' + c.partnerSku); lines.push('Only whole boxes are sent there; the box size stays the one in the Boxes tab' + (it.kg ? ' (' + it.kg + ' kg)' : '') + '.'); }
    else lines.push('Repacked items and this box are then shipped from your own warehouse.');
    return { ok: true, sentence: c.warehouse ? 'Ship ' + it.product + ' (' + it.variant + ', ' + it.sku + ') from ' + c.warehouse + '?' : 'Ship ' + it.product + ' (' + it.variant + ', ' + it.sku + ') from ' + d.skus.own + ' again?', lines,
      fields: { sku: c.sku, warehouse: c.warehouse || d.skus.own, partnerSku: c.partnerSku, expectedWarehouse: it.warehouse, expectedPartner: it.partnerSku },
      payload: { sku: c.sku, warehouse: c.warehouse, partnerSku: c.partnerSku, expectedWarehouse: it.warehouse, expectedPartner: it.partnerSku } };
  } },
  '/deals/add': { back: '/deals', kind: 'dash.deal.add', prepare(f, d) {
    const q = String(f.email || '').trim();
    let who;
    if (/^all$/i.test(q)) who = { ok: true, email: 'all', company: 'ALL approved customers', plural: true };
    else if (/^group:/i.test(q)) {                               // a group of customers (tab Customer groups)
      const g = d.deals.cgroups.find((x) => x.name.toLowerCase() === q.replace(/^group:\s*/i, '').trim().toLowerCase());
      if (!g) return { ok: false, error: 'This customer group is not in the tab Customer groups.' };
      if (!g.count) return { ok: false, error: 'The customer group has no e-mails yet.' };
      who = { ok: true, email: 'group: ' + g.name, company: 'The ' + g.count + ' customers of the group "' + g.name + '"', plural: true };
    } else who = resolveCustomer(f.email, d.customers.approved);
    if (!who.ok) return who;
    let sku = '';
    let count = 0;
    if (/^group:/i.test(f.sku || '')) {                          // a group of products (tab Product groups): only for SOLD OUT or HIDDEN
      const g = d.deals.groups.find((x) => x.name.toLowerCase() === f.sku.replace(/^group:\s*/i, '').trim().toLowerCase());
      if (!g) return { ok: false, error: 'This group is not in the tab Product groups.' };
      if (!g.count) return { ok: false, error: 'The group has no SKUs yet.' };
      sku = 'GROUP: ' + g.name; count = g.count;
    } else if (f.sku) { const pr = resolveProduct(f.sku, d.pricing.list); if (!pr.ok) return pr; sku = pr.sku; }
    const c = checkDeal({ ...f, email: who.email, sku }); if (!c.ok) return c;
    c.deal.count = count;
    const cu = { company: who.company };
    const sentence = dealSentence(c.deal, who.plural ? cu.company : cu.company + ' (' + c.deal.email + ')', who.plural);
    const { count: _count, ...dealOut } = c.deal;
    return { ok: true, sentence: sentence.replace(/\.$/, '') + '?', lines: [], fields: { email: c.deal.email, sku: c.deal.sku, perKg: c.deal.perKg, packKg: c.deal.packKg, store: ['FREE SHIPPING', 'SOLD OUT', 'HIDDEN'].includes(c.deal.store) ? '' : c.deal.store, soldout: c.deal.store === 'SOLD OUT' ? 'yes' : '', hidden: c.deal.store === 'HIDDEN' ? 'yes' : '', shipping: c.deal.store === 'FREE SHIPPING' ? 'yes' : '', from: c.deal.from, until: c.deal.until },
      payload: { ...dealOut } };
  } },
  '/blocked/add': { back: '/blocked', kind: 'dash.deal.add', prepare(f, d) {
    // the same line as a special offer, written as SOLD OUT or HIDDEN (the page has one choice: block = soldout or hidden)
    const hidden = f.block === 'hidden' || f.hidden === 'yes';
    const r = ACTIONS['/deals/add'].prepare({ ...f, soldout: hidden ? '' : 'yes', hidden: hidden ? 'yes' : '', store: '', shipping: '', perKg: '', packKg: '' }, d);
    if (!r.ok) return r;
    const { soldout, hidden: h, ...rest } = r.fields;
    return { ...r, fields: { ...rest, block: hidden ? 'hidden' : 'soldout' } };
  } },
  '/blocked/remove': { back: '/blocked', kind: 'dash.deal.remove', prepare(f, d) {
    const c = checkDealKey(f); if (!c.ok) return c;
    const line = d.deals.blocked.find((x) => x.email.toLowerCase() === c.deal.email && x.sku === c.deal.sku && x.store.toLowerCase() === c.deal.store.toLowerCase());
    if (!line) return { ok: false, error: 'The line was not found. Reload the page.' };
    return { ok: true, sentence: 'Remove this block: ' + line.email + ', ' + line.kind + ', ' + line.sku + '?', lines: ['The customer can buy ' + (line.group ? 'the products of this group' : 'this product') + ' again (unless another line blocks them).'],
      fields: { email: c.deal.email, sku: c.deal.sku, perKg: '', packKg: '', store: c.deal.store }, payload: { ...c.deal } };
  } },
  '/deals/remove': { back: '/deals', kind: 'dash.deal.remove', prepare(f, d) {
    const c = checkDealKey(f); if (!c.ok) return c;
    const line = d.deals.list.find((x) => x.email.toLowerCase() === c.deal.email && x.sku === c.deal.sku && x.perKg === c.deal.perKg && x.packKg === c.deal.packKg && x.store === c.deal.store);
    if (!line) return { ok: false, error: 'The line was not found. Reload the page.' };
    return { ok: true, sentence: 'Remove this offer: ' + line.email + ', ' + line.kind + (line.sku ? ', ' + line.sku : '') + '?', lines: [/^(sold[\s_-]*out|hidden)$/i.test(line.store) ? 'The customer can buy this product again.' : 'It also stops working in Shopify.'],
      fields: { email: c.deal.email, sku: c.deal.sku, perKg: c.deal.perKg, packKg: c.deal.packKg, store: c.deal.store }, payload: { ...c.deal } };
  } },
  '/pricing/save': { back: '/pricing', kind: 'dash.price.set', prepare(f, d) {
    const it = d.pricing.list.find((x) => x.sku === f.sku); if (!it) return { ok: false, error: 'This SKU is not in the pricing tab.' };
    const c = checkPriceEdit(f, { rulesExist: d.pricing.rules.exists, rules: d.pricing.rules.values, rowAuto: it.auto }); if (!c.ok) return c;
    const fields = {}; Object.entries(f).forEach(([k, v]) => { if (k === 'sku' || k === 'auto' || k === 't1' || k === 't3' || /^[ve]\d+$/.test(k)) fields[k] = v; });
    const lines = c.changes.map((x) => (x.tier ? x.tier + ', ' : '') + x.label + ': ' + (x.from || 'empty') + ' to ' + (x.to || 'empty'));
    if (c.mode === 'auto') {
      if (!it.auto) lines.unshift(it.anyFx ? 'Every price of this product goes back to its formula (typed prices are replaced).' : 'This product is switched to the automated formulas.');
      return { ok: true, sentence: 'Set the full box prices of ' + it.product + ' (' + c.sku + ') to TIER 1 ' + c.t1 + ' and TIER 3 ' + c.t3 + ' and calculate all other prices with the formulas?', lines, fields,
        payload: { sku: c.sku, mode: 'auto', t1: c.t1, t3: c.t3, expected: c.expected } };
    }
    return { ok: true, sentence: 'Replace ' + c.changes.length + ' price(s) of ' + it.product + ' (' + c.sku + ') with your own numbers? The other prices keep their formula.', lines, fields,
      payload: { sku: c.sku, mode: 'manual', values: c.values, expected: c.expected } };
  } },
  '/rules/save': { back: '/pricing', kind: 'dash.rules.set', prepare(f, d) {
    if (!d.pricing.rules.exists) return { ok: false, error: 'The price rules do not exist yet. In the sheet run the menu "Tier prices: calculate all prices from the 2 full box prices" once.' };
    const c = checkRules(f); if (!c.ok) return c;
    if (!c.changes.length) return { ok: false, error: 'No rule was changed.' };
    const fields = {}; for (let i = 0; i < RULE_FIELDS.length; i++) { fields['r' + i] = f['r' + i] || ''; fields['x' + i] = f['x' + i] || ''; }
    return { ok: true, sentence: 'Change the price rules?', lines: c.changes.map((x) => x.label + ': ' + (x.from || 'empty') + ' to ' + (x.to || 'empty'))
      .concat(['This changes the calculated prices of ' + d.pricing.totals.auto + ' product(s). Nothing is sent to Shopify yet: you check the new prices in the table and push them with one button.']), fields,
      payload: { values: c.values, expected: c.expected } };
  } },
  '/pricing/push': { back: '/pricing', kind: 'dash.price.pushall', prepare(f, d) {
    const w = d.pricing.list.filter((x) => x.waiting);
    if (!w.length) return { ok: false, error: 'No product says "Changed": nothing to push.' };
    return { ok: true, sentence: 'Push the new prices of ' + w.length + ' product(s) to Shopify?', lines: w.slice(0, 12).map((x) => x.product + ' (' + x.sku + ')').concat(w.length > 12 ? ['... and ' + (w.length - 12) + ' more'] : []).concat(['This can take a minute or two.']), fields: {}, payload: {} };
  } },
};
let busy = false;

export const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    const isPost = req.method === 'POST';
    if (req.method !== 'GET' && !isPost) return send(res, 405, 'Method not allowed', 'text/plain');
    if (p === '/health') return send(res, 200, JSON.stringify({ ok: true, service: 'b2b-dashboard', configured: missing.length === 0, missing, editing: writeReady() && cfg.writers.length > 0, editingSettings: { SHEET_WEBAPP_URL: webappUrlOk(cfg.webappUrl), SHEET_DASHBOARD_TOKEN: cfg.dashToken.length >= 32, WRITE_EMAILS: cfg.writers.length } }), 'application/json');
    if (missing.length) return send(res, 503, loginPage('Not configured yet. Missing settings: ' + missing.join(', ')));
    if (p === '/app.css' && !isPost) return send(res, 200, CSS, 'text/css; charset=utf-8', { 'cache-control': 'public, max-age=86400, immutable' });
    const ck = parseCookies(req.headers.cookie);
    if (p === '/login' && !isPost) {
      const state = crypto.randomBytes(24).toString('base64url');
      return redirect(res, loginUrl(cfg, state), { 'set-cookie': cookie('st', makeCookieValue(cfg.secret, { s: state, exp: Date.now() + 600000 }), 600) });
    }
    if (p === '/auth/callback' && !isPost) {
      const st = readCookieValue(cfg.secret, ck.st);
      const clearSt = cookie('st', '', 0);
      if (!st || !url.searchParams.get('code') || st.s !== url.searchParams.get('state')) return send(res, 400, loginPage('The sign-in did not work. Please try again.'), undefined, { 'set-cookie': clearSt });
      const email = await emailFromCode(cfg, url.searchParams.get('code'));
      if (!isAllowed(email, cfg.allowed)) { console.log('login refused'); return send(res, 403, loginPage('This Google account is not allowed.'), undefined, { 'set-cookie': clearSt }); }
      console.log('login ok');
      return redirect(res, '/', { 'set-cookie': [clearSt, cookie('sid', makeCookieValue(cfg.secret, { e: email, c: crypto.randomBytes(16).toString('base64url'), exp: Date.now() + 8 * 3600000 }), 8 * 3600)] });
    }
    if (p === '/logout' && !isPost) return redirect(res, '/', { 'set-cookie': cookie('sid', '', 0) });
    const sess = readCookieValue(cfg.secret, ck.sid);
    if (!sess || !isAllowed(sess.e, cfg.allowed)) return isPost ? send(res, 403, 'Please sign in again.', 'text/plain') : send(res, 200, loginPage(''));
    const writer = canWrite(sess.e) && !!sess.c;
    const csrf = sess.c ? csrfFor(cfg.secret, sess) : '';

    // ---------- changes (POST) ----------
    if (isPost) {
      const act = ACTIONS[p];
      if (!act) return send(res, 404, 'Not found', 'text/plain');
      if (!writer) return send(res, 403, 'Editing is not switched on for this account.', 'text/plain');
      if (!sameOrigin(req.headers, cfg.baseUrl)) { console.log('refused: other origin'); return send(res, 403, 'Refused: the request did not come from this dashboard.', 'text/plain'); }
      let body;
      try { body = await readBody(req); } catch (e) { return send(res, e.code === 413 ? 413 : 400, 'Bad request', 'text/plain'); }
      const f = parseForm(body);
      if (!csrfOk(cfg.secret, sess, f.csrf)) { console.log('refused: bad form key'); return send(res, 403, 'Refused: the form is too old or not from this dashboard. Reload the page and try again.', 'text/plain'); }
      const back = typeof act.back === 'function' ? act.back(f) : act.back;
      const c = await getData(false);
      const prep = act.prepare(f, c.data);
      if (!prep.ok) return redirect(res, back, { 'set-cookie': flashCookie('bad', prep.error) });
      if (f.confirm !== '1') {
        return send(res, 200, renderPage('confirm', { data: c.data, user: sess.e, fetchedAt: c.when, canWrite: true, csrf, navOn: 'pricing' === back.slice(1) ? 'pricing' : back.slice(1), confirm: { sentence: prep.sentence, lines: prep.lines, fields: prep.fields, action: p, cancel: act.cancel || back } }));
      }
      if (busy) return redirect(res, back, { 'set-cookie': flashCookie('bad', 'Another change is being saved. Wait a moment and try again.') });
      busy = true;
      let out;
      try { out = await callSheet(cfg, act.kind, prep.payload, sess.e, testHooks.setFetch || fetch); }
      catch (e) { out = { ok: false, error: String(e.message || e).slice(0, 250) }; }
      finally { busy = false; }
      cache = { at: 0, data: null, when: '' };                                  // the next page reads the sheet again
      console.log('change ' + act.kind + ': ' + (out && out.ok ? 'ok' : 'not done'));
      const done = out && out.ok;
      return redirect(res, done ? (act.cancel || back) : back, { 'set-cookie': flashCookie(done ? 'ok' : 'bad', done ? (out.message || 'Done.') : ((out && out.error) || 'Not done.')) });
    }

    // ---------- pages (GET) ----------
    const page = p === '/' ? 'overview' : p.slice(1);
    if (!PAGES.some(([k]) => k === page)) return send(res, 404, 'Not found', 'text/plain');
    const fl = readCookieValue(cfg.secret, ck.fl);
    const c = await getData(url.searchParams.get('refresh') === '1');
    return send(res, 200, renderPage(page, { data: c.data, show: url.searchParams.get('show'), q: url.searchParams.get('q'), user: sess.e, fetchedAt: c.when, canWrite: writer, csrf,
      why: writer ? '' : writeWhy(sess.e, !!sess.c), flash: fl ? { k: fl.k, m: fl.m } : null }), undefined, fl ? { 'set-cookie': cookie('fl', '', 0) } : {});
  } catch (e) {
    console.log('error:', String(e.message || e).slice(0, 200));
    return send(res, 500, loginPage('Something went wrong: ' + String(e.message || e).slice(0, 200)));
  }
});
if (process.argv[1] && process.argv[1].endsWith('server.js')) server.listen(env.PORT || 10000, () => console.log('b2b-dashboard listening'));
