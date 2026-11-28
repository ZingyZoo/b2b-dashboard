import crypto from 'node:crypto';
import { applySearch, isSearchable, cleanQuery } from './search.js';
// The pages. Everything that comes from the sheets is escaped. No scripts at all (strict content security policy).
export const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const CSS = `
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;background:#F4F3EF;color:#1B1B1A;line-height:1.45}
a{color:inherit}.shell{display:flex;flex-wrap:wrap;min-height:100vh}
.side{flex:1 1 230px;max-width:250px;min-width:210px;box-sizing:border-box;padding:26px 16px;border-right:1px solid #E4E2DC;display:flex;flex-direction:column;gap:4px}
.brand{padding:0 12px 18px;font-size:17px;font-weight:700;letter-spacing:-.01em}.brand span{display:block;font-size:12px;font-weight:500;color:#5A5852;margin-top:2px}
.nav{display:flex;justify-content:space-between;align-items:center;gap:8px;min-height:44px;padding:0 14px;border-radius:10px;font-size:14px;font-weight:500;color:#3A3935;text-decoration:none}
.nav:hover{background:#EAE8E2}.nav.on{background:#fff;color:#1B1B1A;font-weight:600;box-shadow:0 0 0 1px #E4E2DC}
.nav b{font-size:12px;background:#BC1919;color:#fff;border-radius:999px;padding:1px 8px;font-weight:600}
.side .who{margin-top:auto;padding:16px 12px 0;font-size:12px;color:#5A5852;line-height:1.5;word-break:break-all}.side .who a{display:inline-block;margin-top:6px;font-weight:600}
.main{flex:999 1 560px;min-width:0;box-sizing:border-box;padding:28px 32px 60px;max-width:1500px}
@media (max-width:820px){.side{max-width:none;flex-basis:100%;border-right:0;border-bottom:1px solid #E4E2DC;flex-direction:row;flex-wrap:wrap;padding:14px 12px}.brand{width:100%;padding-bottom:6px}.side .who{display:none}.main{padding:20px 16px 48px}}
header{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start;justify-content:space-between;margin-bottom:24px;padding-bottom:18px;border-bottom:1px solid #E4E2DC}
h1{margin:0;font-size:26px;letter-spacing:-.02em}.sub{color:#5A5852;font-size:14px;margin-top:4px}
.bar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:13px;color:#5A5852}
.btn{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border-radius:10px;border:1px solid #1B1B1A;background:#fff;color:#1B1B1A;font-weight:600;font-size:14px;text-decoration:none}
.btn.red{background:#BC1919;border-color:#BC1919;color:#fff}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px;margin-bottom:22px}
.card{background:#fff;border:1px solid #E4E2DC;border-radius:14px}.tile{padding:18px 20px}
.tile .k{font-size:13px;color:#5A5852;font-weight:500}.tile .v{font-size:30px;font-weight:700;letter-spacing:-.02em;margin-top:4px}
.tabs{display:flex;gap:8px;margin:0 0 14px;flex-wrap:wrap}.tabs a{padding:10px 16px;min-height:44px;display:inline-flex;align-items:center;border-radius:999px;border:1px solid #D9D6CE;background:#fff;text-decoration:none;font-size:14px;font-weight:600}
.tabs a.on{background:#1B1B1A;color:#fff;border-color:#1B1B1A}
.search{display:flex;gap:8px;flex-wrap:wrap}.search input{min-height:44px;min-width:220px;padding:0 14px;border:1px solid #CFCBC1;border-radius:10px;font:inherit;font-size:14px;background:#fff;color:#1B1B1A}.search input:focus{outline:2px solid #1B1B1A;outline-offset:1px}.search button{cursor:pointer;font:inherit;font-size:14px}.found{margin:0 0 14px;font-size:14px;color:#3A3935}.found a{font-weight:600}
.scroll{overflow-x:auto}.scroll td:first-child{min-width:170px}table{border-collapse:collapse;width:100%}
th{font-size:12px;font-weight:600;color:#5A5852;text-align:left;padding:12px;border-bottom:1px solid #E4E2DC;white-space:nowrap;background:#FAF9F6}
td{font-size:14px;padding:12px;border-bottom:1px solid #EFEDE8;vertical-align:top}tr:last-child td{border-bottom:0}
.p b{display:block}.p span{font-size:12px;color:#5A5852}
.chip{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;padding:4px 10px;border-radius:999px;white-space:nowrap}
.chip i{width:7px;height:7px;border-radius:50%;display:inline-block}
.ok{background:#E2F1E7;color:#1B6238}.ok i{background:#1B6238}.warn{background:#FBEFD5;color:#764600}.warn i{background:#764600}
.bad{background:#FBE2E2;color:#9A1212}.bad i{background:#9A1212}.off{background:#ECEBE6;color:#47453F}.off i{background:#47453F}
.det{font-size:12px;color:#3A3935;margin-top:6px;max-width:260px}
.note{background:#FDF3F3;border:1px solid #F2C9C9;color:#9A1212;border-radius:10px;padding:12px 14px;margin-bottom:16px;font-size:14px}
.foot{margin-top:20px;font-size:12px;color:#5A5852}
.login{max-width:420px;margin:12vh auto;padding:28px;text-align:center}
.tabs a b{margin-left:8px;background:#BC1919;color:#fff;border-radius:999px;padding:1px 8px;font-size:12px}
h2{margin:0;font-size:17px}.sec{margin-bottom:20px;overflow:hidden}.sech{display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:8px;padding:16px 20px 4px}.hint{font-size:13px;color:#5A5852}
.list{margin:0;padding:0 20px 16px;list-style:none;display:flex;flex-direction:column;gap:10px}.list li{border:1px solid #E4E2DC;border-radius:10px;padding:10px 14px;font-size:14px;display:flex;gap:12px;align-items:center;flex-wrap:wrap}.list li .chip{min-width:92px;justify-content:center}.list a{font-weight:600;text-decoration:none}.list a:hover{text-decoration:underline}
`;


