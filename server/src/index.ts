import express from "express";
import cors from "cors";
import cookieSession from "cookie-session";
import path from "path";
import { fileURLToPath } from "url";
import { pool, initDatabase } from "./db.js";
import authRoutes from "./routes/auth.js";
import beatsRoutes from "./routes/beats.js";
import soundKitsRoutes from "./routes/soundKits.js";
import ordersRoutes from "./routes/orders.js";
import uploadRoutes from "./routes/upload.js";
import savedRoutes from "./routes/saved.js";
import licensesRoutes from "./routes/licenses.js";
import adminLicensesRoutes from "./routes/adminLicenses.js";
import leadsRoutes from "./routes/leads.js";
import commentsRoutes from "./routes/comments.js";
import kitArtworksRoutes from "./routes/kitArtworks.js";
import beatFilesRoutes from "./routes/beatFiles.js";
import marketingRoutes from "./routes/marketing.js";
import resendWebhookRoutes from "./routes/resendWebhook.js";
import notificationsRoutes from "./routes/notifications.js";
import { toClientKitArtworkUrl } from "./lib/kitArtworkUrl.js";
import { requireAuth, requireAdmin } from "./middleware/auth.js";
import bcrypt from "bcryptjs";
import { configureBucketCors, STORAGE_BUCKETS } from "./lib/storage.js";
import { computeWaveformFromUrl } from "./lib/waveform.js";
import { isGoPayPaymentForOrder, type GoPayPaymentStatus } from "./lib/orderPayments.js";
import { sendBankTransferReminderEmail, sendWelcomeEmail, sendAbandonedCheckoutEmail } from "./email.js";
import fs from "fs";
import {
  getAppBaseUrl,
  getGoogleOAuthCallbackUrl,
  alternateAppBaseUrl,
} from "./lib/appUrl.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isProduction = process.env.NODE_ENV === "production";
const rootDir = isProduction
  ? path.join(__dirname, "..")
  : path.join(__dirname, "../..");


const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT) : 5000;

import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";

// Passport Google Strategy
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  passport.use(
    new GoogleStrategy(
      {
        clientID: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        callbackURL: getGoogleOAuthCallbackUrl(),
        proxy: true,
      },
    async (_accessToken, _refreshToken, profile, done) => {
      try {
        const email = profile.emails?.[0].value;
        if (!email) return done(new Error("No email found from Google profile"));

        // Find or create user
        const res = await pool.query("SELECT * FROM users WHERE email = $1", [email]);
        let user = res.rows[0];

        if (!user) {
          const insertRes = await pool.query(
            "INSERT INTO users (email, password, is_admin) VALUES ($1, $2, $3) RETURNING *",
            [email, "google-auth-no-password", false]
          );
          user = insertRes.rows[0];
          sendWelcomeEmail(email).catch(() => {});
          import("./lib/marketing/hooks.js").then(({ onUserSignedUp }) =>
            onUserSignedUp({ email, userId: user.id, source: "signup_google" })
          ).catch(() => {});
        }

        return done(null, user);
      } catch (err) {
        return done(err as Error);
      }
    }
  )
  );
}

passport.serializeUser((user: any, done) => done(null, user.id));
passport.deserializeUser(async (id: number, done) => {
  try {
    const res = await pool.query("SELECT id, email, is_admin FROM users WHERE id = $1", [id]);
    done(null, res.rows[0]);
  } catch (err) {
    done(err);
  }
});

app.use(cors({
  origin: true,
  credentials: true,
}));

// ── Resend webhook: MUST be mounted before the global express.json() parser
// so we can verify the Svix signature against the raw request body. ─────────
app.use("/api/webhooks", express.raw({ type: "application/json", limit: "2mb" }), resendWebhookRoutes);

app.use(express.json({ limit: '500mb' }));
app.use(express.urlencoded({ limit: '500mb', extended: true }));
if (isProduction) {
  app.set("trust proxy", 1);
}

const sessionSecret = process.env.SESSION_SECRET || "voodoo808_stable_secret_12345";

app.use(cookieSession({
  name: "session",
  secret: sessionSecret,
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? "none" : "lax",
  maxAge: 30 * 24 * 60 * 60 * 1000,
}));

// Compatibility shim so passport's req.session.regenerate/save work with cookie-session
app.use((req: any, _res: any, next: any) => {
  if (req.session && !req.session.regenerate) {
    req.session.regenerate = (cb: any) => cb();
  }
  if (req.session && !req.session.save) {
    req.session.save = (cb: any) => cb();
  }
  next();
});

app.use(passport.initialize());
app.use(passport.session());

app.use(
  "/uploads",
  express.static(path.join(rootDir, "public/uploads"), {
    setHeaders: (res) => {
      res.setHeader("Access-Control-Allow-Origin", "*");
    },
  })
);
app.use("/uploads", (_req: any, res: any) => {
  res.setHeader("Cache-Control", "no-store");
  res.status(404).json({ error: "Soubor nenalezen" });
});
app.use(express.static(path.join(rootDir, "public")));

app.use("/api/auth", authRoutes);
app.use("/api/leads", leadsRoutes);
app.use("/api/beats", beatsRoutes);
app.use("/api/sound-kits", soundKitsRoutes);
app.use("/api/orders", ordersRoutes);
app.use("/api/upload", uploadRoutes);
app.use(
  "/kit-artworks",
  express.static(path.join(rootDir, "public/kit-artworks"), {
    setHeaders: (res) => {
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Cache-Control", "public, max-age=86400");
    },
  })
);
app.use("/kit-artworks", (_req: any, res: any) => {
  res.setHeader("Cache-Control", "no-store");
  res.status(404).json({ error: "Obrázek nenalezen" });
});
app.use("/api/kit-artworks", kitArtworksRoutes);
app.use("/api/beat-files", beatFilesRoutes);
app.use("/api/marketing", marketingRoutes);
app.use("/api/admin/notifications", notificationsRoutes);
app.use("/api/saved", savedRoutes);
app.use("/api/licenses", licensesRoutes);
app.use("/api/admin", adminLicensesRoutes);
app.use("/api/beats", commentsRoutes);

