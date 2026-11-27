# b2b-dashboard (read only): product completeness

A small website, behind Google sign-in, that reads your management sheet "B2B Webshop" and shows for every product what is set up and what is missing:
full box, box weight and size, box stock row, sample, QuickBooks mapping, prices of the 3 tiers, product details.
It is READ ONLY: it cannot change the sheet, Shopify, QuickBooks or anything else. It has no packages to install (nothing from outside to go wrong).

`example-page.html` shows how it looks, with made-up data. Open it in your browser.

## Where the files go
Create a NEW private repository on GitHub named `b2b-dashboard` and upload these files to its top level (not in a folder):
`server.js`, `completeness.js`, `google.js`, `auth.js`, `page.js`, `package.json` (and, if you like, `test.js`, `demo-data.js`, `README.md`).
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
Save. Render restarts the service. Open `https://YOUR-ADDRESS/health`: it must say `"configured":true`. Then open the address, sign in with Google.

## How to read it
- Done: set up and the status in the sheet is OK. To check: exists but not finished. Missing: needs your action. Off: switched off on purpose (a sample with an empty price).
- "Refresh" reads the sheet again (otherwise a read is kept for 2 minutes).
- The tab names must stay as they are: 4 Stock, Boxes, Samples, Pricing all tiers, QBO mapping, Product details. A missing tab is shown at the top.
- The statuses are the ones of your sheet: if a status text there is not "OK", it shows as To check or Missing.

## Safety
Sign-in only for the listed Google accounts; a signed session cookie (HttpOnly, Secure, 8 hours); only read access to the sheet (the key cannot write); no scripts in the pages; no customer data is shown (only products); the logs hold no names or e-mail addresses.
If a key was ever exposed: in Google delete that key (Service account > Keys) and create a new one.

## Not in this first version (next steps)
Live Shopify data (translation coverage, images, stock in the shop), SOS, QuickBooks and Zaslat views, and the warehouse mapping once a partner is chosen.
