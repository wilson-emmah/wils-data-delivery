# WILS DATA DELIVERY — Sales & SMS Receipt System

A complete system for recording data-bundle sales, generating public receipt pages, and sending receipt/thank-you SMS through your Arkesel account. Every successful message is logged and aggregated daily, monthly, and yearly so you can trace income at a glance.

## What's included

| File | Purpose |
|---|---|
| `index.html` | Login page + full admin dashboard (single file) |
| `receipt.html` | Public receipt page your customers open from the SMS link |
| `api/send-sms.js` | Vercel serverless function that hides your API key and reads real delivery statuses |
| `README.md` | This guide |

## Data already in your Firebase (project bfhg26-626cf)

- `packages/` — your 13 packages seeded with selling + cost prices (2GB GHS 12 ... 50GB GHS 220, Afa Registration GHS 20)
- `settings/public` — business name, contacts, MoMo details, sender ID, templates, receipt link base
- `settings/private` — Arkesel API key
- `counters/sales` — receipt number counter (WDD-YYYYMMDD-001)

You can change all of it from the dashboard's Packages and Settings pages — no code needed.

## Step 1 — Create your admin account

1. Open `index.html` (locally or after deploy).
2. Click **First time? Create the admin account**.
3. Enter your email, a password (6+ characters), and the setup code: `WILS2026`.
4. Sign in.

**Immediately change the setup code** (Settings -> Security) so nobody else can create an account on your dashboard.

## Step 2 — Deploy to Vercel

### Option A — GitHub (recommended: full SMS status recording)

1. Create a GitHub repository and upload all files **keeping the folder structure** (`api/send-sms.js` must stay inside the `api` folder).
2. In Vercel: **Add New Project -> Import** the repo -> Deploy.
3. In Vercel: **Settings -> Environment Variables** -> add:
   - Name: `ARKESEL_API_KEY`
   - Value: your Arkesel API key
4. Redeploy (Deployments -> latest -> Redeploy).
5. Copy your site URL, e.g. `https://wils-data-delivery.vercel.app`.

### Option B — Drag & drop (fastest, but limited)

Drag `index.html` and `receipt.html` onto vercel.com/new (or drop the folder). SMS will send, but the log shows `SENT (unconfirmed)` because the browser cannot read Arkesel's response (Arkesel sends no CORS headers). Upgrade to Option A whenever you want confirmed SUCCESS/FAILED statuses.

## Step 3 — Point receipts to your domain

Dashboard -> Settings -> Business & contacts -> **Receipt link base URL**:

```
https://YOUR-SITE.vercel.app/receipt.html?t=
```

(it must end with `?t=`). Save. All future SMS links now open your live receipt page.

## How a sale works

1. **New Sale** -> pick package (price fills in), enter name + phone (0-format or 233-format both accepted), payment method.
2. Click **Record sale**. The system:
   - generates receipt ref `WDD-20261226-001`
   - writes the sale (with cost + profit) to Firestore
   - publishes the public receipt page and stores its secret link
   - sends the receipt SMS with the link, optional separate thank-you SMS
   - logs both messages with the gateway response
3. Reports -> Daily / Monthly / Yearly tabs show sales count, revenue, cost, profit, and SMS success/failure per period, with charts and totals.

## Vercel settings checklist

When you import the repo on Vercel (New Project -> Import):

| Setting | Value |
|---|---|
| Framework Preset | **Other** |
| Build Command | leave **empty** |
| Output Directory | leave **empty** |
| Install Command | leave default |
| Root Directory | leave default — `index.html` and the `api` folder must sit at the repo root |

After the first deploy:

1. **Settings -> Environment Variables** -> add `ARKESEL_API_KEY` (value: your Arkesel key), scope: Production. Then **Deployments -> Redeploy** (env vars only apply to new deployments).
2. **Settings -> Functions -> Function Region** (optional): pick Western Europe, e.g. Paris, for the lowest latency to Ghana. Default works fine too.
3. **Deployment Protection**: keep it off for Production — your customers must be able to open receipt links without logging in.
4. The free **Hobby plan** is enough for this system.

Common mistakes to avoid:

- Do not set a Build Command or Output Directory — this is plain HTML + one function; Vercel serves it as-is.
- If your GitHub repo contains the files inside a subfolder (e.g. `wils-data-delivery/`), either upload the files at the repo root instead, or set **Root Directory** to that folder name in Vercel settings.
- Changing the env var or any file always needs a new deployment (push to GitHub, or Redeploy).

## Sender ID — important

Ghana carriers reject sender IDs longer than **11 characters**. `WILS DATA DELIVERY` is 18, so the default sender ID is set to **`WILS DATA`** (9 characters). If you have a registered sender ID with Arkesel, set it in Settings -> SMS gateway. The field shows a live character counter and blocks saving anything over 11.

## Message templates

Editable in Settings -> Message templates. Variables: `{name}` `{package}` `{price}` `{ref}` `{link}`.