// ── Email open-pixel tracker ──────────────────────────────────────────────────
// A 1×1 transparent GIF served at /e/o/:token — injected into every marketing
// email by the sender. Returns the pixel instantly and records the open async.
const TRACKING_PIXEL = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64"
);
app.get("/e/o/:token", async (req: any, res: any) => {
  res.setHeader("Content-Type", "image/gif");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.send(TRACKING_PIXEL);
  // Record asynchronously — never block the pixel response.
  const token = String(req.params.token || "");
  if (!token) return;
  try {
    const sendRes = await pool.query(
      "SELECT id, campaign_id, journey_step_id FROM marketing_email_sends WHERE tracking_token = $1",
      [token]
    );
    const send = sendRes.rows[0];
    if (!send) return;
    // Mark as opened (only set once — idempotent via WHERE opened_at IS NULL)
    await pool.query(
      "UPDATE marketing_email_sends SET opened_at = COALESCE(opened_at, NOW()), status = CASE WHEN status IN ('sent','delivered') THEN 'opened' ELSE status END WHERE id = $1",
      [send.id]
    );
    await pool.query(
      `INSERT INTO marketing_email_events (email_send_id, event_type, event_id, event_timestamp)
       VALUES ($1,'email.opened','pixel/'||$2,NOW()) ON CONFLICT (event_id) DO NOTHING`,
      [send.id, token]
    );
    // Increment journey step open counter
    if (send.journey_step_id) {
      await pool.query(
        "UPDATE marketing_journey_steps SET stat_opens = stat_opens + 1 WHERE id = $1",
        [send.journey_step_id]
      );
    }
  } catch (err) {
    // Non-fatal — tracking failure must never surface to end user
  }
});

// ── Email click tracker / redirect ───────────────────────────────────────────
// /e/c?t=<trackingToken>&u=<encodedUrl> — logs the click, then 302s to destination.
app.get("/e/c", async (req: any, res: any) => {
  const token = String(req.query.t || "");
  const destination = String(req.query.u || "");
  // Redirect first, then record — keeps latency imperceptible.
  const safeUrl = destination && (destination.startsWith("http://") || destination.startsWith("https://"))
    ? destination
    : (process.env.APP_URL || "https://voodoo808.com");
  res.redirect(302, safeUrl);
  if (!token) return;
  try {
    const sendRes = await pool.query(
      "SELECT id, journey_step_id FROM marketing_email_sends WHERE tracking_token = $1",
      [token]
    );
    const send = sendRes.rows[0];
    if (!send) return;
    await pool.query(
      "UPDATE marketing_email_sends SET first_clicked_at = COALESCE(first_clicked_at, NOW()), status = CASE WHEN status IN ('sent','delivered','opened') THEN 'clicked' ELSE status END WHERE id = $1",
      [send.id]
    );
    const clickEventId = `click/${token}/${Buffer.from(destination).toString("base64").substring(0, 32)}`;
    await pool.query(
      `INSERT INTO marketing_email_events (email_send_id, event_type, event_id, event_timestamp, payload)
       VALUES ($1,'email.clicked',$2,NOW(),$3) ON CONFLICT (event_id) DO NOTHING`,
      [send.id, clickEventId, JSON.stringify({ url: destination })]
    );
    if (send.journey_step_id) {
      await pool.query(
        "UPDATE marketing_journey_steps SET stat_clicks = stat_clicks + 1 WHERE id = $1",
        [send.journey_step_id]
      );
    }
  } catch (err) {
    // Non-fatal
  }
});

// ── GoPay return redirect ─────────────────────────────────────────────────────
// GoPay redirects the customer to return_url?id=<payment_id> after payment.
// We look up the order by gopay_payment_id and redirect to the status page.
app.get("/payment/return", async (req: any, res: any) => {
  const paymentId = req.query.id as string;
  if (!paymentId) {
    return res.redirect("/platba-status?error=missing_id");
  }
  try {
    const result = await pool.query(
      "SELECT id FROM orders WHERE gopay_payment_id = $1",
      [paymentId]
    );
    if (result.rows.length === 0) {
      console.warn(`[GoPay] /payment/return: no order found for payment_id=${paymentId}`);
      return res.redirect("/platba-status?error=not_found");
    }
    const orderId = result.rows[0].id;
    return res.redirect(`/platba-status?orderId=${orderId}`);
  } catch (e) {
    console.error("[GoPay] /payment/return error:", e);
    return res.redirect("/platba-status?error=server_error");
  }
});

// ── GoPay IPN notification ────────────────────────────────────────────────────
// GoPay POSTs to notify_url with id=<payment_id> as a QUERY PARAMETER
// (e.g. /payment/notify?id=9271576359). The body may also carry it, so we
// check both to be safe. We must respond HTTP 200 first, then query GoPay for
// the authoritative payment state.
app.post("/payment/notify", async (req: any, res: any) => {
  res.status(200).send("OK");

  // GoPay sends the payment ID in the query string (?id=...), not the body.
  const paymentId = (req.query?.id as string) || req.body?.id;
  if (!paymentId) {
    console.warn("[GoPay] /payment/notify: no payment id in query or body", { query: req.query, body: req.body });
    return;
  }

  try {
    const clientId = process.env.GOPAY_CLIENT_ID;
    const clientSecret = process.env.GOPAY_CLIENT_SECRET;
    const goId = process.env.GOPAY_GOID;
    if (!clientId || !clientSecret || !goId) return;

    const orderResult = await pool.query(
      "SELECT id, status, total, gopay_payment_order_number FROM orders WHERE gopay_payment_id = $1",
      [paymentId]
    );
    if (orderResult.rows.length === 0) {
      console.warn(`[GoPay] /payment/notify: no order found for payment_id=${paymentId}`);
      return;
    }

    const order = orderResult.rows[0];
    if (order.status === "completed" || order.status === "paid") return;

    const { GoPay } = await import("./lib/gopay.js");
    const isSandbox = process.env.GOPAY_SANDBOX === "true" || process.env.NODE_ENV !== "production";
    const gopay = new GoPay(clientId, clientSecret, isSandbox);
    const status = await gopay.getStatus(paymentId) as GoPayPaymentStatus;
    console.log(`[GoPay] /payment/notify order=${order.id} payment=${paymentId} state=${status?.state}`);

    if (!status || typeof status !== "object" || !isGoPayPaymentForOrder(order, paymentId, status, Number(goId))) {
      console.warn(`[GoPay] /payment/notify: refusing unverified payment for order=${order.id}`);
      return;
    }

    if (status?.state === "PAID") {
      const completed = await pool.query(
        `UPDATE orders SET status = 'completed'
         WHERE id = $1 AND gopay_payment_id = $2 AND status NOT IN ('completed', 'paid')
         RETURNING id`,
        [order.id, paymentId]
      );
      if (completed.rows.length === 0) return;
      try {
        const { sendContractEmail } = await import("./email.js");
        await sendContractEmail(order.id);
      } catch (err) {
        console.error("[GoPay] /payment/notify contract email error:", err);
      }
      // Mark exclusive beats as sold so they can no longer be purchased
      try {
        const orderItemsRes = await pool.query("SELECT items FROM orders WHERE id = $1", [order.id]);
        const items: any[] = Array.isArray(orderItemsRes.rows[0]?.items) ? orderItemsRes.rows[0].items : [];
        for (const item of items) {
          if (item.productType !== "beat" || !item.licenseTypeId || !item.productId) continue;
          const ltRes = await pool.query("SELECT name FROM license_types WHERE id = $1", [item.licenseTypeId]);
          if (!ltRes.rows[0]) continue;
          if ((ltRes.rows[0].name as string).toLowerCase().includes("exclusive")) {
            await pool.query("UPDATE beats SET exclusive_sold = true WHERE id = $1", [item.productId]);
            console.log(`[GoPay] /payment/notify: beat ${item.productId} marked exclusive_sold (order ${order.id})`);
          }
        }
      } catch (err) {
        console.error("[GoPay] /payment/notify exclusive-sold error:", err);
      }

      // Marketing automation hook — upsert subscriber, tag buyer, fire order_completed journeys.
      try {
        const { onOrderCompleted } = await import("./lib/marketing/hooks.js");
        const orderDataRes = await pool.query("SELECT email, user_id, items, total FROM orders WHERE id = $1", [order.id]);
        const orderData = orderDataRes.rows[0];
        if (orderData && Number(orderData.total) > 0) {
          const items: any[] = Array.isArray(orderData.items) ? orderData.items : [];
          await onOrderCompleted({ orderId: order.id, email: orderData.email, userId: orderData.user_id, items });
        }
      } catch (err) {
        console.error("[GoPay] /payment/notify marketing hook error:", err);
      }

      // Send deduped admin sale alerts (in-app + Resend email + ntfy phone push)
      try {
        const { sendSaleAlertsForOrder } = await import("./lib/saleNotifications.js");
        await sendSaleAlertsForOrder(order.id);
      } catch (err) {
        console.error("[GoPay] /payment/notify sale alerts error:", err);
      }
    } else if (status?.state === "CANCELED" || status?.state === "TIMEOUTED" || status?.state === "REFUNDED") {
      await pool.query(
        `UPDATE orders SET status = 'cancelled'
         WHERE id = $1 AND gopay_payment_id = $2 AND status NOT IN ('completed', 'paid')
           AND gopay_payment_creation_token IS NULL`,
        [order.id, paymentId]
      );
    }
  } catch (e) {
    console.error("[GoPay] /payment/notify processing error:", e);
  }
});

