import crypto from 'node:crypto';
import { applySearch, isSearchable, cleanQuery } from './search.js';
import { RULE_FIELDS } from './actions.js';
const BREAK_LABELS_TXT = ['1 kg', '4 kg', '8 kg', '12 kg', '15 kg'];
// The pages. Everything that comes from the sheets is escaped. No scripts at all (strict content security policy).
export const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const CSS = `
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;background:#F4F3EF;color:#1B1B1A;line-height:1.45}
a{color:inherit}.shell{display:flex;flex-wrap:wrap;min-height:100vh}
.side{flex:1 1 230px;max-width:250px;min-width:210px;box-sizing:border-box;padding:26px 16px;border-right:1px solid #E4E2DC;display:flex;flex-direction:column;gap:4px}
.brand{padding:0 12px 18px;font-size:17px;font-weight:700;letter-spacing:-.01em}.brand span{display:block;font-size:12px;font-weight:500;color:#5A5852;margin-top:2px}
.nav{display:flex;justify-content:space-between;align-items:center;gap:8px;min-height:44px;padding:0 14px;border-radius:10px;font-size:14px;font-weight:500;color:#3A3935;text-decoration:none}
.navh{font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#8A877F;padding:14px 14px 4px}.navh:first-of-type{padding-top:4px}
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
.okmsg{background:#E2F1E7;border:1px solid #BFE0CB;color:#1B6238;border-radius:10px;padding:12px 14px;margin-bottom:16px;font-size:14px}
.inl{display:flex;gap:6px;align-items:center;margin:0}.qty,.fld,.sel{min-height:40px;padding:0 10px;border:1px solid #CFCBC1;border-radius:8px;font:inherit;font-size:14px;background:#fff;color:#1B1B1A}
.inl .sel{min-width:140px;width:160px}.inl .fld{min-width:100px;width:120px}.qty{width:90px}.fld{width:100%;min-width:90px}.sel{width:100%;min-width:200px}.qty:focus,.fld:focus,.sel:focus{outline:2px solid #1B1B1A;outline-offset:1px}
.btn.small{min-height:40px;padding:0 12px;font-size:13px;cursor:pointer;font-family:inherit}.btn.plain{border-color:#CFCBC1;color:#9A1212}
.form{padding:6px 20px 20px;display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:14px;align-items:end}.form label{display:flex;flex-direction:column;gap:5px;font-size:13px;font-weight:600;color:#3A3935}.form label span{font-weight:400;color:#5A5852;font-size:12px}
.form .wide{grid-column:1/-1}.chk{flex-direction:row!important;align-items:center;gap:10px!important;min-height:44px}.chk input{width:20px;height:20px}
.pgrid th,.pgrid td{padding:8px 10px}.pgrid .fld{min-width:84px;width:110px}
.confirm{padding:20px}.confirm p{font-size:16px;margin:0 0 12px}.confirm ul{margin:0 0 18px;padding-left:20px;font-size:14px;display:flex;flex-direction:column;gap:4px}.confirm .row{display:flex;gap:10px;flex-wrap:wrap}
.tag{font-style:normal;font-size:11px;font-weight:600;margin-left:8px;padding:1px 7px;border-radius:999px;background:#FBEFD5;color:#764600}
.rules{padding:6px 20px 8px;display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:18px}.rule label{display:block;font-size:13px;font-weight:600;margin-bottom:6px}.rule label span{font-weight:400;color:#5A5852}.rule .fld{max-width:160px}
.rule .help{margin:6px 0 0;font-size:12px;color:#5A5852;line-height:1.45}.rule .rv{font-size:20px;font-weight:700}
.mbox h3{margin:16px 0 8px;font-size:14px}.mgrid.two{margin:10px 0 14px}.autochk{width:20px;height:20px;vertical-align:middle;margin:0 8px 0 0}.mbox .chk{display:inline-flex;align-items:center;min-height:44px;font-size:14px;font-weight:600;cursor:pointer}
.autochk:checked~.manual{display:none}.autochk:not(:checked)~.autoinfo{display:none}.mbox .ro{margin:4px 0 8px}
.ro{font-size:12px;color:#5A5852}.why{margin:0 12px 12px;padding:8px 10px;border-radius:8px;background:#FBEFD5;color:#764600;font-size:12px;line-height:1.4}
.tierbtn{display:block;min-width:150px;padding:8px 12px;border:1px solid #D9D6CE;border-radius:10px;background:#fff;text-decoration:none;font-size:13px;line-height:1.5;color:#1B1B1A}
a.tierbtn:hover,a.tierbtn:focus{border-color:#1B1B1A;background:#FAF9F6}.tierbtn span{display:block;color:#5A5852}.tierbtn b{font-weight:600}.tierbtn.static{background:transparent;border-color:transparent;padding-left:0}
.modal{display:none;position:fixed;inset:0;z-index:50;align-items:center;justify-content:center;background:rgba(27,27,26,.45);padding:16px}.modal:target{display:flex}
.mback{position:absolute;inset:0}.mbox{position:relative;z-index:1;background:#fff;border-radius:14px;padding:22px;width:100%;max-width:520px;max-height:90vh;overflow:auto;box-shadow:0 12px 40px rgba(0,0,0,.25)}
.mbox h2{margin:0 0 4px}.mbox .ro{margin:0 0 16px}.mgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px}.mgrid label{display:flex;flex-direction:column;gap:5px;font-size:13px;font-weight:600}
.mgrid .box{grid-column:1/-1;border-top:1px solid #E4E2DC;padding-top:12px}.mrow{display:flex;gap:10px;margin-top:18px;flex-wrap:wrap}
.sm{font-size:12px;color:#5A5852;line-height:1.4;word-break:break-word}.note1{margin-top:4px;font-style:italic}.dt{margin-top:6px}.dt summary{cursor:pointer;font-size:12px;color:#5A5852;font-weight:600}.dt p{margin:6px 0 0;font-size:12px;line-height:1.45;max-width:340px;color:#3A3935}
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

// The menu, grouped by what you want to do. PAGES is the flat list of the same pages (used for the addresses).
const NAV = [
  ['Daily', [['overview', 'Overview'], ['customers', 'Customers'], ['orders', 'Orders'], ['held', 'Held orders'], ['shipments', 'Shipments']]],
  ['Products', [['pricing', 'Pricing (all tiers)'], ['stock', 'Stock'], ['skus', 'SKU list'], ['mapping', 'Mapping'], ['newproduct', 'Add a product']]],
  ['Customer rules', [['deals', 'Special offers'], ['blocked', 'Blocked products']]],
  ['System', [['activity', 'Activity log']]],
];
export const PAGES = NAV.flatMap((g) => g[1]);
const TITLES = { overview: ['Overview', 'Everything that needs your attention, from all the sheets.'], customers: ['Customers', 'Pending, approved and not approved customers with their VAT treatment and validity.'],
  orders: ['Orders', 'The latest invoices.'], held: ['Held orders', 'Orders the invoicing service stopped, and why.'], stock: ['Stock', 'The stock tab of the sheet against what was last applied in Shopify.'], skus: ['SKU list', 'Every Shopify SKU with its box size, quantity and the warehouse that ships it.'],
  pricing: ['Pricing', 'The prices of the 3 tiers per product, calculated from two full box prices and the price rules.'], deals: ['Special offers', 'Special prices, store discounts and free shipping per customer.'],
  blocked: ['Blocked products', 'Products that one customer cannot buy: shown as SOLD OUT, or not shown at all (HIDDEN). One product or a whole group.'], mapping: ['Mapping (QuickBooks)', 'Which QuickBooks item every Shopify SKU is booked on. You edit the names in the sheet, tab QBO mapping.'],
  shipments: ['Shipments', 'Orders to prepare and ship, split by warehouse.'], activity: ['Activity log', 'The latest entries of the Log tab.'], confirm: ['Please confirm', 'Nothing has been changed yet.'], newproduct: ['Add a product', 'The steps for a new product, and what is still missing for every product.'] };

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
// A compact customer table: 7 columns instead of 12 (company + contact + e-mail together, VAT + VIES together, tier + VAT treatment together),
// and a short label for each check with the long text in a small fold-out (plain HTML, no script).
const short = (st, label) => !st.text && st.state === 'off' ? '' : chip(st.state, label);
const fold = (text) => text ? '<details class="dt"><summary>Details</summary><p>' + esc(text) + '</p></details>' : '';
function setupLabel(st) { const t = String(st.text || ''); return /^NOT READY/i.test(t) ? 'Not ready to order' : /^WAITING/i.test(t) ? 'Waiting for prices' : /^READY/i.test(t) ? (st.state === 'ok' ? 'Ready to order' : 'Ready, see note') : (t.slice(0, 28) || 'Not checked'); }
function mailLabel(st) { const t = String(st.text || ''); return /already (active|enabled)/i.test(t) ? 'Not needed, already active' : /^sent/i.test(t) ? 'Sent' : /pending/i.test(t) ? 'Waiting to be sent' : /not sent/i.test(t) ? 'Not sent' : t.slice(0, 28); }
function bodyCustomers(d) {
  const r = d.customers, row = (c) => '<tr>' +
    cell('<b>' + esc(c.company) + '</b><div class="sm">' + esc(c.contact) + '</div><div class="sm">' + esc(c.email) + '</div>' + (c.note && c.note !== 'OK' ? '<div class="sm note1">Note: ' + esc(c.note) + '</div>' : '')) +
    cell(esc(c.vat) + '<div>' + (c.vies.text || c.vies.state !== 'off' ? chip(c.vies.state, c.vies.text || 'valid') : '') + '</div><div class="sm">' + esc(c.viesName) + '</div>') +
    cell('<b>' + esc(c.tier) + '</b>' + (c.market && c.market !== c.tier ? '<span class="sm"> · market ' + esc(c.market) + '</span>' : '') + '<div class="sm">' + esc(c.treatment) + '</div>') +
    cell(short(c.setup, setupLabel(c.setup)) + fold(c.setup.text)) +
    cell(short(c.mail, mailLabel(c.mail)) + (/^sent/i.test(c.mail.text) ? '<div class="sm">' + esc(c.mail.text.replace(/^sent\s*/i, '')) + '</div>' : '')) +
    cell(short(c.nameCheck, String(c.nameCheck.text || '').length > 26 ? String(c.nameCheck.text).slice(0, 24) + '…' : c.nameCheck.text) + (String(c.nameCheck.text || '').length > 26 ? fold(c.nameCheck.text) : '')) +
    '</tr>';
  const head = ['Customer', 'VAT number and check', 'Tier and VAT treatment', 'Setup check', 'Approval e-mail', 'Name check'];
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
function bodyDeals(d, ctx) {
  const r = d.deals, w = !!ctx.canWrite;
  const rows = r.list.map((x) => '<tr>' + cell(esc(x.email)) + cell('<b>' + esc(x.kind) + '</b>') + cell(esc(x.sku)) + cell(esc(x.perKg)) + cell(esc(x.packKg)) + cell(esc(x.from)) + cell(esc(x.until)) + stCell(x.st) +
    (w ? cell('<form class="inl" method="post" action="/deals/remove">' + csrfField(ctx) + hid('email', x.email) + hid('sku', x.sku) + hid('perKg', x.perKg) + hid('packKg', x.packKg) + hid('store', x.store) + '<button class="btn small plain" type="submit">Remove</button></form>') : '') + '</tr>').join('');
  const cgo = r.cgroups.map((g) => '<option value="GROUP: ' + esc(g.name) + '" label="Group of ' + esc(g.count) + ' customers"></option>').join('');
  const cust = '<option value="ALL" label="All approved customers (store discount only)"></option>' + cgo + d.customers.approved.map((c) => '<option value="' + esc(c.email) + '" label="' + esc(c.company) + '"></option>').join('');
  const prods = d.pricing.list.map((p) => '<option value="' + esc(p.sku) + '" label="' + esc(p.product) + '"></option>').join('');
  const add = w ? section('Add a special offer', 'Choose one kind: a special price for a product, a store discount, or free shipping. (Blocking a product for a customer is under Customer rules > Blocked products.)',
    '<form class="form" method="post" action="/deals/add">' + csrfField(ctx) +
    '<label class="wide">Customer, a customer group, or ALL<span>Start typing the e-mail address or the company name, then pick from the list. ALL = every approved customer (a store discount only). GROUP: name = the customers of a group.</span><input class="fld" name="email" list="custlist" required autocomplete="off" maxlength="120" placeholder="e.g. campione, ALL, or GROUP: Restaurants"><datalist id="custlist">' + cust + '</datalist></label>' +
    '<label>Product<span>for a special price: type the SKU or the name</span><input class="fld" name="sku" list="prodlist" autocomplete="off" maxlength="120" placeholder="empty = no product"><datalist id="prodlist">' + prods + '</datalist></label>' +
    '<label>Full box, price per kg<input class="fld" name="perKg" inputmode="decimal" maxlength="9" placeholder="e.g. 17.50"></label>' +
    '<label>Repacked, price per kg<input class="fld" name="packKg" inputmode="decimal" maxlength="9" placeholder="e.g. 21.00"></label>' +
    '<label>Store discount, %<span>whole order, no product</span><input class="fld" name="store" inputmode="decimal" maxlength="5" placeholder="e.g. 10"></label>' +
    '<label class="chk"><input type="checkbox" name="shipping" value="yes">Free shipping (no product, no prices)</label>' +
    '<label>Valid from<span>empty = today</span><input class="fld" type="date" name="from"></label><label>Valid until<span>empty = no end</span><input class="fld" type="date" name="until"></label>' +
    '<div class="wide"><button class="btn red small" type="submit">Review the offer</button></div></form>') : '';
  return '<section class="tiles">' + tile('Lines', r.totals.lines) + tile('Active', r.totals.active) + tile('Expired', r.totals.expired) + tile('Errors', r.totals.problems) + '</section>' +
    r.notes.map((n) => '<div class="note">' + esc(n) + '</div>').join('') + add +
    section('Customer groups', 'A group is one row in the sheet tab "Customer groups": the name and the login e-mails. Use GROUP: name instead of a customer. Change the e-mails there and every line that uses the group follows at the next sync.',
      table(['Group', 'Customers', 'E-mails'], r.cgroups.map((g) => '<tr>' + cell('<b>' + esc(g.name) + '</b>') + cell(esc(g.count)) + cell('<span class="hint">' + esc(g.emails) + '</span>') + '</tr>').join(''), 'No customer groups yet. In the sheet menu run "Customer groups: create the tab".')) +
    section('Special offers per customer', w ? 'Remove asks for confirmation first.' : 'Special prices, store discounts and free shipping', table(['Customer', 'Offer', 'SKU', 'Full box per kg', 'Repacked per kg', 'Valid from', 'Valid until', 'Status'].concat(w ? ['Remove'] : []), rows, 'No special offers.'));
}
function bodyBlocked(d, ctx) {
  const r = d.deals, b = r.blockedTotals, w = !!ctx.canWrite;
  const rows = r.blocked.map((x) => '<tr>' + cell(esc(x.email)) + cell('<b>' + esc(x.kind) + '</b>') + cell(x.group ? 'Group: <b>' + esc(x.group) + '</b><div class="hint">' + esc(x.count) + ' products</div>' : esc(x.sku)) + cell(esc(x.from)) + cell(esc(x.until)) + stCell(x.st) +
    (w ? cell('<form class="inl" method="post" action="/blocked/remove">' + csrfField(ctx) + hid('email', x.email) + hid('sku', x.sku) + hid('store', x.kind) + '<button class="btn small plain" type="submit">Remove</button></form>') : '') + '</tr>').join('');
  const cust = r.cgroups.map((g) => '<option value="GROUP: ' + esc(g.name) + '" label="Group of ' + esc(g.count) + ' customers"></option>').join('') + d.customers.approved.map((c) => '<option value="' + esc(c.email) + '" label="' + esc(c.company) + '"></option>').join('');
  const prods = d.pricing.list.map((p) => '<option value="' + esc(p.sku) + '" label="' + esc(p.product) + '"></option>').join('');
  const grp = r.groups.map((g) => '<option value="GROUP: ' + esc(g.name) + '" label="Group of ' + esc(g.count) + ' products"></option>').join('');
  const add = w ? section('Block a product for a customer', 'Choose the customer, then one product or a whole group. The customer cannot buy it; you see a summary first.',
    '<form class="form" method="post" action="/blocked/add">' + csrfField(ctx) +
    '<label class="wide">Customer or customer group<span>Start typing the e-mail address or the company name, then pick from the list, or pick a customer group (GROUP: ...)</span><input class="fld" name="email" list="custlist" required autocomplete="off" maxlength="120" placeholder="e.g. campione or GROUP: Restaurants"><datalist id="custlist">' + cust + '</datalist></label>' +
    '<label class="wide">Product or group<span>type the SKU or the name' + (r.groups.length ? ', or pick a group (GROUP: ...)' : '') + '</span><input class="fld" name="sku" list="prodlist" required autocomplete="off" maxlength="120" placeholder="e.g. FD100 or GROUP: Premium fruit"><datalist id="prodlist">' + prods + grp + '</datalist></label>' +
    '<label>What the customer sees<select class="sel" name="block"><option value="soldout">SOLD OUT: the product is shown, but cannot be bought</option><option value="hidden">HIDDEN: the product is not shown at all</option></select></label>' +
    '<label>Valid from<span>empty = today</span><input class="fld" type="date" name="from"></label><label>Valid until<span>empty = no end</span><input class="fld" type="date" name="until"></label>' +
    '<div class="wide"><button class="btn red small" type="submit">Review the block</button></div></form>') : '';
  const groups = section('Product groups', 'A group is one row in the sheet tab "Product groups": the name and the SKUs. Change the SKUs there and every line that uses the group follows at the next sync.',
    table(['Group', 'Products', 'SKUs'], r.groups.map((g) => '<tr>' + cell('<b>' + esc(g.name) + '</b>') + cell(esc(g.count)) + cell('<span class="hint">' + esc(g.skus) + '</span>') + '</tr>').join(''), 'No groups yet. In the sheet menu run "Product groups: create the tab".'));
  return '<section class="tiles">' + tile('Lines', b.lines) + tile('Active', b.active) + tile('Hidden', b.hidden) + tile('Errors', b.problems) + '</section>' +
    r.notes.map((n) => '<div class="note">' + esc(n) + '</div>').join('') + add +
    section('Blocked products per customer', w ? 'Remove asks for confirmation first.' : 'What each customer cannot buy', table(['Customer', 'Shown as', 'Product or group', 'Valid from', 'Valid until', 'Status'].concat(w ? ['Remove'] : []), rows, 'No blocked products.')) + groups;
}
function bodyMapping(d) {
  const r = d.mapping, rows = r.list.map((x) => '<tr>' + cell('<b>' + esc(x.sku) + '</b><div class="hint">' + esc(x.product) + '</div>') + cell(esc(x.item) || '<span class="hint">-</span>') + cell(esc(x.qboSku)) + cell(esc(x.multiplier)) + stCell(x.st) + '</tr>').join('');
  return '<section class="tiles">' + tile('SKUs', r.totals.skus) + tile('Mapped', r.totals.ok) + tile('Need attention', r.totals.open, 'no QuickBooks item yet') + '</section>' +
    r.notes.map((n) => '<div class="note">' + esc(n) + '</div>').join('') +
    section('Shopify SKU to QuickBooks item', 'Read only. You fill in the QuickBooks item names in the sheet (tab "QBO mapping"); this page shows what is still missing. Problems first.',
      table(['Shopify SKU', 'QuickBooks item', 'QuickBooks SKU', 'Multiplier', 'Status'], rows, 'The mapping is empty.'));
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
const hid = (n, v) => '<input type="hidden" name="' + esc(n) + '" value="' + esc(v) + '">';
const csrfField = (ctx) => hid('csrf', ctx.csrf || '');
function bodyStock(d, ctx) {
  const r = d.stock, w = !!ctx.canWrite;
  const rows = r.list.map((x) => '<tr>' + cell('<b>' + esc(x.product) + '</b><div class="hint">' + esc(x.variant) + '</div>') + cell(esc(x.sku)) + cell(esc(x.qty)) + cell(esc(x.applied)) + cell(esc(x.policy)) + stCell(x.st) +
    (w ? cell('<form class="inl" method="post" action="/stock/save">' + csrfField(ctx) + hid('sku', x.sku) + hid('expected', x.qty) + '<input class="qty" name="qty" value="' + esc(x.qty) + '" inputmode="numeric" pattern="[0-9]*" maxlength="7" aria-label="New quantity of ' + esc(x.sku) + '"><button class="btn small" type="submit">Change</button></form>') : '') + '</tr>').join('');
  return '<section class="tiles">' + tile('Items', r.totals.items) + tile('Changes waiting', r.totals.waiting, 'typed in the sheet, not pushed yet') + tile('Not applied', r.totals.notApplied, 'Shopify refused the change') + tile('Out of stock', r.totals.out) + '</section>' +
    r.notes.map((n) => '<div class="note">' + esc(n) + '</div>').join('') +
    section('Stock by item', w ? 'Type a new quantity and press Change. You see a summary first, then it goes into the sheet and into Shopify.' : 'Quantity = the sheet. Last applied = what Shopify had at the last sync. Problems first.',
      table(['Product', 'SKU', 'Quantity (sheet)', 'Last applied', 'Allow at 0', 'Status'].concat(w ? ['Change'] : []), rows));
}
function bodySkus(d, ctx) {
  const r = d.skus, w = !!ctx.canWrite && r.setup;
  const rows = r.list.map((x) => {
    let edit = '';
    if (w && x.isBox) {
      const opts = r.warehouses.map((n) => '<option value="' + esc(n) + '"' + ((x.warehouse || r.own) === n ? ' selected' : '') + '>' + esc(n) + '</option>').join('');
      edit = '<form class="inl" method="post" action="/skus/save">' + csrfField(ctx) + hid('sku', x.sku) + hid('expectedWarehouse', x.warehouse) + hid('expectedPartner', x.partnerSku) +
        '<select class="sel" name="warehouse" aria-label="Warehouse of ' + esc(x.sku) + '">' + opts + '</select><input class="fld" name="partnerSku" value="' + esc(x.partnerSku) + '" maxlength="40" placeholder="Partner SKU" autocomplete="off" aria-label="Partner SKU of ' + esc(x.sku) + '"><button class="btn small" type="submit">Save</button></form>';
    }
    return '<tr>' + cell('<b>' + esc(x.product) + '</b><div class="hint">' + esc(x.variant) + '</div>') + cell(esc(x.sku)) + cell(x.kg ? esc(x.kg) + ' kg' : '<span class="hint">-</span>') + cell(esc(x.qty)) +
      cell(esc(x.warehouse || r.own) + (x.partnerSku ? '<div class="hint">Partner SKU: ' + esc(x.partnerSku) + '</div>' : '')) + stCell(x.st) + (w ? cell(edit) : '') + '</tr>';
  }).join('');
  return '<section class="tiles">' + tile('SKUs', r.totals.items) + tile('Full boxes', r.totals.boxes) + tile('Ship from a partner', r.totals.external) + tile('Need attention', r.totals.problems, 'missing partner SKU or box size') + '</section>' +
    r.notes.map((n) => '<div class="note">' + esc(n) + '</div>').join('') +
    section('All SKUs', w ? 'Choose the warehouse of a full box, type the SKU that warehouse uses, press Save. You see a summary first. Repacked items always ship from your own warehouse.' : 'The box size comes from the Boxes tab, the quantity from the Stock tab. Problems first.',
      table(['Product', 'SKU', 'Box size', 'Quantity', 'Warehouse', 'Status'].concat(w ? ['Change'] : []), rows));
}
function bodyPricing(d, ctx) {
  const r = d.pricing, w = !!ctx.canWrite, R = r.rules;
  const tierCell = (x, i, t) => {
    const T = x.tiers[t], tag = x.manualTiers[t] ? '<em class="tag">typed</em>' : '';
    const inner = '<b>TIER ' + (t + 1) + tag + '</b><span>1 kg: ' + esc(T.breaks[0] || '-') + '</span><span>Full box: ' + esc(T.box || '-') + '</span>';
    return '<div class="tierbtn static">' + inner + '</div>';
  };
  const rows = r.list.map((x, i) => '<tr>' + cell('<b>' + esc(x.product) + '</b>') + cell(esc(x.sku)) + [0, 1, 2].map((t) => cell(tierCell(x, i, t))).join('') + cell(chip(x.st.state, /^OK/.test(x.st.text) ? 'OK, in Shopify' : String(x.st.text || STATE_LABEL[x.st.state]).slice(0, 60))) +
    (w ? cell('<a class="btn small" href="#m' + i + '" aria-label="Edit the prices of ' + esc(x.sku) + '">Edit</a>') : '') + '</tr>').join('');

  // the rules at the top
  let rules;
  if (!R.exists) rules = section('Price rules', 'Not set up yet', '<div class="form"><div class="wide ro">The prices are still typed one by one. To calculate them from two full box prices, run once in the sheet: B2B Sync > Tier prices: calculate all prices from the 2 full box prices. This section then shows the rules.</div></div>');
  else {
    const fields = RULE_FIELDS.map((f, i) => '<div class="rule"><label for="r' + i + '">' + esc(f.label) + ' <span>(' + esc(f.unit) + ')</span></label>' +
      (w ? '<input class="fld" id="r' + i + '" name="r' + i + '" value="' + esc(R.values[i] || '') + '" inputmode="decimal" maxlength="8" autocomplete="off">' + hid('x' + i, R.values[i] || '') : '<div class="rv">' + esc(R.values[i] || 'empty') + '</div>') + '<p class="help">' + esc(f.help) + '</p></div>').join('');
    rules = section('Price rules', w ? 'Change a number and press "Review the changes". You see the effect before anything is written.' : 'The numbers behind the calculated prices',
      (w ? '<form method="post" action="/rules/save">' + csrfField(ctx) : '<div>') + '<div class="rules">' + fields + '</div>' +
      (w ? '<div class="form"><div class="wide"><button class="btn red small" type="submit">Review the changes</button></div></div></form>' : '</div>') +
      '<div class="form"><div class="wide ro">How it works: you type only the full box price of TIER 1 and of TIER 3 for each product. TIER 1 repacked = TIER 1 full box + surcharge. TIER 3 repacked = TIER 3 full box + the surcharge of the quantity. TIER 2 full box = TIER 3 full box x multiplier, rounded up to 10 cents; TIER 2 repacked = TIER 2 full box + the surcharge of the quantity.</div></div>');
  }
  const push = w && r.totals.waiting ? '<section class="card sec"><div class="sech"><h2>' + r.totals.waiting + ' product(s) with prices that are not in Shopify yet</h2><span class="hint">Look at the rows with the status "Changed" in the table, then push.</span></div>' +
    '<form class="form" method="post" action="/pricing/push">' + csrfField(ctx) + '<div class="wide"><button class="btn red small" type="submit">Push the changed prices to Shopify</button></div></form></section>' : '';

  // the Edit pop-ups: one per product, opened with the Edit button (no script: the address #m3 opens the pop-up of the 4th product)
  const modals = w ? r.list.map((x, i) => {
    const tierFields = [0, 1, 2].map((t) => {
      const cells = [0, 1, 2, 3, 4, 5].filter((j) => !(t === 0 && j >= 1 && j <= 5) && !(t === 2 && j === 5)).map((j) => { const k = t * 6 + j;
        return '<label>' + (j === 5 ? 'Full box, per kg' : 'From ' + BREAK_LABELS_TXT[j]) + '<input class="fld" name="v' + k + '" value="' + esc(x.raw[k]) + '" inputmode="decimal" maxlength="9" autocomplete="off"></label>'; }).join('');
      return '<h3>TIER ' + (t + 1) + (t === 0 ? ' (repacked 1 kg)' : '') + '</h3><div class="mgrid">' + cells + '</div>';
    }).join('');
    return '<div class="modal" id="m' + i + '" role="dialog" aria-label="Edit the prices of ' + esc(x.sku) + '"><a class="mback" href="#close" aria-label="Close"></a>' +
      '<form class="mbox" method="post" action="/pricing/save">' + csrfField(ctx) + hid('sku', x.sku) + x.raw.map((v, k) => hid('e' + k, v)).join('') +
      '<h2>' + esc(x.product) + ' (' + esc(x.sku) + ')</h2>' +
      '<div class="mgrid two"><label>TIER 1: full box, per kg<input class="fld" name="t1" value="' + esc(x.raw[5]) + '" inputmode="decimal" maxlength="9" autocomplete="off"></label>' +
      '<label>TIER 3: full box, per kg<input class="fld" name="t3" value="' + esc(x.raw[17]) + '" inputmode="decimal" maxlength="9" autocomplete="off"></label></div>' +
      '<input type="checkbox" class="autochk" id="a' + i + '" name="auto" value="yes"' + (x.auto ? ' checked' : '') + '><label class="chk" for="a' + i + '">Use the automated formulas</label>' +
      '<p class="ro autoinfo">All other prices (TIER 1 repacked, TIER 2, TIER 3 repacked) are calculated from these two prices with the rules at the top of the page' + (x.anyFx && !x.auto ? '. This product has typed prices: they go back to the formula' : '') + '.</p>' +
      '<div class="manual"><p class="ro">Untick the box to type your own numbers. Only the prices you change are replaced; every other price keeps its formula.</p>' + tierFields + '</div>' +
      '<div class="mrow"><button class="btn red small" type="submit">Review the changes</button><a class="btn small" href="#close">Cancel</a></div></form></div>';
  }).join('') : '';

  return '<section class="tiles">' + tile('Products', r.totals.items) + tile('Calculated by formula', r.totals.auto) + tile('Status OK', r.totals.ok) + tile('Not in Shopify yet', r.totals.waiting) + '</section>' +
    r.notes.map((n) => '<div class="note">' + esc(n) + '</div>').join('') + rules + push +
    section('Prices per kg, EUR', w ? 'Press Edit to change the prices of one product.' : 'Per product and tier. The other breaks are in the sheet tab Pricing all tiers', table(['Product', 'SKU', 'Tier 1', 'Tier 2', 'Tier 3', 'Status'].concat(w ? ['Edit'] : []), rows)) + modals;
}
function bodyConfirm(ctx) {
  const c = ctx.confirm;
  return '<section class="card sec confirm"><p><b>' + esc(c.sentence) + '</b></p>' + (c.lines && c.lines.length ? '<ul>' + c.lines.map((l) => '<li>' + esc(l) + '</li>').join('') + '</ul>' : '') +
    '<form method="post" action="' + esc(c.action) + '">' + csrfField(ctx) + hid('confirm', '1') + Object.entries(c.fields).map(([k, v]) => hid(k, v)).join('') +
    '<div class="row"><button class="btn red" type="submit">Yes, do it</button><a class="btn" href="' + esc(c.cancel) + '">Cancel</a></div></form>' +
    '<p class="ro" style="margin-top:14px">It is written into the sheet and pushed to Shopify. The sheet keeps the record and the Log tab gets a line with your e-mail address.</p></section>';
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
  if (d.deals.blockedTotals.problems) items.push('<li>' + chip('bad', 'Blocked products') + ' <a href="' + href('blocked') + '">' + d.deals.blockedTotals.problems + ' blocked-product line(s) with an error</a></li>');
  if (d.deals.totals.problems) items.push('<li>' + chip('bad', 'Special offers') + ' <a href="' + href('deals') + '">' + d.deals.totals.problems + ' special offer line(s) with an error</a></li>');
  if (c.withIssues) items.push('<li>' + chip('warn', 'Products') + ' <a href="' + href('newproduct') + '">' + c.withIssues + ' product(s) with something missing</a></li>');
  return '<section class="tiles">' + tile('Waiting for approval', cu.pending) + tile('Held orders', o.open) + tile('Still to ship', sh.open, sh.ready + ' ready for approval') + tile('Stock changes waiting', s.waiting + s.notApplied) + tile('Products with something missing', c.withIssues) + '</section>' +
    section('Needs your attention', items.length ? '' : 'Nothing right now', '<ul class="list">' + (items.join('') || '<li>All clear.</li>') + '</ul>');
}

export function renderPage(name, ctx) {
  const { user, fetchedAt, demo, inlineCss, show } = ctx;
  const navOn = ctx.navOn || name;
  const q = demo ? '' : cleanQuery(ctx.q);
  const searched = applySearch(name, ctx.data, q);
  const data = searched.data;
  const href = (n) => (demo ? n + '.html' : (n === 'overview' ? '/' : '/' + n));
  const t = TITLES[name] || TITLES.overview;
  const badge = { customers: data.customers.totals.pending, held: data.orders.totals.open, blocked: data.deals.blockedTotals.problems, mapping: data.mapping.totals.open };
  const nav = NAV.map(([h, items]) => '<div class="navh">' + esc(h) + '</div>' + items.map(([k, l]) => '<a class="nav' + (k === navOn ? ' on' : '') + '" href="' + href(k) + '"><span>' + esc(l) + '</span>' + (badge[k] ? '<b>' + badge[k] + '</b>' : '') + '</a>').join('')).join('');
  const notes = (name === 'newproduct' ? data.completeness.notes : []).map((n) => '<div class="note">' + esc(n) + '</div>').join('');
  const body = { overview: () => bodyOverview(data, href), customers: () => bodyCustomers(data), orders: () => bodyOrders(data), held: () => bodyHeld(data), stock: () => bodyStock(data, ctx), skus: () => bodySkus(data, ctx), pricing: () => bodyPricing(data, ctx), deals: () => bodyDeals(data, ctx), blocked: () => bodyBlocked(data, ctx), mapping: () => bodyMapping(data), confirm: () => bodyConfirm(ctx), shipments: () => bodyShipments(data), activity: () => bodyActivity(data), newproduct: () => bodyNewProduct(data, show) }[name]();
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(t[0]) + '</title>' +
    (inlineCss ? '<style>' + CSS + '</style>' : '<link rel="stylesheet" href="/app.css?v=' + CSS_VERSION + '">') + '</head><body><div class="shell">' +
    '<aside class="side"><div class="brand">Bulk &amp; Tasty<span>' + (ctx.canWrite ? 'Dashboard' : 'Dashboard, read only') + '</span></div>' + (ctx.why ? '<div class="why">' + esc(ctx.why) + '</div>' : '') + nav +
    (demo ? '<div class="who">Example data only.</div>' : '<div class="who">' + (user ? esc(user) + '<br>' : '') + '<a href="/logout">Sign out</a></div>') + '</aside>' +
    '<main class="main"><header><div><h1>' + esc(t[0]) + '</h1><div class="sub">' + esc(t[1]) + (demo ? ' <b>Example data.</b>' : '') + '</div></div>' +
    '<div class="bar">' + (demo || !isSearchable(name) ? '' : '<form class="search" method="get" action="' + href(name) + '" role="search"><input type="search" name="q" value="' + esc(q) + '" placeholder="Search SKU, product, customer, order..." aria-label="Search this page" maxlength="100" autocomplete="off"><button class="btn red" type="submit">Search</button></form>') +
    '<span>Read ' + esc(fetchedAt) + '</span>' + (demo ? '' : '<a class="btn" href="' + href(name) + '?refresh=1' + (q ? '&amp;q=' + encodeURIComponent(q) : '') + '">Refresh</a>') + '</div></header>' +
    (ctx.flash ? '<div class="' + (ctx.flash.k === 'ok' ? 'okmsg' : 'note') + '" role="status">' + esc(ctx.flash.m) + '</div>' : '') + notes + (q && searched.shown !== null ? '<p class="found">' + (searched.shown ? 'Showing <b>' + searched.shown + '</b> of ' + searched.total + ' for "' + esc(q) + '".' : 'Nothing found for "<b>' + esc(q) + '</b>".') + ' <a href="' + href(name) + '">Clear search</a></p>' : '') + body.split('__SELF__').join(href(name)) + '</main></div></body></html>';
}

export const loginPage = (msg) => '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sign in</title><link rel="stylesheet" href="/app.css"></head><body>' +
  '<div class="card login"><h1 style="font-size:22px">Bulk &amp; Tasty dashboard</h1><p class="sub">Only approved Google accounts can enter.</p>' + (msg ? '<div class="note">' + esc(msg) + '</div>' : '') +
  '<a class="btn red" href="/login">Sign in with Google</a></div></body></html>';
