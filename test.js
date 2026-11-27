import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { buildReport, statusState } from './completeness.js';
import { demoTabs } from './demo-data.js';
import { dashboardPage, esc, CSS } from './page.js';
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

test('page escapes sheet text and has no script', () => {
  const evil = structuredClone(demoTabs); evil['4 Stock'][1][1] = '<img src=x onerror=alert(1)>';
  const html = dashboardPage({ report: buildReport(evil), show: '', user: 'a@b.c', fetchedAt: 'now' });
  assert.ok(!html.includes('<img src=x')); assert.ok(!/<script/i.test(html)); assert.equal(esc('<&">\''), '&lt;&amp;&quot;&gt;&#39;');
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

test('write the example page', () => {
  const html = dashboardPage({ report: buildReport(demoTabs), show: '', user: '', fetchedAt: 'example', inlineCss: true, demo: true });
  writeFileSync(new URL('./example-page.html', import.meta.url), html);
  assert.ok(html.length > 3000 && CSS.length > 100);
});
