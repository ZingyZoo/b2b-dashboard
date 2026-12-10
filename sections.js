// The other pages of the dashboard: customers, orders, stock, shipments, overview. Pure logic, READ ONLY.
// Data minimisation: no names of people, e-mail addresses, phone numbers or street addresses are ever put into a report.
import { statusState } from './completeness.js';

const txt = (r, i) => (r && r[i] != null ? String(r[i]).trim() : '');
const rows = (t) => (Array.isArray(t) ? t.slice(1) : []);
const state = (s, text) => ({ state: s, text });

// ---------- Customers (tabs 1 Pending approval, 2 Approved customers, Blocked customers; columns as in the Apps Script) ----------
function viesState(t) {
  if (!t) return state('off', 'not checked');
  if (/invalid|not valid|fail|error|unavailable/i.test(t)) return state('bad', t);
  if (/valid|ok/i.test(t)) return state('ok', t);
  return state('warn', t);
}
// The result of the sheet's setup check. READY TO ORDER = the customer can order: green when nothing else follows, yellow when notes follow after a "|"
// (the old note "E-mail NOT sent: Customer account already enabled" is only information). A READY line is never red. WAITING is yellow, NOT READY red.
function setupState(t) {
  const s = String(t || '').trim();
  if (!s) return state('off', '');
  if (/^READY TO ORDER/i.test(s)) {
    const notes = s.split('|').slice(1).map((x) => x.trim()).filter((x) => x && !/^E-mail NOT sent: Customer account already enabled/i.test(x));
    return state(notes.length ? 'warn' : 'ok', s);
  }
  if (/^NOT READY/i.test(s)) return state('bad', s);
  return statusState(s);
}
function mailState(t) {
  if (!t) return state('off', '');
  if (/already (active|enabled)/i.test(t)) return state('ok', t);       // the customer activated his account earlier: he can log in, no e-mail is needed
  if (/not sent|fail|error|already enabled/i.test(t)) return state('warn', t);
  if (/pending/i.test(t)) return state('warn', t);
  if (/sent/i.test(t)) return state('ok', t);
  return state('off', t);
}
export function customersReport(tabs) {
  const map = (t) => rows(t).filter((r) => txt(r, 0)).map((r) => ({
    contact: (txt(r, 2) + ' ' + txt(r, 3)).trim(), email: txt(r, 0), market: txt(r, 15), viesName: txt(r, 16), note: txt(r, 9), synced: txt(r, 10),
    company: txt(r, 1), vat: txt(r, 4), vies: viesState(txt(r, 5)), treatment: txt(r, 6), status: txt(r, 7) || 'pending', tier: txt(r, 8),
    setup: txt(r, 11) ? setupState(txt(r, 11)) : state('off', ''), mail: mailState(txt(r, 18)), nameCheck: txt(r, 17) ? statusState(txt(r, 17)) : state('off', ''),
  }));
  const pending = map(tabs['1 Pending approval']).filter((c) => !/^approved$/i.test(c.status));
  const approved = map(tabs['2 Approved customers']);
  const blocked = map(tabs['Blocked customers']);
  return { pending, approved, blocked, notes: ['1 Pending approval', '2 Approved customers'].filter((t) => !Array.isArray(tabs[t])).map((t) => 'The tab "' + t + '" was not found in the sheet.'),
    totals: { pending: pending.length, approved: approved.length, blocked: blocked.length,
      needsAttention: approved.filter((c) => c.setup.state === 'bad' || c.mail.state === 'warn').length } };
}