// Verify a Google Drive folder/file URL is publicly accessible.
// Drive blocks HEAD on the canonical URL but the file-id endpoints follow a
// predictable pattern: an "anyone with the link" item returns 200/30x; a
// restricted one returns 401/403/404.
app.get("/api/gdrive/check", async (req: any, res: any) => {
  const url = (req.query.url as string || "").trim();
  if (!url) return res.status(400).json({ ok: false, error: "Missing url" });

  // Extract folder/file id
  let id = "";
  let kind: "folder" | "file" = "file";
  const folderMatch = url.match(/\/(?:folders|drive\/folders|drive\/u\/\d+\/folders)\/([a-zA-Z0-9_-]{10,})/);
  const fileMatch = url.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
  const idParam = url.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (folderMatch) { id = folderMatch[1]; kind = "folder"; }
  else if (fileMatch) { id = fileMatch[1]; kind = "file"; }
  else if (idParam) { id = idParam[1]; kind = "file"; }
  else return res.status(400).json({ ok: false, error: "Toto nevypadá jako Google Drive odkaz" });

  // Probe order: prefer the public file/folder viewer, which reliably returns
  // 200 (public) or 302→accounts.google.com (private). The /uc?export=download
  // endpoint returns 404 for many file kinds even when the file IS public, so
  // we never rely on it as the primary probe.
  const probeUrls = kind === "folder"
    ? [`https://drive.google.com/drive/folders/${id}`]
    : [
        `https://drive.google.com/file/d/${id}/view`,
        `https://drive.google.com/uc?id=${id}`,
      ];

  const probeOnce = async (probeUrl: string) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const r = await fetch(probeUrl, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          // A real-browser UA — Drive sometimes serves different responses to
          // unknown UAs (including spurious 404s).
          "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0 Safari/537.36",
          "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9",
        },
      });
      return r;
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    let lastStatus = 0;
    for (const probeUrl of probeUrls) {
      const r = await probeOnce(probeUrl);
      lastStatus = r.status;

      // 3xx without a Location pointing at the sign-in page = public file.
      if (r.status >= 300 && r.status < 400) {
        const loc = r.headers.get("location") || "";
        if (/accounts\.google\.com|ServiceLogin|signin/i.test(loc)) {
          return res.status(200).json({ ok: false, error: "Odkaz vyžaduje přihlášení (přepni sdílení na 'Kdokoli s odkazem')" });
        }
        return res.json({ ok: true, message: `Veřejně dostupné (${kind})`, status: r.status });
      }
      if (r.status === 200) {
        const body = await r.text().catch(() => "");
        // IMPORTANT: Do NOT match generic strings like "signinUrl" / "ServiceLogin" /
        // "/v3/signin" — these appear in the page chrome of EVERY Drive page (the
        // "Sign in" button in the top-right), so matching them gives false negatives
        // on perfectly public folders/files. Only the explicit "request access"
        // interstitial markup is a reliable signal of a private item.
        const blocked =
          /Pot[rř]ebujete (?:opr[aá]vn[eě]n[ií]|povolen)/i.test(body) ||
          /Need (?:access|permission)|Request access|You need (?:access|permission)/i.test(body) ||
          /Access Denied|nem[aá]te opr[aá]vn[eě]n/i.test(body) ||
          // Drive's locked-item interstitial contains this specific JS namespace.
          /docs-homescreen-gb-container[\s\S]*requestAccess/i.test(body);
        if (blocked) return res.status(200).json({ ok: false, error: "Odkaz není veřejný — nastav Sdílet → Kdokoli s odkazem" });
        return res.json({ ok: true, message: `Veřejně dostupné (${kind})`, status: r.status });
      }
      if (r.status === 401 || r.status === 403) {
        return res.status(200).json({ ok: false, error: "Odkaz vyžaduje přihlášení (přepni sdílení na 'Kdokoli s odkazem')" });
      }
      // 404 from one probe — try the next probe before giving up.
      if (r.status !== 404) {
        return res.status(200).json({ ok: false, error: `Neočekávaný stav (${r.status})` });
      }
    }
    return res.status(200).json({ ok: false, error: `Odkaz nenalezen (${lastStatus}). Zkontroluj URL a sdílení.` });
  } catch (e: any) {
    return res.status(200).json({ ok: false, error: e?.name === "AbortError" ? "Časový limit ověření vypršel" : (e?.message || "Chyba při ověření") });
  }
});

async function seedAdmin() {
  try {
    const email = 'admin@voodoo808.com';
    const password = 'kaleidoskopsesnaziuletetdvematalirum1B';
    const hashedPassword = await bcrypt.hash(password, 10);
    console.log(`Checking for admin user: ${email}...`);
    const existing = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
    
    if (existing.rows.length === 0) {
      console.log('Admin user not found, creating...');
      await pool.query('INSERT INTO users (email, password, is_admin) VALUES ($1, $2, true)', [email, hashedPassword]);
      console.log('Admin user created successfully.');
    } else {
      console.log('Admin user exists, updating password and privileges...');
      await pool.query('UPDATE users SET password = $1, is_admin = true WHERE email = $2', [hashedPassword, email]);
    }
  } catch (e) {
    console.error("Admin seed failed:", e);
  }
}

