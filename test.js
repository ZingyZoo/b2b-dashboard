import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { buildReport, statusState } from './completeness.js';
import { demoTabs } from './demo-data.js';
import { renderPage, esc, CSS, PAGES } from './page.js';
import { customersReport, ordersReport, stockReport, shipmentsReport, pricingReport, dealsReport, activityReport } from './sections.js';
import { buildAll } from './server.js';
import { demoShipTabs } from './demo-data.js';
import { mkdirSync } from 'node:fs';
import { matcher, applySearch, cleanQuery, isSearchable } from './search.js';
import { makeCookieValue, readCookieValue, parseCookies, allowedList, isAllowed, loginUrl } from './auth.js';
import { makeJwt, readTabs } from './google.js';

test('status colours', () => {
  assert.equal(statusState('OK').state, 'ok'); assert.equal(statusState('OK: active').state, 'ok');
  assert.equal(statusState('Error: x').state, 'bad'); assert.equal(statusState('NEW: fill in the QuickBooks item name').state, 'bad');
  assert.equal(statusState('Ready').state, 'warn'); assert.equal(statusState('').state, 'warn');
});

test('completeness on the demo sheet', () => {
  const r = buildReport(demoTabs);
  const by = Object.fromEntries(r.products.map((p) => [p.sku, p]));
  const st = (sku, key) => by[sku].checks.find((c) => c.key === key);
  assert.equal(r.totals.products, 5);
  assert.equal(by.FD100.issues, 0);                                     // fully set up
  assert.equal(st('FD200', 'boxdata').state, 'bad');                    // box height missing
  assert.match(st('FD200', 'boxdata').detail, /height/);
  assert.equal(st('FD200', 'details').state, 'bad');                    // two detail fields missing
  assert.equal(st('FD300', 'sample').state, 'off');                     // sample switched off on purpose: not an issue
  assert.equal(st('FD300', 'box').state, 'warn');                       // box variant not created
  assert.equal(st('FD300', 'boxstock').state, 'warn');
  assert.equal(st('FD300', 'qbo').state, 'bad');
  assert.equal(st('FD300', 'price').state, 'bad');                      // no full box price although a box exists
  assert.equal(st('FD500', 'sample').state, 'warn');                    // sample on but variant not created
  assert.ok(r.products[0].bad >= r.products[r.products.length - 1].bad); // worst first
  assert.equal(r.products.some((p) => p.sku === 'FD400') && by.FD400.checks.find((c) => c.key === 'box').state, 'warn');   // brand new product: everything flagged
  assert.deepEqual(r.notes, []);
});

test('missing tab is reported, not a crash', () => {
  const r = buildReport({ '4 Stock': demoTabs['4 Stock'] });
  assert.ok(r.notes.length >= 5); assert.ok(r.products.length > 0);
});

test('every page escapes sheet text, has no script and shows no phone, street or private mail', () => {
  const evil = structuredClone(demoTabs); evil['4 Stock'][1][1] = '<img src=x onerror=alert(1)>'; evil['Log'][1][2] = '<script>alert(1)</script>';
  const data = buildAll(evil, demoShipTabs);
  PAGES.forEach(([k]) => {
    const html = renderPage(k, { data, show: '', user: 'a@b.c', fetchedAt: 'now' });
    assert.ok(!html.includes('<img src=x'), k); assert.ok(!/<script/i.test(html), k);
    assert.ok(!html.includes('+49') && !html.includes('+33') && !html.includes('x@example.test'), k + ' leaks shipment contact data');
  });
  assert.equal(esc('<&">\''), '&lt;&amp;&quot;&gt;&#39;');
});