// ---------- Orders (tabs Held orders, Invoice log: written by the invoicing service) ----------
export function ordersReport(tabs) {
  const held = rows(tabs['Held orders']).filter((r) => txt(r, 1)).map((r) => ({ time: txt(r, 0), order: txt(r, 1), why: txt(r, 2), vat: txt(r, 3), total: txt(r, 4), done: /^done/i.test(txt(r, 5)) }));
  const log = rows(tabs['Invoice log']).filter((r) => txt(r, 1)).map((r) => ({ time: txt(r, 0), order: txt(r, 1), mode: txt(r, 2), customer: txt(r, 3), lines: txt(r, 4), total: txt(r, 5), date: txt(r, 6), number: txt(r, 7) })).reverse();
  return { heldOpen: held.filter((h) => !h.done).reverse(), heldDone: held.filter((h) => h.done).length, heldDoneList: held.filter((h) => h.done).reverse().slice(0, 30), log: log.slice(0, 40),
    notes: ['Held orders', 'Invoice log'].filter((t) => !Array.isArray(tabs[t])).map((t) => 'The tab "' + t + '" does not exist yet (it is created when the invoicing service writes to it).'),
    totals: { open: held.filter((h) => !h.done).length, invoiced: log.filter((l) => l.number).length } };
}

// ---------- Stock (tab 4 Stock) ----------
export function stockReport(tabs) {
  const list = rows(tabs['4 Stock']).filter((r) => txt(r, 0)).map((r) => {
    const qty = txt(r, 3), pol = txt(r, 4), aq = txt(r, 9), ap = txt(r, 10), res = txt(r, 5);
    let st;
    if (/^not applied/i.test(res)) st = state('bad', 'Not applied: ' + res.replace(/^not applied:?\s*/i, ''));
    else if (aq === '' && qty === '') st = state('off', 'Stock not tracked in Shopify');
    else if (qty !== aq || pol !== ap) st = state('warn', 'Change waiting to be pushed');
    else if (qty === '0' && /^no/i.test(pol)) st = state('off', 'Out of stock');
    else st = state('ok', 'In sync');
    return { sku: txt(r, 0), product: txt(r, 1), variant: txt(r, 2), qty, applied: aq, policy: pol, st };
  });
  const rank = { bad: 0, warn: 1, off: 2, ok: 3 };
  list.sort((a, b) => rank[a.st.state] - rank[b.st.state] || a.product.localeCompare(b.product));
  return { list, notes: Array.isArray(tabs['4 Stock']) ? [] : ['The tab "4 Stock" was not found in the sheet.'],
    totals: { items: list.length, waiting: list.filter((x) => x.st.state === 'warn').length, notApplied: list.filter((x) => x.st.state === 'bad').length, out: list.filter((x) => x.st.text === 'Out of stock').length } };
}

// ---------- Mapping: Shopify SKU -> QuickBooks item (tab QBO mapping, read only) ----------
export function mappingReport(tabs) {
  const t = tabs['QBO mapping'];
  const list = rows(t).filter((r) => txt(r, 0)).map((r) => {
    const status = txt(r, 5), item = txt(r, 2);
    const st = !item ? state('warn', status || 'QuickBooks item name missing') : /^ok/i.test(status) ? state('ok', status) : /^(new|missing|not|error|check)/i.test(status) ? state('warn', status) : state('ok', status || 'OK');
    return { sku: txt(r, 0), product: txt(r, 1), item, qboSku: txt(r, 3), multiplier: txt(r, 4), note: txt(r, 6), st };
  });
  const rank = { bad: 0, warn: 1, ok: 2, off: 3 };
  list.sort((a, b) => rank[a.st.state] - rank[b.st.state] || a.sku.localeCompare(b.sku));
  return { list, notes: Array.isArray(t) ? [] : ['The tab "QBO mapping" was not found in the sheet.'],
    totals: { skus: list.length, ok: list.filter((x) => x.st.state === 'ok').length, open: list.filter((x) => x.st.state !== 'ok').length } };
}

