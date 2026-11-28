// Tests of the editing: the checks, the form keys, and the whole round trip against a FAKE sheet web app. Nothing real is touched.
process.env.GOOGLE_CLIENT_ID = 'id'; process.env.GOOGLE_CLIENT_SECRET = 'secret'; process.env.BASE_URL = 'https://dash.example.test'; process.env.SHEET_ID = 'sheet';
process.env.ALLOWED_EMAILS = 'boss@example.test,viewer@example.test'; process.env.WRITE_EMAILS = 'boss@example.test'; process.env.SESSION_SECRET = 'x'.repeat(40);
process.env.GOOGLE_SERVICE_ACCOUNT_JSON = JSON.stringify({ client_email: 'a@b.c', private_key: 'k' });
process.env.SHEET_WEBAPP_URL = 'https://script.google.com/macros/s/AKfycbxTEST/exec'; process.env.SHEET_DASHBOARD_TOKEN = 't'.repeat(40);
import test from 'node:test';
import assert from 'node:assert/strict';
const { server, testHooks } = await import('./server.js');
const { makeCookieValue } = await import('./auth.js');
const { csrfFor, csrfOk, sameOrigin, checkStock, checkDeal, checkPrices, checkDealKey, parseForm } = await import('./actions.js');
const { callSheet, webappUrlOk } = await import('./webapp.js');
const { demoTabs } = await import('./demo-data.js');

const BASE = 'https://dash.example.test';
const sess = (email, c = 'seed123') => ({ e: email, c, exp: Date.now() + 3600000 });
const cookieFor = (email, c) => 'sid=' + encodeURIComponent(makeCookieValue(process.env.SESSION_SECRET, sess(email, c)));
let calls = [], reply = { ok: true, message: 'Done in the sheet.' };
testHooks.setSheetReader = async () => demoTabs;
testHooks.setFetch = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return { status: 200, text: async () => JSON.stringify(reply) }; };
await new Promise((r) => server.listen(0, r));
const port = server.address().port;
const get = (path, email = 'boss@example.test', extra = {}) => fetch('http://127.0.0.1:' + port + path, { redirect: 'manual', headers: { cookie: email ? cookieFor(email) : '', ...extra } });
const tokenOf = (email = 'boss@example.test') => csrfFor(process.env.SESSION_SECRET, sess(email));
const post = (path, fields, { email = 'boss@example.test', origin = BASE, csrf = true } = {}) => fetch('http://127.0.0.1:' + port + path, { method: 'POST', redirect: 'manual',
  headers: { cookie: cookieFor(email), 'content-type': 'application/x-www-form-urlencoded', ...(origin ? { origin } : {}) }, body: new URLSearchParams({ ...(csrf ? { csrf: tokenOf(email) } : {}), ...fields }).toString() });
const flashOf = async (res) => { const sc = res.headers.get('set-cookie') || ''; const m = /fl=([^;]+)/.exec(sc); if (!m) return null; const r = await get('/', 'boss@example.test', { cookie: cookieFor('boss@example.test') + '; fl=' + m[1] }); return await r.text(); };
test.after(() => server.close());

