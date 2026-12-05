# ExchangeLog

Private, one-parent custody exchange & parenting-time log. Static site (HTML/CSS/JS). All data is stored in the browser's `localStorage`; nothing is sent to any server. Free tier up to 25 entries; **Pro** (one-time) unlocks unlimited entries, PDF reports with SHA-256 fingerprint, report re-check, CSV export and text summary.

Live: https://dking-2.github.io/exchangelog/

## Configure
Everything lives in `config.js`:
- `PAYHIP_PRODUCT_URL` – the Payhip product URL (replace `https://payhip.com/b/REPLACE_ME`). Until replaced, Buy buttons link to the Payhip store page.
- `PRO_CODE_HASHES` – SHA-256 hashes of valid Pro codes (uppercase alphanumerics only, dashes removed). The codes themselves are not in this repo.
- `PAYHIP_PRODUCT_SECRET` – optional, enables online verification of Payhip-generated license keys (see tradeoffs).

## Unlock tradeoffs
Offline codes: no server, no secret, works forever, but a code can be shared by a buyer (the app can't tell). Rotate by adding a new hash and delivering a new code. Payhip license API: CORS is open, but its `product-secret-key` must be in public JS, which Payhip advises against (anyone could read it). Use only if you accept that.

Not legal advice. Record-keeping tool only.