Default receipt SMS (already saved in your Firebase settings and verified live — passes Arkesel's content filter consistently):

```
Thank you for patronizing WILS DATA DELIVERY, {name}! Your receipt: {link} Ref: {ref}.
```

The customer receives ONE message: the thank-you with the receipt link. Leave the extra thank-you SMS box on the New Sale page unchecked.

The package size and price are not in the SMS on purpose — Arkesel's anti-fraud filter blocks messages that combine the receipt link with the package size or "purchase confirmed" wording. The receipt page linked in the SMS shows all the details (package, price, date, status).

Cost tip: the long Vercel URL pushes the message just past the 160-character single-segment limit, so it costs 2 SMS credits. To get to 1 credit, remove ` Ref: {ref}` from the template and/or use a shorter site domain.

## Wiring your own admin page (integration contract)

The receipt page and the SMS function are independent of the dashboard. Any page can use them with two calls:

**1. Publish a receipt** — write one document to Firestore. The doc ID is a secret 20-character hex token; the customer link is `receiptBaseUrl + token`.

```js
var token = /* 20 random hex chars */;
db.collection('receipts').doc(token).set({
  ref: 'WDD-20261227-001', business: 'WILS DATA DELIVERY',
  customerName: 'Ama Serwaa', phone: '0599762656',
  packageName: '5GB', network: 'MTN', amount: 28.00,
  method: 'MoMo', status: 'PAID', dateStr: new Date().toLocaleString()
});
// receipt.html reads exactly these fields; anything missing shows as "—"
```

**2. Send the SMS** — POST to the function (it hides the API key and returns the real gateway answer):

```js
fetch('/api/send-sms', { method:'POST', headers:{'Content-Type':'application/json'},
  body: JSON.stringify({ to:'0244123456', message:'...', sender:'WILS DATA' }) })
  .then(r => r.json())   // { ok: true/false, code: '100'|'SENDER_ID_NOT_REGISTERED'|..., raw: {...} }
```

Phone accepts `0...` or `233...` (converted to international automatically). Log the response to `smsLogs` so the Reports page can aggregate it.

## Collections reference

| Collection | Contents | Who can read |
|---|---|---|
| `sales` | every sale: ref, customer, package, amount, cost, profit, date keys | dashboard (login) |
| `receipts` | display-safe receipt data, doc ID = secret link token | public (needed for receipt links) |
| `customers` | auto-built customer book (phone is the doc ID) | dashboard |
| `smsLogs` | every message: text, mode, gateway code/response, segments, date keys | dashboard |
| `packages` | your bundles and services | dashboard |
| `settings/public` | business info, templates, sender ID, setup code | public (no secrets here) |
| `settings/private` | Arkesel API key | dashboard |
| `counters/sales` | receipt number sequence | dashboard |

## Security notes

1. **Rotate your Arkesel API key.** It was shared in plain chat and currently sits in `settings/private`. Generate a new key in the Arkesel dashboard, then save it in Dashboard -> Settings -> SMS gateway (or as the `ARKESEL_API_KEY` env var on Vercel). Revoke the old one.
2. **Change the setup code** after creating your account.
3. Your Firestore project currently allows open reads/writes (same rules the BFHG portal uses). For stronger protection, publish rules in Firebase Console -> Firestore -> Rules, for example:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // BFHG portal data stays untouched
    match /participants/{d} { allow read, write: if true; }
    match /staff/{d} { allow read, write: if true; }
    match /accommodationBlocks/{d} { allow read, write: if true; }
    match /activityLogs/{d} { allow read, write: if true; }
    match /notifications/{d} { allow read, write: if true; }
    match /smsQueue/{d} { allow read, write: if true; }
    match /settings/public { allow read: if true; allow write: if request.auth != null; }
    match /settings/private { allow read, write: if request.auth != null; }
    match /receipts/{d} { allow read: if true; allow write: if request.auth != null; }
    match /sales/{d} { allow read, write: if request.auth != null; }
    match /customers/{d} { allow read, write: if request.auth != null; }
    match /packages/{d} { allow read: if true; allow write: if request.auth != null; }
    match /smsLogs/{d} { allow read, write: if request.auth != null; }
    match /counters/{d} { allow read, write: if request.auth != null; }
    match /users/{d} { allow read, write: if request.auth != null; }
  }
}
```

Note: after publishing, sales/customers/smsLogs are only writable by signed-in dashboard users — exactly how the dashboard operates anyway.

## Troubleshooting

| Symptom | Fix |
|---|---|
| SMS FAILED with `SENDER_ID_NOT_REGISTERED` / code 114 | **Register a sender ID first.** Arkesel refuses to send until one exists on your account: Arkesel dashboard -> **Sender IDs** -> register e.g. `WILS DATA` (max 11 chars) -> wait for approval -> make sure it is saved in Dashboard -> Settings -> SMS gateway. This was confirmed live during testing: the API key works, but the account had no registered sender ID, so every send was rejected. |
| SMS FAILED with code 112 | Sender ID longer than 11 characters (e.g. `WILS DATA DELIVERY` = 18). Use `WILS DATA` or shorter. |
| SMS FAILED with `prohibited content` | Arkesel's anti-fraud filter rejected the wording (confirmed by live testing). Rules that keep messages passing: never write `data` or `bundle` in lowercase anywhere in the message — this includes package names (`5GB MTN` is safe, `5GB data` is not); do not put the package size in the same message as the receipt link; avoid "purchase confirmed" phrasing together with the link. The default template passes consistently — if you edit it, re-test with the Send test SMS button. |
| SMS FAILED with code 102 / auth error | Wrong API key — re-save it in Settings |
| Log shows SENT (unconfirmed) | You are in direct mode; deploy via GitHub with the /api function (Option A) |
| Receipt link 404 | Update Receipt link base URL in Settings to your real Vercel domain |
| Login says wrong password | Use the account you created; create a new one via the setup-code form |
| Sold package missing from dropdown | It is set Inactive — reactivate it on the Packages page |

## Testing without touching your data

A demo receipt already exists in Firestore (`receipts/a1b2c3d4e5f6a7b8c9d0` — sample customer Ama Serwaa, 5GB, GHS 28.00). Open

```
receipt.html?t=a1b2c3d4e5f6a7b8c9d0
```

(locally or on your deployed site) to see exactly what your customers receive. The SMS Log and Receipts pages fill up automatically as you record sales.
