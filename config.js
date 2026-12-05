/* ExchangeLog configuration.
   >>> SWAP THIS ONE VALUE after you create the Payhip product: <<<
   PAYHIP_PRODUCT_URL -> your real Payhip product URL, e.g. "https://payhip.com/b/AbCdE"
   Until it is swapped, every Buy button falls back to the Payhip store page. */
window.EXCHANGELOG_CONFIG = {
  PAYHIP_PRODUCT_URL: "https://payhip.com/b/REPLACE_ME",
  STORE_FALLBACK_URL: "https://payhip.com/DavidKingStore7878",
  PRICE_LABEL: "$9",
  FREE_ENTRY_LIMIT: 25,
  /* Offline unlock: SHA-256 hashes of accepted Pro codes (codes are never stored in this repo).
     Add a new hash here to rotate the code you deliver on Payhip; old buyers keep working. */
  PRO_CODE_HASHES: [
    "d0c4a07af59f75a5d4442e3e19dac218fcec836ac2088ad8c2de25563a78d562",
    "466aa3a172cba214e15a0a0840894a761e07a8ab5f396acadb6259ac28a684f6",
    "eda60a9c1c9ab0327e72715dd45c422b0434eb58faceb1c1652d1dbcf6b0940f",
    "ca94412274ebc277933f984472de56695747b4c329607314fe5800f22a897f5a"
  ],
  /* OPTIONAL online check against Payhip's license API (CORS is allowed by Payhip).
     Leave empty to use only the offline codes above. If you fill this in, the per-product secret
     becomes public in this file (Payhip warns about this) - see README tradeoffs. */
  PAYHIP_PRODUCT_SECRET: ""
};
(function () {
  var c = window.EXCHANGELOG_CONFIG;
  c.BUY_URL = c.PAYHIP_PRODUCT_URL.indexOf("REPLACE_ME") === -1 ? c.PAYHIP_PRODUCT_URL : c.STORE_FALLBACK_URL;
  document.addEventListener("DOMContentLoaded", function () {
    document.querySelectorAll("[data-buy]").forEach(function (a) { a.href = c.BUY_URL; a.target = "_blank"; a.rel = "noopener"; });
    document.querySelectorAll("[data-price]").forEach(function (e) { e.textContent = c.PRICE_LABEL; });
    document.querySelectorAll("[data-limit]").forEach(function (e) { e.textContent = c.FREE_ENTRY_LIMIT; });
  });
})();
