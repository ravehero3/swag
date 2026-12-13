import { Resend } from "resend";
import { pool } from "../db.js";
import { notifyPurchase } from "./notificationHelpers.js";
import { renderBrandedEmailShell, BRAND } from "./marketing/brandKit.js";

export interface SaleNotificationOrder {
  id: number;
  email: string;
  items: any[];
  total: number;
  payment_method?: string | null;
  promo_code?: string | null;
  discount_percent?: number | null;
  buyer_legal_name?: string | null;
  buyer_artist_name?: string | null;
}

function escapeHtml(text: unknown): string {
  const s = text == null ? "" : String(text);
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeNtfyConfig() {
  const rawTopic = (process.env.NTFY_TOPIC || "").trim();
  const rawServer = (process.env.NTFY_SERVER || "https://ntfy.sh").trim().replace(/\/+$/, "");
  if (!rawTopic) return null;
  return { server: rawServer, topic: rawTopic };
}

export function formatSaleAlertPayload(order: SaleNotificationOrder): {
  asciiTitle: string;
  pushBody: string;
  emailSubject: string;
  itemSummaryLines: string[];
} {
  const items = Array.isArray(order.items) ? order.items : [];
  const totalRounded = Math.round(Number(order.total) || 0);
  const itemSummaryLines = items.map((item: any) => {
    const title = String(item?.title || item?.name || "Produkt");
    const license = item?.licenseName ? ` (${item.licenseName})` : "";
    const price = Number(item?.price);
    const priceLabel = Number.isFinite(price) ? ` - ${Math.round(price)} CZK` : "";
    return `${title}${license}${priceLabel}`;
  });

  const itemSummaryText =
    itemSummaryLines.length > 0 ? itemSummaryLines.join("\n") : `Objednavka #${order.id}`;
  const promoNote = order.promo_code
    ? `\nPromo: ${order.promo_code} (-${order.discount_percent || 0}%)`
    : "";

  const asciiTitle = `VOODOO808 Sale #${order.id} - ${totalRounded} CZK`;
  const pushBody = [
    `Novy prodej na voodoo808.com (#${order.id})`,
    `Castka: ${totalRounded} Kc`,
    `Zakaznik: ${order.email}`,
    itemSummaryText + promoNote,
  ].join("\n");

  const emailSubject = `[VOODOO808] Nový prodej #${order.id} (${totalRounded} Kč)`;

  return { asciiTitle, pushBody, emailSubject, itemSummaryLines };
}

export async function resolveAdminSaleRecipients(): Promise<string[]> {
  const envRecipients = (process.env.ADMIN_EMAIL || "")
    .split(",")
    .map((e) => e.trim())
    .filter((e) => e.includes("@"));
  if (envRecipients.length > 0) {
    return envRecipients;
  }

  try {
    const res = await pool.query(
      "SELECT email FROM users WHERE is_admin = true AND email IS NOT NULL AND email <> '' ORDER BY id LIMIT 3"
    );
    return res.rows.map((r: any) => String(r.email).trim()).filter((e: string) => e.includes("@"));
  } catch (err) {
    console.error("[SaleNotify] Failed to resolve admin email recipients:", err);
    return [];
  }
}

export async function sendNtfyPush(input: {
  asciiTitle: string;
  body: string;
  clickUrl?: string;
}): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  const cfg = normalizeNtfyConfig();
  if (!cfg) {
    return { ok: false, skipped: true, error: "NTFY_TOPIC není nastaven" };
  }

  try {
    const res = await fetch(`${cfg.server}/${encodeURIComponent(cfg.topic)}`, {
      method: "POST",
      headers: {
        // Keep HTTP headers strictly ASCII so Node fetch never rejects UTF-8/emoji
        Title: input.asciiTitle.replace(/[^\x20-\x7E]/g, ""),
        Priority: "high",
        Tags: "moneybag,tada",
        ...(input.clickUrl ? { Click: input.clickUrl } : {}),
        "Content-Type": "text/plain; charset=utf-8",
      },
      body: input.body,
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      return { ok: false, error: `HTTP ${res.status} ${txt.slice(0, 120)}` };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || String(err) };
  }
}

export async function sendAdminSaleEmail(
  order: SaleNotificationOrder,
  recipients: string[],
  options?: { isTest?: boolean }
): Promise<{ ok: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY || process.env.RESEND_API;
  if (!apiKey) {
    return { ok: false, error: "RESEND_API_KEY není nastaven" };
  }
  if (recipients.length === 0) {
    return { ok: false, error: "Chybí e-mail administrátora" };
  }

  const fromAddress = process.env.RESEND_FROM || "VOODOO808 <info@voodoo808.com>";
  const appUrl = process.env.APP_URL || "https://voodoo808.com";
  const payload = formatSaleAlertPayload(order);
  const items = Array.isArray(order.items) ? order.items : [];

  const itemRowsHtml =
    items.length > 0
      ? items
          .map(
            (item: any) => `
          <tr>
            <td style="padding:10px 12px;border-bottom:1px solid ${BRAND.border};color:${BRAND.textPrimary};font-size:14px;">
              <strong>${escapeHtml(item?.title || item?.name || "Produkt")}</strong>
              ${item?.licenseName ? `<br><span style="color:${BRAND.textMuted};font-size:12px;">${escapeHtml(item.licenseName)}</span>` : ""}
            </td>
            <td align="right" style="padding:10px 12px;border-bottom:1px solid ${BRAND.border};color:${BRAND.textPrimary};font-size:14px;font-weight:700;white-space:nowrap;">
              ${Math.round(Number(item?.price) || 0).toLocaleString("cs-CZ")} Kč
            </td>
          </tr>`
          )
          .join("")
      : `<tr><td style="padding:10px 12px;color:${BRAND.textPrimary};">Objednávka #${order.id}</td><td align="right" style="padding:10px 12px;color:${BRAND.textPrimary};font-weight:700;">${Math.round(Number(order.total) || 0)} Kč</td></tr>`;

  const buyerMeta = [order.buyer_legal_name, order.buyer_artist_name].filter(Boolean).join(" / ");
  const subject = options?.isTest ? `[TEST] ${payload.emailSubject}` : payload.emailSubject;

  const bodyHtml = `
    <p style="margin:0 0 8px 0;font-size:20px;font-weight:700;color:${BRAND.textPrimary};">
      ${options?.isTest ? "Testovací notifikace prodeje" : "Nový zaplacený prodej"} #${order.id}
    </p>
    <p style="margin:0 0 20px 0;font-size:14px;color:${BRAND.textSecondary};line-height:1.6;">
      Zákazník: <strong>${escapeHtml(order.email)}</strong>${buyerMeta ? ` (${escapeHtml(buyerMeta)})` : ""}<br>
      Platební metoda: <strong>${escapeHtml(order.payment_method || "gopay")}</strong>
      ${order.promo_code ? `<br>Promo kód: <strong>${escapeHtml(order.promo_code)}</strong> (-${Number(order.discount_percent) || 0}%)` : ""}
    </p>
    <table cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:0 0 20px 0;background:${BRAND.cardBg};border:1px solid ${BRAND.border};border-radius:6px;">
      ${itemRowsHtml}
      <tr>
        <td style="padding:12px;color:${BRAND.textMuted};font-size:14px;font-weight:600;">Celkem zaplaceno</td>
        <td align="right" style="padding:12px;color:${BRAND.textPrimary};font-size:18px;font-weight:700;">${Math.round(Number(order.total) || 0).toLocaleString("cs-CZ")} Kč</td>
      </tr>
    </table>
    <table cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 12px 0;">
      <tr>
        <td>
          <a href="${appUrl}/admin" style="display:inline-block;padding:12px 24px;background:${BRAND.textPrimary};color:#000000;text-decoration:none;border-radius:4px;font-size:13px;font-weight:700;letter-spacing:0.5px;text-transform:uppercase;">Otevřít Admin</a>
        </td>
      </tr>
    </table>
  `;

  const html = renderBrandedEmailShell({
    appUrl,
    bodyHtml,
    preheader: `Nový prodej na VOODOO808 za ${Math.round(Number(order.total) || 0)} Kč`,
  });

  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from: fromAddress,
      to: recipients,
      subject,
      html,
    });
    if (error) {
      return { ok: false, error: error.message || "Resend error" };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || String(err) };
  }
}