// ---------- SKU list: every Shopify SKU with kg per box, quantity and warehouse (tabs 4 Stock column M, Warehouses, Warehouse SKU mapping, Boxes) ----------
const BOX_END = '-BOX';
export function skuReport(tabs) {
  const whTab = tabs['Warehouses'], mapTab = tabs['Warehouse SKU mapping'];
  const names = [], seen = new Set();
  rows(whTab).forEach((r) => { const n = txt(r, 0); if (n && !seen.has(n.toLowerCase()) && names.length < 50) { seen.add(n.toLowerCase()); names.push(n); } });
  const own = names[0] || 'Own warehouse';
  const kgBy = {};                                             // box size always from the Boxes tab: by the 1 kg SKU and by the box SKU
  rows(tabs['Boxes']).forEach((r) => { const kg = txt(r, 2); if (txt(r, 0)) kgBy[txt(r, 0)] = kg; if (txt(r, 6)) kgBy[txt(r, 6)] = kg; });
  const map = {};
  rows(mapTab).forEach((r) => { if (txt(r, 0)) map[txt(r, 0)] = { partner: txt(r, 2), status: txt(r, 3) }; });
  const setup = Array.isArray(whTab) && Array.isArray(mapTab);
  const list = rows(tabs['4 Stock']).filter((r) => txt(r, 0)).map((r) => {
    const sku = txt(r, 0), isBox = sku.endsWith(BOX_END), raw = txt(r, 12), wh = !raw || raw === own ? '' : raw;
    const kg = kgBy[sku] || '';
    const m = map[sku] || { partner: '', status: '' };
    let st;
    if (!isBox) st = state('off', 'Repacked: own warehouse');
    else if (!wh) st = state('ok', 'Own warehouse');
    else if (!names.includes(wh)) st = state('bad', 'Warehouse is not in the Warehouses tab');
    else if (/used twice/i.test(m.status)) st = state('bad', 'Partner SKU is used twice');
    else if (!m.partner || /missing/i.test(m.status)) st = state('warn', 'Partner SKU missing');
    else if (!kg) st = state('warn', 'Box size not in the Boxes tab');
    else st = state('ok', 'Ships from the partner');
    return { sku, product: txt(r, 1), variant: txt(r, 2), qty: txt(r, 3), kg, isBox, warehouse: wh, partnerSku: wh ? m.partner : '', st };
  });
  const rank = { bad: 0, warn: 1, ok: 2, off: 3 };
  list.sort((a, b) => rank[a.st.state] - rank[b.st.state] || a.product.localeCompare(b.product) || a.sku.localeCompare(b.sku));
  return { list, own, warehouses: names, setup,
    notes: Array.isArray(tabs['4 Stock']) ? (setup ? [] : ['The warehouse tabs do not exist yet. In the sheet run the menu "B2B Sync > Warehouses: set up the warehouse list and the partner SKU mapping" once.']) : ['The tab "4 Stock" was not found in the sheet.'],
    totals: { items: list.length, boxes: list.filter((x) => x.isBox).length, external: list.filter((x) => x.warehouse).length, problems: list.filter((x) => x.st.state === 'bad' || x.st.state === 'warn').length } };
}

// ---------- Shipments (the separate sheet "New shipments"; header row 1, found by the header texts) ----------
const SH_HEADERS = { order: 'Shopify order', invoice: 'Invoice number', lots: 'Lots from SOS', company: 'Company', city: 'City', country: 'Country', products: 'Products to prepare',
  kg: 'Ordered (kg)', courier: 'Courier', extOn: 'External courier (YES)', ready: 'Ready?', approve: 'APPROVE', status: 'Zaslat status', tracking: 'Tracking number', extTracking: 'External tracking number' };
