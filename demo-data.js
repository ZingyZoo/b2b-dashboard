// Made-up example rows in the same layout as the sheet tabs. Used by the tests and the example page. Nothing real.
const H = (n) => Array(n).fill('h');
const price = (a, bx, st) => { const r = ['SKU', 'P']; for (let t = 0; t < 3; t++) { for (let b = 0; b < 5; b++) r.push(a == null ? '' : String(a - b * 0.3 + t * 0.8)); r.push(bx == null ? '' : String(bx + t * 0.8)); } r.push(st); return r; };
const pd = (sku, name, miss) => { const v = ['h', name, sku, 'Description', 'Why', 'Sealed bag', 'Poland', '10 mm', 'Pieces', '100% fruit', 'per 100 g', 'None', 'Fruit', 'Red', 'Snacks', 'FD1.pdf', 'OK']; (miss || []).forEach((i) => { v[3 + i] = ''; }); return v; };
const box = (sku, name, kg, l, w, h, st, vid) => [sku, name, kg, l, w, h, sku + '-BOX', st, 'fp', 'pid', vid];
const smp = (sku, name, p, st, vid) => [sku, name, '100', p, p ? sku + '-SAMPLE' : '', st, 'fp', 'pid', vid];
export const demoTabs = {
  '4 Stock': [H(6),
    ['FD100', 'Strawberry slices', 'Repacked', 84], ['FD100-BOX', 'Strawberry slices', 'Full box', 18],
    ['FD200', 'Mango pieces', 'Repacked', 40], ['FD200-BOX', 'Mango pieces', 'Full box', 12],
    ['FD300', 'Apple dices', 'Repacked', 22], ['FD400', 'Tangerine slices', 'Repacked', 0], ['FD500', 'Blueberries', 'Repacked', 40], ['FD500-BOX', 'Blueberries', 'Full box', 6, '', '', '', '', '', '', '', '', 'Partner A']],
  Boxes: [H(11), box('FD100', 'Strawberry slices', '7', '60', '40', '30', 'OK', 'v1'), box('FD200', 'Mango pieces', '9.5', '60', '40', '', 'OK', 'v2'),
    box('FD300', 'Apple dices', '8', '55', '35', '30', 'Ready', ''), box('FD500', 'Blueberries', '6', '50', '30', '30', 'OK', 'v5')],
  Samples: [H(9), smp('FD100', 'Strawberry slices', '10', 'OK', 'v1'), smp('FD200', 'Mango pieces', '10', 'OK', 'v2'), smp('FD300', 'Apple dices', '', 'OK', ''),
    smp('FD500', 'Blueberries', '10', 'OK', '')],
  'Pricing all tiers': [H(21), ['FD100', 'S'].concat(price(20, 17, 'OK').slice(2)), ['FD200', 'M'].concat(price(24, 21, 'OK').slice(2)),
    ['FD300', 'A'].concat(price(18, null, 'OK').slice(2)), ['FD500', 'B'].concat(price(30, 26, 'OK').slice(2))],
  'QBO mapping': [H(7), ['FD100', 'S', 'Strawberry', 'FD100', 1, 'OK'], ['FD100-BOX', 'S', 'Strawberry', 'FD100', 7, 'OK'], ['FD100-SAMPLE', 'S', 'Sample', '', 1, 'OK'],
    ['FD200', 'M', 'Mango', 'FD200', 1, 'OK'], ['FD200-BOX', 'M', 'Mango', 'FD200', 9.5, 'OK'], ['FD200-SAMPLE', 'M', 'Sample', '', 1, 'OK'],
    ['FD300', 'A', '', '', 1, 'NEW: fill in the QuickBooks item name'], ['FD300-BOX', 'A', '', '', 8, 'NEW: fill in the QuickBooks item name'],
    ['FD500', 'B', 'Blueberry', 'FD500', 1, 'OK'], ['FD500-BOX', 'B', 'Blueberry', 'FD500', 6, 'OK']],
  'Product details': [H(17), pd('FD100', 'Strawberry slices'), pd('FD200', 'Mango pieces', [7, 12]), pd('FD300', 'Apple dices', [2, 3, 4, 5, 6, 7, 8]), pd('FD500', 'Blueberries')],
  '1 Pending approval': [H(19), ['n1@example.test', 'Example Foods GmbH', 'A', 'B', 'DE123456789', 'valid', 'Reverse charge', 'pending', 'TIER 2'], ['n2@example.test', 'Muster Snacks s.r.o.', 'A', 'B', 'SK2020202020', 'valid', '19% VAT', 'pending', '']],
  '2 Approved customers': [H(19),
    ['a1@example.test', 'Campione Dolci S.r.l.', 'A', 'B', 'IT01234567890', 'valid', 'Reverse charge', 'approved', 'TIER 1', '', 't', 'OK: ready to order', 'id', 'approved', 'TIER 1', 'm', '', 'OK', 'Approval e-mail sent'],
    ['a2@example.test', 'Exemple Bakery SARL', 'A', 'B', 'FR12345678901', 'valid', 'Reverse charge', 'approved', 'TIER 3', '', 't', 'Error: not in a market', 'id', 'approved', '', 'm', '', 'Differs from VIES', 'E-mail NOT sent: Shopify error 503']],
  'Blocked customers': [H(19)],
  'Held orders': [H(6), ['2026-11-25 10:02', '#1028', 'Refund recorded on the order; totals differ', 'DE123456789', '169.00', 'OPEN'], ['2026-11-20 09:00', '#1019', 'Missing VIES tag', 'FR12345678901', '88.00', 'DONE']],
  'Invoice log': [H(9), ['2026-11-24 12:00', '#1031', 'production', 'DE123456789 Example Foods GmbH', '2', '312.00', '2026-11-24', '2026-120', 'q1'], ['2026-11-26 09:10', '#1034', 'production', 'IT01234567890 Campione Dolci S.r.l.', '1', '140.00', '2026-11-26', '2026-121', 'q2']],
};
demoTabs['Special deals'] = [H(13), ['a1@example.test', 'FD100', '15.5', '', '', '2026-12-01', '2026-12-31', 7, 'TIER 1', '', '', '', 'OK: active until 2026-12-31'], ['a2@example.test', '', '', '', 'FREE SHIPPING', '2026-11-27', '2026-12-31', '', '', '', '', '', 'OK: active until 2026-12-31'], ['n1@example.test', '', '', '', '10', '', '', '', '', '', '', '', 'Ready: push it.']];
demoTabs['Special deals'].push(['a2@example.test', 'FD200', '', '', 'SOLD OUT', '', '', '', '', '', '', '', 'OK: SOLD OUT for this customer (2026-12-08 10:00)']);
demoTabs['Special deals'].push(['ALL', '', '', '', '5', '', '2026-12-31', '', '', '', '', '', 'OK: 5% off the whole order for ALL approved customers (2026-12-09 10:00)'], ['GROUP: Restaurants', '', '', '', '7', '', '', '', '', '', '', '', 'OK: group "Restaurants", 2 customers (2026-12-09 10:00)']);
demoTabs['Customer groups'] = [['Group name', 'E-mails'], ['Restaurants', 'campione@example.com, a1@example.com'], ['Empty group', '']];
demoTabs['Product groups'] = [['Group name', 'SKUs'], ['Premium fruit', 'FD100, FD200, FD500'], ['Empty group', '']];
demoTabs['Log'] = [['Time', 'Level', 'Message'], ['2026-11-27 20:50', 'INFO', 'Stock sync: 3 added, 2 pushed'], ['2026-11-27 20:40', 'ERROR', 'Approval e-mail not sent: Customer account already enabled'], ['2026-11-27 19:00', 'INFO', 'Special deals pushed: 2 lines']];
export const demoShipTabs = {
  'New shipments': [['Shopify order', 'Invoice number', 'Lots from SOS', 'Lots override', 'Company', 'First name', 'Last name', 'Phone (+country code)', 'E-mail', 'Street', 'ZIP', 'City', 'Country', 'Products to prepare', 'Ordered (kg)', 'Parcel weight (kg)', 'Length (cm)', 'Width (cm)', 'Height (cm)', 'Parcels', 'Courier', 'External courier (YES)', 'External carrier', 'External tracking number', 'Ready?', 'APPROVE', 'Zaslat status', 'Tracking number', 'Tracking link', 'Notes'],
    ['#1032', '2026-122', '✓', '', 'Muster Snacks s.r.o.', 'x', 'y', '+421', 'x@example.test', 'street', '81101', 'Bratislava', 'SK', '2 x Mango chunks 1 kg', '2', '2.6', '30', '20', '20', '1', 'GLS', '', '', '', 'READY', '', '', '', '', ''],
    ['#1035', '', '', '', 'Exemple Bakery SARL', 'x', 'y', '+33', 'x@example.test', 'street', '75001', 'Paris', 'FR', '1 x Blueberries 1 kg', '1', '', '', '', '', '', '', '', '', '', 'MISSING: lots, weight, courier', '', '', '', '', ''],
    ['#1031', '2026-120', '✓', '', 'Example Foods GmbH', 'x', 'y', '+49', 'x@example.test', 'street', '10115', 'Berlin', 'DE', '3 x Strawberry slices 1 kg', '3', '3.8', '30', '20', '20', '1', 'UPS', '', '', '', 'READY', 'APPROVED', 'EXPORTED', '1Z999', '', '']],
};