/**
 * Claim sale alert once per paid order, record admin bell notification,
 * send admin sale email via Resend, and push mobile alert via ntfy.
 */
export async function sendSaleAlertsForOrder(orderId: number): Promise<void> {
  try {
    const claimed = await pool.query(
      `UPDATE orders
       SET admin_sale_notified_at = NOW()
       WHERE id = $1
         AND admin_sale_notified_at IS NULL
         AND total > 0
       RETURNING id, email, items, total, payment_method, promo_code, discount_percent, buyer_legal_name, buyer_artist_name`,
      [orderId]
    );

    if (claimed.rows.length === 0) {
      return;
    }

    const row = claimed.rows[0];
    const items: any[] = Array.isArray(row.items) ? row.items : [];
    const order: SaleNotificationOrder = {
      id: row.id,
      email: row.email,
      items,
      total: Number(row.total),
      payment_method: row.payment_method,
      promo_code: row.promo_code,
      discount_percent: row.discount_percent,
      buyer_legal_name: row.buyer_legal_name,
      buyer_artist_name: row.buyer_artist_name,
    };

    const payload = formatSaleAlertPayload(order);
    const recipients = await resolveAdminSaleRecipients();
    const appUrl = process.env.APP_URL || "https://voodoo808.com";

    const [bellResult, emailResult, ntfyResult] = await Promise.allSettled([
      notifyPurchase(order.email, items, order.total, order.id),
      sendAdminSaleEmail(order, recipients),
      sendNtfyPush({
        asciiTitle: payload.asciiTitle,
        body: payload.pushBody,
        clickUrl: `${appUrl}/admin`,
      }),
    ]);

    if (emailResult.status === "fulfilled" && !emailResult.value.ok) {
      console.error(`[SaleNotify] Admin email failed for order ${order.id}:`, emailResult.value.error);
    }
    if (ntfyResult.status === "fulfilled" && !ntfyResult.value.ok && !ntfyResult.value.skipped) {
      console.error(`[SaleNotify] ntfy push failed for order ${order.id}:`, ntfyResult.value.error);
    }
    if (bellResult.status === "rejected") {
      console.error(`[SaleNotify] In-app notification failed for order ${order.id}:`, bellResult.reason);
    }
  } catch (err) {
    console.error(`[SaleNotify] sendSaleAlertsForOrder failed for order ${orderId}:`, err);
  }
}