export function shipmentsReport(tabs) {
  const t = tabs['New shipments'];
  if (!Array.isArray(t) || !t.length) return { notes: [Array.isArray(t) ? 'The sheet "New shipments" is empty.' : 'The shipments sheet is not connected (set SHIPMENTS_SHEET_ID) or has no tab "New shipments".'], warehouses: [], totals: { open: 0, ready: 0, missing: 0, shipped: 0 } };
  const head = t[0].map((h) => String(h).trim()), at = {};
  Object.entries(SH_HEADERS).forEach(([k, label]) => { at[k] = head.indexOf(label); });
  const g = (r, k) => (at[k] >= 0 ? txt(r, at[k]) : '');
  const all = t.slice(1).filter((r) => g(r, 'order')).map((r) => {
    const tracking = g(r, 'tracking') || g(r, 'extTracking'), ready = g(r, 'ready'), approve = g(r, 'approve');
    let st;
    if (tracking) st = state('ok', 'Shipped, tracking ' + tracking);
    else if (/^sent|^sending|exported|onpickup|intransit/i.test(g(r, 'status')) || approve === 'APPROVED') st = state('warn', 'Approved: ' + (g(r, 'status') || 'waiting for Zaslat'));
    else if (ready === 'READY') st = state('warn', 'Ready, waiting for your approval');
    else st = state('bad', ready || 'Not complete');
    return { order: g(r, 'order'), invoice: g(r, 'invoice'), lots: g(r, 'lots') ? 'yes' : 'no', company: g(r, 'company'), place: [g(r, 'city'), g(r, 'country')].filter(Boolean).join(', '),
      products: g(r, 'products'), kg: g(r, 'kg'), courier: g(r, 'extOn') === 'YES' ? 'external' : g(r, 'courier'), st };
  });
  // Warehouse 1 = your own warehouse (everything in this sheet). More warehouses come later, each with its own list.
  const wh = [{ id: 1, name: 'Warehouse 1 (own)', items: all }];
  return { warehouses: wh, notes: [], totals: { open: all.filter((x) => x.st.state !== 'ok').length, ready: all.filter((x) => /^Ready/.test(x.st.text)).length,
    missing: all.filter((x) => x.st.state === 'bad').length, shipped: all.filter((x) => x.st.state === 'ok').length } };
}

// ---------- Pricing (tab Pricing all tiers: per tier 5 quantity breaks, then the full box price per kg; status after the 3 tiers) ----------
const BREAKS = [1, 4, 8, 12, 15];
const EXPECT_FX = [0, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];     // the cells that are formulas in a calculated row (the full box cells of TIER 1 and TIER 3 are typed)
export function pricingReport(tabs) {
  const t = tabs['Pricing all tiers'], fx = tabs['Pricing all tiers (formulas)'];
  const money = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n.toFixed(2) : ''; };
  const body = Array.isArray(t) ? t.slice(1) : [];
  const list = body.map((r, i) => ({ r, f: Array.isArray(fx) ? fx[i + 1] || [] : null })).filter(({ r }) => txt(r, 0)).map(({ r, f }) => {
    const tiers = [0, 1, 2].map((ti) => { const o = 2 + ti * 6; return { breaks: BREAKS.map((b, i) => money(txt(r, o + i))), box: money(txt(r, o + 5)) }; });
    const miss = tiers.some((x) => !x.breaks[0]);
    const st = statusState(txt(r, 20));
    const raw = []; for (let ti = 0; ti < 3; ti++) for (let i = 0; i < 6; i++) raw.push(money(txt(r, 2 + ti * 6 + i)));
    const isF = (k) => !!f && String(f[2 + k] == null ? '' : f[2 + k]).trim().charAt(0) === '=';
    const anyFx = !!f && EXPECT_FX.some(isF), auto = anyFx && EXPECT_FX.every(isF);
    const manualTiers = [0, 1, 2].map((ti) => anyFx && !auto && (EXPECT_FX.filter((k) => Math.floor(k / 6) === ti).some((k) => !isF(k)) || (ti === 0 && [1, 2, 3, 4].some((k) => raw[k] !== ''))));
    return { sku: txt(r, 0), product: txt(r, 1), tiers, raw, auto, anyFx, manualTiers, waiting: /^changed/i.test(txt(r, 20)), st: miss && st.state === 'ok' ? state('warn', 'A price is empty') : st };
  });
  const rt = tabs['Price rules'];
  const rules = Array.isArray(rt) ? { exists: true, values: [3, 4, 5, 6, 7, 8, 9].map((n) => txt(rt[n - 1] || [], 1)) } : { exists: false, values: [] };
  return { list, breaks: BREAKS, rules, notes: Array.isArray(t) ? [] : ['The tab "Pricing all tiers" was not found in the sheet.'],
    totals: { items: list.length, ok: list.filter((x) => x.st.state === 'ok').length, problems: list.filter((x) => x.st.state !== 'ok').length, waiting: list.filter((x) => x.waiting).length, auto: list.filter((x) => x.auto).length } };
}

