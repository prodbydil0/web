import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { ensureSeededBeatFiles, generateDeterministicWaveform } from './storage';
import type { LicenseTerms } from '../src/types';

const DB_PATH = path.resolve(process.cwd(), process.env.DATABASE_PATH || './data/proddil0.db');
const BACKUP_DIR = path.resolve(path.dirname(DB_PATH), 'backups');

let dbInstance: Database.Database | null = null;

export function getDb(): Database.Database {
  if (!dbInstance) {
    throw new Error('Database has not been initialized yet. Call initDatabase() first.');
  }
  return dbInstance;
}

export function createDatabaseBackup(reason = 'auto'): string | null {
  if (!fs.existsSync(DB_PATH)) return null;
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(BACKUP_DIR, `proddil0-${reason}-${stamp}.db`);
  fs.copyFileSync(DB_PATH, backupPath);
  return backupPath;
}

const DEFAULT_BASIC_TERMS: LicenseTerms = {
  audio_streams_limit: 'Up to 100,000 monetized audio streams across DSPs (Spotify, Apple Music, Tidal, etc.)',
  distributed_copies_limit: 'Up to 5,000 distributed physical or digital sales copies',
  monetized_music_videos_limit: 'Up to 1 monetized music video',
  music_video_views_limit: 'Up to 100,000 monetized music video views',
  license_term_years: 'Five (5) years from the effective purchase date',
  producer_credit: 'Mandatory credit on all releases: "Produced by prod.dil0"',
  performance_rights: 'Non-exclusive live performance rights permitted (for-profit performances limited to non-broadcast venues unless renewed).',
  broadcasting_rights: 'Limited non-exclusive radio/streaming broadcast within the agreed distribution and stream thresholds.',
  publishing_splits: '50% Writer/Publisher Share retained by Producer (prod.dil0) and 50% allocated to Licensee for new lyrics/vocals.',
  royalty_obligations: 'Licensee accounts for standard mechanical and performance royalties via PRO registration reflecting the 50/50 split.',
  renewal_conditions: 'Upon reaching stream, copy, video view, or 5-year term limits, Licensee must renew or upgrade prior to continued commercial exploitation.',
  content_id_policy: 'No unauthorized Content ID, SoundExchange, or YouTube fingerprint registration of the instrumental or derivative song.',
  resale_prohibition: 'Strict prohibition on resale, sublicensing, or redistribution of the original instrumental.',
  stem_redistribution_prohibition: 'Trackout stems are licensed solely for mixing the New Song; redistribution or sampling of isolated stems is prohibited.',
  transfer_prohibition: 'License is personal to Licensee and non-transferable without written consent from prod.dil0.',
  ownership_clause: 'Producer retains full copyright and ownership of the underlying instrumental composition and master recording. Non-exclusive grant only.',
};

const DEFAULT_EXCLUSIVE_TERMS: LicenseTerms = {
  audio_streams_limit: 'Unlimited monetized audio streams',
  distributed_copies_limit: 'Unlimited physical and digital distributed copies',
  monetized_music_videos_limit: 'Unlimited monetized music videos',
  music_video_views_limit: 'Unlimited music video views',
  license_term_years: 'Perpetual exclusive commercial term subject to the explicit rights granted herein',
  producer_credit: 'Mandatory credit on all releases and liner notes: "Produced by prod.dil0"',
  performance_rights: 'Unlimited exclusive commercial live performance rights worldwide.',
  broadcasting_rights: 'Unlimited worldwide synchronization, television, radio, and digital broadcast rights for the New Song.',
  publishing_splits: '50% Producer publishing share (prod.dil0) / 50% Artist publishing share unless otherwise amended in writing.',
  royalty_obligations: 'Licensee and Producer share publishing royalties 50/50 through their respective PROs; Licensee retains 100% of master recording revenue from the New Song.',
  renewal_conditions: 'No renewal required; beat is permanently removed from public licensing upon verified exclusive checkout.',
  content_id_policy: 'Licensee may register the finalized vocal New Song in Content ID provided claims do not conflict with pre-existing non-exclusive licensees.',
  resale_prohibition: 'Licensee may not resell the standalone raw instrumental as a beat/loop pack.',
  stem_redistribution_prohibition: 'Individual isolated stems may not be sold or distributed as standalone samples.',
  transfer_prohibition: 'Exclusive rights apply solely to the named Licensee and approved master distribution partners.',
  ownership_clause: 'This Exclusive License grants exclusive commercial exploitation rights as explicitly enumerated herein and removes the beat from future sale; it does not constitute a silent blanket copyright assignment unless separately executed.',
  prior_leases_clause: 'All non-exclusive Basic Leases issued prior to this Exclusive License purchase remain valid under their original stream, copy, and term limits.',
};