app.get("/api/admin/config-check", requireAdmin, (_req, res) => {
  const checks = [
    { key: "DATABASE_URL",        label: "PostgreSQL databáze",          group: "Databáze",     required: true },
    { key: "SESSION_SECRET",      label: "Session secret",               group: "Databáze",     required: true },
    { key: "GOOGLE_CLIENT_ID",    label: "Google OAuth – Client ID",     group: "Google OAuth", required: false },
    { key: "GOOGLE_CLIENT_SECRET",label: "Google OAuth – Secret",        group: "Google OAuth", required: false },
    { key: "R2_ACCOUNT_ID",       label: "R2 Account ID",                group: "Cloudflare R2",required: true },
    { key: "R2_ACCESS_KEY_ID",    label: "R2 Access Key ID",             group: "Cloudflare R2",required: true },
    { key: "R2_SECRET_ACCESS_KEY",label: "R2 Secret Access Key",         group: "Cloudflare R2",required: true },
    { key: "R2_BUCKET",           label: "R2 Bucket (artwork)",          group: "Cloudflare R2",required: true },
    { key: "R2_PUBLIC_BASE_URL",  label: "R2 Public Base URL",           group: "Cloudflare R2",required: true },
    { key: "RESEND_API_KEY",      label: "Resend API Key",               group: "Email",        required: true },
    { key: "RESEND_FROM",         label: "Resend odesílatel",            group: "Email",        required: true },
    { key: "ADMIN_EMAIL",         label: "E-mail pro notifikace prodejů", group: "Notifikace",   required: false },
    { key: "NTFY_TOPIC",          label: "ntfy kanál pro push na mobil", group: "Notifikace",   required: false },
    { key: "GOPAY_GOID",          label: "GoPay GoID",                   group: "Platby",       required: true },
    { key: "GOPAY_CLIENT_ID",     label: "GoPay Client ID",              group: "Platby",       required: true },
    { key: "GOPAY_CLIENT_SECRET", label: "GoPay Client Secret",          group: "Platby",       required: true },
    { key: "GOPAY_SANDBOX",       label: "GoPay Sandbox mode (true/false)", group: "Platby",    required: false },
    { key: "APP_URL",             label: "APP_URL (produkční doména)",                  group: "Nasazení", required: true },
  ];

  const result = checks.map(({ key, label, group, required }) => ({
    key,
    label,
    group,
    required,
    set: !!process.env[key] && process.env[key]!.trim() !== "",
  }));

  res.json(result);
});

app.get("/api/admin/diag/google-oauth", requireAdmin, (_req, res) => {
  const base = getAppBaseUrl();
  const alt = alternateAppBaseUrl(base);
  const callbackUrl = getGoogleOAuthCallbackUrl();
  const altCallback =
    callbackUrl.startsWith("http")
      ? `${alt}/api/auth/google/callback`
      : "/api/auth/google/callback";

  res.json({
    nodeEnv: process.env.NODE_ENV || "(not set)",
    appUrl: process.env.APP_URL || "(not set)",
    googleCallbackUrlEnv: process.env.GOOGLE_CALLBACK_URL || "(not set)",
    clientIdSet: !!process.env.GOOGLE_CLIENT_ID?.trim(),
    clientSecretSet: !!process.env.GOOGLE_CLIENT_SECRET?.trim(),
    baseUrl: base,
    callbackUrl,
    authorizedJavaScriptOrigins: [base, ...(alt !== base ? [alt] : [])],
    authorizedRedirectUris: [
      callbackUrl,
      ...(altCallback !== callbackUrl ? [altCallback] : []),
    ],
    consoleUrl:
      "https://console.cloud.google.com/apis/credentials",
  });
});

