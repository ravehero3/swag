import { Router, Request, Response } from "express";
import { randomUUID } from "node:crypto";
import { pool } from "../db.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { sendContractEmail, sendBankTransferInstructionsEmail } from "../email.js";
import {
  generateOrderItemContractPdf,
  isContractEligibleItem,
} from "../lib/contracts.js";
import { calculateOrderTotal, orderQualifiesForLicence } from "../lib/pricing.js";
import { onOrderCompleted, onFreebieDownloaded } from "../lib/marketing/hooks.js";
import { sendSaleAlertsForOrder } from "../lib/saleNotifications.js";
import { toClientKitArtworkUrl } from "../lib/kitArtworkUrl.js";
import {
  createReservedPayment,
  getExistingPaymentAction,
  isGoPayPaymentForOrder,
  isRetryOwner,
  type GoPayPaymentStatus,
  type PaymentCreationReservation,
} from "../lib/orderPayments.js";

export const BANK_TRANSFER_DETAILS = {
  accountNumber: "2845557133/0800",
  bankName: "Česká spořitelna",
  currency: "CZK",
  holderName: "VOODOO808",
};

// ── GoPay URL constants ───────────────────────────────────────────────────────
// These are hardcoded to match exactly the URLs registered in the GoPay merchant
// portal (https://gate.gopay.cz/gopay-partner/ → Nastavení → URL prodejního místa).
// Do NOT build these dynamically — any mismatch causes error 111.
const GOPAY_RETURN_URL = "https://voodoo808.com/payment/return";
const GOPAY_NOTIFY_URL = "https://voodoo808.com/payment/notify";

async function createGoPayPayment(
  gopay: any,
  basePaymentData: Record<string, any>,
  orderId: number,
): Promise<any> {
  // GoPay API requires return_url and notification_url nested inside a "callback" object.
  // Using top-level return_url / notify_url causes silent rejection or error 111.
  const paymentData = {
    ...basePaymentData,
    callback: {
      return_url: GOPAY_RETURN_URL,
      notification_url: GOPAY_NOTIFY_URL,
    },
  };
  console.log(`[GoPay] Creating payment for order ${orderId} with callback.return_url="${GOPAY_RETURN_URL}" callback.notification_url="${GOPAY_NOTIFY_URL}"`);
  const payment = await gopay.createPayment(paymentData);
  console.log(`[GoPay] createPayment response:`, JSON.stringify(payment));
  return payment;
}
// ─────────────────────────────────────────────────────────────────────────────

async function markExclusiveSoldForOrder(orderId: number): Promise<void> {
  try {
    const orderRes = await pool.query("SELECT items FROM orders WHERE id = $1", [orderId]);
    if (!orderRes.rows[0]) return;
    const items: any[] = Array.isArray(orderRes.rows[0].items) ? orderRes.rows[0].items : [];
    for (const item of items) {
      if (item.productType !== "beat" || !item.licenseTypeId || !item.productId) continue;
      const ltRes = await pool.query("SELECT name FROM license_types WHERE id = $1", [item.licenseTypeId]);
      if (!ltRes.rows[0]) continue;
      if ((ltRes.rows[0].name as string).toLowerCase().includes("exclusive")) {
        await pool.query("UPDATE beats SET exclusive_sold = true WHERE id = $1", [item.productId]);
        console.log(`[Exclusive] Beat ${item.productId} marked exclusive_sold (order ${orderId})`);
      }
    }
  } catch (e) {
    console.error(`[Exclusive] markExclusiveSoldForOrder failed for order ${orderId}:`, e);
  }
}

// Single choke point for "a real, paid order just became completed" — called
// from every one of the 3 places an order can transition into completed/paid
// (GoPay IPN, check-payment poll, admin manual status change). Never throws.
async function notifyOrderCompletedForMarketing(orderId: number): Promise<void> {
  try {
    const orderRes = await pool.query("SELECT email, user_id, items, total, marketing_consent FROM orders WHERE id = $1", [orderId]);
    const order = orderRes.rows[0];
    if (!order) return;
    if (Number(order.total) <= 0) return; // $0 orders are freebies, handled by onFreebieDownloaded via claim-free
    const items: any[] = Array.isArray(order.items) ? order.items : [];
    await onOrderCompleted({ orderId, email: order.email, userId: order.user_id, items, marketingConsent: !!order.marketing_consent });
    // Record in-app bell notification + email receipt + ntfy phone push (deduped)
    await sendSaleAlertsForOrder(orderId);
  } catch (e) {
    console.error(`[Marketing] notifyOrderCompletedForMarketing failed for order ${orderId}:`, e);
  }
}