const BASIC_CONTRACT_TEMPLATE = `PROD.DIL0 — BASIC LEASE AGREEMENT (NON-EXCLUSIVE)
Order Number: {{ORDER_NUMBER}}
Effective Date: {{EFFECTIVE_DATE}}
License Version: v{{LICENSE_VERSION}}

1. PARTIES
This Instrumental License Agreement ("Agreement") is entered into by and between prod.dil0 ("Producer") and {{CUSTOMER_NAME}} ({{CUSTOMER_EMAIL}}) ("Licensee").

2. INSTRUMENTAL WORK
Beat Title: {{BEAT_TITLE}} ({{BPM}} BPM, Key: {{MUSICAL_KEY}})
License Tier: {{LICENSE_NAME}} — USD {{PRICE_USD}}

3. GRANT OF LIMITED NON-EXCLUSIVE RIGHTS
Subject to full verified payment, Producer grants Licensee a limited, non-exclusive, non-transferable license to record vocals onto the Instrumental and commercially distribute the resulting New Song under these exact parameters:
- Audio Streams: {{AUDIO_STREAMS_LIMIT}}
- Distributed Copies: {{DISTRIBUTED_COPIES_LIMIT}}
- Music Videos: {{MONETIZED_MUSIC_VIDEOS_LIMIT}}
- Video Views: {{MUSIC_VIDEO_VIEWS_LIMIT}}
- License Term: {{LICENSE_TERM_YEARS}}

4. DELIVERABLES
Untagged MP3, Untagged WAV, Trackout Stems (ZIP), and executed PDF License Agreement.

5. RIGHTS, SPLITS & OBLIGATIONS
- Credit: {{PRODUCER_CREDIT}}
- Performance Rights: {{PERFORMANCE_RIGHTS}}
- Broadcasting Rights: {{BROADCASTING_RIGHTS}}
- Publishing Splits: {{PUBLISHING_SPLITS}}
- Royalty Obligations: {{ROYALTY_OBLIGATIONS}}
- Renewal Conditions: {{RENEWAL_CONDITIONS}}

6. PROHIBITIONS & OWNERSHIP
- Content ID: {{CONTENT_ID_POLICY}}
- Resale: {{RESALE_PROHIBITION}}
- Stems: {{STEM_REDISTRIBUTION_PROHIBITION}}
- Transfer: {{TRANSFER_PROHIBITION}}
- Ownership: {{OWNERSHIP_CLAUSE}}`;

const EXCLUSIVE_CONTRACT_TEMPLATE = `PROD.DIL0 — EXCLUSIVE INSTRUMENTAL LICENSE AGREEMENT
Order Number: {{ORDER_NUMBER}}
Effective Date: {{EFFECTIVE_DATE}}
License Version: v{{LICENSE_VERSION}}

1. PARTIES
This Exclusive Instrumental License Agreement ("Agreement") is entered into between prod.dil0 ("Producer") and {{CUSTOMER_NAME}} ({{CUSTOMER_EMAIL}}) ("Licensee").

2. INSTRUMENTAL WORK
Beat Title: {{BEAT_TITLE}} ({{BPM}} BPM, Key: {{MUSICAL_KEY}})
License Tier: {{LICENSE_NAME}} — USD {{PRICE_USD}}

3. EXCLUSIVE GRANT & STORE REMOVAL
Upon verified completion of payment, Producer removes the Instrumental from the public store and disables all future licensing. Rights granted:
- Audio Streams: {{AUDIO_STREAMS_LIMIT}}
- Distributed Copies: {{DISTRIBUTED_COPIES_LIMIT}}
- Music Videos: {{MONETIZED_MUSIC_VIDEOS_LIMIT}}
- Video Views: {{MUSIC_VIDEO_VIEWS_LIMIT}}
- Term: {{LICENSE_TERM_YEARS}}

4. DELIVERABLES
Untagged MP3, Untagged WAV, Full Trackout Stems (ZIP), and executed Exclusive PDF Agreement.

5. PUBLISHING, ROYALTIES & PRIOR LICENSES
- Credit: {{PRODUCER_CREDIT}}
- Performance Rights: {{PERFORMANCE_RIGHTS}}
- Broadcasting Rights: {{BROADCASTING_RIGHTS}}
- Publishing Splits: {{PUBLISHING_SPLITS}}
- Royalty Obligations: {{ROYALTY_OBLIGATIONS}}
- Content ID: {{CONTENT_ID_POLICY}}
- Prior Leases: {{PRIOR_LEASES_CLAUSE}}

6. OWNERSHIP & RESTRICTIONS
- Resale: {{RESALE_PROHIBITION}}
- Stems: {{STEM_REDISTRIBUTION_PROHIBITION}}
- Transfer: {{TRANSFER_PROHIBITION}}
- Ownership Scope: {{OWNERSHIP_CLAUSE}}`;