test('customers, orders, stock, shipments, pricing, deals, activity', () => {
  const c = customersReport(demoTabs); assert.equal(c.totals.pending, 2); assert.equal(c.totals.approved, 2); assert.equal(c.totals.needsAttention, 1);
  assert.equal(c.approved[1].mail.state, 'warn'); assert.equal(c.approved[1].setup.state, 'bad'); assert.equal(c.approved[0].mail.state, 'ok');
  const o = ordersReport(demoTabs); assert.equal(o.totals.open, 1); assert.equal(o.heldDone, 1); assert.equal(o.log[0].number, '2026-121');
  const s = stockReport({ '4 Stock': [['SKU'], ['A', 'P', 'V', '5', 'no', '', 'v', 'i', 'l', '5', 'no'], ['B', 'P', 'V', '7', 'no', '', 'v', 'i', 'l', '5', 'no'], ['C', 'P', 'V', '0', 'no', '', 'v', 'i', 'l', '0', 'no'], ['D', 'P', 'V', '1', 'no', 'NOT applied: Quantity must be a whole number', 'v', 'i', 'l', '1', 'no']] });
  assert.deepEqual(s.list.map((x) => x.sku + ':' + x.st.state), ['D:bad', 'B:warn', 'C:off', 'A:ok']);
  const sh = shipmentsReport(demoShipTabs); assert.equal(sh.totals.ready, 1); assert.equal(sh.totals.missing, 1); assert.equal(sh.totals.shipped, 1);
  assert.equal(shipmentsReport({}).warehouses.length, 0);
  const p = pricingReport(demoTabs); assert.equal(p.list[0].tiers[0].breaks[0], '23.00'); assert.equal(p.list[0].tiers[0].box, '17.00'); assert.equal(p.list[0].auto, true); assert.equal(p.list[2].auto, false); assert.deepEqual(p.list[3].manualTiers, [false, true, false]); assert.equal(p.rules.exists, true); assert.equal(p.rules.values[1], '1.35'); assert.equal(p.totals.waiting, 1);
  const dl = dealsReport(demoTabs); assert.equal(dl.list[1].kind, 'Free shipping'); assert.equal(dl.list[2].kind, 'Store discount 10 %'); assert.equal(dl.list[0].kind, 'Special price: full box');
  const a = activityReport(demoTabs); assert.equal(a.totals.errors, 1); assert.equal(a.list[0].msg, 'Special deals pushed: 2 lines');
});

test('cookies: signed, tamper and expiry are refused', () => {
  const secret = 'x'.repeat(40);
  const v = makeCookieValue(secret, { e: 'a@b.c', exp: Date.now() + 1000 });
  assert.equal(readCookieValue(secret, v).e, 'a@b.c');
  assert.equal(readCookieValue('y'.repeat(40), v), null);
  assert.equal(readCookieValue(secret, v.replace(/^./, 'Z')), null);
  assert.equal(readCookieValue(secret, makeCookieValue(secret, { e: 'a', exp: Date.now() - 1 })), null);
  assert.deepEqual(parseCookies('a=1; b=two%20x'), { a: '1', b: 'two x' });
});

test('only listed e-mails', () => {
  const l = allowedList(' A@x.com, b@x.com ');
  assert.ok(isAllowed('a@X.com', l)); assert.ok(!isAllowed('c@x.com', l)); assert.ok(!isAllowed('', l)); assert.ok(!isAllowed(null, l));
  assert.match(loginUrl({ clientId: 'id', baseUrl: 'https://d.example' }, 'st'), /state=st.*|redirect_uri=https%3A%2F%2Fd.example%2Fauth%2Fcallback/);
});

test('service account JWT is a valid RS256 token with the read-only scope', () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const jwt = makeJwt({ client_email: 'sa@p.iam.gserviceaccount.com', private_key: pem }, 1000);
  const [h, c, s] = jwt.split('.');
  assert.ok(crypto.verify('RSA-SHA256', Buffer.from(h + '.' + c), publicKey, Buffer.from(s, 'base64url')));
  const claim = JSON.parse(Buffer.from(c, 'base64url').toString());
  assert.equal(claim.scope, 'https://www.googleapis.com/auth/spreadsheets.readonly'); assert.equal(claim.exp, 4300);
});

test('readTabs: only existing tabs are requested, GET only', async () => {
  const calls = [];
  const fake = async (url, opt = {}) => {
    calls.push([url, opt.method || 'GET']);
    if (url.includes('oauth2.googleapis.com/token')) return { ok: true, json: async () => ({ access_token: 't', expires_in: 3000 }) };
    if (url.includes('fields=sheets.properties.title')) return { ok: true, json: async () => ({ sheets: [{ properties: { title: 'Boxes' } }] }) };
    return { ok: true, json: async () => ({ valueRanges: [{ values: [['a']] }] }) };
  };
  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const out = await readTabs({ client_email: 'e', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }, 'SHEET', ['Boxes', 'Nope'], fake);
  assert.deepEqual(out, { Boxes: [['a']] });
  const sheetCalls = calls.filter((c) => c[0].includes('sheets.googleapis.com'));
  assert.ok(sheetCalls.every((c) => c[1] === 'GET'));
  assert.ok(!sheetCalls.some((c) => c[0].includes('Nope')));
});