// Price rules and calculated prices (FD100 and FD500 are calculated, FD200 has new prices waiting to be pushed, FD500 has one typed price, FD300 is still typed by hand)
import { calcPrices } from './actions.js';
const RULES = ['6.00', '1.35', '5.80', '4.70', '3.20', '2.40', ''];
demoTabs['Price rules'] = [['Price rules'], ['Change a yellow value...'], ...RULES.map((v, i) => ['rule ' + i, v, 'explanation'])];
const FX_IDX = [0, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
const calcRow = (sku, name, t1, t3, status, typed) => {
  const v = calcPrices(t1, t3, RULES); const vals = v.slice(); if (typed) Object.entries(typed).forEach(([k, x]) => { vals[k] = x; });
  const f = ['', ''].concat(v.map((x, k) => (FX_IDX.includes(k) && !(typed && k in typed) ? '=IF(AND(ISNUMBER($H2),ISNUMBER($T2)),ROUND($H2+0,2),"")' : x)));
  return { vals: [sku, name].concat(vals, [status]), fx: [sku, name].concat(f.slice(2), [status]) };
};
const rowsFx = [['h']];
const typedRows = demoTabs['Pricing all tiers'];
const calc = { FD100: calcRow('FD100', 'S', '17', '18.6', 'OK: TIER 1 ok; TIER 2 ok; TIER 3 ok (2026-11-27 12:00)'), FD200: calcRow('FD200', 'M', '21', '22.6', 'Changed, not pushed yet'),
  FD500: calcRow('FD500', 'B', '26', '27.6', 'OK: TIER 1 ok; TIER 2 ok; TIER 3 ok (2026-11-27 12:00)', { 7: '45.00' }) };
demoTabs['Pricing all tiers'] = typedRows.map((r, i) => (i && calc[r[0]] ? calc[r[0]].vals : r));
demoTabs['Pricing all tiers (formulas)'] = typedRows.map((r, i) => (i && calc[r[0]] ? calc[r[0]].fx : r.map((x) => (x === '' ? '' : x))));

// Warehouses: FD500-BOX ships from Partner A (partner SKU filled), FD200-BOX is set to Partner A but has no partner SKU yet
demoTabs['4 Stock'][4] = ['FD200-BOX', 'Mango pieces', 'Full box', 12, '', '', '', '', '', '', '', '', 'Partner A'];
demoTabs['Warehouses'] = [['Warehouse name'], ['Own warehouse'], ['Partner A']];
demoTabs['Warehouse SKU mapping'] = [['Our SKU', 'Warehouse', 'Partner SKU', 'Status'], ['FD500-BOX', 'Partner A', 'PA-BLUE-6', 'OK'], ['FD200-BOX', 'Partner A', '', 'Partner SKU missing']];
