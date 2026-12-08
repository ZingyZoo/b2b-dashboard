// Full-text search over the rows of a page. Runs on the server (the pages have no scripts). READ ONLY: it only filters what is shown.
// A word matches anywhere in any value of the row. All words must match. Capital letters, accents and the signs in SKUs do not matter
// (FD_9059, fd9059 and "fd 9059" all find the same item).

const fold = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const alnum = (s) => fold(s).replace(/[^a-z0-9]+/g, '');
const flat = (v) => (v == null ? '' : typeof v === 'object' ? Object.entries(v).filter(([k]) => k !== 'state').map(([, x]) => flat(x)).join(' ') : String(v));

export function cleanQuery(q) { return String(q || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 100); }

export function matcher(q) {
  const words = cleanQuery(q).split(/\s+/).filter(Boolean).map((w) => ({ f: fold(w), a: alnum(w) }));
  if (!words.length) return null;
  return (item) => {
    const text = flat(item), f = fold(text), a = alnum(text);
    return words.every((w) => f.includes(w.f) || (w.a.length >= 2 && a.includes(w.a)));
  };
}

// Which lists of the data each page searches
const SEARCH = {
  customers: [['customers', 'pending'], ['customers', 'approved'], ['customers', 'blocked']],
  orders: [['orders', 'log']],
  held: [['orders', 'heldOpen'], ['orders', 'heldDoneList']],
  stock: [['stock', 'list']],
  skus: [['skus', 'list']],
  pricing: [['pricing', 'list']],
  deals: [['deals', 'list']],
  blocked: [['deals', 'blocked']],
  mapping: [['mapping', 'list']],
};
export const isSearchable = (page) => page in SEARCH;

// Returns { data: a copy with the lists filtered, shown, total }. Totals (the tiles) are left as they are.
export function applySearch(page, data, q) {
  const m = matcher(q);
  if (!m || !SEARCH[page]) return { data, shown: null, total: null };
  const out = { ...data };
  let shown = 0, total = 0;
  SEARCH[page].forEach(([sec, key]) => {
    const list = data[sec][key] || [];
    const kept = list.filter(m);
    total += list.length; shown += kept.length;
    out[sec] = { ...(out[sec] === data[sec] ? data[sec] : out[sec]), [key]: kept };
  });
  return { data: out, shown, total };
}
