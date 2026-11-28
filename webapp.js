// Talks to the Apps Script Web app of the sheet. That is the only way the dashboard changes anything, and only with the dashboard token.
// Normal accounts: .../macros/s/ID/exec. Google Workspace accounts: .../a/macros/yourdomain.com/s/ID/exec
const OK_URL = /^https:\/\/script\.google\.com\/(?:macros\/s|a\/macros\/[A-Za-z0-9.-]+\/s)\/[A-Za-z0-9_-]+\/exec$/;

export const webappUrlOk = (u) => OK_URL.test(String(u || ''));

export async function callSheet(cfg, kind, payload, by, fetchFn = fetch) {
  if (!webappUrlOk(cfg.webappUrl)) throw new Error('SHEET_WEBAPP_URL is not a Google Apps Script web app address.');
  let r, text;
  try {
    r = await fetchFn(cfg.webappUrl, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, redirect: 'follow',
      body: JSON.stringify({ ...payload, kind, token: cfg.dashToken, by }), signal: AbortSignal.timeout(95000) });
    text = await r.text();
  } catch (e) {
    if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) throw new Error('The sheet did not answer within 95 seconds. It may still be working: wait a minute, press Refresh and look at the Status column.');
    throw e;
  }
  let j;
  try { j = JSON.parse(text); } catch { throw new Error('The sheet did not answer correctly (HTTP ' + r.status + '). Is the web app deployed as a new version?'); }
  if (j && j.error === 'forbidden') throw new Error('The sheet refused the dashboard token. Create the token again (menu B2B Sync > Dashboard: create the access token) and update SHEET_DASHBOARD_TOKEN in Render.');
  return j;
}