app.get("/api/admin/diag/gopay", requireAdmin, async (_req, res) => {
  const clientId = process.env.GOPAY_CLIENT_ID;
  const clientSecret = process.env.GOPAY_CLIENT_SECRET;
  const goId = process.env.GOPAY_GOID;
  const isSandbox = process.env.GOPAY_SANDBOX === "true" || process.env.NODE_ENV !== "production";
  function normaliseDomain(raw: string): string {
    let d = raw.trim().replace(/\/+$/, "");
    if (!/^https?:\/\//i.test(d)) d = `https://${d}`;
    return d;
  }

  const rawDomain = process.env.GOPAY_RETURN_DOMAIN ||
    process.env.APP_URL ||
    (process.env.REPLIT_DOMAINS ? `https://${process.env.REPLIT_DOMAINS.split(",")[0].trim()}` : null) ||
    (process.env.REPLIT_DEV_DOMAIN ? `https://${process.env.REPLIT_DEV_DOMAIN}` : null) ||
    "http://localhost:5000";
  const domain = normaliseDomain(rawDomain);

  const domainSource = process.env.GOPAY_RETURN_DOMAIN ? "GOPAY_RETURN_DOMAIN"
    : process.env.APP_URL ? "APP_URL"
    : process.env.REPLIT_DOMAINS ? "REPLIT_DOMAINS"
    : process.env.REPLIT_DEV_DOMAIN ? "REPLIT_DEV_DOMAIN"
    : "fallback (localhost)";

  const config = {
    clientIdSet: !!clientId,
    clientSecretSet: !!clientSecret,
    goIdSet: !!goId,
    isSandbox,
    apiUrl: isSandbox ? "https://gw.sandbox.gopay.com/api" : "https://gate.gopay.cz/api",
    rawAppUrl: process.env.APP_URL || "(not set)",
    gopayReturnDomain: process.env.GOPAY_RETURN_DOMAIN || "(not set)",
    domain,
    appUrlVar: domainSource,
    nodeEnv: process.env.NODE_ENV || "(not set)",
    gopaySandboxEnv: process.env.GOPAY_SANDBOX || "(not set)",
  };

  if (!clientId || !clientSecret || !goId) {
    return res.json({ ...config, tokenOk: false, tokenError: "Chybí přihlašovací údaje GoPay (GOPAY_CLIENT_ID, GOPAY_CLIENT_SECRET nebo GOPAY_GOID).", paymentTestOk: false, paymentTestDetail: null });
  }

  try {
    const { GoPay } = await import("./lib/gopay.js");
    const gopay = new GoPay(clientId, clientSecret, isSandbox);

    // Step 1: token test
    const token = await (gopay as any).getToken();
    const tokenOk = typeof token === "string" && token.length > 0 && !token.startsWith("StatusCode:");
    if (!tokenOk) {
      return res.json({ ...config, tokenOk: false, tokenError: `GoPay vrátil: ${token}`, paymentTestOk: false, paymentTestDetail: null });
    }

    // Step 2: full payment creation test using the exact same hardcoded callback URLs
    // that the real payment flow uses. This mirrors createGoPayPayment() exactly.
    const DIAG_RETURN_URL = "https://voodoo808.com/payment/return";
    const DIAG_NOTIFY_URL = "https://voodoo808.com/payment/notify";

    const testPaymentData = {
      payer: { contact: { email: "diag@voodoo808.com" } },
      target: { type: "ACCOUNT", goid: parseInt(goId, 10) },
      amount: 100,
      currency: "CZK",
      order_number: `DIAG-${Date.now()}`,
      order_description: "Diagnostický test platby",
      items: [{ name: "Test", amount: 100, count: 1 }],
      callback: {
        return_url: DIAG_RETURN_URL,
        notification_url: DIAG_NOTIFY_URL,
      },
      lang: "CS",
    };

    const testPayment = await (gopay as any).createPayment(testPaymentData);
    const paymentTestOk = testPayment && typeof testPayment === "object" && !!testPayment.gw_url;
    const paymentTestDetail = typeof testPayment === "string" ? testPayment : JSON.stringify(testPayment);
    const allRejected = !paymentTestOk;
    const paymentTestUrl = paymentTestOk ? DIAG_RETURN_URL : "";

    return res.json({ ...config, tokenOk: true, tokenError: null, paymentTestOk, paymentTestDetail, paymentTestUrl, allRejected, goId: goId?.slice(0, 4) + "…" + goId?.slice(-4) });
  } catch (e: any) {
    return res.json({ ...config, tokenOk: false, tokenError: e?.message || String(e), paymentTestOk: false, paymentTestDetail: null });
  }
});

app.get("/api/admin/diag/notifications", requireAdmin, async (_req, res) => {
  try {
    const { resolveAdminSaleRecipients } = await import("./lib/saleNotifications.js");
    const recipients = await resolveAdminSaleRecipients();
    const ntfyTopic = (process.env.NTFY_TOPIC || "").trim();
    const ntfyServer = (process.env.NTFY_SERVER || "https://ntfy.sh").trim().replace(/\/+$/, "");
    res.json({
      emailConfigured: !!(process.env.RESEND_API_KEY || process.env.RESEND_API) && recipients.length > 0,
      recipients,
      ntfyConfigured: !!ntfyTopic,
      ntfyServer,
      ntfyTopic,
    });
  } catch (e: any) {
    res.status(500).json({ error: e?.message || "Nepodařilo se načíst stav notifikací" });
  }
});

app.post("/api/admin/diag/notifications/test", requireAdmin, async (req: any, res) => {
  try {
    const { sendTestSaleNotification } = await import("./lib/saleNotifications.js");
    let sessionEmail: string | undefined;
    if (req.session?.userId) {
      const u = await pool.query("SELECT email FROM users WHERE id = $1", [req.session.userId]);
      sessionEmail = u.rows[0]?.email;
    }
    const result = await sendTestSaleNotification(sessionEmail);
    res.json(result);
  } catch (e: any) {
    res.status(500).json({ error: e?.message || "Nepodařilo se odeslat testovací notifikaci" });
  }
});

app.get("/api/admin/comments", requireAdmin, async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT bc.id, bc.beat_id, bc.text, bc.created_at, u.email, u.avatar_url, b.title as beat_title
       FROM beat_comments bc
       JOIN users u ON bc.user_id = u.id
       JOIN beats b ON bc.beat_id = b.id
       ORDER BY bc.created_at DESC`
    );
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: "Chyba při načítání komentářů" });
  }
});

app.get("/api/promo-codes", requireAdmin, async (_req, res) => {
  try {
    const result = await pool.query("SELECT * FROM promo_codes ORDER BY created_at DESC");
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: "Chyba při načítání promo kódů" });
  }
});

app.post("/api/promo-codes/validate", async (req, res) => {
  try {
    const { code, items } = req.body;
    if (!code) return res.status(400).json({ error: "Kód je povinný" });

    const { isSoundKitType } = await import("./lib/pricing.js");
    const cartItems: { productType?: string }[] = Array.isArray(items) ? items : [];
    if (cartItems.length > 0 && !cartItems.some((it) => isSoundKitType(it.productType))) {
      return res.status(400).json({
        error: "Sleva platí pouze na zvukové kity (ne na beaty)",
      });
    }

    const result = await pool.query(
      "SELECT discount_percent FROM promo_codes WHERE code = $1 AND is_active = true AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)",
      [code.toUpperCase()]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Neplatný, neaktivní nebo vypršený kód" });
    }
    res.json({ discountPercent: result.rows[0].discount_percent });
  } catch (error) {
    res.status(500).json({ error: "Chyba při ověřování kódu" });
  }
});

// Register a dynamic visitor promo code
app.post("/api/promo-codes/register-temp", async (req, res) => {
  try {
    const { code } = req.body;
    if (!code || typeof code !== "string" || !code.startsWith("VOODOO")) {
      return res.status(400).json({ error: "Neplatný kód" });
    }
    
    // Get current special offer configuration from database
    const settingsRes = await pool.query("SELECT key, value FROM settings WHERE key IN ('special_offer_enabled', 'special_offer_percentage', 'special_offer_duration_minutes')");
    const settings = settingsRes.rows.reduce((acc, row) => ({ ...acc, [row.key]: row.value }), {} as Record<string, string>);
    
    if (settings.special_offer_enabled !== "true") {
      return res.status(400).json({ error: "Speciální nabídka není aktivní" });
    }
    
    const percentage = parseInt(settings.special_offer_percentage || "15", 10);
    const durationMinutes = parseInt(settings.special_offer_duration_minutes || "45", 10);
    
    // Check if code already exists to avoid unique constraint violations
    const existing = await pool.query("SELECT id FROM promo_codes WHERE code = $1", [code.toUpperCase()]);
    if (existing.rows.length > 0) {
      return res.json({ success: true, alreadyExists: true });
    }
    
    // Calculate expiration timestamp
    const expiresAt = new Date(Date.now() + durationMinutes * 60 * 1000);
    
    await pool.query(
      "INSERT INTO promo_codes (code, discount_percent, is_active, expires_at) VALUES ($1, $2, true, $3)",
      [code.toUpperCase(), percentage, expiresAt]
    );
    
    res.json({ success: true, expiresAt });
  } catch (error) {
    console.error("Chyba při registraci dočasného promo kódu:", error);
    res.status(500).json({ error: "Chyba serveru při registraci kódu" });
  }
});

app.post("/api/admin/promo-codes", requireAdmin, async (req, res) => {
  try {
    const { code, discountPercent, isActive } = req.body;
    const result = await pool.query(
      "INSERT INTO promo_codes (code, discount_percent, is_active) VALUES ($1, $2, $3) RETURNING *",
      [code.toUpperCase(), discountPercent, isActive ?? true]
    );
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: "Chyba při ukládání promo kódu" });
  }
});

app.patch("/api/admin/promo-codes/:id", requireAdmin, async (req, res) => {
  try {
    const { isActive, discountPercent } = req.body;
    const updates: string[] = [];
    const params: any[] = [];
    if (isActive !== undefined) { updates.push(`is_active = $${params.length + 1}`); params.push(isActive); }
    if (discountPercent !== undefined) { updates.push(`discount_percent = $${params.length + 1}`); params.push(discountPercent); }
    if (updates.length === 0) return res.status(400).json({ error: "Žádná pole k aktualizaci" });
    params.push(req.params.id);
    const result = await pool.query(
      `UPDATE promo_codes SET ${updates.join(", ")} WHERE id = $${params.length} RETURNING *`,
      params
    );
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: "Chyba při aktualizaci promo kódu" });
  }
});

app.delete("/api/admin/promo-codes/:id", requireAdmin, async (req, res) => {
  try {
    await pool.query("DELETE FROM promo_codes WHERE id = $1", [req.params.id]);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: "Chyba při mazání promo kódu" });
  }
});

app.get("/api/assets", async (req, res) => {
  try {
    const { type } = req.query;
    let query = "SELECT * FROM assets ORDER BY order_index ASC";
    let params: any[] = [];
    if (type) {
      query = "SELECT * FROM assets WHERE type = $1 ORDER BY order_index ASC";
      params = [type];
    }
    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: "Chyba při načítání assetů" });
  }
});

app.post("/api/admin/assets", requireAdmin, async (req, res) => {
  try {
    const { type, url, title, link, orderIndex } = req.body;
    const result = await pool.query(
      "INSERT INTO assets (type, url, title, link, order_index) VALUES ($1, $2, $3, $4, $5) RETURNING *",
      [type, url, title, link, orderIndex || 0]
    );
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: "Chyba při ukládání assetu" });
  }
});

app.delete("/api/admin/assets/:id", requireAdmin, async (req, res) => {
  try {
    await pool.query("DELETE FROM assets WHERE id = $1", [req.params.id]);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: "Chyba při mazání assetu" });
  }
});

app.get("/api/admin/email-templates", requireAdmin, async (_req, res) => {
  try {
    const result = await pool.query("SELECT * FROM email_templates ORDER BY id ASC");
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: "Chyba při načítání šablon" });
  }
});

app.patch("/api/admin/email-templates/:key", requireAdmin, async (req, res) => {
  try {
    const { subject, intro_text } = req.body;
    const result = await pool.query(
      "UPDATE email_templates SET subject = $1, intro_text = $2, updated_at = CURRENT_TIMESTAMP WHERE key = $3 RETURNING *",
      [subject, intro_text, req.params.key]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Šablona nenalezena" });
    }
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: "Chyba při ukládání šablony" });
  }
});

app.post("/api/admin/email-templates/:key/preview", requireAdmin, async (req, res) => {
  try {
    const { buildPreviewEmailHtml } = await import("./email.js");
    // Accept both intro_text and subject from request body (the current form data the user typed)
    // This ensures the preview uses the CURRENT form values, not the saved database values
    const { intro_text, subject } = req.body;
    const appUrl = process.env.APP_URL || `https://${process.env.REPLIT_DEV_DOMAIN}` || "http://localhost:5000";
    const html = buildPreviewEmailHtml(req.params.key, intro_text || "", appUrl, subject);
    res.setHeader("Content-Type", "text/html");
    res.send(html);
  } catch (error) {
    res.status(500).json({ error: "Chyba při generování náhledu" });
  }
});

