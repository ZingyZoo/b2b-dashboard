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
    ['FD300', 'Apple dices', 'Repacked', 22], ['FD400', 'Tangerine slices', 'Repacked', 0], ['FD500', 'Blueberries', 'Repacked', 40], ['FD500-BOX', 'Blueberries', 'Full box', 6]],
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
};
