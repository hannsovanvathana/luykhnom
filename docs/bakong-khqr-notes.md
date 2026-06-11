# Bakong KHQR — verified implementation notes

Compiled from official NBC documents (studied 2026-06-11):
- **Bakong Open API Documentation** v1.0.2 (May 2021) — `docs/Bakong-Open-API-Document.pdf`
- **KHQR SDK Documentation** v2.9 (May 2025) — `docs/KHQR-SDK-Document.pdf`
- Registration portal: https://api-bakong.nbc.gov.kh

---

## 1. Bakong Open API (REST)

Base URL: `https://api-bakong.nbc.gov.kh` (production). All endpoints are `POST`, JSON body.

| # | Endpoint | Auth | Purpose |
|---|----------|------|---------|
| 1 | `/v1/request_token` | none | Register: `{email, organization, project}` → verification code sent to email |
| 2 | `/v1/verify` | none | `{code}` (20 chars from email) → returns JWT `data.token` |
| 3 | `/v1/renew_token` | none | `{email}` → new token when expired |
| 4 | `/v1/generate_deeplink_by_qr` | none | `{qr, sourceInfo:{appIconUrl, appName, appDeepLinkCallback}}` → `data.shortLink` |
| 5 | `/v1/check_transaction_by_md5` | Bearer | `{md5}` → transaction details if paid |
| 6 | `/v1/check_transaction_by_hash` | Bearer | `{hash}` (full 64-char hash) |
| 7 | `/v1/check_transaction_by_short_hash` | Bearer | `{hash(8 chars), amount, currency}` |
| 8 | `/v1/check_bakong_account` | Bearer | `{accountId}` → responseCode 0 = exists, 1 = not found |

### Response envelope (all endpoints)
```json
{ "responseCode": 0, "errorCode": null, "responseMessage": "...", "data": { } }
```
- `responseCode`: 0 = success, 1 = fail.

### check_transaction_by_md5 — polling states
| State | responseCode | errorCode | Meaning |
|---|---|---|---|
| Paid ✅ | 0 | null | `data: {hash, fromAccountId, toAccountId, currency, amount, description}` |
| Not paid yet ⏳ | 1 | 1 | "Transaction could not be found" — **normal while waiting** |
| Failed ❌ | 1 | 3 | Transaction failed |

### Important operational facts
- **Token is a JWT valid ~3 months** (sample token: exp − iat = 93 days). Auto-renew via `/v1/renew_token` on HTTP 401.
- **HTTP 429 (rate limit) exists** — poll every 3–5 seconds, not faster.
- **Deeplink requires a dynamic QR** — API errorCode 2: "system does not support static QR code".
- API errorCodes: 1 tx not found · 2 static QR unsupported · 3 tx failed · 4 deeplink provider error · 5 missing fields · 6 unauthorized · 8 email already registered · 10 not registered · 11 account not found.

---

## 2. KHQR SDK — JavaScript (`npm install bakong-khqr`, latest 1.0.20)

```js
import { BakongKHQR, khqrData, IndividualInfo, MerchantInfo, SourceInfo } from "bakong-khqr";
```

### Generate (individual = personal account, what our app uses)
```js
const optionalData = {
  currency: khqrData.currency.khr,        // or .usd
  amount: 10000,                          // dynamic QR; omit for static QR
  expirationTimestamp: Date.now() + 15 * 60 * 1000,  // REQUIRED for dynamic QR (ms)
  merchantCategoryCode: "5999",           // default 5999
  billNumber: "INV-001", mobileNumber: "85512233455",
  storeLabel: "...", terminalLabel: "...", purposeOfTransaction: "...",
  languagePreference: "km",
  merchantNameAlternateLanguage: "ចន ស្មីន",
  merchantCityAlternateLanguage: "ភ្នំពេញ",
};
const info = new IndividualInfo(
  "user@bank",        // bakongAccountID (≤32 chars) — REQUIRED
  "John Smith",       // merchantName (≤25)          — REQUIRED
  "Phnom Penh",       // merchantCity (≤15, default Phnom Penh)
  optionalData);
const res = new BakongKHQR().generateIndividual(info);
// res.status.code === 0 → res.data.qr (string to render), res.data.md5 (for status polling)
```

Merchant variant: `new MerchantInfo(accountId, merchantName, merchantCity, merchantId, acquiringBank, optionalData)` — merchantId + acquiringBank are required for merchant QRs.