app.get("/api/settings", async (_req, res) => {
  try {
    const result = await pool.query("SELECT key, value FROM settings");
    const settings = result.rows.reduce((acc, row) => ({ ...acc, [row.key]: row.value }), {});
    // Settings are mutated from the admin panel and must take effect immediately
    // on the public site (artwork overlay/filter, default artwork, SEO, etc.).
    // Disable HTTP caching so the browser/CDN never serves a stale response.
    res.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.set("Pragma", "no-cache");
    res.set("Expires", "0");
    res.json(settings);
  } catch (error) {
    res.status(500).json({ error: "Chyba při načítání nastavení" });
  }
});

app.post("/api/admin/settings", requireAdmin, async (req, res) => {
  try {
    const { key, value } = req.body;
    await pool.query(
      "INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, CURRENT_TIMESTAMP) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = CURRENT_TIMESTAMP",
      [key, value]
    );
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: "Chyba při ukládání nastavení" });
  }
});

// Audio proxy — lets the browser fetch B2 audio via the server to avoid CORS
app.get("/api/audio-proxy", async (req: any, res: any) => {
  const url = req.query.url as string;
  if (!url) return res.status(400).json({ error: "Missing url" });

  const b2Endpoint = process.env.B2_ENDPOINT || "";
  const b2PublicBase = process.env.B2_PUBLIC_BASE_URL || "";
  const r2PublicBase = process.env.R2_PUBLIC_BASE_URL || "";
  const appUrl = (process.env.APP_URL || "").replace(/\/$/, "");
  // Build both www and non-www variants so the check works regardless of how
  // APP_URL is configured vs. how the browser sends the URL.
  const appUrlWww = appUrl.replace(/^https?:\/\/(?!www\.)/, (m) => m + "www.");
  const appUrlNoWww = appUrl.replace(/^(https?:\/\/)www\./, "$1");

  // Also extract just the hostname to match any subdomain variant
  let appHostname = "";
  try { appHostname = new URL(appUrl).hostname.replace(/^www\./, ""); } catch {}

  // Allow: (1) cloud CDNs, (2) relative local URLs, (3) full app URLs (www/non-www)
  const isAllowed =
    url.includes("backblazeb2.com") ||
    url.includes("r2.dev") ||
    url.includes("cloudflarestorage.com") ||
    (b2Endpoint && url.includes(b2Endpoint)) ||
    (b2PublicBase && url.startsWith(b2PublicBase)) ||
    (r2PublicBase && url.startsWith(r2PublicBase)) ||
    url.startsWith("/uploads/") ||
    (appUrl && url.startsWith(appUrl)) ||
    (appUrlWww && url.startsWith(appUrlWww)) ||
    (appUrlNoWww && url.startsWith(appUrlNoWww)) ||
    (appHostname && (() => { try { return new URL(url).hostname.replace(/^www\./, "") === appHostname; } catch { return false; } })());
  if (!isAllowed) return res.status(403).json({ error: "URL not allowed" });
  
  // Convert relative local URLs to absolute
  let fetchUrl = url;
  if (url.startsWith("/uploads/")) {
    fetchUrl = appUrl ? appUrl + url : url;
  }

  try {
    const upstreamHeaders: Record<string, string> = {
      "User-Agent": "VOODOO808-Server/1.0",
    };
    const rangeHeader = req.headers["range"];
    if (rangeHeader) upstreamHeaders["Range"] = rangeHeader;

    const upstream = await fetch(fetchUrl, { headers: upstreamHeaders });
    if (!upstream.ok && upstream.status !== 206) return res.status(upstream.status).end();

    res.setHeader("Content-Type", upstream.headers.get("content-type") || "audio/mpeg");
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.setHeader("Access-Control-Allow-Origin", "*");

    const cl = upstream.headers.get("content-length");
    if (cl) res.setHeader("Content-Length", cl);
    const cr = upstream.headers.get("content-range");
    if (cr) res.setHeader("Content-Range", cr);

    res.status(upstream.status);

    if (!upstream.body) return res.status(500).end();
    const reader = (upstream.body as any).getReader();
    const pump = async () => {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(Buffer.from(value));
      }
      res.end();
    };
    await pump();
  } catch (err) {
    console.error("[audio-proxy] fetch error for", fetchUrl, ":", err);
    if (!res.headersSent) res.status(500).json({ error: "Proxy error", detail: String(err) });
  }
});

