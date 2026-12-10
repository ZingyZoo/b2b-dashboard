// Editing: everything the dashboard checks BEFORE it asks the sheet to change something. The sheet code (Apps Script) checks it all again and has the last word.
import crypto from 'node:crypto';

export const TIER_NAMES = ['TIER 1', 'TIER 2', 'TIER 3'];
export const BREAK_LABELS = ['from 1 kg', 'from 4 kg', 'from 8 kg', 'from 12 kg', 'from 15 kg', 'full box, per kg'];
export const PRICE_CELLS = 18;      // 3 tiers x (5 breaks + the full box price per kg)

export function parseForm(body) {
  const o = {};
  for (const [k, v] of new URLSearchParams(String(body))) if (!(k in o)) o[k] = String(v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200);
  return o;
}

// A secret per session. A forged form from another site cannot know it.
export const csrfFor = (secret, sess) => crypto.createHmac('sha256', secret).update('csrf|' + sess.c).digest('base64url');
export function csrfOk(secret, sess, token) {
  if (!sess || !sess.c || !token) return false;
  const a = Buffer.from(csrfFor(secret, sess)), b = Buffer.from(String(token));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
// The browser says where a form was sent from. Only this dashboard may post to it.
export function sameOrigin(headers, baseUrl) {
  if (headers.origin) return headers.origin === baseUrl;
  const r = headers.referer;
  return !!r && (r === baseUrl || r.startsWith(baseUrl + '/'));
}

const money = (v) => /^\d{1,6}([.,]\d{1,2})?$/.test(String(v).trim()) && parseFloat(String(v).replace(',', '.')) > 0;
const norm = (v) => { const t = String(v == null ? '' : v).replace(/[^0-9,.\-]/g, '').replace(',', '.'); if (t === '') return ''; const n = parseFloat(t); return Number.isFinite(n) ? n.toFixed(2) : String(v).trim(); };
const emailOk = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
const dayOk = (d) => d === '' || (/^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d + 'T12:00:00Z')));

// ---- stock ----
export function checkStock(f) {
  if (!f.sku) return { ok: false, error: 'No SKU.' };
  if (!/^\d{1,7}$/.test(f.qty || '')) return { ok: false, error: 'The quantity must be a whole number, 0 or more.' };
  return { ok: true, sku: f.sku, qty: f.qty, expected: f.expected === undefined ? undefined : f.expected };
}

// ---- warehouse of a full box ----
export function checkWarehouse(f, own, names) {
  if (!f.sku) return { ok: false, error: 'No SKU.' };
  const wh = String(f.warehouse || '').trim();
  const target = wh === own ? '' : wh;
  if (target && !names.includes(target)) return { ok: false, error: 'Choose a warehouse from the list.' };
  const partner = String(f.partnerSku || '').trim();
  if (target) {
    if (!partner) return { ok: false, error: 'Type the SKU that the partner warehouse uses for this box.' };
    if (!/^[A-Za-z0-9][A-Za-z0-9._\-\/ ]{0,39}$/.test(partner)) return { ok: false, error: 'The partner SKU may only have letters, digits, space and . _ - / (at most 40 characters).' };
  }
  return { ok: true, sku: f.sku, warehouse: target, partnerSku: target ? partner : '', expectedWarehouse: String(f.expectedWarehouse || '').trim(), expectedPartner: String(f.expectedPartner || '').trim() };
}