export async function sendTestSaleNotification(fallbackEmail?: string): Promise<{
  emailOk: boolean;
  emailError: string | null;
  ntfyOk: boolean;
  ntfyError: string | null;
  recipientCount: number;
}> {
  let recipients = await resolveAdminSaleRecipients();
  if (recipients.length === 0 && fallbackEmail && fallbackEmail.includes("@")) {
    recipients = [fallbackEmail];
  }

  const sampleOrder: SaleNotificationOrder = {
    id: 9999,
    email: recipients[0] || "test@voodoo808.com",
    items: [{ title: "Test Beat (MP3 + WAV Licence)", price: 990 }],
    total: 990,
    payment_method: "gopay",
  };

  const payload = formatSaleAlertPayload(sampleOrder);
  const appUrl = process.env.APP_URL || "https://voodoo808.com";

  const [emailRes, ntfyRes] = await Promise.all([
    sendAdminSaleEmail(sampleOrder, recipients, { isTest: true }),
    sendNtfyPush({
      asciiTitle: `[TEST] ${payload.asciiTitle}`,
      body: `[TEST]\n${payload.pushBody}`,
      clickUrl: `${appUrl}/admin`,
    }),
  ]);

  return {
    emailOk: emailRes.ok,
    emailError: emailRes.ok ? null : (emailRes.error || "Chyba e-mailu"),
    ntfyOk: ntfyRes.ok,
    ntfyError: ntfyRes.ok ? null : (ntfyRes.error || "Chyba ntfy"),
    recipientCount: recipients.length,
  };
}
