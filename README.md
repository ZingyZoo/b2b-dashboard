# b2b-dashboard

A small website, behind Google sign-in, that reads your management sheet "B2B Webshop" (and the shipments sheet) and shows everything in one place. It READS with a read-only key. It can also CHANGE three things (stock quantities, special offers, prices of one product), but only by sending the request to the sheet's own web app, which checks it again, writes it into the normal tabs, pushes it to Shopify and logs it. The dashboard has no write access to the sheet, to Shopify, QuickBooks or anything else. Editing is switched on only for the e-mail addresses in `WRITE_EMAILS`; everyone else in `ALLOWED_EMAILS` stays read only. It has no packages to install (nothing from outside to go wrong).

Pages (the menu at the top):
- **Overview**: what needs your attention (pending approvals, held orders, shipments, stock changes, special offers with errors, products with something missing).
- **Customers**: pending, approved and not approved (blocked) customers with company, contact, VAT number, VIES check (validity), VAT treatment, tier, market, setup check and approval e-mail state.
- **Orders**: the latest invoices (from the Invoice log). **Held orders**: what is held and why, and what was handled.
- **Stock**: the Stock tab against what was last applied in Shopify (changes waiting, refused changes, out of stock).
- **Pricing**: the prices of the 3 tiers per product. **Special offers**: the Special deals tab (special prices, store discounts, free shipping) with status.
- **Shipments**: the sheet "New shipments", split by warehouse (warehouse 1 = your own; warehouse 2 shows "not connected yet").
- **Activity log**: the latest entries of the Log tab.
- **Add a product**: the steps for a new product, and what is still missing for every product (full box, box size, sample, QuickBooks mapping, prices, product details).

`example-pages/` holds one example file per page with made-up data. Open them in your browser (start with overview.html).