// ---------- Special offers (tab Special deals) ----------
export function dealsReport(tabs) {
  const t = tabs['Special deals'];
  const list = rows(t).filter((r) => txt(r, 0)).map((r) => {
    const store = txt(r, 4), sku = txt(r, 1);
    const kind = /^sold[\s_-]*out$/i.test(store) ? 'SOLD OUT' : /^hidden$/i.test(store) ? 'HIDDEN' : /^free[\s_-]*shipping$/i.test(store) ? 'Free shipping' : store ? 'Store discount ' + store + ' %' : (txt(r, 2) && txt(r, 3)) ? 'Special price: box and repacked' : txt(r, 3) ? 'Special price: repacked' : 'Special price: full box';
    return { email: txt(r, 0), kind, store, sku, perKg: txt(r, 2), packKg: txt(r, 3), from: txt(r, 5), until: txt(r, 6), st: statusState(txt(r, 12)) };
  });
  const cgroups = rows(tabs['Customer groups']).filter((r) => txt(r, 0)).map((r) => ({ name: txt(r, 0), count: new Set(txt(r, 1).toLowerCase().split(/[,;\s]+/).filter(Boolean)).size, emails: txt(r, 1) }));
  const groups = rows(tabs['Product groups']).filter((r) => txt(r, 0)).map((r) => ({ name: txt(r, 0), count: new Set(txt(r, 1).split(/[,;\s]+/).filter(Boolean)).size, skus: txt(r, 1) }));
  // SOLD OUT / HIDDEN lines have their own page (Blocked products); the prices, store discounts and free shipping stay here
  const isBlock = (x) => x.kind === 'SOLD OUT' || x.kind === 'HIDDEN';
  const blocked = list.filter(isBlock).map((x) => ({ ...x, group: /^group:/i.test(x.sku) ? x.sku.replace(/^group:\s*/i, '') : '' }));
  blocked.forEach((x) => { const g = x.group && groups.find((y) => y.name.toLowerCase() === x.group.toLowerCase()); x.count = g ? g.count : (x.group ? 0 : 1); });
  const offers = list.filter((x) => !isBlock(x));
  const tot = (l) => ({ lines: l.length, active: l.filter((x) => x.st.state === 'ok').length, problems: l.filter((x) => x.st.state === 'bad').length, expired: l.filter((x) => /expired/i.test(x.st.text)).length });
  return { list: offers, blocked, groups, cgroups, notes: Array.isArray(t) ? [] : ['The tab "Special deals" does not exist yet.'],
    totals: tot(offers), blockedTotals: { ...tot(blocked), customers: new Set(blocked.map((x) => x.email.toLowerCase())).size, hidden: blocked.filter((x) => x.kind === 'HIDDEN').length } };
}

// ---------- Activity log (tab Log: Time, Level, Message) ----------
export function activityReport(tabs) {
  const t = tabs['Log'];
  const list = rows(t).filter((r) => txt(r, 2)).map((r) => ({ time: txt(r, 0), level: txt(r, 1), msg: txt(r, 2) })).reverse().slice(0, 100);
  const lv = (l) => (/error|fail/i.test(l) ? 'bad' : /warn/i.test(l) ? 'warn' : 'off');
  list.forEach((x) => { x.st = lv(x.level); });
  return { list, notes: Array.isArray(t) ? [] : ['The tab "Log" was not found in the sheet.'], totals: { shown: list.length, errors: list.filter((x) => x.st === 'bad').length } };
}