const paymentCreationReservation: PaymentCreationReservation = {
  async reserve({ orderId, expectedPaymentId, expectedStatus, token, orderNumber }) {
    const result = await pool.query(
      `UPDATE orders
       SET gopay_payment_creation_token = $1, gopay_payment_creation_order_number = $2
       WHERE id = $3
         AND gopay_payment_creation_token IS NULL
         AND gopay_payment_id IS NOT DISTINCT FROM $4
         AND status = $5
       RETURNING id`,
      [token, orderNumber, orderId, expectedPaymentId, expectedStatus]
    );
    return result.rows.length > 0;
  },
  async complete({ orderId, expectedPaymentId, expectedStatus, token, orderNumber, paymentId }) {
    const result = await pool.query(
      `UPDATE orders
       SET gopay_payment_id = $1, gopay_payment_order_number = $2,
           gopay_payment_creation_token = NULL, gopay_payment_creation_order_number = NULL,
           status = 'pending'
       WHERE id = $3 AND gopay_payment_creation_token = $4
         AND gopay_payment_id IS NOT DISTINCT FROM $5
         AND status = $6
       RETURNING id`,
      [paymentId, orderNumber, orderId, token, expectedPaymentId, expectedStatus]
    );
    return result.rows.length > 0;
  },
  async release({ orderId, token }) {
    await pool.query(
      `UPDATE orders
       SET gopay_payment_creation_token = NULL, gopay_payment_creation_order_number = NULL
       WHERE id = $1 AND gopay_payment_creation_token = $2`,
      [orderId, token]
    );
  },
};

async function completeOrderFromGoPay(orderId: number, paymentId: string | number): Promise<boolean> {
  const result = await pool.query(
    `UPDATE orders SET status = 'completed'
     WHERE id = $1 AND gopay_payment_id = $2 AND status NOT IN ('completed', 'paid')
     RETURNING id`,
    [orderId, paymentId]
  );
  if (result.rows.length === 0) return false;

  try {
    await sendContractEmail(orderId);
  } catch (error) {
    console.error("[GoPay] Contract email error:", error);
  }
  markExclusiveSoldForOrder(orderId).catch(() => {});
  notifyOrderCompletedForMarketing(orderId).catch(() => {});
  return true;
}

const router = Router();

router.get("/", requireAdmin, async (_req: Request, res: Response) => {
  try {
    const result = await pool.query("SELECT * FROM orders ORDER BY created_at DESC");
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: "Chyba při načítání objednávek" });
  }
});

