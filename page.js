// The pages. Everything that comes from the sheet is escaped. No scripts at all (strict content security policy).
export const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const CSS = `
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;background:#F4F3EF;color:#1B1B1A;line-height:1.45}
a{color:inherit}.wrap{max-width:1280px;margin:0 auto;padding:28px 24px 60px}
header{display:flex;flex-wrap:wrap;gap:16px;align-items:center;justify-content:space-between;margin-bottom:22px}
h1{margin:0;font-size:28px;letter-spacing:-.02em}.sub{color:#5A5852;font-size:14px;margin-top:4px}
.bar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:13px;color:#5A5852}
.btn{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border-radius:10px;border:1px solid #1B1B1A;background:#fff;color:#1B1B1A;font-weight:600;font-size:14px;text-decoration:none}
.btn.red{background:#BC1919;border-color:#BC1919;color:#fff}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px;margin-bottom:22px}
.card{background:#fff;border:1px solid #E4E2DC;border-radius:14px}.tile{padding:18px 20px}
.tile .k{font-size:13px;color:#5A5852;font-weight:500}.tile .v{font-size:34px;font-weight:700;letter-spacing:-.02em;margin-top:4px}
.tabs{display:flex;gap:8px;margin:0 0 14px;flex-wrap:wrap}.tabs a{padding:10px 16px;min-height:44px;display:inline-flex;align-items:center;border-radius:999px;border:1px solid #D9D6CE;background:#fff;text-decoration:none;font-size:14px;font-weight:600}
.tabs a.on{background:#1B1B1A;color:#fff;border-color:#1B1B1A}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%}
th{font-size:12px;font-weight:600;color:#5A5852;text-align:left;padding:12px;border-bottom:1px solid #E4E2DC;white-space:nowrap}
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
`;

const STATE_LABEL = { ok: 'Done', warn: 'To check', bad: 'Missing', off: 'Off' };
const COLS = [['box', 'Full box'], ['boxdata', 'Box weight and size'], ['boxstock', 'Box stock row'], ['sample', 'Sample'], ['qbo', 'QuickBooks mapping'], ['price', 'Prices (3 tiers)'], ['details', 'Product details']];

export function dashboardPage({ report, show, user, fetchedAt, inlineCss, demo }) {
  const list = show === 'issues' ? report.products.filter((p) => p.issues > 0) : report.products;
  const t = report.totals;
  const rows = list.map((p) => {
    const cells = COLS.map(([k]) => {
      const c = p.checks.find((x) => x.key === k);
      if (!c) return '<td><span class="chip off"><i></i>n/a</span></td>';
      return '<td><span class="chip ' + c.state + '"><i></i>' + STATE_LABEL[c.state] + '</span>' + (c.detail ? '<div class="det">' + esc(c.detail) + '</div>' : '') + '</td>';
    }).join('');
    return '<tr><td class="p"><b>' + esc(p.name) + '</b><span>' + esc(p.sku) + '</span></td>' + cells + '</tr>';
  }).join('');
  const notes = report.notes.map((n) => '<div class="note">' + esc(n) + '</div>').join('');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Product completeness</title>' +
    (inlineCss ? '<style>' + CSS + '</style>' : '<link rel="stylesheet" href="/app.css">') + '</head><body><div class="wrap">' +
    '<header><div><h1>Product completeness</h1><div class="sub">What is set up for every product, and what is still missing. Read only: nothing here changes anything.' + (demo ? ' <b>Example data.</b>' : '') + '</div></div>' +
    '<div class="bar"><span>Read ' + esc(fetchedAt) + '</span>' + (demo ? '' : '<a class="btn" href="/?refresh=1' + (show === 'issues' ? '&amp;show=issues' : '') + '">Refresh</a><a class="btn" href="/logout">Sign out' + (user ? ' (' + esc(user) + ')' : '') + '</a>') + '</div></header>' +
    notes +
    '<section class="tiles"><div class="card tile"><div class="k">Products</div><div class="v">' + t.products + '</div></div>' +
    '<div class="card tile"><div class="k">Complete</div><div class="v">' + t.complete + '</div></div>' +
    '<div class="card tile"><div class="k">With something missing</div><div class="v">' + t.withIssues + '</div></div>' +
    '<div class="card tile"><div class="k">Open points</div><div class="v">' + t.issues + '</div></div></section>' +
    '<nav class="tabs"><a class="' + (show === 'issues' ? '' : 'on') + '" href="/">All products</a><a class="' + (show === 'issues' ? 'on' : '') + '" href="/?show=issues">Only with something missing</a></nav>' +
    '<section class="card"><div class="scroll"><table><thead><tr><th>Product</th>' + COLS.map(([, l]) => '<th>' + esc(l) + '</th>').join('') + '</tr></thead><tbody>' +
    (rows || '<tr><td colspan="8">Nothing to show.</td></tr>') + '</tbody></table></div></section>' +
    '<div class="foot">Done = set up and the status is OK. To check = exists but not finished or a status that is not OK yet. Missing = needs your action. Off = switched off on purpose (for example a sample with an empty price).</div>' +
    '</div></body></html>';
}

export const loginPage = (msg) => '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sign in</title><link rel="stylesheet" href="/app.css"></head><body>' +
  '<div class="card login"><h1 style="font-size:22px">Bulk &amp; Tasty dashboard</h1><p class="sub">Only approved Google accounts can enter.</p>' + (msg ? '<div class="note">' + esc(msg) + '</div>' : '') +
  '<a class="btn red" href="/login">Sign in with Google</a></div></body></html>';