// ---- special offers ----
export function checkDeal(f) {
  const d = { email: (f.email || '').toLowerCase(), sku: f.sku || '', perKg: f.perKg || '', packKg: f.packKg || '', store: '', from: f.from || '', until: f.until || '' };
  const isAll = d.email === 'all', isGroup = /^group:\s*\S/.test(d.email);                 // ALL = every approved customer (a store discount only); GROUP: name = a group of the tab Customer groups
  if (!isAll && !isGroup && !emailOk(d.email)) return { ok: false, error: 'Choose the customer.' };
  const pc = (f.store || '').replace(',', '.');
  if (f.soldout === 'yes' && f.hidden === 'yes') return { ok: false, error: 'Choose either SOLD OUT or HIDDEN, not both.' };
  if (/^group:/i.test(d.sku) && f.soldout !== 'yes' && f.hidden !== 'yes') return { ok: false, error: 'A group can only be used with SOLD OUT or HIDDEN.' };
  if (f.soldout === 'yes' || f.hidden === 'yes') {                // SOLD OUT or HIDDEN: the customer cannot buy this product (or group). A product, no prices, nothing else.
    const word = f.hidden === 'yes' ? 'HIDDEN' : 'SOLD OUT';
    if (f.shipping === 'yes' || pc !== '') return { ok: false, error: word + ' is a line of its own: leave the store discount and free shipping empty.' };
    if (!d.sku) return { ok: false, error: 'Choose the product or the group.' };
    if (d.perKg || d.packKg) return { ok: false, error: 'A ' + word + ' line has no prices: leave them empty.' };
    d.store = word;
  } else if (f.shipping === 'yes') d.store = 'FREE SHIPPING';
  else if (pc !== '') {
    const n = parseFloat(pc);
    if (!/^\d{1,2}(\.\d{1,2})?$/.test(pc) || !(n > 0 && n <= 90)) return { ok: false, error: 'The store discount must be a percentage between 0.01 and 90 with at most 2 decimals, for example 10.' };
    d.store = String(n);
  }
  if (d.store === 'SOLD OUT' || d.store === 'HIDDEN') { /* checked above */ }
  else if (d.store) {
    if (f.shipping === 'yes' && pc !== '') return { ok: false, error: 'Choose either free shipping or a store discount, not both.' };
    if (d.sku || d.perKg || d.packKg) return { ok: false, error: 'A store discount or free shipping is a line of its own: leave the product and the prices empty.' };
  } else {
    if (!d.sku) return { ok: false, error: 'Choose the product, or fill a store discount, or tick free shipping.' };
    if (!d.perKg && !d.packKg) return { ok: false, error: 'Fill the price per kg of the full box, or of the repacked item.' };
    if (d.perKg && !money(d.perKg)) return { ok: false, error: 'The full box price must be a positive amount with at most 2 decimals.' };
    if (d.packKg && !money(d.packKg)) return { ok: false, error: 'The repacked price must be a positive amount with at most 2 decimals.' };
  }
  if (isAll && (!d.store || ['FREE SHIPPING', 'SOLD OUT', 'HIDDEN'].includes(d.store))) return { ok: false, error: 'ALL (every approved customer) works for a store discount only. For the other kinds, choose a customer or a customer group.' };
  if (!dayOk(d.from) || !dayOk(d.until)) return { ok: false, error: 'The dates must be real dates.' };
  if (d.from && d.until && d.from > d.until) return { ok: false, error: 'The start date is after the end date.' };
  return { ok: true, deal: d };
}
export function dealSentence(d, label, plural) {
  const who = label || d.email;
  const gets = plural ? ' get ' : ' gets ', pays = plural ? ' pay ' : ' pays ';
  const when = (d.from ? ' from ' + d.from : '') + (d.until ? ' until ' + d.until : '');
  if (d.store === 'SOLD OUT' || d.store === 'HIDDEN') return who + ' can no longer buy ' + (/^group:/i.test(d.sku) ? 'the group ' + d.sku.replace(/^group:\s*/i, '') + (d.count ? ' (' + d.count + ' products)' : '') : d.sku) + (d.store === 'HIDDEN' ? ' (the products are not shown to this customer at all)' : ' (shown as SOLD OUT)') + when + '.';
  if (d.store === 'FREE SHIPPING') return who + gets + 'FREE SHIPPING' + when + '.';
  if (d.store) return who + gets + d.store + ' % off the whole order' + when + '.';
  const parts = [];
  if (d.perKg) parts.push(d.perKg + ' per kg for the full box');
  if (d.packKg) parts.push(d.packKg + ' per kg for the repacked item');
  return who + pays + parts.join(' and ') + ' for ' + d.sku + when + '.';
}
export function checkDealKey(f) {
  const d = { email: (f.email || '').toLowerCase(), sku: f.sku || '', perKg: f.perKg || '', packKg: f.packKg || '', store: f.store || '' };
  return emailOk(d.email) || d.email === 'all' || /^group:\s*\S/.test(d.email) ? { ok: true, deal: d } : { ok: false, error: 'The line could not be read.' };
}

