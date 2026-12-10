// Tests of the editing: the checks, the form keys, and the whole round trip against a FAKE sheet web app. Nothing real is touched.
process.env.GOOGLE_CLIENT_ID = 'id'; process.env.GOOGLE_CLIENT_SECRET = 'secret'; process.env.BASE_URL = 'https://dash.example.test'; process.env.SHEET_ID = 'sheet';
process.env.ALLOWED_EMAILS = 'boss@example.test,viewer@example.test'; process.env.WRITE_EMAILS = 'boss@example.test'; process.env.SESSION_SECRET = 'x'.repeat(40);
process.env.GOOGLE_SERVICE_ACCOUNT_JSON = JSON.stringify({ client_email: 'a@b.c', private_key: 'k' });
process.env.SHEET_WEBAPP_URL = 'https://script.google.com/macros/s/AKfycbxTEST/exec'; process.env.SHEET_DASHBOARD_TOKEN = 't'.repeat(40);
import test from 'node:test';
import assert from 'node:assert/strict';
const { server, testHooks } = await import('./server.js');
const { makeCookieValue } = await import('./auth.js');
const { csrfFor, csrfOk, sameOrigin, checkStock, checkDeal, checkPrices, checkDealKey, parseForm, checkRules, checkPriceEdit, calcPrices } = await import('./actions.js');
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
  assert.match(await (await get('/pricing')).text(), /action="\/pricing\/save"/);
  assert.doesNotMatch(await (await get('/pricing', 'viewer@example.test')).text(), /pricing\/save|rules\/save|pricing\/push/);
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
test('SKU list: page, security, summary first, then the sheet', async () => {
  const boss = await (await get('/skus')).text(), viewer = await (await get('/skus', 'viewer@example.test')).text();
  assert.match(boss, /action="\/skus\/save"/); assert.match(boss, /PA-BLUE-6/); assert.match(boss, /Partner SKU missing/); assert.match(boss, /9\.5 kg/);
  assert.doesNotMatch(viewer, /\/skus\/save/); assert.match(viewer, /read only/);
  // only full boxes have a form
  assert.equal((boss.match(/action="\/skus\/save"/g) || []).length, 3);
  assert.equal((await get('/skus/save')).status, 404);
  const f = { sku: 'FD100-BOX', warehouse: 'Partner A', partnerSku: 'PA-STRAW-7', expectedWarehouse: '', expectedPartner: '' };
  calls = [];
  assert.equal((await post('/skus/save', f, { csrf: false })).status, 403);
  assert.equal((await post('/skus/save', f, { origin: 'https://evil.test' })).status, 403);
  assert.equal((await post('/skus/save', f, { email: 'viewer@example.test' })).status, 403);
  assert.equal(calls.length, 0);
  // refused before the sheet: a repacked SKU, an unknown warehouse, a missing or bad partner SKU, no change, an unknown SKU
  for (const bad of [{ ...f, sku: 'FD100' }, { ...f, warehouse: 'Evil Ltd' }, { ...f, partnerSku: '' }, { ...f, partnerSku: '<b>x</b>' }, { ...f, warehouse: 'Own warehouse' }, { ...f, sku: 'NOPE-BOX' }]) {
    const r = await post('/skus/save', bad); assert.equal(r.status, 303); assert.match(r.headers.get('set-cookie'), /fl=/);
  }
  assert.equal(calls.length, 0);
  // the summary, then the call to the sheet
  reply = { ok: true, message: 'FD100-BOX now ships from Partner A, partner SKU "PA-STRAW-7". Mapping status: OK.' };
  const s1 = await post('/skus/save', f); assert.equal(s1.status, 200); const html = await s1.text();
  assert.match(html, /from Partner A\?/); assert.match(html, /name="confirm" value="1"/); assert.equal(calls.length, 0);
  const s2 = await post('/skus/save', { ...f, confirm: '1' });
  assert.equal(s2.status, 303); assert.equal(s2.headers.get('location'), '/skus'); assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].body, { sku: 'FD100-BOX', warehouse: 'Partner A', partnerSku: 'PA-STRAW-7', expectedWarehouse: '', expectedPartner: '', kind: 'dash.warehouse.set', token: 't'.repeat(40), by: 'boss@example.test' });
  assert.match(await flashOf(s2), /Mapping status: OK/);
  // back to the own warehouse sends an empty warehouse
  calls = [];
  const s3 = await post('/skus/save', { sku: 'FD500-BOX', warehouse: 'Own warehouse', partnerSku: 'PA-BLUE-6', expectedWarehouse: 'Partner A', expectedPartner: 'PA-BLUE-6', confirm: '1' });
  assert.equal(s3.status, 303); assert.equal(calls.length, 1); assert.equal(calls[0].body.warehouse, ''); assert.equal(calls[0].body.partnerSku, '');
});
test('blocked products: own page, SOLD OUT or HIDDEN, one product or a group', async () => {
  calls = []; reply = { ok: true, message: 'OK: SOLD OUT for this customer' };
  const page = await (await get('/blocked')).text();
  assert.match(page, /action="\/blocked\/add"/); assert.match(page, /value="GROUP: Premium fruit"/); assert.match(page, /name="block"/); assert.match(page, /<b>SOLD OUT<\/b>/); assert.match(page, /Premium fruit/);
  assert.match(page, /<div class="navh">Customer rules<\/div>/);
  const viewer = await (await get('/blocked', 'viewer@example.test')).text(); assert.doesNotMatch(viewer, /\/blocked\/add|\/blocked\/remove/);
  // the special offers page no longer lists or offers the blocked lines
  const deals = await (await get('/deals')).text(); assert.doesNotMatch(deals, /name="soldout"|name="hidden"|<b>SOLD OUT<\/b>/);
  // one product, SOLD OUT
  const f = { email: 'a1@example.test', sku: 'FD200', block: 'soldout' };
  const c1 = await post('/blocked/add', f); const h = await c1.text(); assert.equal(c1.status, 200); assert.match(h, /can no longer buy FD200/); assert.equal(calls.length, 0);
  const fields = Object.fromEntries([...h.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g)].map((m) => [m[1], m[2]]).filter(([k]) => k !== 'csrf'));
  assert.equal(fields.block, 'soldout'); assert.equal(fields.soldout, undefined);
  const c2 = await post('/blocked/add', fields); assert.equal(c2.status, 303); assert.equal(c2.headers.get('location'), '/blocked'); assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].body, { email: 'a1@example.test', sku: 'FD200', perKg: '', packKg: '', store: 'SOLD OUT', from: '', until: '', kind: 'dash.deal.add', token: 't'.repeat(40), by: 'boss@example.test' });
  // a group, HIDDEN
  calls = [];
  const g = { email: 'a1@example.test', sku: 'GROUP: Premium fruit', block: 'hidden' };
  const g1 = await post('/blocked/add', g); const gh = await g1.text(); assert.equal(g1.status, 200); assert.match(gh, /the group Premium fruit \(3 products\)/); assert.match(gh, /not shown to this customer at all/);
  const gf = Object.fromEntries([...gh.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g)].map((m) => [m[1], m[2]]).filter(([k]) => k !== 'csrf'));
  assert.equal(gf.block, 'hidden');
  const g2 = await post('/blocked/add', gf); assert.equal(g2.status, 303); assert.equal(calls.length, 1); assert.equal(calls[0].body.store, 'HIDDEN'); assert.equal(calls[0].body.sku, 'GROUP: Premium fruit');
  // refused before the sheet
  calls = [];
  for (const bad of [{ ...f, sku: '' }, { ...f, sku: 'NOSUCH' }, { ...g, sku: 'GROUP: Nope' }, { ...g, sku: 'GROUP: Empty group' }, { ...f, email: 'nobody@example.test' }]) { const r = await post('/blocked/add', { ...bad, confirm: '1' }); assert.equal(r.status, 303); assert.match(r.headers.get('set-cookie'), /fl=/); }
  assert.equal(calls.length, 0);
  // security
  assert.equal((await post('/blocked/add', f, { csrf: false })).status, 403); assert.equal((await post('/blocked/add', f, { origin: 'https://evil.test' })).status, 403); assert.equal((await post('/blocked/add', f, { email: 'viewer@example.test' })).status, 403);
  assert.equal(calls.length, 0);
  // remove
  const rm = await post('/blocked/remove', { email: 'a2@example.test', sku: 'FD200', store: 'SOLD OUT' }); assert.equal(rm.status, 200); assert.match(await rm.text(), /can buy this product again/);
  const rm2 = await post('/blocked/remove', { email: 'a2@example.test', sku: 'FD200', store: 'SOLD OUT', confirm: '1' }); assert.equal(rm2.status, 303); assert.equal(rm2.headers.get('location'), '/blocked'); assert.equal(calls[0].body.kind, 'dash.deal.remove');
  const rmx = await post('/blocked/remove', { email: 'a2@example.test', sku: 'FD999', store: 'SOLD OUT', confirm: '1' }); assert.equal(rmx.status, 303); assert.equal(calls.length, 1);
});
test('menu is grouped, and the Mapping page shows what is missing', async () => {
  const p = await (await get('/')).text();
  for (const h of ['Daily', 'Products', 'Customer rules', 'System']) assert.match(p, new RegExp('<div class="navh">' + h + '</div>'));
  assert.ok(p.indexOf('Customer rules') > p.indexOf('Products') && p.indexOf('Products') > p.indexOf('Daily'));
  const m = await (await get('/mapping')).text(); assert.match(m, /Mapping \(QuickBooks\)/); assert.match(m, /FD300/); assert.match(m, /fill in the QuickBooks item name/); assert.doesNotMatch(m, /<form class="inl"/);
  assert.equal((await get('/mapping?q=FD300')).status, 200);
});
test('special offers: ALL approved customers and customer groups', async () => {
  calls = []; reply = { ok: true, message: 'OK: active' };
  const pg = await (await get('/deals')).text(); assert.match(pg, /value="ALL"/); assert.match(pg, /value="GROUP: Restaurants"/); assert.match(pg, /Customer groups/);
  const a = await post('/deals/add', { email: 'ALL', store: '8', until: '2026-12-31' }); const ah = await a.text(); assert.match(ah, /ALL approved customers get 8 % off/); assert.equal(calls.length, 0);
  const a2 = await post('/deals/add', { email: 'ALL', store: '8', until: '2026-12-31', confirm: '1' }); assert.equal(a2.status, 303); assert.equal(calls.length, 1); assert.equal(calls[0].body.email, 'all'); assert.equal(calls[0].body.store, '8');
  for (const bad of [{ shipping: 'yes' }, { sku: 'FD100', perKg: '5' }, { sku: 'FD100', soldout: 'yes' }]) { const r = await post('/deals/add', { email: 'ALL', ...bad, confirm: '1' }); assert.equal(r.status === 303 || r.status === 200, true); }
  assert.equal(calls.length, 1);                                       // ALL is a store discount only
  const g = await post('/deals/add', { email: 'GROUP: Restaurants', shipping: 'yes' }); assert.match(await g.text(), /customers of the group &quot;Restaurants&quot; get FREE SHIPPING|customers of the group "Restaurants" get FREE SHIPPING/);
  const g2 = await post('/deals/add', { email: 'GROUP: Restaurants', shipping: 'yes', confirm: '1' }); assert.equal(g2.status, 303); assert.equal(calls.length, 2); assert.match(calls[1].body.email, /^group: restaurants$/i);
  const gx = await post('/deals/add', { email: 'GROUP: Nope', shipping: 'yes', confirm: '1' }); assert.equal(gx.status, 303); assert.equal(calls.length, 2);
  const ge = await post('/deals/add', { email: 'GROUP: Empty group', shipping: 'yes', confirm: '1' }); assert.equal(ge.status, 303); assert.equal(calls.length, 2);
  const b = await post('/blocked/add', { email: 'GROUP: Restaurants', sku: 'FD100', block: 'soldout', confirm: '1' }); assert.equal(b.status, 303); assert.equal(calls.length, 3);
  const ba = await post('/blocked/add', { email: 'ALL', sku: 'FD100', block: 'soldout', confirm: '1' }); assert.equal(ba.status === 303 || ba.status === 200, true); assert.equal(calls.length, 3);
  const rm = await post('/deals/remove', { email: 'ALL', sku: '', perKg: '', packKg: '', store: '5' }); assert.equal(rm.status, 200); assert.match(await rm.text(), /Remove this offer: ALL/);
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
test('the page after a change reads the sheet again', async () => {
  let reads = 0; testHooks.setSheetReader = async () => { reads += 1; return demoTabs; };
  await get('/stock?refresh=1'); const before = reads;
  reply = { ok: true, message: 'ok' }; await post('/stock/save', { sku: 'FD100', qty: '91', expected: '84', confirm: '1' });
  await get('/stock'); assert.equal(reads, before + 1);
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

// ---------- the 2-price system: rules, the Edit pop-up, push ----------
const form18 = (html, i) => { const m = new RegExp('<div class="modal" id="m' + i + '"[\\s\\S]*?</form>').exec(html)[0]; const f = {};
  for (const x of m.matchAll(/<input([^>]*)>/g)) { const a = x[1]; const n = /name="([^"]+)"/.exec(a), v = /value="([^"]*)"/.exec(a); if (n && /type="checkbox"/.test(a)) { if (/ checked/.test(a)) f[n[1]] = v[1]; } else if (n) f[n[1]] = v ? v[1] : ''; } return f; };
test('calcPrices does the same arithmetic as the sheet formulas', () => {
  const rules = ['6.00', '1.35', '5.80', '4.70', '3.20', '2.40', ''];
  assert.deepEqual(calcPrices('65.80', '35.80', rules), ['71.80', '', '', '', '', '65.80', '54.20', '53.10', '51.60', '50.80', '', '48.40', '41.60', '40.50', '39.00', '38.20', '', '35.80']);
  assert.equal(calcPrices('50', '30', rules)[11], '40.50');                        // an exact value stays
  assert.equal(calcPrices('50', '35.81', rules)[11], '48.40');                     // 48.3435 -> up to 10 cents
  assert.equal(calcPrices('50', '40', rules)[11], '54.00');                        // 54.0000000001 is not pushed to 54.10
  for (let x = 10; x <= 90; x += 0.05) { const t3 = (Math.round(x * 100) / 100).toFixed(2); const c = calcPrices('50', t3, rules); [6, 7, 8, 9, 11].forEach((k) => assert.ok(Math.abs(c[k] * 10 - Math.round(c[k] * 10)) < 1e-6, c[k] + ' for ' + t3)); }
  assert.equal(calcPrices('50', '30', ['6', '1.35', '5.8', '4.7', '3.2', '2.4', '1.5'])[16], '31.50');
  assert.deepEqual(calcPrices('', '', rules), new Array(18).fill(''));
});
test('checks: price rules', () => {
  const base = { r0: '6.00', r1: '1.35', r2: '5.80', r3: '4.70', r4: '3.20', r5: '2.40', r6: '', x0: '6.00', x1: '1.35', x2: '5.80', x3: '4.70', x4: '3.20', x5: '2.40', x6: '' };
  const ok = (o) => checkRules({ ...base, ...o });
  assert.equal(ok({}).changes.length, 0); assert.equal(ok({ r1: '1,4' }).changes.length, 1); assert.equal(ok({ r1: '1.4025' }).ok, true); assert.equal(ok({ r1: '1.35000' }).ok, false);
  assert.equal(ok({ r1: '1.350' }).changes.length, 0);                              // same number, other spelling
  for (const bad of [{ r0: '' }, { r0: 'x' }, { r1: '0' }, { r1: '' }, { r2: '' }, { r2: '5.855' }, { r3: '9' }, { r4: '4.8' }, { r6: '3' }, { r6: 'abc' }]) assert.equal(ok(bad).ok, false, JSON.stringify(bad));
  assert.equal(ok({ r6: '1.5' }).ok, true); assert.equal(ok({ r5: '' }).ok, true);
});
test('checks: the Edit pop-up of one product', () => {
  const rules = ['6.00', '1.35', '5.80', '4.70', '3.20', '2.40', ''], e = calcPrices('65.80', '35.80', rules);
  const base = { sku: 'S', auto: 'yes', t1: '65.80', t3: '35.80' }; e.forEach((v, i) => { base['e' + i] = v; });
  const ctx = { rulesExist: true, rules, rowAuto: true };
  assert.equal(checkPriceEdit(base, ctx).ok, false);                                // nothing changed
  const r = checkPriceEdit({ ...base, t3: '40' }, ctx); assert.equal(r.ok, true); assert.equal(r.mode, 'auto'); assert.ok(r.changes.some((x) => x.label === 'TIER 2, full box, per kg' && x.to === '54.00'));
  assert.equal(checkPriceEdit({ ...base, t3: '40' }, { ...ctx, rulesExist: false }).ok, false);
  for (const t of ['', '0', 'abc', '12.345']) assert.equal(checkPriceEdit({ ...base, t1: t }, ctx).ok, false, t);
  assert.equal(checkPriceEdit(base, { ...ctx, rowAuto: false }).ok, true);          // ticking the box on a typed row converts it, even with the same numbers
  const m = { sku: 'S', t1: '65.80', t3: '35.80', v13: '41.00' }; e.forEach((v, i) => { m['e' + i] = v; });
  const mm = checkPriceEdit(m, ctx); assert.equal(mm.ok, true); assert.equal(mm.mode, 'manual'); assert.equal(mm.values[13], '41.00'); assert.equal(mm.values[7], e[7]); assert.equal(mm.changes.length, 1);
  assert.equal(checkPriceEdit({ ...m, v13: '50' }, ctx).ok, false);                  // dearer than the 1 kg price of the tier
  assert.equal(checkPriceEdit({ sku: 'S', t1: '65.80', t3: '35.80', ...Object.fromEntries(e.map((v, i) => ['e' + i, v])) }, ctx).ok, false);   // untouched
});
test('Pricing page: rules at the top, a Edit button and a pop-up per product, tick-box state', async () => {
  testHooks.setSheetReader = async () => demoTabs; await get('/pricing?refresh=1');
  const page = await (await get('/pricing')).text();
  assert.match(page, /<form method="post" action="\/rules\/save">/); assert.match(page, /name="r1" value="1.35"/); assert.match(page, /rounded UP to 10 cents/);
  assert.match(page, /href="#m0"/); assert.match(page, /id="m3"/); assert.match(page, /Push the changed prices to Shopify/); assert.match(page, /class="tag">typed/);
  assert.match(form18(page, 0).auto || '', /yes/); assert.equal(form18(page, 2).auto, undefined); assert.equal(form18(page, 0).t1, '17.00'); assert.equal(form18(page, 0).t3, '18.60');
  assert.match(page, /<input type="checkbox" class="autochk" id="a0"[^>]* checked>/); assert.doesNotMatch(page, /id="a2"[^>]* checked>/);
  const viewer = await (await get('/pricing', 'viewer@example.test')).text();
  assert.doesNotMatch(viewer, /class="modal"|rules\/save|pricing\/push/); assert.match(viewer, /name="r1"|class="rv">1.35/);
});
test('Edit pop-up, formulas ticked: summary shows the calculated prices, then one call', async () => {
  calls = []; reply = { ok: true, message: 'pushed' };
  testHooks.setSheetReader = async () => demoTabs; await get('/pricing?refresh=1');
  const page = await (await get('/pricing')).text(), f = form18(page, 0); assert.equal(f.sku, 'FD100'); f.t3 = '20';
  const s1 = await post('/pricing/save', f); assert.equal(s1.status, 200); const h = await s1.text();
  assert.match(h, /Set the full box prices of S \(FD100\)/); assert.match(h, /TIER 2, full box, per kg: 25.20 to 27.00/); assert.match(h, /TIER 3, from 1 kg: 24.40 to 25.80/); assert.equal(calls.length, 0);
  const s2 = await post('/pricing/save', { ...f, confirm: '1' }); assert.equal(s2.status, 303); assert.equal(calls.length, 1);
  const b = calls[0].body; assert.equal(b.kind, 'dash.price.set'); assert.equal(b.mode, 'auto'); assert.equal(b.t1, '17.00'); assert.equal(b.t3, '20'); assert.equal(b.expected.length, 18); assert.equal(b.sku, 'FD100'); assert.equal(b.values, undefined);
  const same = await post('/pricing/save', form18(page, 0)); assert.equal(same.status, 303); assert.equal(calls.length, 1);          // nothing changed
});
test('Edit pop-up, formulas unticked: only the typed price is sent as a typed price', async () => {
  calls = []; const page = await (await get('/pricing')).text(), f = form18(page, 0); delete f.auto; f.v13 = '23.50';
  const s1 = await post('/pricing/save', f); assert.equal(s1.status, 200); const h = await s1.text(); assert.match(h, /Replace 1 price\(s\)/); assert.match(h, /TIER 3, from 4 kg: 23.30 to 23.50/);
  await post('/pricing/save', { ...f, confirm: '1' }); const b = calls[0].body; assert.equal(b.mode, 'manual'); assert.equal(b.values[13], '23.50'); assert.equal(b.values[12], b.expected[12]); assert.equal(b.t1, undefined);
  const bad = await post('/pricing/save', { ...f, v13: '99' }); assert.equal(bad.status, 303); assert.equal(calls.length, 1);
});
test('Typed row: ticking the box converts it; an unknown SKU is refused', async () => {
  calls = []; const page = await (await get('/pricing')).text(), f = form18(page, 2); assert.equal(f.auto, undefined); f.auto = 'yes'; f.t1 = '20'; f.t3 = '19';
  const s1 = await post('/pricing/save', f); assert.equal(s1.status, 200); assert.match(await s1.text(), /switched to the automated formulas/);
  await post('/pricing/save', { ...f, confirm: '1' }); assert.equal(calls[0].body.mode, 'auto');
  const nope = await post('/pricing/save', { ...f, sku: 'NOPE', confirm: '1' }); assert.equal(nope.status, 303); assert.equal(calls.length, 1);
});
test('Price rules: summary names the effect, then the call; nothing is sent to Shopify by it', async () => {
  calls = []; reply = { ok: true, message: 'saved' };
  const fields = { r0: '6.00', r1: '1.40', r2: '5.80', r3: '4.70', r4: '3.20', r5: '2.40', r6: '', x0: '6.00', x1: '1.35', x2: '5.80', x3: '4.70', x4: '3.20', x5: '2.40', x6: '' };
  const s1 = await post('/rules/save', fields); assert.equal(s1.status, 200); const h = await s1.text(); assert.match(h, /TIER 2: multiplier: 1.35 to 1.40/); assert.match(h, /calculated prices of 2 product\(s\)/); assert.match(h, /Nothing is sent to Shopify yet/); assert.equal(calls.length, 0);
  await post('/rules/save', { ...fields, confirm: '1' }); assert.equal(calls.length, 1); assert.deepEqual(calls[0].body.values, ['6.00', '1.40', '5.80', '4.70', '3.20', '2.40', '']); assert.deepEqual(calls[0].body.expected, ['6.00', '1.35', '5.80', '4.70', '3.20', '2.40', '']); assert.equal(calls[0].body.kind, 'dash.rules.set');
  assert.equal((await post('/rules/save', { ...fields, r1: '1.35', confirm: '1' })).status, 303); assert.equal(calls.length, 1);      // no change
  assert.equal((await post('/rules/save', { ...fields, r3: '9', confirm: '1' })).status, 303); assert.equal(calls.length, 1);          // dearer than the break before
});
test('Push: only when a product says Changed, with a list; one call', async () => {
  calls = []; reply = { ok: true, message: '1 product(s) pushed.' };
  const s1 = await post('/pricing/push', {}); assert.equal(s1.status, 200); const h = await s1.text(); assert.match(h, /Push the new prices of 1 product\(s\) to Shopify/); assert.match(h, /M \(FD200\)/); assert.equal(calls.length, 0);
  await post('/pricing/push', { confirm: '1' }); assert.equal(calls.length, 1); assert.equal(calls[0].body.kind, 'dash.price.pushall');
  testHooks.setSheetReader = async () => { const t = JSON.parse(JSON.stringify(demoTabs)); t['Pricing all tiers'][2][22] = 'OK'; t['Pricing all tiers'][2][20] = 'OK: x'; return t; };
  await get('/pricing?refresh=1'); const none = await post('/pricing/push', {}); assert.equal(none.status, 303); assert.equal((await post('/pricing/push', { confirm: '1' }, { email: 'viewer@example.test' })).status, 403);
  testHooks.setSheetReader = async () => demoTabs;
});
test('a slow sheet is reported, not hidden', async () => {
  const { callSheet } = await import('./webapp.js');
  await assert.rejects(() => callSheet({ webappUrl: process.env.SHEET_WEBAPP_URL, dashToken: 't' }, 'k', {}, 'a', async () => { const e = new Error('x'); e.name = 'TimeoutError'; throw e; }), /may still be working/);
});

test('customers: READY TO ORDER is green, notes make it yellow, the old "already enabled" mail note is only information', async () => {
  const { customersReport } = await import('./sections.js');
  const mk = (res, mail) => ({ '1 Pending approval': [], 'Blocked customers': [], '2 Approved customers': [new Array(19).fill('h'), ['a@x.test', 'Co', 'A', 'B', 'DE1', 'valid', 'reverse charge 0%', 'approved', 'TIER 2', '', '', res, '', '', '', 'TIER 2', '', '', mail]] });
  const st = (res, mail) => customersReport(mk(res, mail)).approved[0];
  assert.equal(st('READY TO ORDER: checked role, TIER 2 market, addresses, checkout, tax, price FD926 = 54.8', 'sent 2026-12-01 20:26 (sk)').setup.state, 'ok');
  assert.equal(st('READY TO ORDER: checked a | E-mail NOT sent: Customer account already enabled', 'pending').setup.state, 'ok');
  assert.equal(st('READY TO ORDER: checked a | no phone on the shipping address', '').setup.state, 'warn');
  assert.equal(st('READY TO ORDER: checked a | E-mail NOT sent: Shopify error 503 failed', '').setup.state, 'warn');
  assert.equal(st('WAITING: the prices are still being updated', '').setup.state, 'warn');
  assert.equal(st('NOT READY TO ORDER: price check', '').setup.state, 'bad');
  assert.equal(st('READY TO ORDER: x', 'not sent (the account was already active) 2026-12-05 07:50').mail.state, 'ok');
  assert.equal(st('READY TO ORDER: x', 'not sent (switched off)').mail.state, 'warn');
});
