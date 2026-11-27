// Product completeness: reads the tabs of the management sheet (as arrays of rows, row 0 = header) and says, per product,
// what is set up and what is missing. Pure logic: no network, no secrets. READ ONLY.

const BOX_SUFFIX = '-BOX', SAMPLE_SUFFIX = '-SAMPLE';
const TIERS = ['TIER 1', 'TIER 2', 'TIER 3'];
const BREAKS = 5;            // quantity breaks per tier, then its full-box column (same layout as the Apps Script)
const PD_LABELS = ['Product description', 'Why customers love this product', 'Packaging', 'Origin of fruit', 'Cut size', 'Usage',
  'Ingredients', 'Nutritional information', 'Allergens', 'Fruit', 'Color', 'Application', 'Specification'];
const PD_REQUIRED = [0, 2, 3, 4, 5, 6, 7, 8, 12];   // the rest is optional

const txt = (r, i) => (r && r[i] != null ? String(r[i]).trim() : '');
const num = (r, i) => { const v = parseFloat(txt(r, i).replace(',', '.')); return Number.isFinite(v) ? v : NaN; };
const rows = (t) => (Array.isArray(t) ? t.slice(1) : []);

// The status column of the tabs is shown as it is. Only its first words decide the colour.
export function statusState(s) {
  const t = String(s || '').trim();
  if (!t) return { state: 'warn', text: 'no status yet' };
  if (/^ok\b/i.test(t)) return { state: 'ok', text: t };
  if (/error|fail|reject|invalid|not found|missing|differs|more than|new:/i.test(t)) return { state: 'bad', text: t };
  return { state: 'warn', text: t };
}

function check(key, label, state, detail) { return { key, label, state, detail: detail || '' }; }