// ---- prices of one product ----
export function checkPrices(f) {
  if (!f.sku) return { ok: false, error: 'No SKU.' };
  const values = [], expected = [];
  for (let i = 0; i < PRICE_CELLS; i++) { values.push((f['v' + i] || '').trim()); expected.push(f['e' + i] === undefined ? '' : f['e' + i]); }
  for (let t = 0; t < 3; t++) {
    const T = TIER_NAMES[t], brk = values.slice(t * 6, t * 6 + 5), box = values[t * 6 + 5];
    if (brk.some((v) => v !== '')) {
      if (!money(brk[0])) return { ok: false, error: T + ': the price for 1 kg must be a positive amount with at most 2 decimals.' };
      let prev = parseFloat(brk[0].replace(',', '.'));
      for (let k = 1; k < 5; k++) {
        if (brk[k] === '') continue;
        if (!money(brk[k])) return { ok: false, error: T + ': the price ' + BREAK_LABELS[k] + ' must be a positive amount with at most 2 decimals.' };
        const n = parseFloat(brk[k].replace(',', '.'));
        if (n > prev + 1e-6) return { ok: false, error: T + ': the price ' + BREAK_LABELS[k] + ' is higher than the price of the break before it.' };
        prev = n;
      }
    }
    if (box !== '' && !money(box)) return { ok: false, error: T + ': the full box price per kg must be a positive amount with at most 2 decimals.' };
  }
  const changes = [];
  values.forEach((v, i) => { if (norm(v) !== norm(expected[i])) changes.push({ tier: TIER_NAMES[Math.floor(i / 6)], label: BREAK_LABELS[i % 6], from: norm(expected[i]), to: norm(v) }); });
  return { ok: true, sku: f.sku, values, expected, changes };
}

// ---- typed search for the customer and the product (instead of a long list) ----
const fold = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
function pick(input, items, key, labelOf, what) {
  const q = fold(input);
  if (!q) return { ok: false, error: 'Choose the ' + what + '.' };
  const exact = items.filter((x) => fold(x[key]) === q);
  if (exact.length === 1) return { ok: true, item: exact[0] };
  const words = q.split(/\s+/).filter(Boolean);
  const hits = items.filter((x) => { const t = fold(labelOf(x)); return words.every((w) => t.includes(w)); });
  if (hits.length === 1) return { ok: true, item: hits[0] };
  if (!hits.length) return { ok: false, error: 'No ' + (what === 'customer' ? 'approved ' : '') + what + ' matches "' + String(input).slice(0, 60) + '".' };
  return { ok: false, error: hits.length + ' ' + what + 's match "' + String(input).slice(0, 60) + '": ' + hits.slice(0, 4).map(labelOf).join('; ') + (hits.length > 4 ? '; ...' : '') + '. Type more of the name, or the full e-mail or SKU.' };
}
export function resolveCustomer(input, approved) {
  const r = pick(input, approved, 'email', (c) => c.company + ' ' + c.email, 'customer');
  return r.ok ? { ok: true, email: r.item.email.toLowerCase(), company: r.item.company } : r;
}
export function resolveProduct(input, list) {
  const r = pick(input, list, 'sku', (p) => p.product + ' ' + p.sku, 'product');
  return r.ok ? { ok: true, sku: r.item.sku, product: r.item.product } : r;
}

// ---------- price rules and the 2-price system ----------
export const RULE_FIELDS = [
  { label: 'TIER 1: surcharge for repacked', unit: 'EUR per kg', help: 'Repacked 1 kg of TIER 1 = the TIER 1 full box price + this. TIER 1 has one price and no quantity breaks.' },
  { label: 'TIER 2: multiplier', unit: 'factor', help: 'TIER 2 full box = the TIER 3 full box price x this, always rounded UP to 10 cents. 1.35 means 35 % higher than TIER 3. Raise it to raise every TIER 2 price.' },
  { label: 'Repacked surcharge, from 1 kg', unit: 'EUR per kg', help: 'TIER 2 and TIER 3: repacked price from 1 kg = the full box price of the tier + this.' },
  { label: 'Repacked surcharge, from 4 kg', unit: 'EUR per kg', help: 'Same for 4 kg and more. Keep it lower than the one before, so a bigger quantity is never dearer.' },
  { label: 'Repacked surcharge, from 8 kg', unit: 'EUR per kg', help: 'Same for 8 kg and more.' },
  { label: 'Repacked surcharge, from 12 kg', unit: 'EUR per kg', help: 'Same for 12 kg and more.' },
  { label: 'Repacked surcharge, from 15 kg', unit: 'EUR per kg', help: 'Same for 15 kg and more. Empty = no 15 kg price.' },
];
const RULE_MONEY = /^\d{1,4}([.,]\d{1,2})?$/, RULE_MULT = /^\d{1,3}([.,]\d{1,4})?$/;
const pnum = (v) => { const t = String(v == null ? '' : v).replace(/[^0-9,.\-]/g, '').replace(',', '.'); return t === '' ? null : parseFloat(t); };
const normRule = (v, i) => { const n = pnum(v); return n === null ? '' : i === 1 ? String(n) : n.toFixed(2); };

