import pg from "pg";
import { TEMPLATE_SEEDS } from "./lib/templateSeeds.js";

function getDatabaseConfig() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    return {
      connectionString: undefined,
      connectionTimeoutMillis: 15000,
    };
  }

  const isLocal = connectionString.includes("localhost") || connectionString.includes("127.0.0.1") || connectionString.includes("helium");

  return {
    connectionString,
    connectionTimeoutMillis: 15000,
    ssl: isLocal ? undefined : { rejectUnauthorized: false },
    // Disable prepared statements for pgBouncer transaction mode compatibility
    statement_timeout: 30000,
  };
}

const config = getDatabaseConfig();

const isServerless = !!process.env.VERCEL || !!process.env.AWS_LAMBDA_FUNCTION_NAME || !!process.env.NETLIFY;
const maxDbClients = Number(process.env.DB_MAX_CLIENTS || (isServerless ? 1 : 10));
const pool = new pg.Pool({
  ...config,
  max: maxDbClients,
  idleTimeoutMillis: isServerless ? 5000 : 30000,
  connectionTimeoutMillis: 20000,
});

pool.on('error', (err) => {
  console.error('Database pool error (non-fatal):', err.message);
});

export async function initDatabase() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        email VARCHAR(255) UNIQUE NOT NULL,
        password VARCHAR(255) NOT NULL,
        is_admin BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS beats (
        id SERIAL PRIMARY KEY,
        title VARCHAR(255) NOT NULL,
        artist VARCHAR(255) DEFAULT 'VOODOO808',
        bpm INTEGER,
        key VARCHAR(50),
        price DECIMAL(10, 2) NOT NULL,
        preview_url VARCHAR(500),
        file_url VARCHAR(500),
        artwork_url VARCHAR(500),
        trackout_url VARCHAR(500),
        tags TEXT[] DEFAULT ARRAY[]::TEXT[],
        is_published BOOLEAN DEFAULT FALSE,
        is_highlighted BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS saved_items (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        item_id INTEGER NOT NULL,
        item_type VARCHAR(20) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(user_id, item_id, item_type)
      );

      CREATE TABLE IF NOT EXISTS sound_kits (
        id SERIAL PRIMARY KEY,
        title VARCHAR(255) NOT NULL,
        description TEXT,
        type VARCHAR(50) NOT NULL,
        price DECIMAL(10, 2) DEFAULT 0,
        is_free BOOLEAN DEFAULT FALSE,
        number_of_sounds INTEGER DEFAULT 0,
        tags TEXT[],
        preview_url VARCHAR(500),
        preview_urls TEXT[] DEFAULT ARRAY[]::TEXT[],
        file_url VARCHAR(500),
        artwork_url VARCHAR(500),
        legal_info TEXT,
        author_info TEXT,
        is_published BOOLEAN DEFAULT FALSE,
        order_index INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      ALTER TABLE sound_kits ADD COLUMN IF NOT EXISTS preview_labels TEXT[] DEFAULT ARRAY[]::TEXT[];
      ALTER TABLE sound_kits ADD COLUMN IF NOT EXISTS extra_artwork_urls TEXT[] DEFAULT ARRAY[]::TEXT[];

      CREATE TABLE IF NOT EXISTS orders (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        email VARCHAR(255) NOT NULL,
        items JSONB NOT NULL,
        total DECIMAL(10, 2) NOT NULL,
        status VARCHAR(50) DEFAULT 'pending',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS session (
        sid VARCHAR NOT NULL COLLATE "default",
        sess JSON NOT NULL,
        expire TIMESTAMP(6) NOT NULL,
        PRIMARY KEY (sid)
      );
      CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON session ("expire");

      CREATE TABLE IF NOT EXISTS license_types (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        description TEXT,
        price DECIMAL(10, 2) NOT NULL,
        file_types TEXT[] NOT NULL,
        terms_text TEXT,
        is_negotiable BOOLEAN DEFAULT FALSE,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS beat_license_files (
        id SERIAL PRIMARY KEY,
        beat_id INTEGER REFERENCES beats(id) ON DELETE CASCADE,
        license_type_id INTEGER REFERENCES license_types(id) ON DELETE CASCADE,
        file_url TEXT NOT NULL,
        uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(beat_id, license_type_id)
      );

      CREATE TABLE IF NOT EXISTS pending_uploads (
        id SERIAL PRIMARY KEY,
        key TEXT NOT NULL,
        bucket TEXT NOT NULL,
        filename TEXT NOT NULL,
        size BIGINT,
        uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        linked BOOLEAN DEFAULT FALSE
      );

      CREATE TABLE IF NOT EXISTS promo_codes (
        id SERIAL PRIMARY KEY,
        code VARCHAR(50) UNIQUE NOT NULL,
        discount_percent INTEGER NOT NULL,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS assets (
        id SERIAL PRIMARY KEY,
        type VARCHAR(50) NOT NULL,
        url TEXT NOT NULL,
        title VARCHAR(255),
        link VARCHAR(500),
        order_index INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS settings (
        key VARCHAR(255) PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS email_templates (
        id SERIAL PRIMARY KEY,
        key VARCHAR(100) UNIQUE NOT NULL,
        name VARCHAR(255) NOT NULL,
        subject TEXT NOT NULL,
        intro_text TEXT NOT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      INSERT INTO email_templates (key, name, subject, intro_text) VALUES
        ('beat_single', 'Beat – 1 kus', 'Platba přijata – Objednávka #{id} | VOODOO808', 'Objednávka #{id} ze dne {datum} je potvrzena. Níže najdete odkaz ke stažení vašeho beatu. Odkaz je platný 30 dní.'),
        ('beats_multiple', 'Beaty – více kusů', 'Platba přijata – Objednávka #{id} | VOODOO808', 'Objednávka #{id} ze dne {datum} je potvrzena. Níže najdete odkazy ke stažení vašich beatů. Každý odkaz je platný 30 dní.'),
        ('kit_single', 'Sound Kit – 1 kus', 'Platba přijata – Objednávka #{id} | VOODOO808', 'Objednávka #{id} ze dne {datum} je potvrzena. Níže najdete odkaz ke stažení vašeho sound kitu. Odkaz je platný 30 dní.'),
        ('kits_multiple', 'Sound Kity – více kusů', 'Platba přijata – Objednávka #{id} | VOODOO808', 'Objednávka #{id} ze dne {datum} je potvrzena. Níže najdete odkazy ke stažení vašich sound kitů. Každý odkaz je platný 30 dní.'),
        ('free_download', 'Stažení zdarma', 'Vaše soubory zdarma – VOODOO808', 'Děkujeme za zájem! Níže najdete přímé odkazy ke stažení vašich souborů. Soubory jsou také dostupné ve vašem účtu.'),
        ('mixed', 'Beaty + Sound Kity + Zdarma (mix)', 'Platba přijata – Objednávka #{id} | VOODOO808', 'Objednávka #{id} ze dne {datum} je potvrzena. Níže najdete odkazy ke stažení všech zakoupených souborů. Každý odkaz je platný 30 dní.'),
        ('bank_transfer_reminder', 'Připomínka – bankovní převod', 'Připomínka: Vaše objednávka #{id} čeká na platbu | VOODOO808', 'Připomínáme, že vaše objednávka #{id} stále čeká na přijetí platby bankovním převodem. Níže znovu uvádíme platební údaje. Pokud jste platbu již odeslali, tento email ignorujte.')
      ON CONFLICT (key) DO NOTHING;

      INSERT INTO settings (key, value) VALUES 
        ('header_logo', '/uploads/artwork/voodoo808-logo.png'),
        ('beaty_video_main', '/uploads/artwork/voodoo808-video.mp4'),
        ('beaty_video_alt', '/uploads/hrad-na-web.mov'),
        ('zvuky_video', '/uploads/hrad-na-web.mov'),
        ('seo_site_name', 'VOODOO808'),
        ('seo_og_image', ''),
        ('seo_home_title', 'VOODOO808 – Beaty a Zvuky pro Hudební Producenty'),
        ('seo_home_description', 'Nakupte exkluzivní beaty a zvukové sady pro tvorbu hudby. VOODOO808 nabízí prémiové drum kity a beaty pro české hudební producenty.'),
        ('seo_home_keywords', 'beaty, zvuky, drum kit, hudební producenti, tvorba hudby, VOODOO808'),
        ('seo_beaty_title', 'Beaty – VOODOO808 | Kup Beat Online'),
        ('seo_beaty_description', 'Prohlédni si katalog beatů. Stáhni prémiové beaty pro tvorbu hudby. Licence na míru každému producentovi.'),
        ('seo_beaty_keywords', 'koupit beat, beaty online, trap beaty, hip hop beaty, český beat'),
        ('seo_zvuky_title', 'Zvuky & Drum Kity – VOODOO808'),
        ('seo_zvuky_description', 'Prémiové zvukové sady a drum kity pro hudební producenty. One-shot sady, loop kity a více – vše ke stažení.'),
        ('seo_zvuky_keywords', 'drum kit, zvuky pro producenty, one shot kit, loop kit, sample pack'),
        ('ig_story_bg_color', '#000000'),
        ('ig_story_text_color', '#ffffff'),
        ('ig_story_accent_color', '#aaaaaa'),
        ('ig_story_overlay_opacity', '0.45'),
        ('ig_story_tagline', ''),
        ('ig_story_listening_text', 'právě poslouchám'),
        ('ig_story_website_text', 'NA VOODOO808.COM'),
        ('hero_logo', '/uploads/artwork/voodoo808-main-logo.png'),
        ('ig_story_logo_url', ''),
        ('ig_story_logo_placement', 'top-center'),
        ('ig_story_logo_y', '0'),
        ('ig_story_listening_y', '0'),
        ('ig_story_title_y', '0'),
        ('ig_story_website_y', '0'),
        ('ig_story_card_show', 'true'),
        ('ig_story_card_radius', '24'),
        ('ig_story_card_blur', '14'),
        ('ig_story_card_brightness', '0.18'),
        ('ig_story_card_shadow', 'true'),
        ('ig_story_card_shadow_amount', '24'),
        ('ig_story_card_padding', '16'),
        ('special_offer_enabled', 'false'),
        ('special_offer_percentage', '15'),
        ('special_offer_text', 'Sleva 15 % na vše pro hudební producenty'),
        ('special_offer_duration_minutes', '45')
      ON CONFLICT (key) DO NOTHING;
    `);
    
    await client.query(`
      CREATE TABLE IF NOT EXISTS leads (
        id SERIAL PRIMARY KEY,
        email VARCHAR(255) NOT NULL,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        items JSONB NOT NULL DEFAULT '[]',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_leads_email ON leads (email);
      CREATE INDEX IF NOT EXISTS idx_leads_created_at ON leads (created_at DESC);
    `);

    // Performance indexes
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_beats_is_published ON beats (is_published);
      CREATE INDEX IF NOT EXISTS idx_beats_is_highlighted ON beats (is_highlighted);
      CREATE INDEX IF NOT EXISTS idx_beats_created_at ON beats (created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_sound_kits_is_published ON sound_kits (is_published);
      CREATE INDEX IF NOT EXISTS idx_sound_kits_created_at ON sound_kits (created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_saved_items_user_id ON saved_items (user_id);
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS beat_comments (
        id SERIAL PRIMARY KEY,
        beat_id INTEGER REFERENCES beats(id) ON DELETE CASCADE,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        text TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_beat_comments_beat_id ON beat_comments (beat_id);
    `);

    // Safe column migrations — add any columns that may be missing from older deployments
    await client.query(`
      ALTER TABLE beats ADD COLUMN IF NOT EXISTS trackout_url VARCHAR(500);
      ALTER TABLE beats ADD COLUMN IF NOT EXISTS is_highlighted BOOLEAN DEFAULT FALSE;
      ALTER TABLE beats ADD COLUMN IF NOT EXISTS waveform_data JSONB;
      ALTER TABLE beats ADD COLUMN IF NOT EXISTS play_count INTEGER DEFAULT 0;
      ALTER TABLE beats ADD COLUMN IF NOT EXISTS exclusive_sold BOOLEAN DEFAULT FALSE;
      ALTER TABLE beats ADD COLUMN IF NOT EXISTS order_index INTEGER DEFAULT 0;
      ALTER TABLE beats ALTER COLUMN order_index SET DEFAULT 0;
      UPDATE beats SET order_index = 0 WHERE order_index IS NULL;
      ALTER TABLE sound_kits ADD COLUMN IF NOT EXISTS legal_info TEXT;
      ALTER TABLE sound_kits ADD COLUMN IF NOT EXISTS author_info TEXT;
      ALTER TABLE sound_kits ADD COLUMN IF NOT EXISTS is_free BOOLEAN DEFAULT FALSE;
      ALTER TABLE sound_kits ADD COLUMN IF NOT EXISTS number_of_sounds INTEGER DEFAULT 0;
      ALTER TABLE sound_kits ADD COLUMN IF NOT EXISTS preview_urls TEXT[] DEFAULT '{}';
      ALTER TABLE sound_kits ADD COLUMN IF NOT EXISTS order_index INTEGER DEFAULT 0;
      ALTER TABLE sound_kits ADD COLUMN IF NOT EXISTS waveform_data JSONB;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS buyer_legal_name VARCHAR(255);
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS buyer_artist_name VARCHAR(255);
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS buyer_address TEXT;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_method VARCHAR(50) DEFAULT 'gopay';
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS reminder_sent_at TIMESTAMP;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS abandoned_email_sent BOOLEAN DEFAULT FALSE;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS promo_code TEXT;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount_percent INTEGER DEFAULT 0;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS gopay_payment_id BIGINT;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS gopay_payment_order_number TEXT;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS gopay_payment_creation_token TEXT;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS gopay_payment_creation_order_number TEXT;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS admin_sale_notified_at TIMESTAMP;
      ALTER TABLE license_types ADD COLUMN IF NOT EXISTS contract_template TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url VARCHAR(500);
      ALTER TABLE users ADD COLUMN IF NOT EXISTS username VARCHAR(50);
      ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token VARCHAR(255);
      ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token_expires TIMESTAMPTZ;
      ALTER TABLE beat_comments ADD COLUMN IF NOT EXISTS time_offset NUMERIC DEFAULT 0;
      ALTER TABLE promo_codes ADD COLUMN IF NOT EXISTS expires_at TIMESTAMP;
    `);

    await client.query(`
      UPDATE settings
      SET value = 'Sleva 15 % na vše pro hudební producenty'
      WHERE key = 'special_offer_text'
        AND value = 'SPECIÁLNÍ AKCE! Omezená nabídka končí za chvíli. Využijte slevový kód:';
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS page_views (
        id SERIAL PRIMARY KEY,
        path VARCHAR(500) NOT NULL,
        session_id VARCHAR(100),
        referrer VARCHAR(500),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_page_views_created_at ON page_views (created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_page_views_path ON page_views (path);
      CREATE INDEX IF NOT EXISTS idx_page_views_session_id ON page_views (session_id);
    `);

    // ─────────────────────────────────────────────────────────────────────
    // Marketing automation schema (subscribers, tags, journeys, campaigns).
    // Additive only — does not touch/rename the existing `leads` table.
    // ─────────────────────────────────────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS subscribers (
        id SERIAL PRIMARY KEY,
        email VARCHAR(255) NOT NULL,
        email_normalized VARCHAR(255) NOT NULL,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        name VARCHAR(255),
        first_source VARCHAR(100) DEFAULT 'unknown',
        first_freebie VARCHAR(255),
        utm_source VARCHAR(255),
        utm_medium VARCHAR(255),
        utm_campaign VARCHAR(255),
        utm_content VARCHAR(255),
        utm_term VARCHAR(255),
        marketing_consent BOOLEAN NOT NULL DEFAULT FALSE,
        marketing_consent_at TIMESTAMP,
        marketing_consent_source VARCHAR(100),
        unsubscribed_at TIMESTAMP,
        unsubscribe_reason TEXT,
        suppressed_at TIMESTAMP,
        suppressed_reason TEXT,
        is_buyer BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_subscribers_email_normalized ON subscribers (email_normalized);
      CREATE INDEX IF NOT EXISTS idx_subscribers_consent ON subscribers (marketing_consent, unsubscribed_at, suppressed_at);
      CREATE INDEX IF NOT EXISTS idx_subscribers_created_at ON subscribers (created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_subscribers_user_id ON subscribers (user_id);

      CREATE TABLE IF NOT EXISTS tags (
        id SERIAL PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        slug VARCHAR(100) NOT NULL UNIQUE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS subscriber_tags (
        subscriber_id INTEGER NOT NULL REFERENCES subscribers(id) ON DELETE CASCADE,
        tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (subscriber_id, tag_id)
      );
      CREATE INDEX IF NOT EXISTS idx_subscriber_tags_tag_id ON subscriber_tags (tag_id);

      CREATE TABLE IF NOT EXISTS subscriber_freebies (
        id SERIAL PRIMARY KEY,
        subscriber_id INTEGER NOT NULL REFERENCES subscribers(id) ON DELETE CASCADE,
        product_title VARCHAR(255),
        product_type VARCHAR(50),
        product_id INTEGER,
        source VARCHAR(100),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_subscriber_freebies_subscriber_id ON subscriber_freebies (subscriber_id);

      CREATE TABLE IF NOT EXISTS marketing_templates (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        key VARCHAR(100) UNIQUE,
        subject TEXT NOT NULL,
        preheader TEXT,
        html_content TEXT NOT NULL,
        text_content TEXT,
        category VARCHAR(50),
        journey_name VARCHAR(255),
        step_position INTEGER,
        step_type VARCHAR(50),
        is_recommended BOOLEAN DEFAULT false,
        sort_order INTEGER DEFAULT 999,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS marketing_journeys (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        description TEXT,
        trigger_type VARCHAR(50) NOT NULL,
        trigger_value VARCHAR(255),
        status VARCHAR(20) NOT NULL DEFAULT 'draft',
        version INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_marketing_journeys_trigger ON marketing_journeys (trigger_type, status);

      CREATE TABLE IF NOT EXISTS marketing_journey_steps (
        id SERIAL PRIMARY KEY,
        journey_id INTEGER NOT NULL REFERENCES marketing_journeys(id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        step_type VARCHAR(20) NOT NULL,
        delay_hours INTEGER NOT NULL DEFAULT 0,
        template_id INTEGER REFERENCES marketing_templates(id) ON DELETE SET NULL,
        configuration JSONB NOT NULL DEFAULT '{}',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_marketing_journey_steps_journey_id ON marketing_journey_steps (journey_id, position);

      CREATE TABLE IF NOT EXISTS marketing_enrollments (
        id SERIAL PRIMARY KEY,
        subscriber_id INTEGER NOT NULL REFERENCES subscribers(id) ON DELETE CASCADE,
        journey_id INTEGER NOT NULL REFERENCES marketing_journeys(id) ON DELETE CASCADE,
        journey_version INTEGER NOT NULL DEFAULT 1,
        current_step_id INTEGER REFERENCES marketing_journey_steps(id) ON DELETE SET NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'active',
        next_run_at TIMESTAMP,
        started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        completed_at TIMESTAMP,
        last_error TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(subscriber_id, journey_id)
      );
      CREATE INDEX IF NOT EXISTS idx_marketing_enrollments_due ON marketing_enrollments (status, next_run_at);
      CREATE INDEX IF NOT EXISTS idx_marketing_enrollments_subscriber ON marketing_enrollments (subscriber_id);
      CREATE INDEX IF NOT EXISTS idx_marketing_enrollments_journey ON marketing_enrollments (journey_id);

      CREATE TABLE IF NOT EXISTS admin_notifications (
        id SERIAL PRIMARY KEY,
        admin_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        type VARCHAR(50) NOT NULL,
        title VARCHAR(255) NOT NULL,
        description TEXT,
        related_data JSONB,
        is_read BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_admin_notifications_admin ON admin_notifications (admin_id);
      CREATE INDEX IF NOT EXISTS idx_admin_notifications_read ON admin_notifications (is_read, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_admin_notifications_created ON admin_notifications (created_at DESC);

      CREATE TABLE IF NOT EXISTS marketing_segments (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        filter_type VARCHAR(50) NOT NULL,
        filter_value VARCHAR(255),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS marketing_campaigns (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        subject TEXT,
        template_id INTEGER REFERENCES marketing_templates(id) ON DELETE SET NULL,
        segment_id INTEGER REFERENCES marketing_segments(id) ON DELETE SET NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'draft',
        scheduled_at TIMESTAMP,
        sent_at TIMESTAMP,
        recipient_count INTEGER,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_marketing_campaigns_status ON marketing_campaigns (status, scheduled_at);

      CREATE TABLE IF NOT EXISTS marketing_campaign_emails (
        id SERIAL PRIMARY KEY,
        campaign_id INTEGER NOT NULL REFERENCES marketing_campaigns(id) ON DELETE CASCADE,
        template_id INTEGER REFERENCES marketing_templates(id) ON DELETE SET NULL,
        position INTEGER NOT NULL DEFAULT 1,
        delay_hours INTEGER NOT NULL DEFAULT 0,
        send_date DATE,
        send_time TIME,
        send_datetime TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_marketing_campaign_emails_campaign ON marketing_campaign_emails (campaign_id);

      CREATE TABLE IF NOT EXISTS marketing_email_sends (
        id SERIAL PRIMARY KEY,
        subscriber_id INTEGER REFERENCES subscribers(id) ON DELETE SET NULL,
        journey_id INTEGER REFERENCES marketing_journeys(id) ON DELETE SET NULL,
        journey_step_id INTEGER REFERENCES marketing_journey_steps(id) ON DELETE SET NULL,
        enrollment_id INTEGER REFERENCES marketing_enrollments(id) ON DELETE SET NULL,
        campaign_id INTEGER REFERENCES marketing_campaigns(id) ON DELETE SET NULL,
        template_id INTEGER REFERENCES marketing_templates(id) ON DELETE SET NULL,
        resend_email_id VARCHAR(255),
        idempotency_key VARCHAR(255) NOT NULL UNIQUE,
        email_type VARCHAR(20) NOT NULL DEFAULT 'marketing',
        subject TEXT,
        recipient VARCHAR(255) NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'queued',
        error TEXT,
        sent_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_marketing_email_sends_subscriber ON marketing_email_sends (subscriber_id);
      CREATE INDEX IF NOT EXISTS idx_marketing_email_sends_resend_id ON marketing_email_sends (resend_email_id);
      CREATE INDEX IF NOT EXISTS idx_marketing_email_sends_status ON marketing_email_sends (status);
      CREATE INDEX IF NOT EXISTS idx_marketing_email_sends_campaign ON marketing_email_sends (campaign_id);

      CREATE TABLE IF NOT EXISTS marketing_email_events (
        id SERIAL PRIMARY KEY,
        email_send_id INTEGER REFERENCES marketing_email_sends(id) ON DELETE CASCADE,
        subscriber_id INTEGER REFERENCES subscribers(id) ON DELETE SET NULL,
        resend_email_id VARCHAR(255),
        event_type VARCHAR(50) NOT NULL,
        event_id VARCHAR(255),
        event_timestamp TIMESTAMP,
        payload JSONB,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_marketing_email_events_send_id ON marketing_email_events (email_send_id);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_marketing_email_events_event_id ON marketing_email_events (event_id);

      CREATE TABLE IF NOT EXISTS marketing_audit_log (
        id SERIAL PRIMARY KEY,
        action VARCHAR(100) NOT NULL,
        actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        target_type VARCHAR(50),
        target_id INTEGER,
        details JSONB,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_marketing_audit_log_created_at ON marketing_audit_log (created_at DESC);
    `);

    // Ensure visual editor columns exist
    await client.query(`
      ALTER TABLE marketing_templates ADD COLUMN IF NOT EXISTS blocks JSONB DEFAULT '[]';
      ALTER TABLE marketing_templates ADD COLUMN IF NOT EXISTS header_options JSONB DEFAULT '{}';
      ALTER TABLE marketing_templates ADD COLUMN IF NOT EXISTS category VARCHAR(50);
      ALTER TABLE marketing_templates ADD COLUMN IF NOT EXISTS audience VARCHAR(50);
      ALTER TABLE marketing_templates ADD COLUMN IF NOT EXISTS journey_name VARCHAR(255);
      ALTER TABLE marketing_templates ADD COLUMN IF NOT EXISTS step_position INTEGER;
      ALTER TABLE marketing_templates ADD COLUMN IF NOT EXISTS step_type VARCHAR(50);
      ALTER TABLE marketing_templates ADD COLUMN IF NOT EXISTS is_recommended BOOLEAN DEFAULT false;
      ALTER TABLE marketing_templates ADD COLUMN IF NOT EXISTS sort_order INTEGER DEFAULT 999;
      ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS blocks JSONB DEFAULT '[]';
      ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS header_options JSONB DEFAULT '{}';
      ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS preheader TEXT;
      ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS html_content TEXT;
      ALTER TABLE admin_notifications ADD COLUMN IF NOT EXISTS admin_id INTEGER REFERENCES users(id) ON DELETE CASCADE;
      ALTER TABLE admin_notifications ADD COLUMN IF NOT EXISTS type VARCHAR(50);
      ALTER TABLE admin_notifications ADD COLUMN IF NOT EXISTS title VARCHAR(255);
      ALTER TABLE admin_notifications ADD COLUMN IF NOT EXISTS description TEXT;
      ALTER TABLE admin_notifications ADD COLUMN IF NOT EXISTS related_data JSONB;
      ALTER TABLE admin_notifications ADD COLUMN IF NOT EXISTS is_read BOOLEAN DEFAULT FALSE;
      ALTER TABLE marketing_campaign_emails ADD COLUMN IF NOT EXISTS subject TEXT;
      ALTER TABLE marketing_campaign_emails ADD COLUMN IF NOT EXISTS preheader TEXT;
      ALTER TABLE marketing_campaign_emails ADD COLUMN IF NOT EXISTS blocks JSONB DEFAULT '[]';
      ALTER TABLE marketing_campaign_emails ADD COLUMN IF NOT EXISTS header_options JSONB DEFAULT '{}';
      ALTER TABLE marketing_campaign_emails ADD COLUMN IF NOT EXISTS html_content TEXT;
    `);

    // Phase 2: open/click tracking, double opt-in, segments, scheduling
    await client.query(`
      -- Campaign rate limiting and slow-drip queuing
      ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS audience_segment VARCHAR(20) DEFAULT 'mixed';
      ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS daily_send_limit INTEGER DEFAULT 85;
      ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS hourly_send_limit INTEGER DEFAULT 4;
      ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS total_recipients INTEGER DEFAULT 0;
      ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS total_sent INTEGER DEFAULT 0;
      ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS total_failed INTEGER DEFAULT 0;
      ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS campaign_started_at TIMESTAMP;
      ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS campaign_completed_at TIMESTAMP;
      ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS paused_until TIMESTAMP;

      CREATE TABLE IF NOT EXISTS campaign_send_queue (
        id SERIAL PRIMARY KEY,
        campaign_id INTEGER NOT NULL REFERENCES marketing_campaigns(id) ON DELETE CASCADE,
        subscriber_id INTEGER NOT NULL REFERENCES subscribers(id) ON DELETE CASCADE,
        email_send_id INTEGER REFERENCES marketing_email_sends(id) ON DELETE SET NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'queued',
        queued_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        scheduled_for TIMESTAMP,
        sent_at TIMESTAMP,
        failed_reason TEXT,
        retry_count INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(campaign_id, subscriber_id)
      );
      CREATE INDEX IF NOT EXISTS idx_campaign_send_queue_campaign ON campaign_send_queue(campaign_id);
      CREATE INDEX IF NOT EXISTS idx_campaign_send_queue_status ON campaign_send_queue(status, scheduled_for);
      CREATE INDEX IF NOT EXISTS idx_campaign_send_queue_subscriber ON campaign_send_queue(subscriber_id);

      CREATE TABLE IF NOT EXISTS campaign_rate_limits (
        id SERIAL PRIMARY KEY,
        campaign_id INTEGER NOT NULL UNIQUE REFERENCES marketing_campaigns(id) ON DELETE CASCADE,
        daily_limit INTEGER NOT NULL DEFAULT 85,
        hourly_limit INTEGER NOT NULL DEFAULT 4,
        current_hour_sent INTEGER NOT NULL DEFAULT 0,
        last_hour_reset TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        current_day_sent INTEGER NOT NULL DEFAULT 0,
        last_day_reset TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_campaign_rate_limits_campaign ON campaign_rate_limits(campaign_id);
    `);

    // Open/click pixel tracking token on each send
    await client.query(`
      ALTER TABLE marketing_email_sends ADD COLUMN IF NOT EXISTS tracking_token VARCHAR(64);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_marketing_email_sends_tracking_token
        ON marketing_email_sends (tracking_token) WHERE tracking_token IS NOT NULL;

      -- Per-campaign open/click counts (denormalised for fast stats queries)
      ALTER TABLE marketing_email_sends ADD COLUMN IF NOT EXISTS opened_at TIMESTAMP;
      ALTER TABLE marketing_email_sends ADD COLUMN IF NOT EXISTS first_clicked_at TIMESTAMP;

      -- Double opt-in support on subscribers
      ALTER TABLE subscribers ADD COLUMN IF NOT EXISTS double_optin_token VARCHAR(64);
      ALTER TABLE subscribers ADD COLUMN IF NOT EXISTS double_optin_sent_at TIMESTAMP;
      ALTER TABLE subscribers ADD COLUMN IF NOT EXISTS double_optin_confirmed_at TIMESTAMP;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_subscribers_double_optin_token
        ON subscribers (double_optin_token) WHERE double_optin_token IS NOT NULL;

      -- Audience segment rules stored as JSON on campaigns (replaces the old segment_id FK)
      ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS segment_rules JSONB DEFAULT '{"type":"all"}';

      -- Re-send-to-non-openers: track parent campaign
      ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS parent_campaign_id INTEGER REFERENCES marketing_campaigns(id) ON DELETE SET NULL;
      ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS resend_for VARCHAR(20);

      -- Scheduled send: campaigns with status='scheduled' are picked up by the cron
      -- (scheduled_at column already exists in original schema)

      -- Tag-triggered journey support (trigger_type = 'tag_applied')
      -- no schema change needed — trigger_value holds the tag slug

      -- Journey step analytics denormalised counts
      ALTER TABLE marketing_journey_steps ADD COLUMN IF NOT EXISTS stat_sends INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE marketing_journey_steps ADD COLUMN IF NOT EXISTS stat_opens INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE marketing_journey_steps ADD COLUMN IF NOT EXISTS stat_clicks INTEGER NOT NULL DEFAULT 0;
    `);

    // Backfill: normalise emails for any subscriber rows that predate the
    // email_normalized column (safe no-op on fresh installs).
    await client.query(`
      UPDATE subscribers SET email_normalized = LOWER(TRIM(email)) WHERE email_normalized IS NULL OR email_normalized = '';
    `);

    // Seed default marketing settings (test mode ON by default — never send
    // real marketing email to the historical list until an admin flips this).
    await client.query(`
      INSERT INTO settings (key, value) VALUES
        ('marketing_email_mode', 'test'),
        ('marketing_test_recipients', '')
      ON CONFLICT (key) DO NOTHING;
    `);

    // Seed example templates + journeys, ALL in 'draft' status. Per spec §50/51/52
    // and §53 ("do not automatically enroll every historical lead into a new
    // aggressive sequence") — these ship inactive; an admin must explicitly
    // review the steps and flip status to 'active' in Marketing → Journeys.
    const seedTemplates: Array<{ key: string; name: string; subject: string; html: string }> = [
      {
        key: "welcome_intro",
        name: "Vítejte u VOODOO808",
        subject: "Vítejte u VOODOO808, {{first_name}}!",
        html: `<p style="margin:0 0 12px 0;font-size:22px;font-weight:700;color:#ffffff;">Vítejte u VOODOO808!</p><p style="margin:0 0 16px 0;font-size:15px;color:#aaaaaa;line-height:1.6;">Díky, že jste se připojili. Brzy vám zašleme tipy pro producenty a upozorníme vás na nové beaty a zvuky.</p><table cellpadding="0" cellspacing="0" style="margin:8px 0 4px 0;"><tr><td><a href="{{site_url}}/beaty" style="display:inline-block;background:#ffffff;color:#000000;font-weight:700;font-size:13px;padding:12px 28px;border-radius:4px;text-decoration:none;letter-spacing:0.5px;">PROCHÁZET BEATY</a></td></tr></table>`,
      },
      {
        key: "producer_tip_1",
        name: "Tip pro producenty",
        subject: "Tip: jak dát vašim 808kám víc šťávy",
        html: `<p style="margin:0 0 12px 0;font-size:22px;font-weight:700;color:#ffffff;">Rýchlý tip pro producenty</p><p style="margin:0 0 16px 0;font-size:15px;color:#aaaaaa;line-height:1.6;">Zkuste vrstvit dvě 808ky s různým laděním pro plnější základ tracku — jedna nese tón, druhá dodá hloubku a saturaci.</p><div style="background:#111111;border:1px solid #222222;border-radius:6px;padding:18px 22px;margin:0 0 16px 0;"><p style="margin:0 0 6px 0;font-size:13px;font-weight:700;color:#ffffff;">Chcete více?</p><p style="margin:0;font-size:13px;color:#888888;line-height:1.6;">Prohlédněte si naše <a href="{{site_url}}/zvuky" style="color:#ffffff;font-weight:600;">sound kity</a> s připravenými 808 vzorky.</p></div>`,
      },
      {
        key: "freebie_delivery",
        name: "Zdarma soubor — doručení",
        subject: "Vaše soubory zdarma jsou připraveny",
        html: `<p style="margin:0 0 12px 0;font-size:22px;font-weight:700;color:#ffffff;">Díky za stáhnutí!</p><p style="margin:0 0 16px 0;font-size:15px;color:#aaaaaa;line-height:1.6;">Doufáme, že se vám bude líbit. Podívejte se na další beaty a zvuky na našem webu.</p><table cellpadding="0" cellspacing="0" style="margin:8px 0 4px 0;"><tr><td><a href="{{site_url}}" style="display:inline-block;background:#ffffff;color:#000000;font-weight:700;font-size:13px;padding:12px 28px;border-radius:4px;text-decoration:none;letter-spacing:0.5px;">PROZKOUMAT VOODOO808</a></td></tr></table>`,
      },
      {
        key: "freebie_offer",
        name: "Zdarma → nabídka",
        subject: "Připraveni na další krok?",
        html: `<p style="margin:0 0 12px 0;font-size:22px;font-weight:700;color:#ffffff;">Ochutnávka nestačí?</p><p style="margin:0 0 16px 0;font-size:15px;color:#aaaaaa;line-height:1.6;">Podívejte se na naše nejnovější beaty a sound kity — vybráno přímo pro producenty jako vy.</p><table cellpadding="0" cellspacing="0" style="margin:8px 0 4px 0;"><tr><td><a href="{{site_url}}/beaty" style="display:inline-block;background:#ffffff;color:#000000;font-weight:700;font-size:13px;padding:12px 28px;border-radius:4px;text-decoration:none;letter-spacing:0.5px;">ZOBRAZIT BEATY</a></td></tr></table>`,
      },
      {
        key: "post_purchase_thanks",
        name: "Po nákupu — poděkování",
        subject: "Děkujeme za nákup u VOODOO808!",
        html: `<p style="margin:0 0 12px 0;font-size:22px;font-weight:700;color:#ffffff;">Děkujeme za nákup!</p><p style="margin:0 0 16px 0;font-size:15px;color:#aaaaaa;line-height:1.6;">Vážíme si vaší důvěry. Pokud budete mít jakékoliv otázky k licenci nebo souboru, napište nám — rádi pomůžeme.</p><div style="background:#111111;border:1px solid #222222;border-radius:6px;padding:18px 22px;margin:0 0 16px 0;"><p style="margin:0 0 6px 0;font-size:13px;font-weight:700;color:#ffffff;">Přístup kdykoli</p><p style="margin:0;font-size:13px;color:#888888;line-height:1.6;">Všechny vaše nákupy jsou dostupné ve vašem <a href="{{site_url}}/ucet" style="color:#ffffff;font-weight:600;">účtu na VOODOO808</a>.</p></div>`,
      },
    ];

    for (const t of seedTemplates) {
      await client.query(
        `INSERT INTO marketing_templates (key, name, subject, html_content) VALUES ($1,$2,$3,$4)
         ON CONFLICT (key) DO NOTHING`,
        [t.key, t.name, t.subject, t.html]
      );
      // One-time refresh: if this seed template still has its OLD placeholder
      // styling (identifiable by the old "font-family:sans-serif" wrapper that
      // only the original seed ever used), upgrade it to the new brand-kit
      // markup. Never touches a template an admin has actually edited, since
      // any real edit removes that marker.
      await client.query(
        `UPDATE marketing_templates SET html_content = $2, updated_at = CURRENT_TIMESTAMP
         WHERE key = $1 AND html_content LIKE '%font-family:sans-serif%'`,
        [t.key, t.html]
      );
    }

    const journeySeeds = [
      // LEAD MAGNETS & ONBOARDING
      {
        name: "Free Beat Onboarding",
        description: "Deliver free beat → Ask what they recorded → Offer 20% discount",
        triggerType: "freebie_downloaded",
        triggerValue: "beat",
        steps: [
          { type: "email", delay: 0, templateKey: "freebie_delivery" },
          { type: "wait", delay: 48 },
          { type: "email", delay: 0, templateKey: "beat_onboarding_followup" },
          { type: "wait", delay: 24 },
          { type: "email", delay: 0, templateKey: "discount_offer_20pct" },
        ],
      },
      {
        name: "Free Sound Kit Onboarding",
        description: "Deliver kit files → Share processing tip → Introduce premium kits",
        triggerType: "freebie_downloaded",
        triggerValue: "kit",
        steps: [
          { type: "email", delay: 0, templateKey: "freebie_delivery" },
          { type: "wait", delay: 24 },
          { type: "email", delay: 0, templateKey: "producer_tip_1" },
          { type: "wait", delay: 72 },
          { type: "email", delay: 0, templateKey: "freebie_offer" },
        ],
      },
      // CONVERSION & RECOVERY
      {
        name: "Abandoned Checkout Recovery",
        description: "Cart abandoned → Remind within 1-2h → Incentive after 24h",
        triggerType: "abandoned_checkout",
        triggerValue: null as string | null,
        steps: [
          { type: "email", delay: 0, templateKey: "abandoned_cart_reminder" },
          { type: "wait", delay: 24 },
          { type: "email", delay: 0, templateKey: "abandoned_cart_incentive" },
        ],
      },
      {
        name: "Browse Abandonment Recovery",
        description: "Viewed beat/kit but no add-to-cart → Remind with BPM/Key info",
        triggerType: "page_view_no_action",
        triggerValue: "product_page",
        steps: [
          { type: "email", delay: 0, templateKey: "browse_recovery_day1" },
          { type: "wait", delay: 72 },
          { type: "email", delay: 0, templateKey: "browse_recovery_day3" },
        ],
      },
      // NURTURE & RELATIONSHIP
      {
        name: "Rapper Growth & Tips Series",
        description: "Weekly tips: Spotify playlisting, vocal mixing, beat drops",
        triggerType: "has_tag",
        triggerValue: "role:rapper",
        steps: [
          { type: "email", delay: 0, templateKey: "rapper_tip_spotify" },
          { type: "wait", delay: 168 },
          { type: "email", delay: 0, templateKey: "rapper_tip_mixing" },
          { type: "wait", delay: 168 },
          { type: "email", delay: 0, templateKey: "rapper_beat_drop" },
        ],
      },
      {
        name: "Producer Growth & Tutorials Series",
        description: "Share video tutorials, melody breakdowns, beat selling tips",
        triggerType: "has_tag",
        triggerValue: "role:producer",
        steps: [
          { type: "email", delay: 0, templateKey: "producer_tutorial_video" },
          { type: "wait", delay: 168 },
          { type: "email", delay: 0, templateKey: "producer_melody_breakdown" },
          { type: "wait", delay: 168 },
          { type: "email", delay: 0, templateKey: "producer_beat_selling_tips" },
        ],
      },
      // POST-PURCHASE & RETENTION
      {
        name: "Post-Beat Purchase Upsell",
        description: "Thank & deliver → Ask for finished track link → Upgrade offer",
        triggerType: "has_purchased",
        triggerValue: "beat",
        steps: [
          { type: "email", delay: 0, templateKey: "post_purchase_thanks" },
          { type: "wait", delay: 72 },
          { type: "email", delay: 0, templateKey: "ask_for_track_link" },
          { type: "wait", delay: 96 },
          { type: "email", delay: 0, templateKey: "upgrade_to_unlimited" },
        ],
      },
      {
        name: "Kit Cross-Sell Series",
        description: "Purchased drum kit → Offer matching melody/loop kit discount",
        triggerType: "has_purchased",
        triggerValue: "kit",
        steps: [
          { type: "email", delay: 0, templateKey: "post_purchase_thanks" },
          { type: "wait", delay: 48 },
          { type: "email", delay: 0, templateKey: "kit_crosssell_matching" },
          { type: "wait", delay: 120 },
          { type: "email", delay: 0, templateKey: "kit_bundle_discount" },
        ],
      },
    ];

    // Seed email templates (all 12 templates auto-created on first run)
    for (const tpl of TEMPLATE_SEEDS) {
      try {
        const existing = await client.query("SELECT id FROM marketing_templates WHERE key = $1", [tpl.key]);
        if (existing.rows.length > 0) {
          // If already exists, backfill category and recommendation metadata if missing
          await client.query(
            `UPDATE marketing_templates 
             SET category = COALESCE(category, $1),
                 journey_name = COALESCE(journey_name, $2),
                 step_position = COALESCE(step_position, $3),
                 step_type = COALESCE(step_type, $4),
                 is_recommended = COALESCE(is_recommended, $5),
                 sort_order = COALESCE(sort_order, $6)
             WHERE key = $7`,
            [tpl.category, tpl.journey_name, tpl.step_position, tpl.step_type, tpl.is_recommended, tpl.sort_order, tpl.key]
          );
          continue;
        }

        await client.query(
          `INSERT INTO marketing_templates 
           (name, key, category, journey_name, step_position, step_type, is_recommended, sort_order, subject, preheader, html_content)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
           ON CONFLICT (key) DO NOTHING`,
          [
            tpl.name,
            tpl.key,
            tpl.category,
            tpl.journey_name,
            tpl.step_position,
            tpl.step_type,
            tpl.is_recommended,
            tpl.sort_order,
            tpl.subject,
            tpl.preheader,
            tpl.html_content,
          ]
        );
      } catch (tmplErr) {
        console.error(`[Seed] Error seeding template ${tpl.key}:`, tmplErr);
      }
    }
    console.log(`✅ Seeded email templates`);

    for (const j of journeySeeds) {
      try {
        const existing = await client.query("SELECT id FROM marketing_journeys WHERE name = $1", [j.name]);
        if (existing.rows.length > 0) continue; // already seeded on a previous boot

        const journeyRes = await client.query(
          `INSERT INTO marketing_journeys (name, description, trigger_type, trigger_value, status)
           VALUES ($1,$2,$3,$4,'draft') RETURNING id`,
          [j.name, j.description, j.triggerType, j.triggerValue]
        );
        const journeyId = journeyRes.rows[0].id;

        let position = 1;
        for (const step of j.steps as any[]) {
          let templateId: number | null = null;
          if (step.templateKey) {
            const tmplRes = await client.query("SELECT id FROM marketing_templates WHERE key = $1", [step.templateKey]);
            templateId = tmplRes.rows[0]?.id || null;
          }
          const configuration = step.type === "condition"
            ? { condition: step.condition, onTrue: step.onTrue, onFalse: step.onFalse }
            : {};
          await client.query(
            `INSERT INTO marketing_journey_steps (journey_id, position, step_type, delay_hours, template_id, configuration)
             VALUES ($1,$2,$3,$4,$5,$6)`,
            [journeyId, position, step.type, step.delay, templateId, JSON.stringify(configuration)]
          );
          position++;
        }
      } catch (jErr) {
        console.error(`[Seed] Error seeding journey ${j.name}:`, jErr);
      }
    }

    console.log("Database initialized successfully");
  } finally {
    client.release();
  }
}

export { pool };