router.get("/my", requireAuth, async (req: Request, res: Response) => {
  try {
    const result = await pool.query(
      "SELECT * FROM orders WHERE user_id = $1 ORDER BY created_at DESC",
      [req.session.userId]
    );

    // For paid and free orders, attach the current download URL for each item so the
    // account page can show a "Stáhnout" link (Google Drive URL or signed B2 URL).
    const orders = result.rows;
    const isPaid = (status: string) => status === "completed" || status === "paid";
    const isFreeOrder = (o: any) => Number(o.total) === 0 || o.payment_method === "free";
    const needsEnrichment = (o: any) => isPaid(o.status) || isFreeOrder(o);

    // Collect all (productType, productId) pairs we need to look up.
    const beatIds = new Set<number>();
    const kitIds = new Set<number>();
    for (const o of orders) {
      if (!needsEnrichment(o)) continue;
      const items = Array.isArray(o.items) ? o.items : [];
      for (const it of items) {
        if (!it || !it.productId) continue;
        if (it.productType === "beat") beatIds.add(Number(it.productId));
        else if (it.productType === "sound_kit" || it.productType === "kit") kitIds.add(Number(it.productId));
      }
    }

    const beatMap = new Map<number, { file_url: string; trackout_url: string | null; artwork_url: string | null; title: string }>();
    if (beatIds.size > 0) {
      const r = await pool.query(
        "SELECT id, title, file_url, trackout_url, artwork_url FROM beats WHERE id = ANY($1::int[])",
        [Array.from(beatIds)]
      );
      for (const row of r.rows) beatMap.set(row.id, row);
    }

    const kitMap = new Map<number, { file_url: string; artwork_url: string | null; title: string }>();
    if (kitIds.size > 0) {
      const r = await pool.query(
        "SELECT id, title, file_url, artwork_url FROM sound_kits WHERE id = ANY($1::int[])",
        [Array.from(kitIds)]
      );
      for (const row of r.rows) kitMap.set(row.id, row);
    }

    // Helper: given a stored file_url (Google Drive URL, full http URL, or B2 key),
    // return the URL the customer should use to access the file.
    async function resolveDownload(fileUrl: string | null | undefined): Promise<string | null> {
      if (!fileUrl) return null;
      // External URL (Google Drive, Dropbox, etc.) — return as-is
      if (/^https?:\/\//i.test(fileUrl)) return fileUrl;
      // Local public path
      if (fileUrl.startsWith("/")) return fileUrl;
      // Otherwise treat as a B2 ZIP key — generate a fresh signed URL (legacy)
      try {
        const { generateDownloadUrl, STORAGE_BUCKETS } = await import("../lib/storage.js");
        return await generateDownloadUrl(STORAGE_BUCKETS.ZIPS, fileUrl, 7 * 24 * 60 * 60);
      } catch {
        return null;
      }
    }

    const enriched = await Promise.all(
      orders.map(async (o: any) => {
        if (!needsEnrichment(o)) return o;
        const items = Array.isArray(o.items) ? o.items : [];
        const itemsOut = await Promise.all(
          items.map(async (it: any, itemIndex: number) => {
            if (!it || !it.productId) return it;
            let product: any = null;
            let trackoutUrl: string | null = null;
            if (it.productType === "beat") {
              product = beatMap.get(Number(it.productId));
              trackoutUrl = product ? product.trackout_url : null;
            } else if (it.productType === "sound_kit" || it.productType === "kit") {
              product = kitMap.get(Number(it.productId));
            }
            const downloadUrl = product ? await resolveDownload(product.file_url) : null;
            const trackoutDownloadUrl = trackoutUrl ? await resolveDownload(trackoutUrl) : null;
            const contractAvailable =
              orderQualifiesForLicence(o) && isContractEligibleItem(it);
            return {
              ...it,
              artwork_url: toClientKitArtworkUrl(product?.artwork_url || it.artwork_url || "") || null,
              downloadUrl,
              trackoutDownloadUrl,
              contractAvailable,
              contractDownloadUrl: contractAvailable
                ? `/api/orders/${o.id}/contract/${itemIndex}`
                : null,
            };
          })
        );
        return { ...o, items: itemsOut };
      })
    );

    res.json(enriched);
  } catch (error) {
    console.error("Orders fetch error:", error);
    res.status(500).json({ error: "Chyba při načítání objednávek" });
  }
});

router.get("/:id/contract/:itemIndex", requireAuth, async (req: Request, res: Response) => {
  try {
    const orderId = parseInt(req.params.id, 10);
    const itemIndex = parseInt(req.params.itemIndex, 10);
    if (Number.isNaN(orderId) || Number.isNaN(itemIndex)) {
      return res.status(400).json({ error: "Neplatné parametry" });
    }

    const orderRes = await pool.query(
      "SELECT * FROM orders WHERE id = $1 AND user_id = $2",
      [orderId, req.session.userId]
    );
    if (orderRes.rows.length === 0) {
      return res.status(404).json({ error: "Objednávka nenalezena" });
    }

    const order = orderRes.rows[0];
    const paid = order.status === "completed" || order.status === "paid";
    if (!paid) {
      return res.status(403).json({ error: "Licence je dostupná až po zaplacení objednávky" });
    }
    if (!orderQualifiesForLicence(order)) {
      return res.status(403).json({ error: "Licence není vydávána pro bezplatné objednávky" });
    }

    const items: any[] = Array.isArray(order.items) ? order.items : [];
    const item = items[itemIndex];
    if (!item) return res.status(404).json({ error: "Položka nenalezena" });
    if (!isContractEligibleItem(item)) {
      return res.status(400).json({ error: "Tato položka nemá licenční smlouvu" });
    }

    const pdf = await generateOrderItemContractPdf(order, item);
    if (!pdf) {
      return res.status(404).json({ error: "Šablona smlouvy není dostupná" });
    }

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${pdf.filename}"`);
    res.send(pdf.buffer);
  } catch (error) {
    console.error("Contract download error:", error);
    res.status(500).json({ error: "Chyba při generování smlouvy" });
  }
});

router.post("/", async (req: Request, res: Response) => {
  try {
    const { email, items, buyerLegalName, buyerArtistName, buyerAddress, paymentMethod, promoCode } = req.body;
    const userId = req.session.userId || null;
    const method = paymentMethod === "bank_transfer" ? "bank_transfer" : paymentMethod === "free" ? "free" : "gopay";

    const rawItems: any[] = Array.isArray(items) ? items : [];
    let discountPercent = 0;
    let appliedPromoCode: string | null = null;

    if (promoCode && typeof promoCode === "string" && promoCode.trim().length > 0) {
      const promoRes = await pool.query(
        "SELECT discount_percent FROM promo_codes WHERE UPPER(code) = UPPER($1) AND is_active = true AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)",
        [promoCode.trim()]
      );
      if (promoRes.rows.length > 0) {
        discountPercent = promoRes.rows[0].discount_percent;
        appliedPromoCode = promoCode.trim().toUpperCase();
      }
    }

    const { finalTotal, kitSubtotal } = calculateOrderTotal(rawItems, discountPercent);

    if (appliedPromoCode && discountPercent > 0 && kitSubtotal === 0) {
      return res.status(400).json({
        error: "Sleva platí pouze na zvukové kity (ne na beaty)",
      });
    }

    // Block order if any beat's exclusive license has already been sold
    for (const item of rawItems) {
      if (item.productType !== "beat" || !item.licenseTypeId || !item.productId) continue;
      const ltRes = await pool.query("SELECT name FROM license_types WHERE id = $1", [item.licenseTypeId]);
      if (!ltRes.rows[0]) continue;
      if ((ltRes.rows[0].name as string).toLowerCase().includes("exclusive")) {
        const beatRes = await pool.query("SELECT title, exclusive_sold FROM beats WHERE id = $1", [item.productId]);
        if (beatRes.rows[0]?.exclusive_sold) {
          return res.status(409).json({
            error: `Exkluzivní licence pro beat "${beatRes.rows[0].title || item.title || ''}" již byla prodána.`,
          });
        }
      }
    }

    const result = await pool.query(
      `INSERT INTO orders (user_id, email, items, total, status, buyer_legal_name, buyer_artist_name, buyer_address, payment_method, promo_code, discount_percent)
       VALUES ($1, $2, $3, $4, 'pending', $5, $6, $7, $8, $9, $10) RETURNING *`,
      [userId, email, JSON.stringify(rawItems), finalTotal, buyerLegalName || null, buyerArtistName || null, buyerAddress || null, method, appliedPromoCode, discountPercent]
    );

    res.json(result.rows[0]);
  } catch (error) {
    console.error("Error creating order:", error);
    res.status(500).json({ error: "Chyba při vytváření objednávky" });
  }
});

async function handleGoPayPayment(req: Request, res: Response, retry: boolean) {
  try {
    const orderId = parseInt(req.params.id, 10);
    if (isNaN(orderId)) return res.status(400).json({ error: "Invalid order ID" });
    const userId = req.session?.userId || null;

    if (retry && userId === null) {
      return res.status(401).json({ error: "Přihlášení vyžadováno" });
    }

    const orderResult = retry
      ? await pool.query("SELECT * FROM orders WHERE id = $1 AND user_id = $2", [orderId, userId])
      : userId
        ? await pool.query("SELECT * FROM orders WHERE id = $1 AND user_id = $2", [orderId, userId])
        : await pool.query("SELECT * FROM orders WHERE id = $1 AND user_id IS NULL", [orderId]);

    if (orderResult.rows.length === 0) {
      return res.status(404).json({ error: "Objednávka nenalezena" });
    }

    const order = orderResult.rows[0];
    if (retry && !isRetryOwner(order.user_id, userId)) {
      return res.status(404).json({ error: "Objednávka nenalezena" });
    }

    if (order.status === "completed" || order.status === "paid") {
      return res.status(400).json({ error: "Objednávka je již zaplacena" });
    }
    if (retry && Number(order.total) <= 0) {
      return res.status(400).json({ error: "Tuto objednávku nelze znovu zaplatit" });
    }

    const clientId = process.env.GOPAY_CLIENT_ID;
    const clientSecret = process.env.GOPAY_CLIENT_SECRET;
    const goId = process.env.GOPAY_GOID;

    if (!clientId || !clientSecret || !goId) {
      return res.status(503).json({
        error: "Platební brána není nakonfigurována. Kontaktujte prosím správce."
      });
    }

    const { GoPay } = await import("../lib/gopay.js");
    const isSandbox = process.env.GOPAY_SANDBOX === "true" || process.env.NODE_ENV !== "production";
    const gopay = new GoPay(clientId, clientSecret, isSandbox);

    if (order.gopay_payment_creation_token) {
      return res.status(409).json({ error: "Vytváření platby již probíhá. Zkuste to prosím za chvíli." });
    }

    if (order.gopay_payment_id) {
      const currentStatus = await gopay.getStatus(order.gopay_payment_id) as GoPayPaymentStatus;
      if (!isGoPayPaymentForOrder(order, order.gopay_payment_id, currentStatus, Number(goId))) {
        console.error(`[GoPay] Refusing unverified payment for order ${orderId}`);
        return res.status(409).json({ error: "Stávající platbu se nepodařilo bezpečně ověřit." });
      }

      const action = getExistingPaymentAction(currentStatus.state);
      if (action === "paid") {
        await completeOrderFromGoPay(orderId, order.gopay_payment_id);
        return res.status(400).json({ error: "Objednávka je již zaplacena" });
      }
      if (action === "reuse") {
        if (typeof currentStatus.gw_url !== "string" || !currentStatus.gw_url) {
          return res.status(409).json({ error: "Aktivní platba již existuje, ale odkaz GoPay není dostupný." });
        }
        return res.json({ gw_url: currentStatus.gw_url, payment_id: order.gopay_payment_id });
      }
      if (action !== "retry") {
        return res.status(409).json({ error: "Stávající platbu nelze opakovat." });
      }
    }

    const items: Array<{ name: string; amount: number; count: number }> = [];
    if (Array.isArray(order.items)) {
      for (const item of order.items) {
        items.push({ name: item.title || "Produkt", amount: Math.round(Number(item.price) * 100), count: 1 });
      }
    }
    if (items.length === 0) {
      items.push({ name: `Objednávka #${order.id}`, amount: Math.round(Number(order.total) * 100), count: 1 });
    }

    const basePaymentData = {
      payer: { contact: { email: order.email } },
      target: { type: "ACCOUNT", goid: parseInt(goId, 10) },
      amount: Math.round(Number(order.total) * 100),
      currency: "CZK",
      order_number: order.gopay_payment_id
        ? `${order.id}-r${Date.now()}-${randomUUID().slice(0, 8)}`
        : String(order.id),
      order_description: `Objednávka #${order.id}`,
      items,
      lang: "CS",
    };

    const creation = await createReservedPayment(paymentCreationReservation, {
      orderId: order.id,
      expectedPaymentId: order.gopay_payment_id ?? null,
      expectedStatus: order.status,
      orderNumber: basePaymentData.order_number,
      create: () => createGoPayPayment(gopay, basePaymentData, order.id),
    });
    if (creation.kind === "busy") {
      return res.status(409).json({ error: "Vytváření platby již probíhá. Zkuste to prosím za chvíli." });
    }
    if (creation.kind === "failed") {
      console.error("[GoPay] Payment creation failed:", creation.error);
      return res.status(502).json({ error: "Nepodařilo se vytvořit platbu." });
    }
    if (creation.kind === "indeterminate" || creation.kind === "unbound") {
      console.error(`[GoPay] Payment creation outcome is uncertain for order ${order.id}: ${creation.kind}`);
      return res.status(502).json({ error: "Výsledek vytvoření platby se ověřuje. Nezadávejte platbu znovu." });
    }
    if (typeof creation.payment.gw_url !== "string" || !creation.payment.gw_url) {
      return res.status(502).json({ error: "Platba byla vytvořena, ale odkaz GoPay není dostupný." });
    }
    return res.json({ gw_url: creation.payment.gw_url, payment_id: creation.payment.id });
  } catch (error) {
    console.error("GoPay payment error:", error);
    return res.status(500).json({ error: "Chyba při vytváření platby" });
  }
}

router.post("/:id/pay", (req: Request, res: Response) => handleGoPayPayment(req, res, false));

router.post("/:id/retry-payment", requireAuth, (req: Request, res: Response) => handleGoPayPayment(req, res, true));

router.post("/:id/bank-transfer", async (req: Request, res: Response) => {
  try {
    const orderId = parseInt(req.params.id, 10);
    const userId = req.session?.userId || null;

    const orderResult = userId
      ? await pool.query("SELECT * FROM orders WHERE id = $1 AND user_id = $2", [orderId, userId])
      : await pool.query("SELECT * FROM orders WHERE id = $1 AND user_id IS NULL", [orderId]);

    if (orderResult.rows.length === 0) {
      return res.status(404).json({ error: "Objednávka nenalezena" });
    }

    const order = orderResult.rows[0];

    if (order.status === "completed" || order.status === "paid") {
      return res.status(400).json({ error: "Objednávka je již zaplacena" });
    }

    await pool.query(
      "UPDATE orders SET status = 'awaiting_payment', payment_method = 'bank_transfer' WHERE id = $1",
      [orderId]
    );

    try {
      await sendBankTransferInstructionsEmail(orderId);
    } catch (err) {
      console.error("[Email] Bank transfer instructions email error:", err);
    }

    return res.json({
      success: true,
      orderId: order.id,
      variableSymbol: String(order.id),
      amount: Number(order.total),
      ...BANK_TRANSFER_DETAILS,
      messageForRecipient: `VOODOO808 ${order.id}`,
    });
  } catch (error) {
    console.error("Bank transfer error:", error);
    res.status(500).json({ error: "Chyba při zpracování bankovního převodu" });
  }
});

router.post("/:id/claim-free", requireAuth, async (req: Request, res: Response) => {
  try {
    const orderId = parseInt(req.params.id, 10);
    const { marketingConsent } = req.body || {};

    const orderResult = await pool.query(
      "SELECT * FROM orders WHERE id = $1 AND user_id = $2",
      [orderId, req.session.userId]
    );

    if (orderResult.rows.length === 0) {
      return res.status(404).json({ error: "Objednávka nenalezena" });
    }

    const order = orderResult.rows[0];

    if (Number(order.total) > 0) {
      return res.status(400).json({ error: "Tato objednávka není zdarma" });
    }

    await pool.query(
      "UPDATE orders SET status = 'completed' WHERE id = $1",
      [orderId]
    );

    try {
      await sendContractEmail(orderId);
    } catch (err) {
      console.error("[Email] Free download email error:", err);
    }

    const items: any[] = Array.isArray(order.items) ? order.items : [];
    onFreebieDownloaded({
      email: order.email,
      userId: order.user_id,
      items,
      source: "account_free_claim",
      marketingConsent: !!marketingConsent,
    }).catch(() => {});

    // Notify admin about free downloads
    for (const item of items) {
      if (item.productType === "beat" && item.title) {
        await notifyFreeBeat(item.title, item.productId, order.email).catch(() => {});
      }
    }

    return res.json({ success: true });
  } catch (error) {
    console.error("Claim free error:", error);
    res.status(500).json({ error: "Chyba při zpracování" });
  }
});

router.get("/:id/status", async (req: Request, res: Response) => {
  try {
    const orderId = parseInt(req.params.id, 10);
    if (isNaN(orderId)) return res.status(400).json({ error: "Invalid order ID" });

    const result = await pool.query(
      "SELECT id, status, total, items, email, created_at FROM orders WHERE id = $1",
      [orderId]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: "Objednávka nenalezena" });

    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: "Chyba při načítání stavu objednávky" });
  }
});