test('checks: stock', () => {
  assert.equal(checkStock({ sku: 'A', qty: '12' }).ok, true);
  for (const q of ['', '-1', '1.5', 'abc', '12345678']) assert.equal(checkStock({ sku: 'A', qty: q }).ok, false, q);
  assert.equal(checkStock({ sku: '', qty: '1' }).ok, false);
});
test('checks: special offers', () => {
  const ok = (f) => checkDeal({ email: 'A@x.io', ...f });
  assert.equal(ok({ sku: 'S', perKg: '15,5' }).ok, true);
  assert.equal(ok({ shipping: 'yes' }).deal.store, 'FREE SHIPPING');
  assert.equal(ok({ store: '10' }).ok, true);
  assert.equal(ok({ store: '95' }).ok, false);
  assert.equal(ok({ store: '10.123' }).ok, false);
  assert.equal(ok({ store: '10', sku: 'S' }).ok, false);               // a store line has no product
  assert.equal(ok({ shipping: 'yes', store: '5' }).ok, false);
  assert.equal(ok({ sku: 'S' }).ok, false);                            // no price
  assert.equal(ok({ perKg: '5' }).ok, false);                          // no product
  assert.equal(ok({ sku: 'S', perKg: '0' }).ok, false);
  assert.equal(ok({ sku: 'S', perKg: '1.234' }).ok, false);
  assert.equal(ok({ sku: 'S', perKg: '5', from: '2026-12-31', until: '2026-12-01' }).ok, false);
  assert.equal(ok({ sku: 'S', perKg: '5', from: '31/12/2026' }).ok, false);
  assert.equal(checkDeal({ sku: 'S', perKg: '5' }).ok, false);         // no customer
});
test('checks: prices', () => {
  const base = { sku: 'S' }; for (let i = 0; i < 18; i++) { base['v' + i] = ''; base['e' + i] = ''; }
  const f = (o) => ({ ...base, ...o });
  assert.equal(checkPrices(f({ v0: '20', v1: '19', v4: '17' })).ok, true);
  assert.equal(checkPrices(f({ v0: '20', v1: '21' })).ok, false);      // higher than the break before
  assert.equal(checkPrices(f({ v1: '19' })).ok, false);                // no 1 kg price
  assert.equal(checkPrices(f({ v0: 'abc' })).ok, false);
  assert.equal(checkPrices(f({ v5: '17.123' })).ok, false);
  const r = checkPrices(f({ v0: '20', e0: '20.00', v1: '18', e1: '19' }));
  assert.equal(r.changes.length, 1); assert.equal(r.changes[0].label, 'from 4 kg');
});
test('form key and origin', () => {
  const s = sess('a@b.c'), t = csrfFor('k'.repeat(32), s);
  assert.equal(csrfOk('k'.repeat(32), s, t), true);
  assert.equal(csrfOk('k'.repeat(32), s, t + 'x'), false);
  assert.equal(csrfOk('k'.repeat(32), sess('a@b.c', 'other'), t), false);
  assert.equal(csrfOk('k'.repeat(32), { e: 'x' }, t), false);
  assert.equal(sameOrigin({ origin: BASE }, BASE), true);
  assert.equal(sameOrigin({ origin: 'https://evil.test' }, BASE), false);
  assert.equal(sameOrigin({ origin: 'null' }, BASE), false);
  assert.equal(sameOrigin({}, BASE), false);
  assert.equal(sameOrigin({ referer: BASE + '/stock' }, BASE), true);
  assert.equal(sameOrigin({ referer: BASE + '.evil.test/x' }, BASE), false);
  assert.deepEqual(parseForm('a=1&a=2&b=%0Ax'), { a: '1', b: 'x' });
});
test('the sheet address must be a Google Apps Script web app', async () => {
  assert.equal(webappUrlOk('https://script.google.com/macros/s/AKfycb-x_1/exec'), true);
  for (const u of ['http://script.google.com/macros/s/A/exec', 'https://evil.test/macros/s/A/exec', 'https://script.google.com.evil.test/macros/s/A/exec', 'https://script.google.com/macros/s/A/exec?x=1', '']) assert.equal(webappUrlOk(u), false, u);
  await assert.rejects(() => callSheet({ webappUrl: 'https://evil.test/x', dashToken: 't' }, 'dash.stock.set', {}, 'a', async () => ({})), /not a Google Apps Script/);
  await assert.rejects(() => callSheet({ webappUrl: process.env.SHEET_WEBAPP_URL, dashToken: 't' }, 'k', {}, 'a', async () => ({ status: 200, text: async () => '{"ok":false,"error":"forbidden"}' })), /refused the dashboard token/);
  await assert.rejects(() => callSheet({ webappUrl: process.env.SHEET_WEBAPP_URL, dashToken: 't' }, 'k', {}, 'a', async () => ({ status: 200, text: async () => '<html>' })), /did not answer correctly/);
});