// Image proxy — lets the browser draw any external image on canvas (avoids CORS taint)
app.get("/api/image-proxy", async (req: any, res: any) => {
  const url = req.query.url as string;
  if (!url) return res.status(400).json({ error: "Missing url" });
  if (!url.startsWith("https://") && !url.startsWith("http://")) {
    return res.status(403).json({ error: "Only http/https URLs allowed" });
  }

  try {
    const upstream = await fetch(url, {
      headers: { "User-Agent": "VOODOO808-Server/1.0" },
    });
    if (!upstream.ok) return res.status(upstream.status).end();

    const ct = upstream.headers.get("content-type") || "image/jpeg";
    res.setHeader("Content-Type", ct);
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.setHeader("Access-Control-Allow-Origin", "*");
    const cl = upstream.headers.get("content-length");
    if (cl) res.setHeader("Content-Length", cl);

    const buf = await upstream.arrayBuffer();
    res.end(Buffer.from(buf));
  } catch (err) {
    if (!res.headersSent) res.status(500).json({ error: "Image proxy error", detail: String(err) });
  }
});

// ── Server-side OG meta tags for product pages ────────────────────────────────
// Social scrapers (WhatsApp, Telegram, iMessage) don't execute JS, so we inject
// OG tags server-side for /produkt/:type/:id before returning the SPA shell.
app.get("/produkt/:type/:id", async (req: any, res: any) => {
  const { type, id } = req.params;
  const numericId = parseInt(id, 10);
  try {
    let title = "VOODOO808";
    let description = "Prémiové beaty a zvukové sady pro hudební producenty.";
    let image = "";
    const appUrl = process.env.APP_URL || "https://voodoo808.com";
    const pageUrl = `${appUrl}/produkt/${type}/${id}`;

    if (!isNaN(numericId)) {
      try {
        if (type === "beat") {
          const r = await pool.query("SELECT title, artist, bpm, key, artwork_url FROM beats WHERE id = $1 AND is_published = true", [numericId]);
          if (r.rows[0]) {
            const b = r.rows[0];
            title = `${b.title} – VOODOO808`;
            description = [b.artist && b.artist !== "VOODOO808" ? b.artist : null, b.bpm ? `${b.bpm} BPM` : null, b.key || null].filter(Boolean).join(" · ") || description;
            image = toClientKitArtworkUrl(b.artwork_url || "");
          }
        } else {
          const r = await pool.query("SELECT title, type, artwork_url FROM sound_kits WHERE id = $1 AND is_published = true", [numericId]);
          if (r.rows[0]) {
            const k = r.rows[0];
            title = `${k.title} – VOODOO808`;
            description = `Prémiový ${k.type?.replace(/_/g, " ") || "sound kit"} ke stažení.`;
            image = toClientKitArtworkUrl(k.artwork_url || "");
          }
        }
      } catch (_dbErr) { /* fall through to defaults */ }
    }

    const ogTags = `
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="VOODOO808" />
    <meta property="og:title" content="${title.replace(/"/g, "&quot;")}" />
    <meta property="og:description" content="${description.replace(/"/g, "&quot;")}" />
    <meta property="og:url" content="${pageUrl}" />
    ${image ? `<meta property="og:image" content="${image}" /><meta property="og:image:width" content="1200" /><meta property="og:image:height" content="1200" />` : ""}
    <meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}" />
    <meta name="twitter:title" content="${title.replace(/"/g, "&quot;")}" />
    <meta name="twitter:description" content="${description.replace(/"/g, "&quot;")}" />
    ${image ? `<meta name="twitter:image" content="${image}" />` : ""}`;

    const isProduction = process.env.NODE_ENV === "production";
    const htmlPath = isProduction
      ? path.join(process.cwd(), "dist/public/index.html")
      : path.join(process.cwd(), "client/index.html");

    let html: string;
    if (fs.existsSync(htmlPath)) {
      html = fs.readFileSync(htmlPath, "utf-8");
      html = html.replace("</head>", `${ogTags}\n  </head>`);
    } else {
      // Fallback minimal HTML that loads Vite dev server assets
      html = `<!DOCTYPE html><html lang="cs"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/>${ogTags}<title>${title}</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>`;
    }

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(html);
  } catch (err) {
    console.error("[OG] Product page handler error:", err);
    res.status(500).send("Server error");
  }
});
// ─────────────────────────────────────────────────────────────────────────────

// ── Analytics tracking ────────────────────────────────────────────────────────
app.post("/api/analytics/track", async (req: any, res: any) => {
  try {
    const { path, sessionId, referrer } = req.body;
    if (!path || typeof path !== "string") return res.status(400).json({ error: "Missing path" });
    await pool.query(
      "INSERT INTO page_views (path, session_id, referrer) VALUES ($1, $2, $3)",
      [path.substring(0, 500), sessionId ? String(sessionId).substring(0, 100) : null, referrer ? String(referrer).substring(0, 500) : null]
    );
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: "Track error" });
  }
});