// Actively query GoPay for the current payment status and sync it to the DB.
// Called by the PaymentStatus page when the customer returns from the gateway.
router.post("/:id/check-payment", async (req: Request, res: Response) => {
  try {
    const orderId = parseInt(req.params.id, 10);
    if (isNaN(orderId)) return res.status(400).json({ error: "Invalid order ID" });

    const result = await pool.query(
      "SELECT id, status, total, gopay_payment_id, gopay_payment_order_number FROM orders WHERE id = $1",
      [orderId]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: "Objednávka nenalezena" });

    const order = result.rows[0];

    // Already finalised — return current status immediately
    if (order.status === "completed" || order.status === "paid" || order.status === "cancelled") {
      return res.json({ status: order.status, source: "db" });
    }

    // No GoPay payment ID stored yet — nothing to query
    if (!order.gopay_payment_id) {
      return res.json({ status: order.status, source: "db", note: "no_gopay_id" });
    }

    const clientId = process.env.GOPAY_CLIENT_ID;
    const clientSecret = process.env.GOPAY_CLIENT_SECRET;
    const goId = process.env.GOPAY_GOID;

    if (!clientId || !clientSecret || !goId) {
      return res.json({ status: order.status, source: "db", note: "gopay_not_configured" });
    }

    const { GoPay } = await import("../lib/gopay.js");
    const isSandbox = process.env.GOPAY_SANDBOX === "true" || process.env.NODE_ENV !== "production";
    const gopay = new GoPay(clientId, clientSecret, isSandbox);

    const gopayStatus = await gopay.getStatus(order.gopay_payment_id) as GoPayPaymentStatus;
    console.log(`[GoPay] check-payment order=${orderId} payment=${order.gopay_payment_id} state=${gopayStatus?.state}`);

    if (!gopayStatus || typeof gopayStatus !== "object") {
      return res.json({ status: order.status, source: "db", note: "gopay_query_failed" });
    }
    if (!isGoPayPaymentForOrder(order, order.gopay_payment_id, gopayStatus, Number(goId))) {
      console.error(`[GoPay] Refusing unverified status for order ${orderId}`);
      return res.status(409).json({ status: order.status, note: "payment_verification_failed" });
    }

    // Map GoPay states to our order status
    const gopayState: string = gopayStatus.state || "";
    let newStatus: string | null = null;

    if (gopayState === "PAID") {
      newStatus = "completed";
    } else if (gopayState === "PAYMENT_METHOD_CHOSEN" || gopayState === "AUTHORIZED") {
      newStatus = "pending"; // still processing, no change needed
    } else if (gopayState === "CANCELED" || gopayState === "TIMEOUTED" || gopayState === "REFUNDED") {
      newStatus = "cancelled";
    }

    if (newStatus && newStatus !== order.status && newStatus !== "pending") {
      const updated = await pool.query(
        `UPDATE orders SET status = $1
         WHERE id = $2 AND gopay_payment_id = $3 AND status NOT IN ('completed', 'paid')
           AND gopay_payment_creation_token IS NULL
         RETURNING id`,
        [newStatus, orderId, order.gopay_payment_id]
      );
      if (updated.rows.length === 0) {
        return res.json({ status: order.status, source: "db" });
      }
      console.log(`[GoPay] check-payment updated order=${orderId} to status=${newStatus}`);

      if (newStatus === "completed") {
        await sendContractEmail(orderId).catch((err) => {
          console.error("[GoPay] check-payment email error:", err);
        });
        markExclusiveSoldForOrder(orderId).catch(() => {});
        notifyOrderCompletedForMarketing(orderId).catch(() => {});
      }
    }

    return res.json({
      status: newStatus ?? order.status,
      gopayState,
      source: "gopay",
    });
  } catch (error) {
    console.error("check-payment error:", error);
    res.status(500).json({ error: "Chyba při ověřování platby" });
  }
});

