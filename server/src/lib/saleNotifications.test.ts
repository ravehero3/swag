import test from "node:test";
import assert from "node:assert/strict";
import { formatSaleAlertPayload } from "./saleNotifications.js";

test("formatSaleAlertPayload produces ASCII header title and Czech summary body", () => {
  const res = formatSaleAlertPayload({
    id: 42,
    email: "buyer@example.com",
    items: [
      { title: "Temný Beat", licenseName: "Unlimited", price: 1490 },
      { title: "Voodoo Kit", price: 500 },
    ],
    total: 1990,
    promo_code: "SLEVA",
    discount_percent: 10,
  });

  assert.equal(res.asciiTitle, "VOODOO808 Sale #42 - 1990 CZK");
  assert.match(res.asciiTitle, /^[\x20-\x7E]+$/);
  assert.match(res.pushBody, /Novy prodej na voodoo808\.com \(#42\)/);
  assert.match(res.pushBody, /Castka: 1990 Kc/);
  assert.match(res.pushBody, /Temný Beat \(Unlimited\) - 1490 CZK/);
  assert.match(res.pushBody, /Promo: SLEVA \(-10%\)/);
  assert.equal(res.emailSubject, "[VOODOO808] Nový prodej #42 (1990 Kč)");
});