app.get("/api/admin/analytics", requireAdmin, async (_req: any, res: any) => {
  try {
    const [totalToday, visits7d, unique7d, unique30d, topPages, dailyTrend] = await Promise.all([
      pool.query("SELECT COUNT(*) AS count FROM page_views WHERE created_at > NOW() - INTERVAL '24 hours'"),
      pool.query("SELECT COUNT(*) AS count FROM page_views WHERE created_at > NOW() - INTERVAL '7 days'"),
      pool.query("SELECT COUNT(DISTINCT session_id) AS count FROM page_views WHERE created_at > NOW() - INTERVAL '7 days' AND session_id IS NOT NULL"),
      pool.query("SELECT COUNT(DISTINCT session_id) AS count FROM page_views WHERE created_at > NOW() - INTERVAL '30 days' AND session_id IS NOT NULL"),
      pool.query(`
        SELECT path, COUNT(*) AS views, COUNT(DISTINCT session_id) AS unique_visitors
        FROM page_views
        WHERE created_at > NOW() - INTERVAL '7 days'
        GROUP BY path
        ORDER BY views DESC
        LIMIT 12
      `),
      pool.query(`
        SELECT TO_CHAR(DATE(created_at), 'YYYY-MM-DD') AS date,
               COUNT(*) AS views,
               COUNT(DISTINCT session_id) AS visitors
        FROM page_views
        WHERE created_at > NOW() - INTERVAL '14 days'
        GROUP BY DATE(created_at)
        ORDER BY date ASC
      `),
    ]);
    res.json({
      totalToday: parseInt(totalToday.rows[0].count),
      totalVisits7d: parseInt(visits7d.rows[0].count),
      uniqueSessions7d: parseInt(unique7d.rows[0].count),
      uniqueSessions30d: parseInt(unique30d.rows[0].count),
      topPages: topPages.rows,
      dailyTrend: dailyTrend.rows,
    });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});
// ─────────────────────────────────────────────────────────────────────────────

// JSON error handler — ensures API routes always return JSON, never HTML
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error("Express error on", req.method, req.path, ":", err.message);
  if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/') || req.path.startsWith('/kit-artworks/')) {
    return res.status(err.status || 500).json({
      error: err.message || "Chyba serveru",
    });
  }
  next(err);
});

async function sendOverdueBankTransferReminders() {
  try {
    const result = await pool.query(
      `SELECT id FROM orders
       WHERE status = 'awaiting_payment'
         AND payment_method = 'bank_transfer'
         AND reminder_sent_at IS NULL
         AND created_at < NOW() - INTERVAL '48 hours'`
    );
    for (const row of result.rows) {
      try {
        await sendBankTransferReminderEmail(row.id);
      } catch (e) {
        console.error(`[Reminder] Failed for order ${row.id}:`, e);
      }
    }
    if (result.rows.length > 0) {
      console.log(`[Reminder] Sent bank transfer reminders for ${result.rows.length} order(s).`);
    }
  } catch (e) {
    console.error("[Reminder] Background job error:", e);
  }
}

async function computeMissingWaveforms() {
  try {
    const result = await pool.query(
      "SELECT id, preview_url FROM beats WHERE preview_url IS NOT NULL AND (waveform_data IS NULL OR waveform_data::text = 'null') ORDER BY created_at DESC"
    );
    const beats = result.rows;
    if (beats.length === 0) return;
    console.log(`[Waveform] Computing waveforms for ${beats.length} beat(s) in background...`);
    for (const beat of beats) {
      try {
        const existing = await pool.query("SELECT waveform_data FROM beats WHERE id = $1", [beat.id]);
        if (existing.rows[0]?.waveform_data) continue;
        const data = await computeWaveformFromUrl(beat.preview_url);
        if (data) {
          await pool.query("UPDATE beats SET waveform_data = $1 WHERE id = $2", [JSON.stringify(data), beat.id]);
          console.log(`[Waveform] ✅ Beat ${beat.id} done`);
        }
      } catch (e) {
        console.error(`[Waveform] Beat ${beat.id} failed:`, e);
      }
    }
    console.log("[Waveform] All missing waveforms processed.");
  } catch (e) {
    console.error("[Waveform] Background job error:", e);
  }
}

async function sendAbandonedCheckoutReminders() {
  try {
    const result = await pool.query(
      `SELECT id FROM orders
       WHERE status = 'pending'
         AND payment_method = 'gopay'
         AND (abandoned_email_sent IS NULL OR abandoned_email_sent = false)
         AND created_at < NOW() - INTERVAL '2 hours'`
    );
    for (const row of result.rows) {
      try {
        await sendAbandonedCheckoutEmail(row.id);
      } catch (e) {
        console.error(`[Abandoned] Failed for order ${row.id}:`, e);
      }
    }
    if (result.rows.length > 0) {
      console.log(`[Abandoned] Sent abandoned checkout emails for ${result.rows.length} order(s).`);
    }
  } catch (e) {
    console.error("[Abandoned] Background job error:", e);
  }
}

async function startServer() {
  try {
    await initDatabase();
    await seedAdmin();
  } catch (dbErr) {
    console.error("Database initialization failed during startServer:", dbErr);
  }

  computeMissingWaveforms().catch(() => {});

  sendOverdueBankTransferReminders().catch(() => {});
  setInterval(() => sendOverdueBankTransferReminders().catch(() => {}), 24 * 60 * 60 * 1000);

  sendAbandonedCheckoutReminders().catch(() => {});
  setInterval(() => sendAbandonedCheckoutReminders().catch(() => {}), 60 * 60 * 1000);

  try {
    const { startMarketingScheduler } = await import("./lib/marketing/scheduler.js");
    startMarketingScheduler(2 * 60 * 1000);
    
    const { startCampaignScheduler } = await import("./lib/marketing/campaign-scheduler.js");
    startCampaignScheduler();
  } catch (schedErr) {
    console.error("Marketing scheduler failed to start:", schedErr);
  }

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      configFile: path.join(process.cwd(), "vite.config.ts"),
      server: { middlewareMode: true, allowedHosts: true },
      appType: "spa",
      root: path.join(process.cwd(), "client"),
    });
    app.use(vite.middlewares);
  } else {
    const publicPath = path.join(rootDir, "dist/public");
    app.use(express.static(publicPath));

    app.get("*", (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/') || req.path.startsWith('/kit-artworks/')) {
        res.setHeader("Cache-Control", "no-store");
        return res.status(404).json({ error: "API endpoint nenalezen" });
      }
      res.sendFile(path.join(publicPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

// Initialize DB once for Render (not on every request)
let dbInitialized = false;
let dbInitPromise: Promise<void> | null = null;

async function ensureDbInitialized() {
  if (dbInitialized) return;
  if (dbInitPromise) return dbInitPromise;
  dbInitPromise = (async () => {
    try {
      await initDatabase();
      await seedAdmin();
      // Configure CORS on storage buckets so browsers can fetch audio/images directly (silent fail)
      if (STORAGE_BUCKETS.PREVIEWS) {
        configureBucketCors(STORAGE_BUCKETS.PREVIEWS).catch(() => {});
      }
      if (STORAGE_BUCKETS.ARTWORK && STORAGE_BUCKETS.ARTWORK !== STORAGE_BUCKETS.PREVIEWS) {
        configureBucketCors(STORAGE_BUCKETS.ARTWORK).catch(() => {});
      }
      dbInitialized = true;
    } catch (err) {
      dbInitPromise = null;
      throw err;
    }
  })();
  return dbInitPromise;
}

// Standard Node handler export
export default async (req: any, res: any) => {
  try {
    await ensureDbInitialized();
    return await new Promise<void>((resolve, reject) => {
      app(req, res);
      res.on("finish", resolve);
      res.on("error", reject);
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Serverless handler error:", message);
    if (!res.headersSent) {
      res.status(500).json({ error: "Server error", details: message });
    }
  }
};

startServer().catch(console.error);