### Verify & decode (static methods)
```js
BakongKHQR.verify(qrString).isValid          // CRC + spec validation → boolean
const d = BakongKHQR.decode(qrString).data;
// d.merchantName, d.merchantCity, d.bakongAccountID
// d.transactionAmount  → STRING, e.g. "10000"
// d.transactionCurrency → "116" = KHR, "840" = USD
// d.merchantCategoryCode (MCC), d.billNumber, d.storeLabel,
// d.merchantType ("29" individual / "30" merchant),
// d.creationTimestamp, d.expirationTimestamp, d.crc
BakongKHQR.decodeNonKhqr(qrString)           // foreign EMV QR → raw tag map
```

### Deeplink (async, needs API url)
```js
const dl = await new BakongKHQR().generateDeepLink(
  "https://api-bakong.nbc.gov.kh/v1/generate_deeplink_by_qr",
  qrString,
  new SourceInfo(appIconUrl, appName, appDeepLinkCallback));
// dl.data.shortLink  e.g. https://bakong.page.link/xxxx
```

### Static vs dynamic QR
| | Static | Dynamic |
|---|---|---|
| `amount` | omitted (payer types it) | set |
| `expirationTimestamp` | not needed | **REQUIRED** (SDK error 45; 50 if in past; 46 expired) |
| pointOfInitiationMethod | "11" | "12" |
| Use in our app | "my QR" page, reusable | debt payback / receive exact amount |

### SDK error codes worth handling
1 account null · 3 account invalid · 4 amount invalid · 6 account length · 7 name length · 8 KHQR invalid · 13 can't reach Open API · 28 unsupported currency · 45 expiration required (dynamic) · 46 QR expired · 50 expiration in past · 51 invalid MCC.

---

## 3. Design implications for our expense app

1. **Receive-money flow**: `generateIndividual` with amount + `expirationTimestamp` (15 min) → render `data.qr` → backend polls `check_transaction_by_md5` (`errorCode 1` = keep waiting) every 3–5s → on success, auto-log income with `fromAccountId` as payer. Stop polling at QR expiry.
2. **Scan-to-expense**: `verify()` first, then `decode()` → map `transactionCurrency` "116"→KHR / "840"→USD; `transactionAmount` is a string → parseFloat. Static merchant QRs (most street merchants) have **no amount** — user enters what they paid.
3. **Auto-categorize** from `merchantCategoryCode` (e.g. 5812 food, 5541 fuel; 5999 = generic default, ignore it).
4. **Khmer display**: decode exposes `merchantNameAlternateLanguage` / city — prefer these when UI language is Khmer.
5. **Backend duties**: store email + JWT; renew on 401 via `/v1/renew_token`; never expose token to Angular.
6. **decodeNonKhqr** lets us read foreign EMV QRs (tourist use case) — low priority.

## 4. Registration checklist
1. POST `/v1/request_token` with email + organization + project (or register at api-bakong.nbc.gov.kh).
2. Get 20-char code from email → POST `/v1/verify` → save JWT.
3. Calendar reminder ~80 days: renew token (or auto-renew on 401).

---

## 5. KHQR display rules (Card Guideline — `docs/KHQR-Card-Guideline.pdf`)

How the QR must be rendered in our UI. Official assets downloadable at https://bakong.nbc.gov.kh.

### The KHQR card
- **Ratio 20:29** (width:height) — e.g. 220px wide → 319px tall. Square widget variant: **8:9** (400×450).
- **Red header = 12% of card height**, color **Bakong Bravery Red `#E1232E`**, with the white KHQR logo. Other brand colors: black `#000000`, Pearl White `#FFFFFF` card background.
- Margins: left/right 10% of height, top/bottom 8% of height. Shadow: 0 0 16px black 10%.
- **Left-align** receiver name and amount (NBC's UX research: left-aligned reads in ~0.5s vs 1–2s centered).
- **Font: Nunito Sans.** Sizes relative to card height: receiver name 3%, amount 6.5%, currency label 3% (330px card → ~10px / ~21px / ~10px).
- Empty amount state: show `0 KHR` or just `KHR`.
- Currency symbols `$` / `៛` may replace USD/KHR text.
- **Do NOT put anything else inside the card**: no account numbers, no Visa/Mastercard/UPI logos — account switching and other payment options go *outside* the card.

### Payment-method UI patterns (from the guideline's mockups)
- "Pay via Bakong App" list item → deeplink flow → returns to your app via `appDeepLinkCallback` with payment success.
- "KHQR Payment — scan to pay with Bakong app or any bank apps" → shows the card; suggest offering QR image download so it can be paid from another device.
- **Dynamic QR must display a countdown** ("1:27 | QR will be expired") matching `expirationTimestamp`.