test('search: words, SKU signs, accents, all words must match', () => {
  const m = matcher('fd 100');
  assert.ok(m({ sku: 'FD100', product: 'Strawberry' })); assert.ok(matcher('FD_100')({ sku: 'FD100' })); assert.ok(matcher('fd100')({ sku: 'FD_100' }));
  assert.ok(matcher('strawberry slices')({ product: 'Strawberry slices', sku: 'x' })); assert.ok(!matcher('strawberry mango')({ product: 'Strawberry slices' }));
  assert.ok(matcher('muller')({ company: 'Müller GmbH' })); assert.ok(matcher('MÜLLER')({ company: 'muller' }));
  assert.equal(matcher('   '), null); assert.equal(cleanQuery('a\u0000b'), 'a b'); assert.equal(cleanQuery('x'.repeat(300)).length, 100);
  assert.ok(!matcher('ok')({ name: 'abc', st: { state: 'ok', text: '' } }), 'internal state words are not searched');
  ['customers', 'orders', 'held', 'stock', 'pricing', 'deals'].forEach((p) => assert.ok(isSearchable(p), p));
  ['overview', 'shipments', 'newproduct', 'activity'].forEach((p) => assert.ok(!isSearchable(p), p));
});

test('search on every searchable page filters rows and keeps the tiles', () => {
  const data = buildAll(demoTabs, demoShipTabs);
  const run = (page, q) => renderPage(page, { data, q, show: '', user: 'a@b.c', fetchedAt: 'now' });
  let h = run('stock', 'mango'); assert.ok(h.includes('Mango pieces') && !h.includes('Strawberry slices') && /Showing <b>2<\/b> of 8/.test(h));
  h = run('stock', 'fd200-box'); assert.ok(h.includes('Mango pieces') && /Showing <b>1<\/b>/.test(h));
  h = run('pricing', 'FD_500'); assert.ok(h.includes('>FD500<') && !h.includes('>FD200<') && /Showing <b>1<\/b> of 4/.test(h));
  h = run('deals', 'free shipping'); assert.ok(h.includes('a2@example.test') && !h.includes('n1@example.test'));
  h = run('customers', 'bakery'); assert.ok(h.includes('Exemple Bakery') && !h.includes('Campione') && !h.includes('Muster Snacks'));
  h = run('customers', 'DE123456789'); assert.ok(h.includes('Example Foods'));
  h = run('orders', '1034'); assert.ok(h.includes('#1034') && !h.includes('#1031'));
  h = run('held', '1028'); assert.ok(h.includes('#1028') && !h.includes('#1019'));
  h = run('stock', 'zzzz'); assert.ok(/Nothing found/.test(h) && h.includes('Clear search'));
  h = run('stock', '<script>alert(1)</script>'); assert.ok(!/<script/i.test(h) && h.includes('&lt;script&gt;'));
  h = run('stock', ''); assert.ok(!h.includes('Showing'));
  assert.ok(run('stock', '').includes('type="search"')); assert.ok(!run('overview', '').includes('type="search"'));
  assert.ok(run('customers', 'bakery').includes('class="nav on"') && run('customers', 'zzzz').includes('<b>2</b>'), 'menu counters are not changed by a search');
  assert.deepEqual(applySearch('overview', data, 'x').shown, null);
});

test('write the example pages', () => {
  const data = buildAll(demoTabs, demoShipTabs);
  mkdirSync(new URL('./example-pages/', import.meta.url), { recursive: true });
  PAGES.forEach(([k]) => writeFileSync(new URL('./example-pages/' + k + '.html', import.meta.url), renderPage(k, { data, show: '', user: '', fetchedAt: 'example', inlineCss: true, demo: true })));
  assert.ok(CSS.length > 100);
});