router.post("/:id/notify", (_req: Request, res: Response) => {
  res.status(410).json({ error: "Tento GoPay notifikační endpoint již není podporován." });
});

router.delete("/:id/cancel", requireAuth, async (req: Request, res: Response) => {
  try {
    const orderId = parseInt(req.params.id, 10);

    const orderResult = await pool.query(
      "SELECT * FROM orders WHERE id = $1 AND user_id = $2",
      [orderId, req.session.userId]
    );

    if (orderResult.rows.length === 0) {
      return res.status(404).json({ error: "Objednávka nenalezena" });
    }

    const order = orderResult.rows[0];
    const cancelableStatuses = ["pending", "awaiting_payment"];

    if (!cancelableStatuses.includes(order.status)) {
      return res.status(400).json({ error: "Tuto objednávku nelze zrušit — již byla zaplacena nebo zpracována." });
    }

    const cancelled = await pool.query(
      `UPDATE orders SET status = 'cancelled'
       WHERE id = $1 AND user_id = $2 AND gopay_payment_creation_token IS NULL
         AND status IN ('pending', 'awaiting_payment')
       RETURNING id`,
      [orderId, req.session.userId]
    );
    if (cancelled.rows.length === 0) {
      return res.status(409).json({ error: "Objednávku nelze zrušit, protože se právě zpracovává platba." });
    }
    res.json({ success: true });
  } catch (error) {
    console.error("Cancel order error:", error);
    res.status(500).json({ error: "Chyba při rušení objednávky" });
  }
});