export function checkRules(f) {
  const values = [], expected = [];
  for (let i = 0; i < RULE_FIELDS.length; i++) { values.push((f['r' + i] || '').trim()); expected.push(f['x' + i] === undefined ? '' : f['x' + i]); }
  if (!RULE_MONEY.test(values[0])) return { ok: false, error: 'TIER 1 surcharge: a number with at most 2 decimals, for example 6.00.' };
  if (!RULE_MULT.test(values[1]) || !(pnum(values[1]) > 0)) return { ok: false, error: 'TIER 2 multiplier: a number above 0 with at most 4 decimals, for example 1.35.' };
  let prev = null;
  for (let i = 2; i < RULE_FIELDS.length; i++) {
    if (values[i] === '') { if (i === 2) return { ok: false, error: 'The repacked surcharge from 1 kg cannot be empty.' }; continue; }
    if (!RULE_MONEY.test(values[i])) return { ok: false, error: RULE_FIELDS[i].label + ': a number with at most 2 decimals.' };
    const n = pnum(values[i]);
    if (prev !== null && n > prev + 1e-6) return { ok: false, error: RULE_FIELDS[i].label + ' is higher than the one before it: a bigger quantity would cost more per kg.' };
    prev = n;
  }
  const changes = [];
  values.forEach((v, i) => { if (normRule(v, i) !== normRule(expected[i], i)) changes.push({ label: RULE_FIELDS[i].label, from: expected[i], to: v }); });
  return { ok: true, values, expected, changes };
}

// The same arithmetic as the formulas in the sheet (used to show the result before anything is written).
export function calcPrices(t1, t3, rules) {
  const T1 = pnum(t1), T3 = pnum(t3), s1 = pnum(rules[0]), m = pnum(rules[1]), br = [2, 3, 4, 5, 6].map((i) => pnum(rules[i]));
  const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100, up10 = (x) => Math.ceil(r2(x) * 10 - 1e-9) / 10, out = new Array(18).fill('');
  const put = (i, x) => { out[i] = x.toFixed(2); };
  if (T1 !== null) put(5, T1);
  if (T1 !== null && s1 !== null) put(0, r2(T1 + s1));
  if (T3 !== null) put(17, T3);
  if (T3 !== null && m !== null) {
    const box2 = up10(T3 * m); put(11, box2);
    br.forEach((s, k) => { if (s !== null) put(6 + k, up10(box2 + s)); });
  }
  if (T3 !== null) br.forEach((s, k) => { if (s !== null) put(12 + k, r2(T3 + s)); });
  return out;
}

const labelOf = (i) => TIER_NAMES[Math.floor(i / 6)] + ', ' + BREAK_LABELS[i % 6];
// What the Edit pop-up of one product sends. auto = "use the automated formulas" is ticked.
export function checkPriceEdit(f, ctx) {
  if (!f.sku) return { ok: false, error: 'No SKU.' };
  const e = []; for (let i = 0; i < PRICE_CELLS; i++) e.push(f['e' + i] === undefined ? '' : f['e' + i]);
  if (f.auto === 'yes') {
    if (!ctx.rulesExist) return { ok: false, error: 'The price rules do not exist yet. In the sheet run the menu "Tier prices: calculate all prices from the 2 full box prices" once.' };
    if (!money(f.t1 || '') || !money(f.t3 || '')) return { ok: false, error: 'The full box price of TIER 1 and of TIER 3 must be a positive amount with at most 2 decimals.' };
    const pred = calcPrices(f.t1, f.t3, ctx.rules), lines = [];
    pred.forEach((p, i) => { if (norm(p) !== norm(e[i])) lines.push({ label: labelOf(i), from: norm(e[i]), to: p }); });
    if (!lines.length && ctx.rowAuto) return { ok: false, error: 'No price was changed.' };
    return { ok: true, mode: 'auto', sku: f.sku, t1: f.t1, t3: f.t3, expected: e, changes: lines, predicted: pred };
  }
  const g = { sku: f.sku };
  for (let i = 0; i < PRICE_CELLS; i++) { g['e' + i] = e[i]; g['v' + i] = i === 5 ? (f.t1 || '') : i === 17 ? (f.t3 || '') : f['v' + i] !== undefined ? f['v' + i] : e[i]; }
  const c = checkPrices(g);
  if (!c.ok) return c;
  if (!c.changes.length) return { ok: false, error: 'No price was changed.' };
  return { ok: true, mode: 'manual', sku: f.sku, values: c.values, expected: c.expected, changes: c.changes };
}