export async function initDatabase(): Promise<Database.Database> {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const existingBeforeOpen = fs.existsSync(DB_PATH);

  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');

  db.exec(`
    CREATE TABLE IF NOT EXISTS migrations (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = db.prepare('SELECT name FROM migrations').all() as Array<{ name: string }>;
  const applied = new Set(appliedRows.map((r) => r.name));

  const migrations: Array<{ name: string; sql: string }> = [
    {
      name: '001_initial_v2_schema',
      sql: `
        CREATE TABLE IF NOT EXISTS beats (
          id TEXT PRIMARY KEY,
          slug TEXT NOT NULL UNIQUE,
          title TEXT NOT NULL,
          bpm INTEGER NOT NULL,
          musical_key TEXT NOT NULL,
          genre TEXT NOT NULL,
          mood TEXT NOT NULL,
          tags_json TEXT NOT NULL DEFAULT '[]',
          description TEXT NOT NULL DEFAULT '',
          duration_sec INTEGER NOT NULL DEFAULT 150,
          cover_url TEXT NOT NULL,
          preview_audio_path TEXT NOT NULL DEFAULT '',
          private_mp3_path TEXT NOT NULL DEFAULT '',
          private_wav_path TEXT NOT NULL DEFAULT '',
          private_zip_path TEXT NOT NULL DEFAULT '',
          waveform_json TEXT NOT NULL DEFAULT '[]',
          status TEXT NOT NULL DEFAULT 'published',
          is_vault INTEGER NOT NULL DEFAULT 0,
          exclusive_order_id TEXT,
          exclusive_sold_at TEXT,
          deleted_at TEXT,
          archived_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS licenses (
          id TEXT PRIMARY KEY,
          slug TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          price_usd REAL NOT NULL,
          fixed_hosted_button_price_usd REAL NOT NULL,
          paypal_hosted_button_id TEXT NOT NULL,
          description TEXT NOT NULL,
          included_files_json TEXT NOT NULL,
          terms_json TEXT NOT NULL,
          contract_template TEXT NOT NULL,
          current_version INTEGER NOT NULL DEFAULT 1,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS license_versions (
          id TEXT PRIMARY KEY,
          license_id TEXT NOT NULL REFERENCES licenses(id),
          version INTEGER NOT NULL,
          price_usd REAL NOT NULL,
          terms_json TEXT NOT NULL,
          contract_template TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS service_configs (
          id TEXT PRIMARY KEY,
          slug TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          price_usd REAL NOT NULL,
          fixed_hosted_button_price_usd REAL NOT NULL,
          paypal_hosted_button_id TEXT NOT NULL,
          description TEXT NOT NULL,
          turnaround_text TEXT NOT NULL,
          revisions_text TEXT NOT NULL,
          supported_formats_text TEXT NOT NULL,
          delivery_conditions_text TEXT NOT NULL,
          exclusivity_text TEXT NOT NULL DEFAULT '',
          publishing_terms_text TEXT NOT NULL DEFAULT '',
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS orders (
          id TEXT PRIMARY KEY,
          order_number TEXT NOT NULL UNIQUE,
          item_type TEXT NOT NULL,
          beat_id TEXT REFERENCES beats(id),
          license_id TEXT REFERENCES licenses(id),
          license_version_id TEXT REFERENCES license_versions(id),
          service_slug TEXT,
          customer_name TEXT NOT NULL,
          customer_email TEXT NOT NULL,
          subtotal_usd REAL NOT NULL,
          discount_usd REAL NOT NULL DEFAULT 0,
          tax_usd REAL NOT NULL DEFAULT 0,
          total_usd REAL NOT NULL,
          currency TEXT NOT NULL DEFAULT 'USD',
          payment_method TEXT NOT NULL DEFAULT 'paypal',
          payment_status TEXT NOT NULL DEFAULT 'pending',
          paypal_order_id TEXT,
          paypal_capture_id TEXT,
          paypal_hosted_button_id TEXT,
          accepted_terms_at TEXT,
          accepted_terms_snapshot_json TEXT,
          is_demo INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          paid_at TEXT,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS order_items (
          id TEXT PRIMARY KEY,
          order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
          item_type TEXT NOT NULL,
          item_ref_id TEXT NOT NULL,
          title TEXT NOT NULL,
          subtitle TEXT NOT NULL,
          unit_price_usd REAL NOT NULL,
          quantity INTEGER NOT NULL DEFAULT 1,
          total_usd REAL NOT NULL,
          metadata_json TEXT NOT NULL DEFAULT '{}'
        );

        CREATE TABLE IF NOT EXISTS payment_transactions (
          id TEXT PRIMARY KEY,
          order_id TEXT NOT NULL REFERENCES orders(id),
          provider TEXT NOT NULL,
          transaction_id TEXT NOT NULL UNIQUE,
          event_type TEXT NOT NULL,
          amount_usd REAL NOT NULL,
          currency TEXT NOT NULL,
          status TEXT NOT NULL,
          merchant_id TEXT NOT NULL DEFAULT '',
          raw_payload_json TEXT NOT NULL,
          verified_at TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS exclusive_reservations (
          id TEXT PRIMARY KEY,
          beat_id TEXT NOT NULL REFERENCES beats(id),
          order_id TEXT NOT NULL REFERENCES orders(id),
          session_token TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'active',
          expires_at TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_exclusive_res_beat_status ON exclusive_reservations(beat_id, status, expires_at);

        CREATE TABLE IF NOT EXISTS download_entitlements (
          id TEXT PRIMARY KEY,
          order_id TEXT NOT NULL REFERENCES orders(id),
          beat_id TEXT NOT NULL REFERENCES beats(id),
          customer_email TEXT NOT NULL,
          token TEXT NOT NULL UNIQUE,
          mp3_allowed INTEGER NOT NULL DEFAULT 1,
          wav_allowed INTEGER NOT NULL DEFAULT 1,
          zip_allowed INTEGER NOT NULL DEFAULT 1,
          expires_at TEXT NOT NULL,
          download_count INTEGER NOT NULL DEFAULT 0,
          max_downloads INTEGER NOT NULL DEFAULT 25,
          revoked INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS receipts (
          id TEXT PRIMARY KEY,
          receipt_number TEXT NOT NULL UNIQUE,
          order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
          issued_at TEXT NOT NULL,
          snapshot_json TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS service_projects (
          id TEXT PRIMARY KEY,
          order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
          service_slug TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'Awaiting Payment',
          artist_name TEXT NOT NULL,
          email TEXT NOT NULL,
          song_title TEXT NOT NULL DEFAULT '',
          preferred_genre TEXT NOT NULL DEFAULT '',
          artist_inspiration TEXT NOT NULL DEFAULT '',
          reference_tracks TEXT NOT NULL DEFAULT '',
          preferred_bpm TEXT NOT NULL DEFAULT '',
          preferred_key TEXT NOT NULL DEFAULT '',
          mood TEXT NOT NULL DEFAULT '',
          creative_direction TEXT NOT NULL DEFAULT '',
          additional_notes TEXT NOT NULL DEFAULT '',
          admin_notes TEXT NOT NULL DEFAULT '',
          completed_deliverable_path TEXT,
          completed_license_notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS customer_uploads (
          id TEXT PRIMARY KEY,
          service_project_id TEXT NOT NULL REFERENCES service_projects(id),
          order_id TEXT NOT NULL REFERENCES orders(id),
          file_role TEXT NOT NULL,
          original_filename TEXT NOT NULL,
          stored_path TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          size_bytes INTEGER NOT NULL,
          uploaded_by TEXT NOT NULL DEFAULT 'customer',
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS email_delivery_logs (
          id TEXT PRIMARY KEY,
          order_id TEXT,
          service_project_id TEXT,
          event_type TEXT NOT NULL,
          recipient_email TEXT NOT NULL,
          subject TEXT NOT NULL,
          provider TEXT NOT NULL,
          status TEXT NOT NULL,
          attempt_count INTEGER NOT NULL DEFAULT 1,
          error_message TEXT,
          html_preview TEXT NOT NULL,
          text_preview TEXT NOT NULL,
          dedupe_key TEXT NOT NULL UNIQUE,
          created_at TEXT NOT NULL,
          sent_at TEXT
        );

        CREATE TABLE IF NOT EXISTS admin_audit_logs (
          id TEXT PRIMARY KEY,
          action TEXT NOT NULL,
          entity_type TEXT NOT NULL,
          entity_id TEXT NOT NULL,
          details_json TEXT NOT NULL DEFAULT '{}',
          actor TEXT NOT NULL DEFAULT 'admin',
          ip_address TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS webhook_events (
          id TEXT PRIMARY KEY,
          provider TEXT NOT NULL,
          event_id TEXT NOT NULL UNIQUE,
          event_type TEXT NOT NULL,
          verified INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL,
          payload_json TEXT NOT NULL,
          processed_at TEXT,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS site_settings (
          key TEXT PRIMARY KEY,
          value_json TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `,
    },
    {
      name: '002_site_visitors_analytics',
      sql: `
        CREATE TABLE IF NOT EXISTS site_visitors (
          session_id TEXT PRIMARY KEY,
          country_code TEXT NOT NULL DEFAULT 'XX',
          country_name TEXT NOT NULL DEFAULT 'Unknown',
          city TEXT NOT NULL DEFAULT '',
          region TEXT NOT NULL DEFAULT '',
          latitude REAL,
          longitude REAL,
          page_path TEXT NOT NULL DEFAULT '/',
          referrer TEXT NOT NULL DEFAULT '',
          device_type TEXT NOT NULL DEFAULT 'desktop',
          ip_hash TEXT NOT NULL DEFAULT '',
          visit_count INTEGER NOT NULL DEFAULT 1,
          first_seen_at TEXT NOT NULL,
          last_seen_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_site_visitors_last_seen ON site_visitors(last_seen_at DESC);
      `,
    },
  ];

  const pending = migrations.filter((m) => !applied.has(m.name));
  if (pending.length > 0 && existingBeforeOpen) {
    createDatabaseBackup('pre-migration');
  }

  for (const m of pending) {
    const run = db.transaction(() => {
      db.exec(m.sql);
      db.prepare('INSERT INTO migrations (name, applied_at) VALUES (?, ?)').run(
        m.name,
        new Date().toISOString(),
      );
    });
    run();
  }

  // Upgrade existing databases away from removed abstract/robotic images
  const oldToNewImageMap: Array<[string, string]> = [
    ['/src/assets/images/hero_obsidian_bust_1797449493196.jpg', '/src/assets/images/studio_hero_producer_1797542037099.jpg'],
    ['/src/assets/images/studio_laptop_dil0_1797449492727.jpg', '/src/assets/images/studio_about_session_1797542037781.jpg'],
    ['/src/assets/images/vault_industrial_gate_1797449494684.jpg', '/src/assets/images/studio_vault_hardware_1797542038465.jpg'],
    ['/src/assets/images/cover_2093_monolith_1797449494302.jpg', '/src/assets/images/cover_emerald_nocturne_1797542038552.jpg'],
    ['/src/assets/images/cover_afterlyfe_chrome_1797449495057.jpg', '/src/assets/images/cover_velvet_session_1797542038297.jpg'],
    ['/src/assets/images/cover_adl_cyber_1797449495737.jpg', '/src/assets/images/studio_hero_producer_1797542037099.jpg'],
  ];
  for (const [oldUrl, newUrl] of oldToNewImageMap) {
    db.prepare(`UPDATE beats SET cover_url = ? WHERE cover_url = ?`).run(newUrl, oldUrl);
    db.prepare(`UPDATE site_settings SET value_json = ? WHERE value_json = ?`).run(
      JSON.stringify(newUrl),
      JSON.stringify(oldUrl),
    );
  }

  await seedInitialData(db);
  dbInstance = db;
  return db;
}

async function seedInitialData(db: Database.Database): Promise<void> {
  const now = new Date().toISOString();

  // 1. Seed Licenses (idempotent)
  const licenseCount = (db.prepare('SELECT COUNT(*) as c FROM licenses').get() as { c: number }).c;
  if (licenseCount === 0) {
    const basicId = 'lic_basic_lease';
    const exclusiveId = 'lic_exclusive_lease';

    db.prepare(
      `INSERT INTO licenses (id, slug, name, price_usd, fixed_hosted_button_price_usd, paypal_hosted_button_id, description, included_files_json, terms_json, contract_template, current_version, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      basicId,
      'basic_lease',
      'Basic Lease',
      49.99,
      49.99,
      'PZJ83EHPPB5LN',
      'Limited non-exclusive instrumental license including untagged MP3, untagged WAV, full trackout stems ZIP, and PDF license agreement.',
      JSON.stringify([
        'High-quality untagged MP3',
        'High-quality untagged WAV',
        'Trackout stems in ZIP format',
        'Professional PDF license agreement',
        'Secure temporary digital downloads',
      ]),
      JSON.stringify(DEFAULT_BASIC_TERMS),
      BASIC_CONTRACT_TEMPLATE,
      1,
      now,
    );

    db.prepare(
      `INSERT INTO license_versions (id, license_id, version, price_usd, terms_json, contract_template, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run('licv_basic_1', basicId, 1, 49.99, JSON.stringify(DEFAULT_BASIC_TERMS), BASIC_CONTRACT_TEMPLATE, now);

    db.prepare(
      `INSERT INTO licenses (id, slug, name, price_usd, fixed_hosted_button_price_usd, paypal_hosted_button_id, description, included_files_json, terms_json, contract_template, current_version, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      exclusiveId,
      'exclusive_lease',
      'Exclusive Lease',
      299.99,
      299.99,
      'QB2KMZ75PUNU6',
      'Exclusive commercial instrumental license with immediate store removal, unlimited distribution & streaming rights, untagged WAV/MP3, full trackout ZIP, and signed PDF agreement.',
      JSON.stringify([
        'Untagged MP3 master',
        'Untagged WAV master',
        'Full trackout stems ZIP',
        'Exclusive PDF license agreement',
        'Automatic public store removal',
      ]),
      JSON.stringify(DEFAULT_EXCLUSIVE_TERMS),
      EXCLUSIVE_CONTRACT_TEMPLATE,
      1,
      now,
    );

    db.prepare(
      `INSERT INTO license_versions (id, license_id, version, price_usd, terms_json, contract_template, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      'licv_exclusive_1',
      exclusiveId,
      1,
      299.99,
      JSON.stringify(DEFAULT_EXCLUSIVE_TERMS),
      EXCLUSIVE_CONTRACT_TEMPLATE,
      now,
    );
  }

  // 2. Seed Services (idempotent)
  const svcCount = (db.prepare('SELECT COUNT(*) as c FROM service_configs').get() as { c: number }).c;
  if (svcCount === 0) {
    db.prepare(
      `INSERT INTO service_configs (id, slug, name, price_usd, fixed_hosted_button_price_usd, paypal_hosted_button_id, description, turnaround_text, revisions_text, supported_formats_text, delivery_conditions_text, exclusivity_text, publishing_terms_text, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      'svc_mix_master',
      'mix_master',
      'Mix & Master Service',
      69.99,
      69.99,
      'QY6K8NED58S4J',
      'Precision industrial vocal mixing and club-grade mastering tailored for dark trap, experimental hip-hop, and futuristic electronic vocals.',
      'Configured per project schedule after stem verification (editable in Admin Settings)',
      'Includes structured revision rounds as specified by producer policy',
      '24-bit WAV vocal stems, instrumental WAV/MP3, ZIP stem archives, and reference tracks (up to 150 MB per file)',
      'Delivered via private download portal as stereo 24-bit WAV + 320kbps MP3 masters upon completion.',
      '100% of your vocal recording and song master remains yours; service fee covers engineering.',
      'No extra publishing claimed on Mix & Master engineering orders.',
      now,
    );

    db.prepare(
      `INSERT INTO service_configs (id, slug, name, price_usd, fixed_hosted_button_price_usd, paypal_hosted_button_id, description, turnaround_text, revisions_text, supported_formats_text, delivery_conditions_text, exclusivity_text, publishing_terms_text, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      'svc_custom_beat',
      'custom_beat',
      'Custom Beat Lease',
      399.0,
      399.0,
      '2Z9VQHNBSGEG8',
      'Bespoke instrumental crafted from the ground up to your tempo, key, mood, and sonic references — never recycled or previously leased.',
      'Project timeline confirmed upon intake review (editable in Admin Settings)',
      'Includes arrangement & mix refinement rounds configured by producer',
      'Optional reference MP3/WAV links or audio uploads plus detailed creative direction brief',
      'Order confirmation issued immediately; final untagged MP3, WAV, trackout stems ZIP, and executed license agreement delivered after production completion.',
      'Custom Exclusive Lease rights (never resold to other artists); copyright scope defined explicitly in final license agreement.',
      'Standard 50/50 producer/artist publishing split unless amended in writing.',
      now,
    );
  }

  // 3. Seed Catalog Beats (only if beats table is completely empty)
  const beatCount = (db.prepare('SELECT COUNT(*) as c FROM beats').get() as { c: number }).c;
  if (beatCount === 0) {
    const seedDefinitions = [
      {
        id: 'beat_obsidian_protocol',
        slug: 'emerald-nocturne',
        title: 'EMERALD NOCTURNE',
        bpm: 142,
        musical_key: 'F# Minor',
        genre: 'Dark Trap',
        mood: 'Nocturnal · Heavy',
        tags: ['emerald', 'analog', '808', 'late-night'],
        description: 'Warm analog-saturated 808 movement layered with midnight synth chords and crisp human drum pockets.',
        duration_sec: 168,
        cover_url: '/src/assets/images/cover_emerald_nocturne_1797542038552.jpg',
        is_vault: 0,
        rootMidi: 42,
        seed: 1,
      },
      {
        id: 'beat_ferrofluid_99',
        slug: 'velvet-session-99',
        title: 'VELVET SESSION 99',
        bpm: 138,
        musical_key: 'C Minor',
        genre: 'Experimental Hip-Hop',
        mood: 'Warm · Velvet',
        tags: ['experimental', 'analog', 'tube', '808'],
        description: 'Tube-driven drum machine bounce gliding over lush midnight pads and organic vocal-ready space.',
        duration_sec: 154,
        cover_url: '/src/assets/images/cover_velvet_session_1797542038297.jpg',
        is_vault: 0,
        rootMidi: 36,
        seed: 2,
      },
      {
        id: 'beat_crimson_chamber',
        slug: 'after-hours-fader',
        title: 'AFTER HOURS FADER',
        bpm: 148,
        musical_key: 'D Minor',
        genre: 'Rage / Trap',
        mood: 'Energetic · Raw',
        tags: ['rage', 'hardware', 'synth', 'hard'],
        description: 'Console-driven low end and punchy snare transients tracked live through analog preamps.',
        duration_sec: 162,
        cover_url: '/src/assets/images/studio_hero_producer_1797542037099.jpg',
        is_vault: 0,
        rootMidi: 38,
        seed: 3,
      },
      {
        id: 'beat_midnight_poolside',
        slug: 'midnight-session',
        title: 'MIDNIGHT SESSION',
        bpm: 132,
        musical_key: 'A Minor',
        genre: 'Ambient Trap',
        mood: 'Atmospheric · Intimate',
        tags: ['ambient', 'late-night', 'minimal', 'melodic'],
        description: 'Recorded after midnight on warm studio monitors with textured pads and spacious pocket drums.',
        duration_sec: 174,
        cover_url: '/src/assets/images/studio_about_session_1797542037781.jpg',
        is_vault: 0,
        rootMidi: 45,
        seed: 4,
      },
      {
        id: 'beat_titanium_veil',
        slug: 'rose-static',
        title: 'ROSE STATIC',
        bpm: 140,
        musical_key: 'G Minor',
        genre: 'Melodic Trap',
        mood: 'Moody · Luxury',
        tags: ['melodic', 'dark', 'rose', 'minimal'],
        description: 'Sparse nocturnal chords and weighted sub-bass sculpted to sit behind commanding lead vocals.',
        duration_sec: 158,
        cover_url: '/src/assets/images/cover_velvet_session_1797542038297.jpg',
        is_vault: 0,
        rootMidi: 43,
        seed: 5,
      },
      {
        id: 'beat_subterranean_vault_01',
        slug: 'studer-reel-01',
        title: 'STUDER REEL 01',
        bpm: 144,
        musical_key: 'E Minor',
        genre: 'Analog Rare',
        mood: 'Analog · Rare',
        tags: ['exclusive-ready', 'tape', 'analog'],
        description: 'Analog tape sketch — tape-saturated low-end swells and surgical drum programming.',
        duration_sec: 182,
        cover_url: '/src/assets/images/studio_vault_hardware_1797542038465.jpg',
        is_vault: 0,
        rootMidi: 40,
        seed: 6,
      },
    ];

    const files = await ensureSeededBeatFiles(seedDefinitions);
    const insertStmt = db.prepare(
      `INSERT INTO beats (id, slug, title, bpm, musical_key, genre, mood, tags_json, description, duration_sec, cover_url, preview_audio_path, private_mp3_path, private_wav_path, private_zip_path, waveform_json, status, is_vault, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?, ?)`,
    );

    for (const b of seedDefinitions) {
      const f = files[b.id];
      insertStmt.run(
        b.id,
        b.slug,
        b.title,
        b.bpm,
        b.musical_key,
        b.genre,
        b.mood,
        JSON.stringify(b.tags),
        b.description,
        b.duration_sec,
        b.cover_url,
        f.previewPath,
        f.mp3Path,
        f.wavPath,
        f.zipPath,
        JSON.stringify(generateDeterministicWaveform(b.slug)),
        b.is_vault,
        now,
        now,
      );
    }
  }

  // 4. Seed Default Site Settings (Full Shopify-Style Storefront Controls)
  const defaultSettings: Record<string, unknown> = {
    theme_preset: 'forest_emerald',
    bg_color: '#040D09',
    surface_color: '#081811',
    surface_alt_color: '#0F261C',
    accent_color: '#10B981',
    secondary_accent_color: '#F472B6',
    text_color: '#F3F7F4',
    muted_text_color: '#9DB3A6',
    border_color: '#17382A',
    font_style: 'editorial',
    border_radius_style: 'soft',
    motion_style: 'fluid',

    announcement_enabled: 'true',
    announcement_text: 'Instant untagged WAV, MP3 & Trackout Stems delivered automatically after PayPal verification.',
    announcement_link_label: 'Explore Catalog',
    brand_name: 'prod.dil0',
    tagline: 'Independent Music Production & Licensing',
    nav_catalog_label: 'Catalog',
    nav_licenses_label: 'Licenses',
    nav_services_label: 'Services',
    nav_orders_label: 'Orders',
    nav_cta_label: 'Browse Beats',

    hero_kicker: 'Independent Studio Craft · Nocturnal Analog & Modern Trap',
    hero_headline: 'Human Soundscapes Built for Timeless Records.',
    hero_subheadline:
      'Original instrumentals, exclusive rights with instant store removal, and precision vocal mixing crafted by real hands in a late-night studio.',
    hero_primary_cta: 'Explore Beat Catalog',
    hero_secondary_cta: 'Mix & Custom Production',
    hero_image_url: '/src/assets/images/studio_hero_producer_1797542037099.jpg',
    hero_stat_1_title: 'Basic Lease — $49.99',
    hero_stat_1_sub: 'MP3 · WAV · Trackout Stems',
    hero_stat_2_title: 'Exclusive Lease — $299.99',
    hero_stat_2_sub: 'Immediate Store Removal',
    hero_stat_3_title: 'Mix & Master — $69.99',
    hero_stat_3_sub: 'Custom Beat — $399.00',

    show_catalog_section: 'true',
    catalog_kicker: '01. Instrumental Catalog',
    catalog_headline: 'Studio Beats',
    catalog_search_placeholder: 'Search title, key, BPM, mood...',
    catalog_empty_text: 'No instrumentals match your active filter. Clear search or switch genre to view available beats.',
    basic_button_prefix: 'Basic',
    exclusive_button_prefix: 'Exclusive',

    show_licenses_section: 'true',
    licenses_kicker: '02. Clear Commercial Rights',
    licenses_headline: 'Two Transparent Instrumental Licenses',
    basic_badge_text: 'Limited Non-Exclusive',
    exclusive_badge_text: 'Exclusive Rights + Auto Store Removal',

    show_services_section: 'true',
    services_kicker: '03. Studio Engineering & Bespoke Work',
    services_headline: 'Mix & Master · Custom Beat Production',
    services_link_label: 'Open Full Services Intake',
    services_cta_label: 'Submit Project Brief & Book',
    services_page_kicker: 'Audio Engineering & Bespoke Production',
    services_page_headline: 'Professional Studio Services',
    services_page_intro:
      'Dedicated project workflows engineered independently from beat leasing. Submit your sonic direction, upload stems after confirmation, and track every stage from intake to final master delivery.',

    footer_copyright_text: 'Independent Music Production & Licensing',
    footer_orders_label: 'Order Recovery',
    footer_services_label: 'Services',
    support_email: process.env.SUPPORT_EMAIL || 'support@proddil0.com',
    instagram_url: '',
    youtube_url: '',
    telegram_url: '',
    beatstars_url: '',
    spotify_url: '',
    soundcloud_url: '',
    discord_url: '',
    admin_notification_email: process.env.ADMIN_NOTIFICATION_EMAIL || '',
    email_from: process.env.EMAIL_FROM || 'prod.dil0 <orders@proddil0.com>',
    email_provider: process.env.EMAIL_PROVIDER || 'resend',
  };

  const upsertSetting = db.prepare(
    `INSERT OR IGNORE INTO site_settings (key, value_json, updated_at) VALUES (?, ?, ?)`,
  );
  for (const [k, v] of Object.entries(defaultSettings)) {
    upsertSetting.run(k, JSON.stringify(v), now);
  }
}

export function generateOrderNumber(db: Database.Database): string {
  const year = new Date().getFullYear();
  const row = db
    .prepare(`SELECT COUNT(*) as c FROM orders WHERE order_number LIKE ?`)
    .get(`DIL0-${year}-%`) as { c: number };
  const seq = (row.c + 1).toString().padStart(6, '0');
  return `DIL0-${year}-${seq}`;
}

export function generateReceiptNumber(db: Database.Database): string {
  const year = new Date().getFullYear();
  const row = db
    .prepare(`SELECT COUNT(*) as c FROM receipts WHERE receipt_number LIKE ?`)
    .get(`RCPT-${year}-%`) as { c: number };
  const seq = (row.c + 1).toString().padStart(6, '0');
  return `RCPT-${year}-${seq}`;
}

export function logAdminAudit(
  db: Database.Database,
  action: string,
  entityType: string,
  entityId: string,
  details: Record<string, unknown>,
  ipAddress = '',
): void {
  db.prepare(
    `INSERT INTO admin_audit_logs (id, action, entity_type, entity_id, details_json, actor, ip_address, created_at)
     VALUES (?, ?, ?, ?, ?, 'admin', ?, ?)`,
  ).run(crypto.randomUUID(), action, entityType, entityId, JSON.stringify(details), ipAddress, new Date().toISOString());
}