router.put("/:id/status", requireAdmin, async (req: Request, res: Response) => {
  try {
    const { status } = req.body;
    const result = await pool.query(
      "UPDATE orders SET status = $1 WHERE id = $2 AND gopay_payment_creation_token IS NULL RETURNING *",
      [status, req.params.id]
    );
    const updatedOrder = result.rows[0];
    if (!updatedOrder) {
      const exists = await pool.query("SELECT id FROM orders WHERE id = $1", [req.params.id]);
      if (exists.rows.length === 0) return res.status(404).json({ error: "Objednávka nenalezena" });
      return res.status(409).json({ error: "Objednávka se právě zpracovává." });
    }
    if (status === "completed" || status === "paid") {
      try {
        await sendContractEmail(updatedOrder.id);
      } catch (err) {
        console.error("[Email] Contract email on admin approval error:", err);
      }
      markExclusiveSoldForOrder(updatedOrder.id).catch(() => {});
      notifyOrderCompletedForMarketing(updatedOrder.id).catch(() => {});
    }
    res.json(updatedOrder);
  } catch (error) {
    res.status(500).json({ error: "Chyba při aktualizaci objednávky" });
  }
});

router.post("/:id/resend-downloads", requireAdmin, async (req: Request, res: Response) => {
  try {
    const orderId = parseInt(req.params.id, 10);
    const orderRes = await pool.query("SELECT * FROM orders WHERE id = $1", [orderId]);
    const order = orderRes.rows[0];
    if (!order) return res.status(404).json({ error: "Objednávka nenalezena" });

    await sendContractEmail(order.id);
    res.json({ success: true, message: `E-mail se soubory byl znovu odeslán na ${order.email}` });
  } catch (error: any) {
    console.error("[Orders] Resend downloads error:", error);
    res.status(500).json({ error: error.message || "Nepodařilo se odeslat e-mail se soubory" });
  }
});

router.delete("/:id", requireAdmin, async (req: Request, res: Response) => {
  try {
    const result = await pool.query("DELETE FROM orders WHERE id = $1 RETURNING id", [req.params.id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Objednávka nenalezena" });
    }
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: "Chyba při mazání objednávky" });
  }
});

export default router;