## Editing (stock, special offers, prices)
- **Stock**: type a new quantity in the row and press Change. You see a summary (from 84 to 90), confirm, and the sheet writes it and pushes it to Shopify. If Shopify refuses, the old number goes back into the sheet and you see why.
- **Special offers**: the form on top: choose the customer (only approved customers) and either a product with a full box price and/or a repacked price per kg, or a store discount %, or free shipping, and optional dates. Remove asks for confirmation. The offer is created or removed in Shopify by the normal sheet sync.
- **Pricing** (needs the sheet's price rules, see "Tier prices: calculate all prices from the 2 full box prices" in the sheet menu): at the top the **price rules** with an explanation of each (TIER 1 surcharge, TIER 2 multiplier, the repacked surcharges for 1, 4, 8, 12 and 15 kg). Change a number, press Review, confirm: the rules are saved in the sheet tab "Price rules" and every calculated price follows, but nothing is sent to Shopify yet. The rows then say "Changed"; you look at the new prices in the table and press **Push the changed prices to Shopify** (this can take a minute or two).
- Each product has an **Edit** button. The pop-up has the full box price of TIER 1 and of TIER 3 and the tick-box **Use the automated formulas**. Ticked: only the two prices are sent and every other price of the product is calculated by the formulas (a typed price goes back to its formula, a product that was typed by hand is converted). Unticked: all prices appear and you type over any of them; only the prices you change are replaced, the others keep their formula, and the tier card shows a "typed" label. TIER 2 prices are always rounded up to 10 cents. The summary lists every price that changes before anything is written.
- **The menu** is grouped: Daily (Overview, Customers, Orders, Held orders, Shipments), Products (Pricing, Stock, SKU list, Mapping, Add a product), Customer rules (Special offers, Blocked products), System (Activity log). **Blocked products** has its own page: the SOLD OUT / HIDDEN lines moved there from Special offers. **Mapping** is read only: it shows the QuickBooks item of every Shopify SKU and what is still missing.
- **SKU list** (new page): every Shopify SKU with its box size (always from the sheet tab Boxes), quantity and warehouse. Only **full boxes** (SKU ending with -BOX) have a Save button: choose the warehouse, type the SKU that warehouse uses, press Save, confirm. Repacked items always ship from your own warehouse. Needs the sheet menu item "Warehouses: set up the warehouse list and the partner SKU mapping" run once (it creates the tabs Warehouses and Warehouse SKU mapping and the dropdown in the Stock tab column M). The dashboard reads those two tabs with the same read-only key: nothing to change in Render.
- **SOLD OUT for one customer** (Special offers page): tick "SOLD OUT", choose the customer and the product (the 1 kg SKU), optional dates, review, confirm. The sheet gets a line with the words SOLD OUT in column E; the customer's Shopify record gets the list of his sold out products (metafield b2b.sold_out). Tick "HIDDEN" instead to hide the product from this customer completely. Instead of one product you can pick a **group** ("GROUP: name", made in the sheet tab Product groups, created once by the menu item "Product groups: create the tab"): one line then blocks all its products. The theme part (the customer sees SOLD OUT or does not see the product) is a separate theme update.
- Every change is written into the normal tab of the sheet (the sheet stays the record and the double-check) and the Log tab gets a line with your e-mail address.
- Two people changing the same thing: the sheet refuses if the value is no longer what you saw ("changed meanwhile, reload").
- Stock note: the sheet's normal stock push sends every stock change that is waiting, not only yours. That is the same push that runs every 10 minutes anyway.
- Pricing note: a single product change is refused while another product still says Changed (for example after a rule change): push those first with the button, so nothing else is sent by mistake. If a result would break a rule (for example a price higher than the break before it), the sheet puts the product back exactly as it was and tells you why.

## Offers for ALL customers and for customer groups

On the page **Special offers**, the first field accepts three things: one customer, `ALL`, or `GROUP: name`.
- `ALL` is a **store discount** for every approved customer (one code, percentage, optional dates). It is shown in the shop as the same bubble as a personal discount. When a customer also has a personal store discount, the shop shows the one with the higher percentage.
- `GROUP: name` is a group from the sheet tab **Customer groups** (column A = name, column B = login e-mails). It works for every kind of line (store discount, free shipping, special prices, and on the page Blocked products for SOLD OUT / HIDDEN). The sheet makes the line for every customer of the group.
- A customer can have only one store discount line. If a customer is in a group that has a store discount and also has a personal line, the second one gets an error in its Status; remove one of them.

## Step A: the sheet (Apps Script), once
1. Open the sheet "B2B Webshop" > Extensions > Apps Script. Replace the whole content of `Code.gs` with the new `Code.gs` (it contains the dashboard door). Save.
2. Reload the sheet. Menu **B2B Sync > Dashboard: create the access token**. A window shows a long token once. Copy it somewhere safe (a password manager). Running it again makes a new token and the old one stops working.
3. In Apps Script: Deploy > Manage deployments > the pencil on your existing web app > Version: **New version** > Deploy. Keep the same URL (it is the one you already use for invoicing). Copy that web app URL (`https://script.google.com/macros/s/.../exec`).
4. The invoicing token is not touched. The dashboard token is a separate one and works only for the 4 dashboard actions.

## Step B: Render > b2b-dashboard > Environment (add these 3)
| Name | Value |
|---|---|
| `SHEET_WEBAPP_URL` | the web app URL from step A.3 (must start with https://script.google.com/macros/s/ and end with /exec) |
| `SHEET_DASHBOARD_TOKEN` | the token from step A.2 |
| `WRITE_EMAILS` | the Google e-mail address(es) allowed to change things (a subset of ALLOWED_EMAILS). Empty = nobody can edit. |
Save, wait for the restart, then **sign out and sign in once** (older sessions have no form key). `/health` shows `"editing":true` when it is on.

## Where the files go
Create a NEW private repository on GitHub named `b2b-dashboard` and upload these files to its top level (not in a folder):
`server.js`, `completeness.js`, `sections.js`, `google.js`, `auth.js`, `search.js`, `page.js`, `actions.js`, `webapp.js`, `package.json` (and, if you like, `test.js`, `test-edit.js`, `demo-data.js`, `README.md`).
Updating an existing service: upload the files again to the same repository (replace the old ones, `actions.js` and `webapp.js` are new). Render redeploys by itself.
This is a separate service from b2b-invoicing on purpose: it never holds your QuickBooks, SOS or Zaslat keys.

## Step 1: Google (once, about 15 minutes), console.cloud.google.com
1. Select or create a project. APIs and services > Library > "Google Sheets API" > Enable.
2. IAM and admin > Service accounts > Create service account (name: `dashboard-reader`, no roles). Open it > Keys > Add key > Create new key > JSON. A file is downloaded. Keep it secret: it goes only into Render (step 3), never into GitHub, the chat or a sheet.
3. Copy the e-mail address of that service account (looks like `dashboard-reader@...iam.gserviceaccount.com`). Open your sheet "B2B Webshop" > Share > add that address as **Viewer**.
4. APIs and services > OAuth consent screen: User type External, fill in the app name and your e-mail, keep the status "Testing", and add your own Google e-mail address(es) under "Test users".
5. APIs and services > Credentials > Create credentials > OAuth client ID > Web application. Under "Authorized redirect URIs" add `https://YOUR-DASHBOARD-ADDRESS/auth/callback` (you get the address in step 2; come back and add it). Note the Client ID and the Client secret.

## Step 2: Render
New > Web Service > connect the repository `b2b-dashboard`. Language Node, Build command `npm install`, Start command `node server.js`, instance type like your other services (the smallest paid one is enough). Create it and note the address (for example `https://b2b-dashboard.onrender.com`). Add it as redirect address in Google (step 1.5).

## Step 3: Render > your service > Environment (add these)
| Name | Value |
|---|---|
| `GOOGLE_SERVICE_ACCOUNT_JSON` | the whole content of the downloaded JSON file |
| `GOOGLE_CLIENT_ID` | the OAuth Client ID |
| `GOOGLE_CLIENT_SECRET` | the OAuth Client secret |
| `BASE_URL` | the address of the service, with https:// and no slash at the end |
| `SHEET_ID` | the long part of the sheet address between `/d/` and `/edit` |
| `ALLOWED_EMAILS` | your Google e-mail address(es), separated by commas. Nobody else can enter. |
| `SESSION_SECRET` | a random text of 40 or more characters (make it with your password manager) |
| `SHIPMENTS_SHEET_ID` | optional, for the Shipments page: the ID of the sheet "New shipments" (same way as SHEET_ID). Share that sheet with the service account e-mail as **Viewer** too. |
Save. Render restarts the service. Open `https://YOUR-ADDRESS/health`: it must say `"configured":true`. Then open the address, sign in with Google.

## How to read it
- Done: set up and the status in the sheet is OK. To check: exists but not finished. Missing: needs your action. Off: switched off on purpose (a sample with an empty price, stock not tracked).
- "Refresh" reads the sheets again (otherwise a read is kept for 2 minutes).
- The tab names must stay as they are: 4 Stock, Boxes, Samples, Pricing all tiers, QBO mapping, Product details, 1 Pending approval, 2 Approved customers, Blocked customers, Held orders, Invoice log, Special deals, Log. A missing tab is shown at the top of its page.
- The statuses are the ones of your sheets: the dashboard only colours them (a text starting with OK is green, error words are red, the rest is yellow).

## Safety and data
Sign-in only for the listed Google accounts; a signed session cookie (HttpOnly, Secure, 8 hours); only read access to the sheets (the key cannot write); no scripts in the pages; nothing is stored by the dashboard.
Editing: only the addresses in WRITE_EMAILS; every change form carries a secret key tied to your session and is accepted only from this dashboard's own address (a fake form on another site is refused); every change shows a summary and needs a second click; the dashboard talks only to a Google Apps Script address and only with its own token; the sheet checks everything again, and refuses if the value changed meanwhile; one change at a time; each change is logged with your e-mail address. If the token ever leaks: run the menu item again (new token) and update Render.
It shows business data: company, contact person and e-mail (Customers and Special offers pages), VAT numbers, order numbers and totals, and the entries of the Log tab (which can contain e-mail addresses). It never shows phone numbers or street addresses: the Shipments page shows only company, city and country. The logs of the service contain no names or e-mail addresses.
Keep ALLOWED_EMAILS short. If a key was ever exposed: in Google delete that key (Service account > Keys) and create a new one.

## Not in this first version (next steps)
Live Shopify data (status of products, translation coverage, images, stock in the shop), SOS, QuickBooks and Zaslat views, warehouse 2, and the "Add a product" wizard (today that page only shows the state), and editing of customers/approvals.