export function buildReport(tabs) {
  const stock = rows(tabs['4 Stock']), boxes = rows(tabs['Boxes']), samples = rows(tabs['Samples']);
  const prices = rows(tabs['Pricing all tiers']), mapping = rows(tabs['QBO mapping']), details = rows(tabs['Product details']);
  const bySku = (list, col) => { const m = new Map(); list.forEach((r) => { const k = txt(r, col); if (k && !m.has(k)) m.set(k, r); }); return m; };
  const stockM = bySku(stock, 0), boxM = bySku(boxes, 0), smpM = bySku(samples, 0), prM = bySku(prices, 0), mapM = bySku(mapping, 0), pdM = bySku(details, 2);
  const notes = [];
  ['4 Stock', 'Boxes', 'Samples', 'Pricing all tiers', 'QBO mapping', 'Product details'].forEach((t) => { if (!Array.isArray(tabs[t])) notes.push('The tab "' + t + '" was not found in the sheet.'); });

  const products = [];
  stock.forEach((r) => {
    const sku = txt(r, 0);
    if (!sku || sku.endsWith(BOX_SUFFIX) || sku.endsWith(SAMPLE_SUFFIX) || products.some((p) => p.sku === sku)) return;
    const c = [];
    // Full box
    const bx = boxM.get(sku);
    const boxSku = sku + BOX_SUFFIX;
    if (!bx) c.push(check('box', 'Full box', 'warn', 'No row in the Boxes tab yet.'));
    else {
      const hasVariant = txt(bx, 10) !== '';
      const bs = statusState(txt(bx, 7));
      if (!hasVariant) c.push(check('box', 'Full box', 'warn', 'The box variant is not created in Shopify yet. ' + (bs.text !== 'no status yet' ? 'Status: ' + bs.text : '')));
      else c.push(check('box', 'Full box', bs.state === 'bad' ? 'bad' : 'ok', bs.state === 'ok' ? '' : 'Status: ' + bs.text));
      const kg = num(bx, 2), dims = [num(bx, 3), num(bx, 4), num(bx, 5)];
      const miss = [];
      if (!(kg > 0)) miss.push('box weight');
      ['length', 'width', 'height'].forEach((n, i) => { if (!(dims[i] > 0)) miss.push(n); });
      c.push(check('boxdata', 'Box weight and size', miss.length ? 'bad' : 'ok', miss.length ? 'Missing: ' + miss.join(', ') + '.' : kg + ' kg, ' + dims.join(' x ') + ' cm'));
      c.push(check('boxstock', 'Box stock row', stockM.has(boxSku) ? 'ok' : 'warn', stockM.has(boxSku) ? '' : 'No row for ' + boxSku + ' in the 4 Stock tab.'));
    }
    // Sample
    const sm = smpM.get(sku);
    const sampleOn = !!sm && txt(sm, 3) !== '';
    if (!sm) c.push(check('sample', 'Sample', 'warn', 'No row in the Samples tab yet.'));
    else if (!sampleOn) c.push(check('sample', 'Sample', 'off', 'Sample is switched off (empty price).'));
    else {
      const ss = statusState(txt(sm, 5));
      c.push(check('sample', 'Sample', txt(sm, 8) === '' ? 'warn' : (ss.state === 'bad' ? 'bad' : 'ok'),
        txt(sm, 8) === '' ? 'The sample variant is not created in Shopify yet.' : (ss.state === 'ok' ? '' : 'Status: ' + ss.text)));
    }
    // QuickBooks mapping: the 1 kg item, the box (if any) and the sample (if on)
    const need = [sku]; if (bx) need.push(boxSku); if (sampleOn) need.push(sku + SAMPLE_SUFFIX);
    const bad = [];
    need.forEach((k) => {
      const m = mapM.get(k);
      if (!m) bad.push(k + ': not in the mapping tab');
      else { const s = txt(m, 5); if (!/^ok$/i.test(s)) bad.push(k + ': ' + (s || 'no status')); }
    });
    c.push(check('qbo', 'QuickBooks mapping', bad.length ? 'bad' : 'ok', bad.join(' | ')));
    // Prices
    const pr = prM.get(sku);
    if (!pr) c.push(check('price', 'Prices (3 tiers)', 'bad', 'No row in the Pricing all tiers tab.'));
    else {
      const miss = [];
      TIERS.forEach((t, ti) => {
        const first = 2 + ti * (BREAKS + 1);
        if (!(num(pr, first) > 0)) miss.push(t + ' 1 kg price');
        if (bx && !(num(pr, first + BREAKS) > 0)) miss.push(t + ' full box price');
      });
      const ps = statusState(txt(pr, 2 + TIERS.length * (BREAKS + 1)));
      c.push(check('price', 'Prices (3 tiers)', miss.length || ps.state === 'bad' ? 'bad' : (ps.state === 'ok' ? 'ok' : 'warn'),
        (miss.length ? 'Missing: ' + miss.join(', ') + '. ' : '') + (ps.state === 'ok' ? '' : 'Status: ' + ps.text)));
    }
    // Product details
    const pd = pdM.get(sku);
    if (!pd) c.push(check('details', 'Product details', 'bad', 'No row in the Product details tab.'));
    else {
      const miss = PD_REQUIRED.filter((i) => txt(pd, 3 + i) === '').map((i) => PD_LABELS[i]);
      c.push(check('details', 'Product details', miss.length ? 'bad' : 'ok', miss.length ? 'Missing: ' + miss.join(', ') + '.' : ''));
    }
    const issues = c.filter((x) => x.state === 'bad' || x.state === 'warn');
    products.push({ sku, name: txt(r, 1), checks: c, issues: issues.length, bad: c.filter((x) => x.state === 'bad').length });
  });
  products.sort((a, b) => (b.bad - a.bad) || (b.issues - a.issues) || a.name.localeCompare(b.name));
  return {
    notes, products,
    totals: { products: products.length, complete: products.filter((p) => p.issues === 0).length,
      withIssues: products.filter((p) => p.issues > 0).length, issues: products.reduce((n, p) => n + p.issues, 0) },
  };
}