export const CSS_VERSION = crypto.createHash('sha256').update(CSS).digest('hex').slice(0, 10);   // changes whenever the style changes, so a browser never keeps an old stylesheet
const STATE_LABEL = { ok: 'Done', warn: 'To check', bad: 'Missing', off: 'Off' };
const COLS = [['box', 'Full box'], ['boxdata', 'Box weight and size'], ['boxstock', 'Box stock row'], ['sample', 'Sample'], ['qbo', 'QuickBooks mapping'], ['price', 'Prices (3 tiers)'], ['details', 'Product details']];
const chip = (s, label) => '<span class="chip ' + s + '"><i></i>' + esc(label) + '</span>';
const tile = (k, v, sub) => '<div class="card tile"><div class="k">' + esc(k) + '</div><div class="v">' + esc(v) + '</div>' + (sub ? '<div class="hint">' + esc(sub) + '</div>' : '') + '</div>';
const table = (head, body, empty) => '<div class="scroll"><table><thead><tr>' + head.map((h) => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' +
  (body || '<tr><td colspan="' + head.length + '">' + esc(empty || 'Nothing to show.') + '</td></tr>') + '</tbody></table></div>';
const section = (title, hint, inner) => '<section class="card sec"><div class="sech"><h2>' + esc(title) + '</h2><span class="hint">' + esc(hint || '') + '</span></div>' + inner + '</section>';
const cell = (c) => '<td>' + c + '</td>';
const stCell = (st) => '<td>' + (st.text || st.state !== 'off' ? chip(st.state, st.text || STATE_LABEL[st.state]) : '') + '</td>';

export const PAGES = [['overview', 'Overview'], ['customers', 'Customers'], ['orders', 'Orders'], ['held', 'Held orders'], ['stock', 'Stock'], ['pricing', 'Pricing'], ['deals', 'Special offers'],
  ['shipments', 'Shipments'], ['activity', 'Activity log'], ['newproduct', 'Add a product']];
const TITLES = { overview: ['Overview', 'Everything that needs your attention, from all the sheets.'], customers: ['Customers', 'Pending, approved and not approved customers with their VAT treatment and validity.'],
  orders: ['Orders', 'The latest invoices.'], held: ['Held orders', 'Orders the invoicing service stopped, and why.'], stock: ['Stock', 'The stock tab of the sheet against what was last applied in Shopify.'],
  pricing: ['Pricing', 'The prices of the 3 tiers per product, as typed in the sheet.'], deals: ['Special offers', 'Special prices, store discounts and free shipping per customer.'],
  shipments: ['Shipments', 'Orders to prepare and ship, split by warehouse.'], activity: ['Activity log', 'The latest entries of the Log tab.'], newproduct: ['Add a product', 'The steps for a new product, and what is still missing for every product.'] };

function bodyProducts(d, show) {
  const r = d.completeness, list = show === 'issues' ? r.products.filter((p) => p.issues > 0) : r.products, t = r.totals;
  const rows = list.map((p) => '<tr><td class="p"><b>' + esc(p.name) + '</b><span>' + esc(p.sku) + '</span></td>' + COLS.map(([k]) => {
    const c = p.checks.find((x) => x.key === k);
    return c ? '<td>' + chip(c.state, STATE_LABEL[c.state]) + (c.detail ? '<div class="det">' + esc(c.detail) + '</div>' : '') + '</td>' : '<td>' + chip('off', 'n/a') + '</td>';
  }).join('') + '</tr>').join('');
  return '<section class="tiles">' + tile('Products', t.products) + tile('Complete', t.complete) + tile('With something missing', t.withIssues) + tile('Open points', t.issues) + '</section>' +
    '<nav class="tabs"><a class="' + (show === 'issues' ? '' : 'on') + '" href="__SELF__">All products</a><a class="' + (show === 'issues' ? 'on' : '') + '" href="__SELF__?show=issues">Only with something missing</a></nav>' +
    '<section class="card">' + table(['Product'].concat(COLS.map((c) => c[1])), rows) + '</section>' +
    '<div class="foot">Done = set up and the status is OK. To check = exists but not finished. Missing = needs your action. Off = switched off on purpose (for example a sample with an empty price).</div>';
}
function bodyCustomers(d) {
  const r = d.customers, row = (c) => '<tr>' + cell('<b>' + esc(c.company) + '</b><div class="hint">' + esc(c.contact) + '</div>') + cell(esc(c.email)) + cell(esc(c.vat)) + stCell(c.vies) + cell(esc(c.viesName)) + cell(esc(c.treatment)) +
    cell(esc(c.tier)) + cell(esc(c.market)) + stCell(c.setup) + stCell(c.mail) + stCell(c.nameCheck) + cell(esc(c.note)) + '</tr>';
  const head = ['Company', 'E-mail', 'VAT number', 'VIES check (validity)', 'Company name in VIES', 'VAT treatment', 'Tier', 'Market', 'Setup check', 'Approval e-mail', 'Name check', 'Your note'];
  return '<section class="tiles">' + tile('Waiting for approval', r.totals.pending) + tile('Approved', r.totals.approved) + tile('Not approved (blocked)', r.totals.blocked) + tile('Approved, need a look', r.totals.needsAttention, 'setup problem or e-mail not sent') + '</section>' +
    r.notes.map((n) => '<div class="note">' + esc(n) + '</div>').join('') +
    section('Waiting for approval', 'You approve them in the sheet, tab 1 Pending approval', table(head, r.pending.map(row).join(''), 'No registration is waiting.')) +
    section('Approved customers', 'Problems first', table(head, r.approved.slice().sort((a, b) => (b.setup.state === 'bad') - (a.setup.state === 'bad') || (b.mail.state === 'warn') - (a.mail.state === 'warn')).map(row).join(''))) +
    section('Not approved (blocked)', '', table(head, r.blocked.map(row).join(''), 'No blocked customers.'));
}
function bodyOrders(d) {
  const r = d.orders, log = r.log.map((l) => '<tr>' + cell(esc(l.time)) + cell('<b>' + esc(l.order) + '</b>') + cell(esc(l.customer)) + cell(esc(l.total)) + cell(esc(l.date)) + cell(l.number ? esc(l.number) : chip('off', l.mode || 'test')) + '</tr>').join('');
  return '<section class="tiles">' + tile('Invoices in the log', r.totals.invoiced) + tile('Held orders', r.totals.open, 'see Held orders') + '</section>' +
    r.notes.map((n) => '<div class="note">' + esc(n) + '</div>').join('') +
    section('Latest invoices', 'The last 40 entries of the Invoice log', table(['Time', 'Order', 'Customer', 'Total', 'Invoice date', 'Invoice number'], log));
}
function bodyHeld(d) {
  const r = d.orders, held = r.heldOpen.map((h) => '<tr>' + cell(esc(h.time)) + cell('<b>' + esc(h.order) + '</b>') + cell(esc(h.why)) + cell(esc(h.vat)) + cell(esc(h.total)) + '</tr>').join('');
  const done = r.heldDoneList.map((h) => '<tr>' + cell(esc(h.time)) + cell('<b>' + esc(h.order) + '</b>') + cell(esc(h.why)) + cell(esc(h.vat)) + cell(esc(h.total)) + '</tr>').join('');
  return '<section class="tiles">' + tile('Held', r.totals.open, 'waiting for your decision') + tile('Handled', r.heldDone, 'marked DONE') + '</section>' +
    r.notes.map((n) => '<div class="note">' + esc(n) + '</div>').join('') +
    section('Held orders', 'Fix the cause, then use the retry menu in the sheet', table(['Time', 'Order', 'Why it is held', 'Customer VAT', 'Total'], held, 'No held orders. Good.')) +
    section('Handled', 'The latest 30 marked DONE', table(['Time', 'Order', 'Why it was held', 'Customer VAT', 'Total'], done, 'Nothing handled yet.'));
}
function bodyPricing(d) {
  const r = d.pricing, hd = ['Product', 'SKU'];
  ['TIER 1', 'TIER 2', 'TIER 3'].forEach((t) => { hd.push(t + ': from 1 kg', t + ': from 15 kg', t + ': full box per kg'); }); hd.push('Status');
  const rows = r.list.map((x) => '<tr>' + cell('<b>' + esc(x.product) + '</b>') + cell(esc(x.sku)) + x.tiers.map((t) => cell(esc(t.breaks[0])) + cell(esc(t.breaks[4])) + cell(esc(t.box))).join('') + stCell(x.st) + '</tr>').join('');
  return '<section class="tiles">' + tile('Products', r.totals.items) + tile('Status OK', r.totals.ok) + tile('To look at', r.totals.problems) + '</section>' +
    r.notes.map((n) => '<div class="note">' + esc(n) + '</div>').join('') + section('Prices per kg, EUR', 'The 4 and 8 and 12 kg breaks are in the sheet tab Pricing all tiers', table(hd, rows));
}
function bodyDeals(d) {
  const r = d.deals, rows = r.list.map((x) => '<tr>' + cell(esc(x.email)) + cell('<b>' + esc(x.kind) + '</b>') + cell(esc(x.sku)) + cell(esc(x.perKg)) + cell(esc(x.packKg)) + cell(esc(x.from)) + cell(esc(x.until)) + stCell(x.st) + '</tr>').join('');
  return '<section class="tiles">' + tile('Lines', r.totals.lines) + tile('Active', r.totals.active) + tile('Expired', r.totals.expired) + tile('Errors', r.totals.problems) + '</section>' +
    r.notes.map((n) => '<div class="note">' + esc(n) + '</div>').join('') +
    section('Special offers per customer', 'You edit them in the sheet, tab Special deals', table(['Customer', 'Offer', 'SKU', 'Full box per kg', 'Repacked per kg', 'Valid from', 'Valid until', 'Status'], rows, 'No special offers.'));
}
function bodyActivity(d) {
  const r = d.activity, rows = r.list.map((x) => '<tr>' + cell(esc(x.time)) + cell(chip(x.st, x.level || 'info')) + cell(esc(x.msg)) + '</tr>').join('');
  return '<section class="tiles">' + tile('Entries shown', r.totals.shown) + tile('Errors', r.totals.errors) + '</section>' + r.notes.map((n) => '<div class="note">' + esc(n) + '</div>').join('') +
    section('Latest entries', 'Newest first, the last 100', table(['Time', 'Level', 'Message'], rows));
}
function bodyNewProduct(d, show) {
  const steps = ['Create the product in Shopify with its 1 kg ("Repacked") variant and its SKU.', 'Sheet: B2B Sync > Mapping: add new Shopify SKUs, then fill in the QuickBooks item name.',
    'Sheet: Boxes: create the box variant (box weight and size), then set its stock in the 4 Stock tab.', 'Sheet: Samples: set the sample price (an empty price = no sample).',
    'Sheet: Pricing all tiers: the prices of the 3 tiers and the full box price per kg.', 'Sheet: Product details: fill in the product fields and the specification file name.', 'Translations: export, translate, import (the last step).'];
  return section('The steps for a new product', 'This page only shows the state. You do the steps in the sheet and Shopify.', '<ol style="margin:0;padding:6px 20px 16px 40px;display:flex;flex-direction:column;gap:8px;font-size:14px">' + steps.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ol>') +
    '<h2 style="margin:8px 0 6px">What is still missing, per product</h2><div class="hint" style="margin-bottom:14px">A new product shows here with everything missing, until you finish the steps.</div>' + bodyProducts(d, show);
}
function bodyStock(d) {
  const r = d.stock, rows = r.list.map((x) => '<tr>' + cell('<b>' + esc(x.product) + '</b><div class="hint">' + esc(x.variant) + '</div>') + cell(esc(x.sku)) + cell(esc(x.qty)) + cell(esc(x.applied)) + cell(esc(x.policy)) + stCell(x.st) + '</tr>').join('');
  return '<section class="tiles">' + tile('Items', r.totals.items) + tile('Changes waiting', r.totals.waiting, 'typed in the sheet, not pushed yet') + tile('Not applied', r.totals.notApplied, 'Shopify refused the change') + tile('Out of stock', r.totals.out) + '</section>' +
    r.notes.map((n) => '<div class="note">' + esc(n) + '</div>').join('') +
    section('Stock by item', 'Quantity = the sheet. Last applied = what Shopify had at the last sync. Problems first.', table(['Product', 'SKU', 'Quantity (sheet)', 'Last applied', 'Allow at 0', 'Status'], rows));
}
function bodyShipments(d) {
  const r = d.shipments;
  const wh = r.warehouses.map((w) => section(w.name, w.items.length + ' order(s) in the sheet New shipments', table(['Order', 'Invoice', 'Lots', 'Company', 'Destination', 'Products', 'kg', 'Courier', 'Stage'],
    w.items.map((x) => '<tr>' + cell('<b>' + esc(x.order) + '</b>') + cell(esc(x.invoice)) + cell(esc(x.lots)) + cell(esc(x.company)) + cell(esc(x.place)) + cell(esc(x.products)) + cell(esc(x.kg)) + cell(esc(x.courier)) + stCell(x.st) + '</tr>').join(''), 'No orders to prepare.'))).join('');
  return '<section class="tiles">' + tile('Still to ship', r.totals.open) + tile('Ready for approval', r.totals.ready) + tile('Not complete', r.totals.missing, 'something is missing in the row') + tile('With tracking', r.totals.shipped) + '</section>' +
    r.notes.map((n) => '<div class="note">' + esc(n) + '</div>').join('') + wh +
    section('Warehouse 2 (external)', 'Not connected yet', '<ul class="list"><li>Its orders, tracking numbers and LOTs will appear here once a partner is chosen and connected.</li></ul>');
}
function bodyOverview(d, href) {
  const c = d.completeness.totals, cu = d.customers.totals, o = d.orders.totals, s = d.stock.totals, sh = d.shipments.totals;
  const items = [];
  d.orders.heldOpen.slice(0, 5).forEach((h) => items.push('<li>' + chip('bad', 'Held') + '<span><a href="' + href('held') + '">Order ' + esc(h.order) + '</a>: ' + esc(h.why) + '</span></li>'));
  if (cu.pending) items.push('<li>' + chip('warn', 'Approval') + ' <a href="' + href('customers') + '">' + cu.pending + ' registration(s) waiting for your approval</a></li>');
  if (cu.needsAttention) items.push('<li>' + chip('warn', 'Customers') + ' <a href="' + href('customers') + '">' + cu.needsAttention + ' approved customer(s) with a setup problem or e-mail not sent</a></li>');
  if (s.notApplied) items.push('<li>' + chip('bad', 'Stock') + ' <a href="' + href('stock') + '">' + s.notApplied + ' stock change(s) not applied in Shopify</a></li>');
  if (s.waiting) items.push('<li>' + chip('warn', 'Stock') + ' <a href="' + href('stock') + '">' + s.waiting + ' stock change(s) waiting to be pushed</a></li>');
  if (sh.missing) items.push('<li>' + chip('warn', 'Shipments') + ' <a href="' + href('shipments') + '">' + sh.missing + ' shipment(s) are not complete</a></li>');
  if (d.deals.totals.problems) items.push('<li>' + chip('bad', 'Special offers') + ' <a href="' + href('deals') + '">' + d.deals.totals.problems + ' special offer line(s) with an error</a></li>');
  if (c.withIssues) items.push('<li>' + chip('warn', 'Products') + ' <a href="' + href('newproduct') + '">' + c.withIssues + ' product(s) with something missing</a></li>');
  return '<section class="tiles">' + tile('Waiting for approval', cu.pending) + tile('Held orders', o.open) + tile('Still to ship', sh.open, sh.ready + ' ready for approval') + tile('Stock changes waiting', s.waiting + s.notApplied) + tile('Products with something missing', c.withIssues) + '</section>' +
    section('Needs your attention', items.length ? '' : 'Nothing right now', '<ul class="list">' + (items.join('') || '<li>All clear.</li>') + '</ul>');
}

export function renderPage(name, ctx) {
  const { user, fetchedAt, demo, inlineCss, show } = ctx;
  const q = demo ? '' : cleanQuery(ctx.q);
  const searched = applySearch(name, ctx.data, q);
  const data = searched.data;
  const href = (n) => (demo ? n + '.html' : (n === 'overview' ? '/' : '/' + n));
  const t = TITLES[name] || TITLES.overview;
  const badge = { customers: data.customers.totals.pending, held: data.orders.totals.open };
  const nav = PAGES.map(([k, l]) => '<a class="nav' + (k === name ? ' on' : '') + '" href="' + href(k) + '"><span>' + esc(l) + '</span>' + (badge[k] ? '<b>' + badge[k] + '</b>' : '') + '</a>').join('');
  const notes = (name === 'newproduct' ? data.completeness.notes : []).map((n) => '<div class="note">' + esc(n) + '</div>').join('');
  const body = { overview: () => bodyOverview(data, href), customers: () => bodyCustomers(data), orders: () => bodyOrders(data), held: () => bodyHeld(data), stock: () => bodyStock(data), pricing: () => bodyPricing(data), deals: () => bodyDeals(data), shipments: () => bodyShipments(data), activity: () => bodyActivity(data), newproduct: () => bodyNewProduct(data, show) }[name]();
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(t[0]) + '</title>' +
    (inlineCss ? '<style>' + CSS + '</style>' : '<link rel="stylesheet" href="/app.css?v=' + CSS_VERSION + '">') + '</head><body><div class="shell">' +
    '<aside class="side"><div class="brand">Bulk &amp; Tasty<span>Dashboard, read only</span></div>' + nav +
    (demo ? '<div class="who">Example data only.</div>' : '<div class="who">' + (user ? esc(user) + '<br>' : '') + '<a href="/logout">Sign out</a></div>') + '</aside>' +
    '<main class="main"><header><div><h1>' + esc(t[0]) + '</h1><div class="sub">' + esc(t[1]) + (demo ? ' <b>Example data.</b>' : '') + '</div></div>' +
    '<div class="bar">' + (demo || !isSearchable(name) ? '' : '<form class="search" method="get" action="' + href(name) + '" role="search"><input type="search" name="q" value="' + esc(q) + '" placeholder="Search SKU, product, customer, order..." aria-label="Search this page" maxlength="100" autocomplete="off"><button class="btn red" type="submit">Search</button></form>') +
    '<span>Read ' + esc(fetchedAt) + '</span>' + (demo ? '' : '<a class="btn" href="' + href(name) + '?refresh=1' + (q ? '&amp;q=' + encodeURIComponent(q) : '') + '">Refresh</a>') + '</div></header>' +
    notes + (q && searched.shown !== null ? '<p class="found">' + (searched.shown ? 'Showing <b>' + searched.shown + '</b> of ' + searched.total + ' for "' + esc(q) + '".' : 'Nothing found for "<b>' + esc(q) + '</b>".') + ' <a href="' + href(name) + '">Clear search</a></p>' : '') + body.split('__SELF__').join(href(name)) + '</main></div></body></html>';
}

export const loginPage = (msg) => '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sign in</title><link rel="stylesheet" href="/app.css"></head><body>' +
  '<div class="card login"><h1 style="font-size:22px">Bulk &amp; Tasty dashboard</h1><p class="sub">Only approved Google accounts can enter.</p>' + (msg ? '<div class="note">' + esc(msg) + '</div>' : '') +
  '<a class="btn red" href="/login">Sign in with Google</a></div></body></html>';
