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

// ---- special offers ----
export function checkDeal(f) {
  const d = { email: (f.email || '').toLowerCase(), sku: f.sku || '', perKg: f.perKg || '', packKg: f.packKg || '', store: '', from: f.from || '', until: f.until || '' };
  if (!emailOk(d.email)) return { ok: false, error: 'Choose the customer.' };
  const pc = (f.store || '').replace(',', '.');
  if (f.shipping === 'yes') d.store = 'FREE SHIPPING';
  else if (pc !== '') {
    const n = parseFloat(pc);
    if (!/^\d{1,2}(\.\d{1,2})?$/.test(pc) || !(n > 0 && n <= 90)) return { ok: false, error: 'The store discount must be a percentage between 0.01 and 90 with at most 2 decimals, for example 10.' };
    d.store = String(n);
  }
  if (d.store) {
    if (f.shipping === 'yes' && pc !== '') return { ok: false, error: 'Choose either free shipping or a store discount, not both.' };
    if (d.sku || d.perKg || d.packKg) return { ok: false, error: 'A store discount or free shipping is a line of its own: leave the product and the prices empty.' };
  } else {
    if (!d.sku) return { ok: false, error: 'Choose the product, or fill a store discount, or tick free shipping.' };
    if (!d.perKg && !d.packKg) return { ok: false, error: 'Fill the price per kg of the full box, or of the repacked item.' };
    if (d.perKg && !money(d.perKg)) return { ok: false, error: 'The full box price must be a positive amount with at most 2 decimals.' };
    if (d.packKg && !money(d.packKg)) return { ok: false, error: 'The repacked price must be a positive amount with at most 2 decimals.' };
  }
  if (!dayOk(d.from) || !dayOk(d.until)) return { ok: false, error: 'The dates must be real dates.' };
  if (d.from && d.until && d.from > d.until) return { ok: false, error: 'The start date is after the end date.' };
  return { ok: true, deal: d };
}
export function dealSentence(d, label) {
  const who = label || d.email;
  const when = (d.from ? ' from ' + d.from : '') + (d.until ? ' until ' + d.until : '');
  if (d.store === 'FREE SHIPPING') return who + ' gets FREE SHIPPING' + when + '.';
  if (d.store) return who + ' gets ' + d.store + ' % off the whole order' + when + '.';
  const parts = [];
  if (d.perKg) parts.push(d.perKg + ' per kg for the full box');
  if (d.packKg) parts.push(d.packKg + ' per kg for the repacked item');
  return who + ' pays ' + parts.join(' and ') + ' for ' + d.sku + when + '.';
}
export function checkDealKey(f) {
  const d = { email: (f.email || '').toLowerCase(), sku: f.sku || '', perKg: f.perKg || '', packKg: f.packKg || '', store: f.store || '' };
  return emailOk(d.email) ? { ok: true, deal: d } : { ok: false, error: 'The line could not be read.' };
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