test('edit controls only for people on the write list', async () => {
  const boss = await (await get('/stock')).text(), viewer = await (await get('/stock', 'viewer@example.test')).text();
  assert.match(boss, /action="\/stock\/save"/); assert.match(boss, /name="csrf"/);
  assert.doesNotMatch(viewer, /\/stock\/save/); assert.match(viewer, /read only/);
  assert.equal((await get('/pricing/edit?sku=FD100')).status, 200);
  assert.equal((await get('/pricing/edit?sku=FD100', 'viewer@example.test')).status, 404);
  assert.equal((await get('/stock/save')).status, 404);                 // never by a link
  assert.equal((await get('/health', null)).status, 200);
  assert.equal((await (await get('/health', null)).json()).editing, true);
});
test('refused requests never reach the sheet', async () => {
  calls = [];
  const f = { sku: 'FD100', qty: '90', expected: '84', confirm: '1' };
  assert.equal((await post('/stock/save', f, { csrf: false })).status, 403);
  assert.equal((await post('/stock/save', f, { origin: 'https://evil.test' })).status, 403);
  assert.equal((await post('/stock/save', f, { origin: null })).status, 403);
  assert.equal((await post('/stock/save', f, { email: 'viewer@example.test' })).status, 403);
  assert.equal((await fetch('http://127.0.0.1:' + port + '/stock/save', { method: 'POST', body: 'x' })).status, 403);   // not signed in
  assert.equal((await fetch('http://127.0.0.1:' + port + '/stock', { method: 'DELETE' })).status, 405);
  assert.equal(calls.length, 0);
});
test('stock: summary first, then the sheet, then a message', async () => {
  calls = []; reply = { ok: true, message: 'Stock of FD100 changed from 84 to 90 and applied in Shopify.' };
  const s1 = await post('/stock/save', { sku: 'FD100', qty: '90', expected: '84' });
  assert.equal(s1.status, 200); const html = await s1.text();
  assert.match(html, /from 84 to 90/); assert.match(html, /name="confirm" value="1"/); assert.equal(calls.length, 0);   // nothing sent yet
  const s2 = await post('/stock/save', { sku: 'FD100', qty: '90', expected: '84', confirm: '1' });
  assert.equal(s2.status, 303); assert.equal(s2.headers.get('location'), '/stock');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, process.env.SHEET_WEBAPP_URL);
  assert.deepEqual(calls[0].body, { sku: 'FD100', qty: '90', expected: '84', kind: 'dash.stock.set', token: 't'.repeat(40), by: 'boss@example.test' });
  assert.match(await flashOf(s2), /changed from 84 to 90/);
  // same value, wrong value, unknown SKU: refused before the sheet
  calls = [];
  for (const f of [{ sku: 'FD100', qty: '84', expected: '84' }, { sku: 'FD100', qty: '-3', expected: '84' }, { sku: 'NOPE', qty: '3', expected: '1' }]) {
    const r = await post('/stock/save', f); assert.equal(r.status, 303); assert.match(r.headers.get('set-cookie'), /fl=/);
  }
  assert.equal(calls.length, 0);
});
test('a refusal from the sheet is shown, not hidden', async () => {
  calls = []; reply = { ok: false, error: 'The quantity in the sheet is 80 now, not 84. Reload the page and try again.' };
  const r = await post('/stock/save', { sku: 'FD100', qty: '90', expected: '84', confirm: '1' });
  assert.equal(r.status, 303); const page = await flashOf(r); assert.match(page, /is 80 now/); assert.match(page, /class="note"/);
});
test('special offers: add free shipping, add a price, refuse a customer who is not approved, remove', async () => {
  calls = []; reply = { ok: true, message: 'OK: active' };
  const ship = { email: 'a1@example.test', shipping: 'yes', from: '2026-12-01', until: '2026-12-31' };
  const c1 = await post('/deals/add', ship); const h = await c1.text(); assert.match(h, /FREE SHIPPING/); assert.match(h, /Campione Dolci/); assert.equal(calls.length, 0);
  // the confirm form carries the same fields back
  const fields = Object.fromEntries([...h.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g)].map((m) => [m[1], m[2]]).filter(([k]) => k !== 'csrf'));
  const c2 = await post('/deals/add', fields); assert.equal(c2.status, 303); assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].body, { email: 'a1@example.test', sku: '', perKg: '', packKg: '', store: 'FREE SHIPPING', from: '2026-12-01', until: '2026-12-31', kind: 'dash.deal.add', token: 't'.repeat(40), by: 'boss@example.test' });
  const c3 = await post('/deals/add', { email: 'a1@example.test', sku: 'FD100', perKg: '16,5', packKg: '19', confirm: '1' }); assert.equal(c3.status, 303); assert.equal(calls[1].body.perKg, '16,5');
  const n = await post('/deals/add', { email: 'n1@example.test', store: '10', confirm: '1' }); assert.match(n.headers.get('set-cookie'), /fl=/); assert.equal(calls.length, 2);   // pending customer: refused here
  const bad = await post('/deals/add', { email: 'a1@example.test', sku: 'NOSUCH', perKg: '5', confirm: '1' }); assert.equal(bad.status, 303); assert.equal(calls.length, 2);
  const rm = await post('/deals/remove', { email: 'a1@example.test', sku: 'FD100', perKg: '15.5', packKg: '', store: '' }); assert.equal(rm.status, 200); assert.match(await rm.text(), /stops working in Shopify/);
  const rm2 = await post('/deals/remove', { email: 'a1@example.test', sku: 'FD100', perKg: '15.5', packKg: '', store: '', confirm: '1' }); assert.equal(rm2.status, 303); assert.equal(calls[2].body.kind, 'dash.deal.remove');
  const rmx = await post('/deals/remove', { email: 'a1@example.test', sku: 'FD100', perKg: '99', packKg: '', store: '', confirm: '1' }); assert.equal(rmx.status, 303); assert.equal(calls.length, 3);   // a line that is not there
});
test('pricing: the edit page, the list of changes, the call', async () => {
  calls = []; reply = { ok: true, message: 'The prices of FD100 were pushed to Shopify. OK' };
  const page = await (await get('/pricing/edit?sku=FD100')).text();
  assert.match(page, /name="v0"/); assert.match(page, /name="e17"/); assert.match(page, /action="\/pricing\/save"/);
  const fields = {}; for (const m of page.matchAll(/<input[^>]*name="([ve]\d+)"[^>]*value="([^"]*)"/g)) fields[m[1]] = m[2];
  assert.equal(Object.keys(fields).length, 36);
  fields.sku = 'FD100';
  const same = await post('/pricing/save', fields); assert.equal(same.status, 303); assert.match(same.headers.get('location'), /pricing\/edit/);   // nothing changed
  fields.v1 = '19.50';
  const c1 = await post('/pricing/save', fields); assert.equal(c1.status, 200); const ch = await c1.text(); assert.match(ch, /TIER 1, from 4 kg/); assert.equal(calls.length, 0);
  const c2 = await post('/pricing/save', { ...fields, confirm: '1' }); assert.equal(c2.status, 303); assert.equal(c2.headers.get('location'), '/pricing');
  assert.equal(calls.length, 1); assert.equal(calls[0].body.kind, 'dash.price.set'); assert.equal(calls[0].body.values[1], '19.50'); assert.equal(calls[0].body.expected.length, 18);
  const wrong = await post('/pricing/save', { ...fields, v2: '25', confirm: '1' }); assert.equal(wrong.status, 303); assert.equal(calls.length, 1);   // higher than the break before
});
test('the page after a change reads the sheet again', async () => {
  let reads = 0; testHooks.setSheetReader = async () => { reads += 1; return demoTabs; };
  await get('/stock?refresh=1'); const before = reads;
  reply = { ok: true, message: 'ok' }; await post('/stock/save', { sku: 'FD100', qty: '91', expected: '84', confirm: '1' });
  await get('/stock'); assert.equal(reads, before + 1);
});
test('pricing page: one row per product, a pop-up per tier, same save route', async () => {
  calls = []; reply = { ok: true, message: 'pushed' };
  testHooks.setSheetReader = async () => demoTabs;
  const page = await (await get('/pricing?refresh=1')).text();
  assert.match(page, /class="tierbtn" href="#m0-0"/); assert.match(page, /id="m0-2"/); assert.doesNotMatch(page, /from 15 kg<\/th>/);
  const viewer = await (await get('/pricing', 'viewer@example.test')).text();
  assert.doesNotMatch(viewer, /class="modal"/); assert.doesNotMatch(viewer, /href="#m0-0"/);
  // the form of the first product (all 3 pop-ups sit in one form): change one Tier 2 price, the other tiers stay as they are
  const form = /<form method="post" action="\/pricing\/save">([\s\S]*?)<\/form>/.exec(page)[1];
  const f = {}; for (const m of form.matchAll(/<input[^>]*name="([ve]\d+|sku)"[^>]*value="([^"]*)"/g)) f[m[1]] = m[2];
  for (const m of form.matchAll(/<input[^>]*value="([^"]*)"[^>]*name="([ve]\d+|sku)"/g)) f[m[2]] = m[1];
  assert.equal(Object.keys(f).filter((k) => /^v/.test(k)).length, 18); assert.equal(Object.keys(f).filter((k) => /^e/.test(k)).length, 18);
  const sku = f.sku; f.v7 = '20.40';
  const c = await post('/pricing/save', f); assert.equal(c.status, 200); const h = await c.text(); assert.match(h, /TIER 2, from 4 kg/); assert.doesNotMatch(h, /TIER 1/);
  await post('/pricing/save', { ...f, confirm: '1' }); assert.equal(calls.length, 1); assert.equal(calls[0].body.sku, sku); assert.equal(calls[0].body.values[7], '20.40');
});
test('Workspace web app addresses are accepted, and a read-only person is told why', async () => {
  assert.equal(webappUrlOk('https://script.google.com/a/macros/foodfortaste.sk/s/AKfycbx-1_2/exec'), true);
  assert.equal(webappUrlOk('https://script.google.com/a/macros/evil.test/x/s/AKfycbx/exec'), false);
  assert.equal(webappUrlOk('https://script.google.com/a/macros/foodfortaste.sk/s/AKfycbx/dev'), false);
  const viewer = await (await get('/stock', 'viewer@example.test')).text();
  assert.match(viewer, /class="why">Editing is off: your e-mail address is not in WRITE_EMAILS/);
  const h = await (await get('/health', null)).json(); assert.deepEqual(h.editingSettings, { SHEET_WEBAPP_URL: true, SHEET_DASHBOARD_TOKEN: true, WRITE_EMAILS: 1 });
  assert.doesNotMatch(await (await get('/stock')).text(), /class="why"/);
});
test('special offer: the customer and the product are found by typing', async () => {
  const { resolveCustomer, resolveProduct } = await import('./actions.js');
  const ap = [{ email: 'a1@example.test', company: 'Campione Dolci S.r.l.' }, { email: 'a2@example.test', company: 'Exemple Bakery SARL' }, { email: 'x@other.test', company: 'Campione Dolci Praha' }];
  assert.equal(resolveCustomer('A2@EXAMPLE.TEST', ap).email, 'a2@example.test');
  assert.equal(resolveCustomer('bakery', ap).email, 'a2@example.test');
  assert.equal(resolveCustomer('exémple', ap).email, 'a2@example.test');              // accents do not matter
  assert.equal(resolveCustomer('campione praha', ap).email, 'x@other.test');
  const many = resolveCustomer('campione', ap); assert.equal(many.ok, false); assert.match(many.error, /2 customers match/);
  assert.match(resolveCustomer('zzz', ap).error, /No approved customer/); assert.equal(resolveCustomer('', ap).ok, false);
  const pl = [{ sku: 'FD100', product: 'Strawberry slices' }, { sku: 'FD1000', product: 'Mango' }];
  assert.equal(resolveProduct('fd100', pl).sku, 'FD100');                                // an exact SKU wins over FD1000
  assert.equal(resolveProduct('mango', pl).sku, 'FD1000'); assert.equal(resolveProduct('fd', pl).ok, false);
  // through the page: a typed company name, then the confirm page names the customer
  calls = []; testHooks.setSheetReader = async () => demoTabs; await get('/deals?refresh=1');
  const page = await (await get('/deals')).text(); assert.match(page, /<datalist id="custlist">/); assert.match(page, /name="email" list="custlist"/); assert.match(page, /label="Campione Dolci S.r.l."/);
  const r = await post('/deals/add', { email: 'campione', shipping: 'yes' }); assert.equal(r.status, 200); const h = await r.text(); assert.match(h, /Campione Dolci/); assert.match(h, /name="email" value="a1@example.test"/);
  const amb = await post('/deals/add', { email: 'example.test', shipping: 'yes' }); assert.equal(amb.status, 303); assert.match(await flashOf(amb), /2 customers match/);
  assert.equal(calls.length, 0);
});
