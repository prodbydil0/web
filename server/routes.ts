import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import { z } from 'zod';
import {
  getDb,
  createDatabaseBackup,
  logAdminAudit,
} from './db';
import {
  getAdminAuthStatus,
  hashPassword,
  verifyAdminCredentials,
  signAdminToken,
  verifyAdminToken,
  requireAdmin,
  signOrderAccessToken,
  verifyOrderAccessToken,
} from './auth';
import {
  PRIVATE_BEATS_DIR,
  PRIVATE_UPLOADS_DIR,
  PRIVATE_DELIVERABLES_DIR,
  PUBLIC_UPLOADS_DIR,
  resolveConfinedPath,
  synthesizeBeatWavBuffer,
  createTrackoutZipFile,
  generateDeterministicWaveform,
} from './storage';
import {
  PAYPAL_PUBLIC_CLIENT_ID,
  isOrdersApiEnabled,
  isDemoModeAllowed,
  createPendingCheckoutOrder,
  createDynamicPayPalOrder,
  captureAndVerifyPayPalOrder,
  finalizeVerifiedPayment,
  verifyAndHandlePayPalWebhook,
  releaseExpiredReservations,
} from './paypal';
import { buildReceiptPdfBuffer, buildLicensePdfBuffer } from './pdf';
import {
  buildOrderReceiptPreview,
  getEmailConfig,
  resendEmailLog,
  sendOrderConfirmedEmails,
  sendServiceNotificationEmail,
} from './email';
import { SERVICE_ORDER_STATUSES } from '../src/types';
import { resolveVisitorGeo } from './geo';

const SOCIAL_SETTING_KEYS = new Set([
  'instagram_url',
  'youtube_url',
  'telegram_url',
  'beatstars_url',
  'spotify_url',
  'soundcloud_url',
  'discord_url',
]);

function sanitizeSocialUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return '';
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function getAllSettingsMap(): Record<string, string> {
  const db = getDb();
  const rows = db.prepare(`SELECT key, value_json FROM site_settings`).all() as Array<{
    key: string;
    value_json: string;
  }>;
  const out: Record<string, string> = {};
  for (const r of rows) {
    if (r.key === 'admin_password_hash') continue;
    const val = safeJsonParse<unknown>(r.value_json, '');
    out[r.key] = typeof val === 'string' ? val : JSON.stringify(val);
  }
  return out;
}

function formatBeatRow(row: Record<string, unknown>, activeReservation?: { expires_at: string } | null) {
  return {
    id: row.id as string,
    slug: row.slug as string,
    title: row.title as string,
    bpm: Number(row.bpm),
    musical_key: row.musical_key as string,
    genre: row.genre as string,
    mood: row.mood as string,
    tags: safeJsonParse<string[]>(row.tags_json as string, []),
    description: (row.description as string) || '',
    duration_sec: Number(row.duration_sec || 150),
    cover_url: row.cover_url as string,
    preview_audio_url: `/api/beats/${row.id}/preview`,
    waveform: safeJsonParse<number[]>(row.waveform_json as string, []),
    status: row.status as string,
    is_vault: Boolean(row.is_vault),
    exclusive_order_id: (row.exclusive_order_id as string) || null,
    exclusive_sold_at: (row.exclusive_sold_at as string) || null,
    deleted_at: (row.deleted_at as string) || null,
    archived_at: (row.archived_at as string) || null,
    has_mp3: Boolean(row.private_mp3_path),
    has_wav: Boolean(row.private_wav_path),
    has_zip: Boolean(row.private_zip_path),
    is_reserved: Boolean(activeReservation),
    reservation_expires_at: activeReservation?.expires_at || null,
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
  };
}

// Secure Multer setup for customer service uploads & admin beat uploads
const serviceUploadMiddleware = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(PRIVATE_UPLOADS_DIR, { recursive: true });
      cb(null, PRIVATE_UPLOADS_DIR);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '');
      cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: 150 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowedExt = new Set(['.wav', '.mp3', '.zip', '.flac', '.aiff', '.aif', '.m4a']);
    const ext = path.extname(file.originalname).toLowerCase();
    if (!allowedExt.has(ext)) {
      cb(new Error('Unsupported file type. Allowed: WAV, MP3, ZIP, FLAC, AIFF, M4A.'));
      return;
    }
    cb(null, true);
  },
});

const adminAssetUploadMiddleware = multer({
  storage: multer.diskStorage({
    destination: (_req, file, cb) => {
      const isPublic = file.fieldname === 'coverFile' || file.fieldname === 'siteImage';
      const target = isPublic ? PUBLIC_UPLOADS_DIR : PRIVATE_BEATS_DIR;
      fs.mkdirSync(target, { recursive: true });
      cb(null, target);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '');
      cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: 250 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (file.fieldname === 'coverFile' || file.fieldname === 'siteImage') {
      if (!['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
        cb(new Error('Image must be JPG, PNG, or WEBP.'));
        return;
      }
    } else if (file.fieldname === 'deliverableFile') {
      if (!['.wav', '.mp3', '.zip', '.pdf'].includes(ext)) {
        cb(new Error('Deliverable must be WAV, MP3, ZIP, or PDF.'));
        return;
      }
    } else if (!['.wav', '.mp3', '.zip', '.flac'].includes(ext)) {
      cb(new Error('Audio/stem file must be WAV, MP3, ZIP, or FLAC.'));
      return;
    }
    cb(null, true);
  },
});

export function createApiRouter(): express.Router {
  const router = express.Router();

  // =========================================================================
  // 1. PUBLIC CONFIG & CATALOG
  // =========================================================================
  router.get('/config', (_req, res) => {
    const db = getDb();
    releaseExpiredReservations();
    const settings = getAllSettingsMap();
    const licenses = db.prepare(`SELECT * FROM licenses ORDER BY price_usd ASC`).all() as Array<
      Record<string, unknown>
    >;
    const services = db.prepare(`SELECT * FROM service_configs ORDER BY price_usd ASC`).all() as Array<
      Record<string, unknown>
    >;

    res.json({
      site: {
        ...settings,
        brand_name: settings.brand_name || 'prod.dil0',
        tagline: settings.tagline || 'Independent Music Production & Licensing',
        hero_headline: settings.hero_headline || 'Human Soundscapes Built for Timeless Records.',
        hero_subheadline: settings.hero_subheadline || '',
        hero_image_url: settings.hero_image_url || '/src/assets/images/studio_hero_producer_1797542037099.jpg',
        support_email: getEmailConfig().supportEmail,
        paypal_client_id: PAYPAL_PUBLIC_CLIENT_ID,
        paypal_mode: process.env.PAYPAL_MODE || 'live',
        paypal_orders_api_enabled: isOrdersApiEnabled(),
      },
      licenses: licenses.map((l) => ({
        ...l,
        included_files: safeJsonParse<string[]>(l.included_files_json as string, []),
        terms: safeJsonParse<Record<string, string>>(l.terms_json as string, {}),
      })),
      services,
    });
  });

  // Public visitor tracking beacon (client storefront only — never stores raw IPs)
  const visitSchema = z.object({
    sessionId: z
      .string()
      .min(8)
      .max(128)
      .regex(/^[a-zA-Z0-9_-]+$/),
    pagePath: z.string().min(1).max(200).optional(),
    referrer: z.string().max(300).optional(),
    deviceType: z.enum(['mobile', 'tablet', 'desktop']).optional(),
  });

  router.post('/analytics/visit', async (req, res) => {
    const parsed = visitSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid visit payload.' });
      return;
    }

    const rawPath = parsed.data.pagePath || '/';
    const safePath = rawPath.startsWith('/') ? rawPath.split('?')[0].slice(0, 120) : '/';
    if (safePath.startsWith('/studio-admin') || safePath.startsWith('/admin')) {
      res.json({ recorded: false });
      return;
    }

    try {
      const geo = await resolveVisitorGeo(req);
      const db = getDb();
      const nowIso = new Date().toISOString();
      const existing = db
        .prepare(`SELECT session_id, page_path, last_seen_at, country_code, latitude, longitude FROM site_visitors WHERE session_id = ?`)
        .get(parsed.data.sessionId) as
        | {
            session_id: string;
            page_path: string;
            last_seen_at: string;
            country_code: string;
            latitude: number | null;
            longitude: number | null;
          }
        | undefined;

      const deviceType = parsed.data.deviceType || 'desktop';
      const safeRef = (parsed.data.referrer || '').slice(0, 240);

      if (!existing) {
        db.prepare(
          `INSERT INTO site_visitors
           (session_id, country_code, country_name, city, region, latitude, longitude, page_path, referrer, device_type, ip_hash, visit_count, first_seen_at, last_seen_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        ).run(
          parsed.data.sessionId,
          geo.country_code,
          geo.country_name,
          geo.city,
          geo.region,
          geo.latitude,
          geo.longitude,
          safePath,
          safeRef,
          deviceType,
          geo.ip_hash,
          nowIso,
          nowIso,
        );
      } else {
        const elapsedMs = Date.now() - new Date(existing.last_seen_at).getTime();
        const shouldIncrement = existing.page_path !== safePath || elapsedMs > 30_000;
        const keepOldGeo = geo.country_code === 'XX' && existing.country_code !== 'XX';
        const nextLat = keepOldGeo ? existing.latitude : (geo.latitude ?? existing.latitude);
        const nextLng = keepOldGeo ? existing.longitude : (geo.longitude ?? existing.longitude);

        db.prepare(
          `UPDATE site_visitors
           SET country_code = CASE WHEN ? = 1 THEN country_code ELSE ? END,
               country_name = CASE WHEN ? = 1 THEN country_name ELSE ? END,
               city = CASE WHEN ? = 1 THEN city ELSE ? END,
               region = CASE WHEN ? = 1 THEN region ELSE ? END,
               latitude = ?,
               longitude = ?,
               page_path = ?,
               device_type = ?,
               ip_hash = COALESCE(NULLIF(?, ''), ip_hash),
               visit_count = visit_count + ?,
               last_seen_at = ?
           WHERE session_id = ?`,
        ).run(
          keepOldGeo ? 1 : 0,
          geo.country_code,
          keepOldGeo ? 1 : 0,
          geo.country_name,
          keepOldGeo ? 1 : 0,
          geo.city,
          keepOldGeo ? 1 : 0,
          geo.region,
          nextLat,
          nextLng,
          safePath,
          deviceType,
          geo.ip_hash,
          shouldIncrement ? 1 : 0,
          nowIso,
          parsed.data.sessionId,
        );
      }

      res.status(200).json({ recorded: true });
    } catch {
      res.status(200).json({ recorded: false });
    }
  });

  router.get('/beats', (req, res) => {
    const db = getDb();
    releaseExpiredReservations();
    const q = String(req.query.q || '').trim().toLowerCase();
    const genre = String(req.query.genre || '').trim().toLowerCase();
    const vault = req.query.vault;

    let rows = db
      .prepare(`SELECT * FROM beats WHERE status = 'published' ORDER BY created_at DESC`)
      .all() as Array<Record<string, unknown>>;

    if (vault === 'true') rows = rows.filter((r) => Boolean(r.is_vault));
    if (vault === 'false') rows = rows.filter((r) => !r.is_vault);
    if (genre && genre !== 'all') {
      rows = rows.filter((r) => String(r.genre || '').toLowerCase() === genre);
    }
    if (q) {
      rows = rows.filter((r) => {
        const hay = `${r.title} ${r.genre} ${r.mood} ${r.musical_key} ${r.tags_json}`.toLowerCase();
        return hay.includes(q);
      });
    }

    const nowIso = new Date().toISOString();
    const activeReservations = db
      .prepare(`SELECT beat_id, expires_at FROM exclusive_reservations WHERE status = 'active' AND expires_at > ?`)
      .all(nowIso) as Array<{ beat_id: string; expires_at: string }>;
    const resMap = new Map(activeReservations.map((r) => [r.beat_id, r]));

    res.json({
      beats: rows.map((r) => formatBeatRow(r, resMap.get(r.id as string) || null)),
    });
  });

  router.get('/beats/:slugOrId', (req, res) => {
    const db = getDb();
    releaseExpiredReservations();
    const row = db
      .prepare(`SELECT * FROM beats WHERE id = ? OR slug = ?`)
      .get(req.params.slugOrId, req.params.slugOrId) as Record<string, unknown> | undefined;

    if (!row || row.status !== 'published') {
      res.status(404).json({
        error:
          row?.status === 'sold_exclusively'
            ? 'This instrumental has been sold exclusively and is no longer available.'
            : 'Instrumental not found or unavailable.',
      });
      return;
    }
    const activeRes = db
      .prepare(
        `SELECT expires_at FROM exclusive_reservations WHERE beat_id = ? AND status = 'active' AND expires_at > ?`,
      )
      .get(row.id, new Date().toISOString()) as { expires_at: string } | undefined;
    res.json({ beat: formatBeatRow(row, activeRes || null) });
  });

  // Preview streaming with HTTP Range support for iOS Safari
  router.get('/beats/:id/preview', (req, res) => {
    const db = getDb();
    const beat = db
      .prepare(`SELECT preview_audio_path, status FROM beats WHERE id = ?`)
      .get(req.params.id) as { preview_audio_path: string; status: string } | undefined;

    if (!beat || !beat.preview_audio_path || beat.status === 'deleted') {
      res.status(404).json({ error: 'Audio preview unavailable.' });
      return;
    }

    let filePath: string;
    try {
      filePath = resolveConfinedPath(PRIVATE_BEATS_DIR, beat.preview_audio_path);
    } catch {
      res.status(403).json({ error: 'Invalid file path.' });
      return;
    }

    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Preview file missing.' });
      return;
    }

    const stat = fs.statSync(filePath);
    const total = stat.size;
    const ext = path.extname(filePath).toLowerCase();
    const contentType = ext === '.mp3' ? 'audio/mpeg' : 'audio/wav';
    const range = req.headers.range;

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : total - 1;
      if (isNaN(start) || isNaN(end) || start >= total || end >= total) {
        res.status(416).set('Content-Range', `bytes */${total}`).end();
        return;
      }
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=300',
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.writeHead(200, {
      'Content-Length': total,
      'Accept-Ranges': 'bytes',
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=300',
    });
    fs.createReadStream(filePath).pipe(res);
  });

  // =========================================================================
  // 2. CHECKOUT, PAYPAL & WEBHOOKS
  // =========================================================================
  const checkoutSchema = z.object({
    itemType: z.enum(['beat_license', 'service']),
    beatId: z.string().optional(),
    licenseSlug: z.enum(['basic_lease', 'exclusive_lease']).optional(),
    serviceSlug: z.enum(['mix_master', 'custom_beat']).optional(),
    customerName: z.string().min(2).max(120),
    customerEmail: z.string().email().max(180),
    sessionToken: z.string().min(8).max(128),
    acceptedTerms: z.boolean(),
    serviceDetails: z
      .object({
        artistName: z.string().max(120).optional(),
        songTitle: z.string().max(160).optional(),
        preferredGenre: z.string().max(120).optional(),
        artistInspiration: z.string().max(240).optional(),
        referenceTracks: z.string().max(500).optional(),
        preferredBpm: z.string().max(40).optional(),
        preferredKey: z.string().max(40).optional(),
        mood: z.string().max(120).optional(),
        creativeDirection: z.string().max(2000).optional(),
        additionalNotes: z.string().max(2000).optional(),
      })
      .optional(),
  });

  router.post('/checkout/orders', (req, res) => {
    const parsed = checkoutSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid checkout details.', details: parsed.error.flatten() });
      return;
    }
    try {
      const created = createPendingCheckoutOrder(parsed.data);
      const accessToken = signOrderAccessToken(created.orderNumber, parsed.data.customerEmail);
      res.status(201).json({ ...created, accessToken });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode || 400;
      res.status(status).json({ error: err instanceof Error ? err.message : 'Checkout initialization failed.' });
    }
  });

  router.post('/paypal/create-order', async (req, res) => {
    const orderNumber = String(req.body?.orderNumber || '').trim();
    if (!orderNumber) {
      res.status(400).json({ error: 'orderNumber is required.' });
      return;
    }
    if (!isOrdersApiEnabled()) {
      res.status(400).json({
        error: 'PayPal Orders API secret is not configured on the server; use the Hosted Button checkout flow.',
      });
      return;
    }
    try {
      const result = await createDynamicPayPalOrder(orderNumber);
      res.json(result);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'PayPal order creation failed.' });
    }
  });

  router.post('/paypal/capture-order', async (req, res) => {
    const orderNumber = String(req.body?.orderNumber || '').trim();
    const paypalOrderId = String(req.body?.paypalOrderId || '').trim();
    if (!orderNumber || !paypalOrderId) {
      res.status(400).json({ error: 'orderNumber and paypalOrderId are required.' });
      return;
    }
    try {
      const result = await captureAndVerifyPayPalOrder(orderNumber, paypalOrderId);
      res.json({ verified: true, ...result });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Payment capture verification failed.' });
    }
  });

  router.post('/webhooks/paypal', async (req, res) => {
    try {
      const result = await verifyAndHandlePayPalWebhook(req.headers, req.body);
      res.status(200).json(result);
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode || 400;
      res.status(status).json({ error: err instanceof Error ? err.message : 'Webhook processing failed.' });
    }
  });

  // Demo Mode Checkout Simulation (strictly blocked in production)
  router.post('/demo/simulate-payment', async (req, res) => {
    if (!isDemoModeAllowed()) {
      res.status(403).json({ error: 'Simulated payments are disabled in production.' });
      return;
    }
    const orderNumber = String(req.body?.orderNumber || '').trim();
    const outcome = String(req.body?.outcome || 'completed');
    const db = getDb();
    const order = db.prepare(`SELECT * FROM orders WHERE order_number = ?`).get(orderNumber) as
      | { id: string; order_number: string; total_usd: number; currency: string; customer_email: string; beat_id: string | null }
      | undefined;

    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    if (outcome === 'failed') {
      const now = new Date().toISOString();
      db.prepare(`UPDATE orders SET payment_status = 'failed', updated_at = ? WHERE id = ?`).run(now, order.id);
      db.prepare(`UPDATE exclusive_reservations SET status = 'released' WHERE order_id = ?`).run(order.id);
      res.json({ simulated: true, status: 'failed', orderNumber });
      return;
    }

    try {
      const txId = `DEMO-TX-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
      const result = finalizeVerifiedPayment({
        orderNumber: order.order_number,
        provider: 'demo_simulation',
        transactionId: txId,
        amountUsd: order.total_usd,
        currency: order.currency,
        eventType: 'DEMO.SIMULATION.COMPLETED',
        rawPayload: { simulated: true, timestamp: new Date().toISOString() },
        isDemo: true,
      });
      await sendOrderConfirmedEmails(result.orderId);
      const accessToken = signOrderAccessToken(order.order_number, order.customer_email);
      res.json({ simulated: true, status: 'paid', orderNumber, accessToken, ...result });
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : 'Simulation failed.' });
    }
  });

  // =========================================================================
  // 3. ORDER LOOKUP, DOWNLOADS, PDF RECEIPT & PDF LICENSE
  // =========================================================================
  function authorizeOrderRequest(req: express.Request, orderNumber: string): {
    authorized: boolean;
    order?: Record<string, unknown>;
  } {
    const db = getDb();
    const order = db
      .prepare(
        `SELECT o.*, b.title as beat_title, b.bpm as beat_bpm, b.musical_key as beat_key, b.cover_url as beat_cover_url,
                l.name as license_name, l.slug as license_slug
         FROM orders o
         LEFT JOIN beats b ON b.id = o.beat_id
         LEFT JOIN licenses l ON l.id = o.license_id
         WHERE o.order_number = ?`,
      )
      .get(orderNumber) as Record<string, unknown> | undefined;

    if (!order) return { authorized: false };

    const token = String(req.query.token || req.body?.token || req.headers['x-order-token'] || '');
    const email = String(req.query.email || req.body?.email || '').trim().toLowerCase();
    const adminHeader = req.headers.authorization || '';
    const adminToken = adminHeader.startsWith('Bearer ') ? adminHeader.slice(7).trim() : '';

    if (token && verifyOrderAccessToken(token, orderNumber)) return { authorized: true, order };
    if (email && email === String(order.customer_email).toLowerCase()) return { authorized: true, order };
    if (adminToken && verifyAdminToken(adminToken)) {
      // Allow verified admin previewing receipts/orders
      return { authorized: true, order };
    }
    return { authorized: false };
  }

  router.post('/orders/lookup', (req, res) => {
    const orderNumber = String(req.body?.orderNumber || '').trim().toUpperCase();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const token = String(req.body?.token || '').trim();
    if (!orderNumber) {
      res.status(400).json({ error: 'Order number is required.' });
      return;
    }
    const db = getDb();
    const order = db
      .prepare(
        `SELECT o.*, b.title as beat_title, b.bpm as beat_bpm, b.musical_key as beat_key, b.cover_url as beat_cover_url,
                l.name as license_name, l.slug as license_slug, l.included_files_json as license_included_files_json
         FROM orders o
         LEFT JOIN beats b ON b.id = o.beat_id
         LEFT JOIN licenses l ON l.id = o.license_id
         WHERE o.order_number = ?`,
      )
      .get(orderNumber) as Record<string, unknown> | undefined;

    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const tokenValid = token ? verifyOrderAccessToken(token, orderNumber) : false;
    const emailValid = email && email === String(order.customer_email).toLowerCase();
    if (!tokenValid && !emailValid) {
      res.status(403).json({ error: 'Order email or verification token did not match.' });
      return;
    }

    const accessToken = signOrderAccessToken(orderNumber, String(order.customer_email));
    const receipt = db.prepare(`SELECT * FROM receipts WHERE order_id = ?`).get(order.id) as
      | { receipt_number: string; issued_at: string }
      | undefined;
    const entitlement = db
      .prepare(`SELECT * FROM download_entitlements WHERE order_id = ? AND revoked = 0 ORDER BY created_at DESC LIMIT 1`)
      .get(order.id) as Record<string, unknown> | undefined;
    const serviceProject = db
      .prepare(`SELECT * FROM service_projects WHERE order_id = ?`)
      .get(order.id) as Record<string, unknown> | undefined;
    const uploads = serviceProject
      ? (db
          .prepare(`SELECT id, service_project_id, order_id, file_role, original_filename, mime_type, size_bytes, uploaded_by, created_at FROM customer_uploads WHERE service_project_id = ? ORDER BY created_at DESC`)
          .all(serviceProject.id) as Array<Record<string, unknown>>)
      : [];
    const emailLog = db
      .prepare(
        `SELECT status, recipient_email, sent_at, provider, subject
         FROM email_delivery_logs
         WHERE order_id = ? AND event_type = 'order_confirmed_customer'
         ORDER BY created_at DESC LIMIT 1`,
      )
      .get(order.id) as
      | { status: string; recipient_email: string; sent_at: string | null; provider: string; subject: string }
      | undefined;
    const allSettings = getAllSettingsMap();
    const parsedIncluded = safeJsonParse<string[]>(String(order.license_included_files_json || '[]'), []);

    res.json({
      accessToken,
      order: {
        ...order,
        is_demo: Boolean(order.is_demo),
        file_formats:
          parsedIncluded.length > 0 ? parsedIncluded.join(' · ') : 'Untagged MP3 · WAV · Trackout Stems (ZIP)',
      },
      receipt: receipt || null,
      emailReceipt: emailLog || null,
      socialLinks: {
        instagram_url: sanitizeSocialUrl(String(allSettings.instagram_url || '')),
        youtube_url: sanitizeSocialUrl(String(allSettings.youtube_url || '')),
        beatstars_url: sanitizeSocialUrl(String(allSettings.beatstars_url || '')),
      },
      entitlement: entitlement
        ? {
            token: entitlement.token,
            expires_at: entitlement.expires_at,
            download_count: entitlement.download_count,
            max_downloads: entitlement.max_downloads,
            mp3_url: `/api/downloads/${entitlement.token}/mp3`,
            wav_url: `/api/downloads/${entitlement.token}/wav`,
            zip_url: `/api/downloads/${entitlement.token}/zip`,
          }
        : null,
      serviceProject: serviceProject || null,
      uploads,
      supportEmail: getEmailConfig().supportEmail,
    });
  });

  router.post('/orders/:orderNumber/regenerate-download', (req, res) => {
    const auth = authorizeOrderRequest(req, req.params.orderNumber);
    if (!auth.authorized || !auth.order) {
      res.status(403).json({ error: 'Order verification failed.' });
      return;
    }
    if (auth.order.payment_status !== 'paid' || auth.order.item_type !== 'beat_license') {
      res.status(400).json({ error: 'Download links are only available for paid beat license orders.' });
      return;
    }
    const db = getDb();
    const newToken = crypto.randomBytes(24).toString('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const nowIso = new Date().toISOString();

    db.prepare(`UPDATE download_entitlements SET revoked = 1 WHERE order_id = ?`).run(auth.order.id);
    db.prepare(
      `INSERT INTO download_entitlements (id, order_id, beat_id, customer_email, token, mp3_allowed, wav_allowed, zip_allowed, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, 1, 1, 1, ?, ?)`,
    ).run(
      crypto.randomUUID(),
      auth.order.id,
      auth.order.beat_id,
      auth.order.customer_email,
      newToken,
      expiresAt,
      nowIso,
    );

    res.json({
      token: newToken,
      expires_at: expiresAt,
      mp3_url: `/api/downloads/${newToken}/mp3`,
      wav_url: `/api/downloads/${newToken}/wav`,
      zip_url: `/api/downloads/${newToken}/zip`,
    });
  });

  router.get('/downloads/:token/:format', (req, res) => {
    const format = req.params.format.toLowerCase();
    if (!['mp3', 'wav', 'zip'].includes(format)) {
      res.status(400).json({ error: 'Unsupported download format.' });
      return;
    }
    const db = getDb();
    const row = db
      .prepare(
        `SELECT de.*, o.payment_status, b.slug, b.private_mp3_path, b.private_wav_path, b.private_zip_path
         FROM download_entitlements de
         JOIN orders o ON o.id = de.order_id
         JOIN beats b ON b.id = de.beat_id
         WHERE de.token = ?`,
      )
      .get(req.params.token) as Record<string, unknown> | undefined;

    if (!row || row.revoked || row.payment_status !== 'paid') {
      res.status(403).json({ error: 'Download entitlement is invalid or revoked.' });
      return;
    }
    if (new Date(String(row.expires_at)).getTime() < Date.now()) {
      res.status(410).json({ error: 'Download link has expired. Regenerate a new link from your order page.' });
      return;
    }
    if (Number(row.download_count) >= Number(row.max_downloads)) {
      res.status(429).json({ error: 'Download limit reached for this link. Regenerate a fresh link from your order page.' });
      return;
    }

    const relPath =
      format === 'mp3'
        ? (row.private_mp3_path as string)
        : format === 'wav'
          ? (row.private_wav_path as string)
          : (row.private_zip_path as string);

    if (!relPath) {
      res.status(404).json({ error: `Requested ${format.toUpperCase()} master file is not uploaded for this beat.` });
      return;
    }

    let fullPath: string;
    try {
      fullPath = resolveConfinedPath(PRIVATE_BEATS_DIR, relPath);
    } catch {
      res.status(403).json({ error: 'Invalid file reference.' });
      return;
    }
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'File unavailable on server storage.' });
      return;
    }

    db.prepare(`UPDATE download_entitlements SET download_count = download_count + 1 WHERE id = ?`).run(row.id);
    const downloadFilename = `prod-dil0-${row.slug}-${format === 'zip' ? 'trackouts' : 'untagged'}.${format}`;
    res.download(fullPath, downloadFilename);
  });

  router.get('/orders/:orderNumber/receipt.pdf', async (req, res) => {
    const auth = authorizeOrderRequest(req, req.params.orderNumber);
    if (!auth.authorized || !auth.order) {
      res.status(403).json({ error: 'Order verification required to view receipt.' });
      return;
    }
    const order = auth.order;
    if (order.payment_status !== 'paid') {
      res.status(400).json({ error: 'Receipts are only issued after verified payment completion.' });
      return;
    }
    const db = getDb();
    const receipt = db.prepare(`SELECT * FROM receipts WHERE order_id = ?`).get(order.id) as
      | { receipt_number: string; issued_at: string }
      | undefined;
    const svc =
      order.item_type === 'service'
        ? (db.prepare(`SELECT status FROM service_projects WHERE order_id = ?`).get(order.id) as
            | { status: string }
            | undefined)
        : undefined;

    const productName =
      order.item_type === 'beat_license'
        ? String(order.beat_title || 'Instrumental')
        : order.service_slug === 'mix_master'
          ? 'Mix & Master Service'
          : 'Custom Beat Lease';
    const productType =
      order.item_type === 'beat_license'
        ? String(order.license_name || 'Beat License')
        : order.service_slug === 'mix_master'
          ? 'Mixing & Mastering Engineering'
          : 'Bespoke Instrumental Production';

    const pdf = await buildReceiptPdfBuffer({
      receiptNumber: receipt?.receipt_number || `RCPT-${order.order_number}`,
      orderNumber: String(order.order_number),
      issuedAt: receipt?.issued_at || String(order.paid_at || order.created_at),
      customerName: String(order.customer_name),
      customerEmail: String(order.customer_email),
      productName,
      productType,
      quantity: 1,
      subtotalUsd: Number(order.subtotal_usd),
      discountUsd: Number(order.discount_usd || 0),
      taxUsd: Number(order.tax_usd || 0),
      totalUsd: Number(order.total_usd),
      currency: String(order.currency || 'USD'),
      paymentMethod: String(order.payment_method),
      paymentStatus: 'Confirmed',
      transactionReference: String(order.paypal_capture_id || order.paypal_order_id || 'DEMO-SIMULATION'),
      supportEmail: getEmailConfig().supportEmail,
      itemCategory: order.item_type === 'beat_license' ? 'beat_license' : 'service',
      serviceStatus: svc?.status,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="prod-dil0-receipt-${order.order_number}.pdf"`);
    res.send(pdf);
  });

  router.get('/orders/:orderNumber/receipt.html', (req, res) => {
    const auth = authorizeOrderRequest(req, req.params.orderNumber);
    if (!auth.authorized || !auth.order) {
      res.status(403).json({ error: 'Order verification required to view receipt.' });
      return;
    }
    const order = auth.order;
    if (order.payment_status !== 'paid') {
      res.status(400).json({ error: 'Receipts are only issued after verified payment completion.' });
      return;
    }
    const preview = buildOrderReceiptPreview(String(order.id));
    if (!preview) {
      res.status(404).json({ error: 'Receipt preview unavailable for this order.' });
      return;
    }
    if (req.query.format === 'json') {
      res.json({
        subject: preview.subject,
        html: preview.html,
        text: preview.text,
      });
      return;
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; img-src https: http: data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
    );
    res.send(preview.html);
  });

  router.get('/orders/:orderNumber/license.pdf', async (req, res) => {
    const auth = authorizeOrderRequest(req, req.params.orderNumber);
    if (!auth.authorized || !auth.order) {
      res.status(403).json({ error: 'Order verification required to access license agreement.' });
      return;
    }
    const order = auth.order;
    if (order.payment_status !== 'paid' || order.item_type !== 'beat_license') {
      res.status(400).json({ error: 'License agreement PDF is available for paid beat license orders.' });
      return;
    }

    const snapshot = safeJsonParse<{
      licenseName: string;
      licenseVersion: number;
      terms: Record<string, string>;
      contractTemplate: string;
    }>(order.accepted_terms_snapshot_json as string, {
      licenseName: String(order.license_name || 'Beat License'),
      licenseVersion: 1,
      terms: {} as Record<string, string>,
      contractTemplate: 'prod.dil0 License Agreement for {{BEAT_TITLE}} — Order {{ORDER_NUMBER}}',
    });

    const pdf = await buildLicensePdfBuffer({
      orderNumber: String(order.order_number),
      effectiveDate: String(order.paid_at || order.created_at),
      licenseName: snapshot.licenseName,
      licenseVersion: snapshot.licenseVersion,
      priceUsd: Number(order.total_usd),
      customerName: String(order.customer_name),
      customerEmail: String(order.customer_email),
      beatTitle: String(order.beat_title || 'Instrumental'),
      bpm: Number(order.beat_bpm || 140),
      musicalKey: String(order.beat_key || 'C Minor'),
      terms: snapshot.terms as never,
      contractTemplate: snapshot.contractTemplate,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="prod-dil0-license-${order.order_number}.pdf"`);
    res.send(pdf);
  });

  // Customer service stem / reference uploads
  router.post(
    '/orders/:orderNumber/service-files',
    serviceUploadMiddleware.single('file'),
    async (req, res) => {
      const auth = authorizeOrderRequest(req, req.params.orderNumber);
      if (!auth.authorized || !auth.order) {
        if (req.file) fs.unlinkSync(req.file.path);
        res.status(403).json({ error: 'Order verification failed.' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'No file uploaded.' });
        return;
      }
      const order = auth.order;
      const db = getDb();
      const svc = db.prepare(`SELECT * FROM service_projects WHERE order_id = ?`).get(order.id) as
        | { id: string; status: string; service_slug: string }
        | undefined;
      if (!svc) {
        fs.unlinkSync(req.file.path);
        res.status(404).json({ error: 'Service project not found for this order.' });
        return;
      }

      const fileRole = ['vocal_stems', 'instrumental', 'reference'].includes(String(req.body?.fileRole))
        ? String(req.body.fileRole)
        : 'vocal_stems';
      const relPath = path.relative(PRIVATE_UPLOADS_DIR, req.file.path);
      const nowIso = new Date().toISOString();

      const uploadId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO customer_uploads (id, service_project_id, order_id, file_role, original_filename, stored_path, mime_type, size_bytes, uploaded_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'customer', ?)`,
      ).run(
        uploadId,
        svc.id,
        order.id,
        fileRole,
        req.file.originalname,
        relPath,
        req.file.mimetype,
        req.file.size,
        nowIso,
      );

      if (
        order.payment_status === 'paid' &&
        (svc.status === 'Awaiting Customer Files' || svc.status === 'Payment Confirmed')
      ) {
        db.prepare(`UPDATE service_projects SET status = 'In Progress', updated_at = ? WHERE id = ?`).run(
          nowIso,
          svc.id,
        );
      }

      const cfg = getEmailConfig();
      if (order.payment_status === 'paid' && cfg.adminEmail) {
        await sendServiceNotificationEmail({
          orderNumber: String(order.order_number),
          orderId: String(order.id),
          serviceProjectId: svc.id,
          recipientEmail: cfg.adminEmail,
          eventType: 'customer_file_submission',
          subject: `Files uploaded for order #${order.order_number} — prod.dil0`,
          headline: 'Customer File Submission',
          message: `${order.customer_name} uploaded "${req.file.originalname}" (${fileRole}) for order #${order.order_number}.`,
        });
      }

      res.status(201).json({
        upload: {
          id: uploadId,
          file_role: fileRole,
          original_filename: req.file.originalname,
          size_bytes: req.file.size,
          created_at: nowIso,
        },
      });
    },
  );

  router.get('/orders/:orderNumber/deliverable', (req, res) => {
    const auth = authorizeOrderRequest(req, req.params.orderNumber);
    if (!auth.authorized || !auth.order) {
      res.status(403).json({ error: 'Order verification failed.' });
      return;
    }
    const db = getDb();
    const svc = db
      .prepare(`SELECT completed_deliverable_path FROM service_projects WHERE order_id = ?`)
      .get(auth.order.id) as { completed_deliverable_path: string | null } | undefined;
    if (!svc?.completed_deliverable_path) {
      res.status(404).json({ error: 'Completed deliverable has not been uploaded yet.' });
      return;
    }
    const fullPath = resolveConfinedPath(PRIVATE_DELIVERABLES_DIR, svc.completed_deliverable_path);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Deliverable file missing on disk.' });
      return;
    }
    res.download(fullPath);
  });

  // =========================================================================
  // 4. ADMIN AUTHENTICATION
  // =========================================================================
  router.get('/admin/auth-status', (_req, res) => {
    res.json(getAdminAuthStatus());
  });

  router.post('/admin/bootstrap', (req, res) => {
    const status = getAdminAuthStatus();
    if (!status.needsInitialSetup) {
      res.status(403).json({ error: 'Administrator password is already configured.' });
      return;
    }
    const password = String(req.body?.password || '');
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }
    const db = getDb();
    const hash = hashPassword(password);
    db.prepare(
      `INSERT OR REPLACE INTO site_settings (key, value_json, updated_at) VALUES ('admin_password_hash', ?, ?)`,
    ).run(JSON.stringify(hash), new Date().toISOString());
    logAdminAudit(db, 'ADMIN_BOOTSTRAP_CLAIMED', 'auth', 'admin', {}, req.ip || '');
    const token = signAdminToken();
    res.json({ token });
  });

  router.post('/admin/login', (req, res) => {
    const password = String(req.body?.password || '');
    if (!verifyAdminCredentials(password)) {
      res.status(401).json({ error: 'Invalid administrator credentials.' });
      return;
    }
    const db = getDb();
    logAdminAudit(db, 'ADMIN_LOGIN', 'auth', 'admin', {}, req.ip || '');
    res.json({ token: signAdminToken() });
  });

  // =========================================================================
  // 5. PROTECTED ADMIN DASHBOARD ROUTES
  // =========================================================================
  router.get('/admin/overview', requireAdmin, (_req, res) => {
    const db = getDb();
    const paidOrders = db
      .prepare(
        `SELECT o.*, l.slug as license_slug, l.name as license_name, b.title as beat_title
         FROM orders o
         LEFT JOIN licenses l ON l.id = o.license_id
         LEFT JOIN beats b ON b.id = o.beat_id
         WHERE o.payment_status = 'paid'
         ORDER BY o.paid_at DESC`,
      )
      .all() as Array<Record<string, unknown>>;

    let totalRevenue = 0;
    let basicRevenue = 0;
    let basicCount = 0;
    let exclusiveRevenue = 0;
    let exclusiveCount = 0;
    let serviceRevenue = 0;
    let serviceCount = 0;

    for (const o of paidOrders) {
      const amt = Number(o.total_usd || 0);
      totalRevenue += amt;
      if (o.item_type === 'beat_license') {
        if (o.license_slug === 'exclusive_lease') {
          exclusiveRevenue += amt;
          exclusiveCount++;
        } else {
          basicRevenue += amt;
          basicCount++;
        }
      } else {
        serviceRevenue += amt;
        serviceCount++;
      }
    }

    const pendingServices = (
      db
        .prepare(
          `SELECT COUNT(*) as c FROM service_projects WHERE status NOT IN ('Completed', 'Delivered', 'Cancelled', 'Refunded', 'Awaiting Payment')`,
        )
        .get() as { c: number }
    ).c;
    const completedServices = (
      db
        .prepare(`SELECT COUNT(*) as c FROM service_projects WHERE status IN ('Completed', 'Delivered')`)
        .get() as { c: number }
    ).c;
    const activeBeatsCount = (
      db.prepare(`SELECT COUNT(*) as c FROM beats WHERE status = 'published'`).get() as { c: number }
    ).c;
    const trashedBeatsCount = (
      db.prepare(`SELECT COUNT(*) as c FROM beats WHERE status IN ('deleted', 'archived')`).get() as { c: number }
    ).c;
    const exclusiveSoldCount = (
      db.prepare(`SELECT COUNT(*) as c FROM beats WHERE status = 'sold_exclusively'`).get() as { c: number }
    ).c;
    const failedEmailsCount = (
      db.prepare(`SELECT COUNT(*) as c FROM email_delivery_logs WHERE status = 'failed'`).get() as { c: number }
    ).c;
    const recentOrders = db
      .prepare(
        `SELECT o.*, b.title as beat_title, l.name as license_name
         FROM orders o
         LEFT JOIN beats b ON b.id = o.beat_id
         LEFT JOIN licenses l ON l.id = o.license_id
         ORDER BY o.created_at DESC LIMIT 12`,
      )
      .all();

    res.json({
      analytics: {
        totalRevenue,
        totalPaidOrders: paidOrders.length,
        basicRevenue,
        basicCount,
        exclusiveRevenue,
        exclusiveCount,
        serviceRevenue,
        serviceCount,
        pendingServices,
        completedServices,
        activeBeatsCount,
        trashedBeatsCount,
        exclusiveSoldCount,
        failedEmailsCount,
      },
      recentOrders,
    });
  });

  router.get('/admin/beats', requireAdmin, (_req, res) => {
    const db = getDb();
    const rows = db.prepare(`SELECT * FROM beats ORDER BY created_at DESC`).all() as Array<Record<string, unknown>>;
    res.json({ beats: rows.map((r) => formatBeatRow(r)) });
  });

  router.post(
    '/admin/beats',
    requireAdmin,
    adminAssetUploadMiddleware.fields([
      { name: 'coverFile', maxCount: 1 },
      { name: 'previewFile', maxCount: 1 },
      { name: 'mp3File', maxCount: 1 },
      { name: 'wavFile', maxCount: 1 },
      { name: 'zipFile', maxCount: 1 },
    ]),
    async (req, res) => {
      const db = getDb();
      const title = String(req.body?.title || '').trim();
      const bpm = Number(req.body?.bpm || 140);
      const musicalKey = String(req.body?.musical_key || 'C Minor').trim();
      const genre = String(req.body?.genre || 'Industrial Trap').trim();
      const mood = String(req.body?.mood || 'Dark · Futuristic').trim();
      const description = String(req.body?.description || '').trim();
      const isVault = req.body?.is_vault === 'true' || req.body?.is_vault === true ? 1 : 0;
      const status = ['draft', 'published'].includes(String(req.body?.status)) ? String(req.body.status) : 'published';
      const tags = String(req.body?.tags || '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      if (!title) {
        res.status(400).json({ error: 'Beat title is required.' });
        return;
      }

      const files = (req.files || {}) as Record<string, Express.Multer.File[]>;
      const id = `beat_${crypto.randomBytes(6).toString('hex')}`;
      const baseSlug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || id;
      const slug = `${baseSlug}-${crypto.randomBytes(2).toString('hex')}`;

      let coverUrl = String(req.body?.cover_url || '/src/assets/images/cover_emerald_nocturne_1797542038552.jpg');
      if (files.coverFile?.[0]) {
        coverUrl = `/uploads/${path.basename(files.coverFile[0].path)}`;
      }

      let previewRel = files.previewFile?.[0] ? path.relative(PRIVATE_BEATS_DIR, files.previewFile[0].path) : '';
      let mp3Rel = files.mp3File?.[0] ? path.relative(PRIVATE_BEATS_DIR, files.mp3File[0].path) : '';
      let wavRel = files.wavFile?.[0] ? path.relative(PRIVATE_BEATS_DIR, files.wavFile[0].path) : '';
      let zipRel = files.zipFile?.[0] ? path.relative(PRIVATE_BEATS_DIR, files.zipFile[0].path) : '';

      // If producer uploaded a beat metadata entry without audio files in local mode, synthesize valid playable demo audio
      if (!previewRel) {
        const dir = path.join(PRIVATE_BEATS_DIR, slug);
        fs.mkdirSync(dir, { recursive: true });
        previewRel = path.join(slug, 'preview_tagged.wav');
        fs.writeFileSync(
          path.join(PRIVATE_BEATS_DIR, previewRel),
          synthesizeBeatWavBuffer({ bpm, rootMidi: 42, durationSeconds: 14, isPreview: true, seed: Date.now() % 97 }),
        );
      }
      if (!wavRel) {
        const dir = path.join(PRIVATE_BEATS_DIR, slug);
        fs.mkdirSync(dir, { recursive: true });
        wavRel = path.join(slug, `${slug}_untagged.wav`);
        fs.writeFileSync(
          path.join(PRIVATE_BEATS_DIR, wavRel),
          synthesizeBeatWavBuffer({ bpm, rootMidi: 42, durationSeconds: 14, isPreview: false, seed: Date.now() % 97 }),
        );
      }
      if (!mp3Rel) {
        mp3Rel = wavRel;
      }
      if (!zipRel) {
        zipRel = path.join(slug, `${slug}_trackouts.zip`);
        await createTrackoutZipFile(path.join(PRIVATE_BEATS_DIR, zipRel), title, bpm, musicalKey, 42, 7);
      }

      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO beats (id, slug, title, bpm, musical_key, genre, mood, tags_json, description, duration_sec, cover_url, preview_audio_path, private_mp3_path, private_wav_path, private_zip_path, waveform_json, status, is_vault, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 155, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        slug,
        title,
        bpm,
        musicalKey,
        genre,
        mood,
        JSON.stringify(tags),
        description,
        coverUrl,
        previewRel,
        mp3Rel,
        wavRel,
        zipRel,
        JSON.stringify(generateDeterministicWaveform(slug)),
        status,
        isVault,
        now,
        now,
      );

      logAdminAudit(db, 'BEAT_CREATED', 'beat', id, { title, status }, req.ip || '');
      const created = db.prepare(`SELECT * FROM beats WHERE id = ?`).get(id) as Record<string, unknown>;
      res.status(201).json({ beat: formatBeatRow(created) });
    },
  );

  router.patch(
    '/admin/beats/:id',
    requireAdmin,
    adminAssetUploadMiddleware.fields([
      { name: 'coverFile', maxCount: 1 },
      { name: 'previewFile', maxCount: 1 },
      { name: 'mp3File', maxCount: 1 },
      { name: 'wavFile', maxCount: 1 },
      { name: 'zipFile', maxCount: 1 },
    ]),
    (req, res) => {
      const db = getDb();
      const existing = db.prepare(`SELECT * FROM beats WHERE id = ?`).get(req.params.id) as
        | Record<string, unknown>
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Beat not found.' });
        return;
      }

      const files = (req.files || {}) as Record<string, Express.Multer.File[]>;
      const title = req.body?.title ? String(req.body.title).trim() : (existing.title as string);
      const bpm = req.body?.bpm ? Number(req.body.bpm) : Number(existing.bpm);
      const musicalKey = req.body?.musical_key ? String(req.body.musical_key).trim() : (existing.musical_key as string);
      const genre = req.body?.genre ? String(req.body.genre).trim() : (existing.genre as string);
      const mood = req.body?.mood ? String(req.body.mood).trim() : (existing.mood as string);
      const description =
        req.body?.description !== undefined ? String(req.body.description) : (existing.description as string);
      const isVault =
        req.body?.is_vault !== undefined
          ? req.body.is_vault === 'true' || req.body.is_vault === true
            ? 1
            : 0
          : Number(existing.is_vault);
      const tagsJson =
        req.body?.tags !== undefined
          ? JSON.stringify(
              String(req.body.tags)
                .split(',')
                .map((t) => t.trim())
                .filter(Boolean),
            )
          : (existing.tags_json as string);

      const coverUrl = files.coverFile?.[0]
        ? `/uploads/${path.basename(files.coverFile[0].path)}`
        : req.body?.cover_url
          ? String(req.body.cover_url)
          : (existing.cover_url as string);
      const previewPath = files.previewFile?.[0]
        ? path.relative(PRIVATE_BEATS_DIR, files.previewFile[0].path)
        : (existing.preview_audio_path as string);
      const mp3Path = files.mp3File?.[0]
        ? path.relative(PRIVATE_BEATS_DIR, files.mp3File[0].path)
        : (existing.private_mp3_path as string);
      const wavPath = files.wavFile?.[0]
        ? path.relative(PRIVATE_BEATS_DIR, files.wavFile[0].path)
        : (existing.private_wav_path as string);
      const zipPath = files.zipFile?.[0]
        ? path.relative(PRIVATE_BEATS_DIR, files.zipFile[0].path)
        : (existing.private_zip_path as string);

      const now = new Date().toISOString();
      db.prepare(
        `UPDATE beats SET title = ?, bpm = ?, musical_key = ?, genre = ?, mood = ?, description = ?, tags_json = ?, is_vault = ?, cover_url = ?, preview_audio_path = ?, private_mp3_path = ?, private_wav_path = ?, private_zip_path = ?, updated_at = ? WHERE id = ?`,
      ).run(
        title,
        bpm,
        musicalKey,
        genre,
        mood,
        description,
        tagsJson,
        isVault,
        coverUrl,
        previewPath,
        mp3Path,
        wavPath,
        zipPath,
        now,
        existing.id,
      );

      logAdminAudit(db, 'BEAT_UPDATED', 'beat', String(existing.id), { title }, req.ip || '');
      const updated = db.prepare(`SELECT * FROM beats WHERE id = ?`).get(existing.id) as Record<string, unknown>;
      res.json({ beat: formatBeatRow(updated) });
    },
  );

  router.post('/admin/beats/:id/duplicate', requireAdmin, (req, res) => {
    const db = getDb();
    const src = db.prepare(`SELECT * FROM beats WHERE id = ?`).get(req.params.id) as
      | Record<string, unknown>
      | undefined;
    if (!src) {
      res.status(404).json({ error: 'Beat not found.' });
      return;
    }
    const newId = `beat_${crypto.randomBytes(6).toString('hex')}`;
    const newSlug = `${src.slug}-copy-${crypto.randomBytes(2).toString('hex')}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO beats (id, slug, title, bpm, musical_key, genre, mood, tags_json, description, duration_sec, cover_url, preview_audio_path, private_mp3_path, private_wav_path, private_zip_path, waveform_json, status, is_vault, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?)`,
    ).run(
      newId,
      newSlug,
      `${src.title} (Copy)`,
      src.bpm,
      src.musical_key,
      src.genre,
      src.mood,
      src.tags_json,
      src.description,
      src.duration_sec,
      src.cover_url,
      src.preview_audio_path,
      src.private_mp3_path,
      src.private_wav_path,
      src.private_zip_path,
      src.waveform_json,
      src.is_vault,
      now,
      now,
    );

    logAdminAudit(db, 'BEAT_DUPLICATED', 'beat', newId, { sourceId: src.id }, req.ip || '');
    const created = db.prepare(`SELECT * FROM beats WHERE id = ?`).get(newId) as Record<string, unknown>;
    res.status(201).json({ beat: formatBeatRow(created) });
  });

  router.post('/admin/beats/:id/status', requireAdmin, (req, res) => {
    const action = String(req.body?.action || '');
    const db = getDb();
    const beat = db.prepare(`SELECT * FROM beats WHERE id = ?`).get(req.params.id) as
      | Record<string, unknown>
      | undefined;
    if (!beat) {
      res.status(404).json({ error: 'Beat not found.' });
      return;
    }

    const now = new Date().toISOString();
    let nextStatus = beat.status as string;
    let deletedAt = beat.deleted_at as string | null;
    let archivedAt = beat.archived_at as string | null;
    let soldAt = beat.exclusive_sold_at as string | null;

    if (action === 'publish' || action === 'restore') {
      nextStatus = 'published';
      deletedAt = null;
      archivedAt = null;
    } else if (action === 'unpublish') {
      nextStatus = 'draft';
    } else if (action === 'archive') {
      nextStatus = 'archived';
      archivedAt = now;
    } else if (action === 'mark_sold') {
      nextStatus = 'sold_exclusively';
      soldAt = soldAt || now;
    } else {
      res.status(400).json({ error: 'Unsupported beat status action.' });
      return;
    }

    db.prepare(
      `UPDATE beats SET status = ?, deleted_at = ?, archived_at = ?, exclusive_sold_at = ?, updated_at = ? WHERE id = ?`,
    ).run(nextStatus, deletedAt, archivedAt, soldAt, now, beat.id);

    if (nextStatus !== 'published') {
      db.prepare(`UPDATE exclusive_reservations SET status = 'released' WHERE beat_id = ? AND status = 'active'`).run(
        beat.id,
      );
    }

    logAdminAudit(db, `BEAT_STATUS_${action.toUpperCase()}`, 'beat', String(beat.id), { nextStatus }, req.ip || '');
    const updated = db.prepare(`SELECT * FROM beats WHERE id = ?`).get(beat.id) as Record<string, unknown>;
    res.json({ beat: formatBeatRow(updated) });
  });

  // Soft delete by default; permanent delete checks historical customer order preservation!
  router.delete('/admin/beats/:id', requireAdmin, (req, res) => {
    const db = getDb();
    const beat = db.prepare(`SELECT * FROM beats WHERE id = ?`).get(req.params.id) as
      | Record<string, unknown>
      | undefined;
    if (!beat) {
      res.status(404).json({ error: 'Beat not found.' });
      return;
    }
    const permanent = req.query.permanent === 'true';
    const now = new Date().toISOString();

    if (!permanent) {
      db.prepare(
        `UPDATE beats SET status = 'deleted', deleted_at = ?, updated_at = ? WHERE id = ?`,
      ).run(now, now, beat.id);
      db.prepare(`UPDATE exclusive_reservations SET status = 'released' WHERE beat_id = ? AND status = 'active'`).run(
        beat.id,
      );
      logAdminAudit(db, 'BEAT_SOFT_DELETED', 'beat', String(beat.id), { title: beat.title }, req.ip || '');
      res.json({ deleted: true, mode: 'soft', id: beat.id });
      return;
    }

    // Permanent delete protection: preserve beats tied to any existing orders or download entitlements!
    const orderLinks = (
      db.prepare(`SELECT COUNT(*) as c FROM orders WHERE beat_id = ?`).get(beat.id) as { c: number }
    ).c;
    if (orderLinks > 0) {
      res.status(409).json({
        error:
          'Permanent deletion blocked: this beat has existing customer orders, license agreements, or download entitlements that must be preserved. It remains safely removed from the public store in Trash/Archive.',
      });
      return;
    }

    const confirmTitle = String(req.body?.confirmTitle || req.query.confirmTitle || '').trim();
    if (confirmTitle !== String(beat.title).trim()) {
      res.status(400).json({ error: 'Permanent deletion requires typing the exact beat title.' });
      return;
    }

    db.prepare(`DELETE FROM exclusive_reservations WHERE beat_id = ?`).run(beat.id);
    db.prepare(`DELETE FROM beats WHERE id = ?`).run(beat.id);
    logAdminAudit(db, 'BEAT_PERMANENTLY_DELETED', 'beat', String(beat.id), { title: beat.title }, req.ip || '');
    res.json({ deleted: true, mode: 'permanent', id: beat.id });
  });

  // Orders & Customers
  router.get('/admin/orders', requireAdmin, (_req, res) => {
    const db = getDb();
    const orders = db
      .prepare(
        `SELECT o.*, b.title as beat_title, b.cover_url as beat_cover_url, l.name as license_name, l.slug as license_slug,
                r.receipt_number
         FROM orders o
         LEFT JOIN beats b ON b.id = o.beat_id
         LEFT JOIN licenses l ON l.id = o.license_id
         LEFT JOIN receipts r ON r.order_id = o.id
         ORDER BY o.created_at DESC`,
      )
      .all();
    res.json({ orders });
  });

  router.get('/admin/customers', requireAdmin, (_req, res) => {
    const db = getDb();
    const customers = db
      .prepare(
        `SELECT customer_email, MAX(customer_name) as customer_name,
                COUNT(*) as total_orders,
                SUM(CASE WHEN payment_status = 'paid' THEN 1 ELSE 0 END) as paid_orders,
                SUM(CASE WHEN payment_status = 'paid' THEN total_usd ELSE 0 END) as total_spent_usd,
                MAX(created_at) as last_activity
         FROM orders
         GROUP BY customer_email
         ORDER BY last_activity DESC`,
      )
      .all();
    res.json({ customers });
  });

  // Service Projects management
  router.get('/admin/service-projects', requireAdmin, (_req, res) => {
    const db = getDb();
    const projects = db
      .prepare(
        `SELECT sp.*, o.order_number, o.total_usd, o.payment_status, o.paid_at
         FROM service_projects sp
         JOIN orders o ON o.id = sp.order_id
         ORDER BY sp.created_at DESC`,
      )
      .all() as Array<Record<string, unknown>>;

    const uploads = db
      .prepare(
        `SELECT id, service_project_id, order_id, file_role, original_filename, mime_type, size_bytes, uploaded_by, created_at
         FROM customer_uploads ORDER BY created_at DESC`,
      )
      .all() as Array<Record<string, unknown>>;

    res.json({ projects, uploads, statuses: SERVICE_ORDER_STATUSES });
  });

  router.get('/admin/service-uploads/:uploadId/download', requireAdmin, (req, res) => {
    const db = getDb();
    const row = db.prepare(`SELECT * FROM customer_uploads WHERE id = ?`).get(req.params.uploadId) as
      | { stored_path: string; original_filename: string; uploaded_by: string }
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Upload not found.' });
      return;
    }
    const baseDir = row.uploaded_by === 'admin' ? PRIVATE_DELIVERABLES_DIR : PRIVATE_UPLOADS_DIR;
    const fullPath = resolveConfinedPath(baseDir, row.stored_path);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'File missing on disk.' });
      return;
    }
    res.download(fullPath, row.original_filename);
  });

  router.patch('/admin/service-projects/:id', requireAdmin, async (req, res) => {
    const db = getDb();
    const project = db
      .prepare(
        `SELECT sp.*, o.order_number FROM service_projects sp JOIN orders o ON o.id = sp.order_id WHERE sp.id = ?`,
      )
      .get(req.params.id) as
      | { id: string; order_id: string; order_number: string; email: string; status: string }
      | undefined;
    if (!project) {
      res.status(404).json({ error: 'Service project not found.' });
      return;
    }

    const nextStatus = req.body?.status as string | undefined;
    if (nextStatus && !SERVICE_ORDER_STATUSES.includes(nextStatus as never)) {
      res.status(400).json({ error: 'Invalid service order status.' });
      return;
    }

    const adminNotes = req.body?.admin_notes !== undefined ? String(req.body.admin_notes) : undefined;
    const licenseNotes =
      req.body?.completed_license_notes !== undefined ? String(req.body.completed_license_notes) : undefined;
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE service_projects
       SET status = COALESCE(?, status),
           admin_notes = COALESCE(?, admin_notes),
           completed_license_notes = COALESCE(?, completed_license_notes),
           updated_at = ?
       WHERE id = ?`,
    ).run(nextStatus || null, adminNotes ?? null, licenseNotes ?? null, now, project.id);

    logAdminAudit(db, 'SERVICE_PROJECT_UPDATED', 'service_project', project.id, { nextStatus }, req.ip || '');

    if (nextStatus && nextStatus !== project.status && req.body?.notifyCustomer !== false) {
      await sendServiceNotificationEmail({
        orderNumber: project.order_number,
        orderId: project.order_id,
        serviceProjectId: project.id,
        recipientEmail: project.email,
        eventType: nextStatus === 'Delivered' || nextStatus === 'Completed' ? 'service_completed_delivery' : 'service_status_update',
        subject: `Order #${project.order_number} status update: ${nextStatus} — prod.dil0`,
        headline: `Project Status: ${nextStatus}`,
        message: `Your prod.dil0 service project (#${project.order_number}) is now marked "${nextStatus}".${
          adminNotes ? `\n\nProducer notes:\n${adminNotes}` : ''
        }`,
      });
    }

    res.json({ updated: true });
  });

  router.post(
    '/admin/service-projects/:id/deliverable',
    requireAdmin,
    adminAssetUploadMiddleware.single('deliverableFile'),
    async (req, res) => {
      const db = getDb();
      const project = db
        .prepare(
          `SELECT sp.*, o.order_number FROM service_projects sp JOIN orders o ON o.id = sp.order_id WHERE sp.id = ?`,
        )
        .get(req.params.id) as { id: string; order_id: string; order_number: string; email: string } | undefined;
      if (!project || !req.file) {
        if (req.file) fs.unlinkSync(req.file.path);
        res.status(400).json({ error: 'Project or deliverable file missing.' });
        return;
      }

      fs.mkdirSync(PRIVATE_DELIVERABLES_DIR, { recursive: true });
      const destFilename = `${project.order_number}-${Date.now()}-${req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const destFullPath = path.join(PRIVATE_DELIVERABLES_DIR, destFilename);
      fs.renameSync(req.file.path, destFullPath);

      const now = new Date().toISOString();
      db.prepare(
        `UPDATE service_projects SET completed_deliverable_path = ?, status = 'Delivered', updated_at = ? WHERE id = ?`,
      ).run(destFilename, now, project.id);

      db.prepare(
        `INSERT INTO customer_uploads (id, service_project_id, order_id, file_role, original_filename, stored_path, mime_type, size_bytes, uploaded_by, created_at)
         VALUES (?, ?, ?, 'deliverable', ?, ?, ?, ?, 'admin', ?)`,
      ).run(
        crypto.randomUUID(),
        project.id,
        project.order_id,
        req.file.originalname,
        destFilename,
        req.file.mimetype,
        req.file.size,
        now,
      );

      await sendServiceNotificationEmail({
        orderNumber: project.order_number,
        orderId: project.order_id,
        serviceProjectId: project.id,
        recipientEmail: project.email,
        eventType: 'service_completed_delivery',
        subject: `Your completed files for #${project.order_number} are ready — prod.dil0`,
        headline: 'Completed Service Delivery',
        message: `Your completed files (${req.file.originalname}) for order #${project.order_number} have been uploaded and are ready to download from your order page.`,
      });

      logAdminAudit(db, 'SERVICE_DELIVERABLE_UPLOADED', 'service_project', project.id, { file: destFilename }, req.ip || '');
      res.json({ delivered: true, filename: req.file.originalname });
    },
  );

  // Licenses & Services configuration (versioned!)
  router.patch('/admin/licenses/:slug', requireAdmin, (req, res) => {
    const db = getDb();
    const lic = db.prepare(`SELECT * FROM licenses WHERE slug = ?`).get(req.params.slug) as
      | Record<string, unknown>
      | undefined;
    if (!lic) {
      res.status(404).json({ error: 'License tier not found.' });
      return;
    }

    const priceUsd = req.body?.price_usd !== undefined ? Number(req.body.price_usd) : Number(lic.price_usd);
    const description = req.body?.description !== undefined ? String(req.body.description) : (lic.description as string);
    const termsJson =
      req.body?.terms !== undefined ? JSON.stringify(req.body.terms) : (lic.terms_json as string);
    const contractTemplate =
      req.body?.contract_template !== undefined
        ? String(req.body.contract_template)
        : (lic.contract_template as string);
    const nextVersion = Number(lic.current_version) + 1;
    const now = new Date().toISOString();

    const tx = db.transaction(() => {
      db.prepare(
        `UPDATE licenses SET price_usd = ?, description = ?, terms_json = ?, contract_template = ?, current_version = ?, updated_at = ? WHERE id = ?`,
      ).run(priceUsd, description, termsJson, contractTemplate, nextVersion, now, lic.id);

      db.prepare(
        `INSERT INTO license_versions (id, license_id, version, price_usd, terms_json, contract_template, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(crypto.randomUUID(), lic.id, nextVersion, priceUsd, termsJson, contractTemplate, now);

      logAdminAudit(db, 'LICENSE_UPDATED', 'license', String(lic.id), { version: nextVersion, priceUsd }, req.ip || '');
    });
    tx();
    res.json({ updated: true, version: nextVersion });
  });

  router.patch('/admin/services/:slug', requireAdmin, (req, res) => {
    const db = getDb();
    const svc = db.prepare(`SELECT * FROM service_configs WHERE slug = ?`).get(req.params.slug) as
      | Record<string, unknown>
      | undefined;
    if (!svc) {
      res.status(404).json({ error: 'Service not found.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE service_configs
       SET price_usd = COALESCE(?, price_usd),
           description = COALESCE(?, description),
           turnaround_text = COALESCE(?, turnaround_text),
           revisions_text = COALESCE(?, revisions_text),
           supported_formats_text = COALESCE(?, supported_formats_text),
           delivery_conditions_text = COALESCE(?, delivery_conditions_text),
           exclusivity_text = COALESCE(?, exclusivity_text),
           publishing_terms_text = COALESCE(?, publishing_terms_text),
           updated_at = ?
       WHERE slug = ?`,
    ).run(
      req.body?.price_usd !== undefined ? Number(req.body.price_usd) : null,
      req.body?.description ?? null,
      req.body?.turnaround_text ?? null,
      req.body?.revisions_text ?? null,
      req.body?.supported_formats_text ?? null,
      req.body?.delivery_conditions_text ?? null,
      req.body?.exclusivity_text ?? null,
      req.body?.publishing_terms_text ?? null,
      now,
      req.params.slug,
    );
    logAdminAudit(db, 'SERVICE_CONFIG_UPDATED', 'service', req.params.slug, req.body || {}, req.ip || '');
    res.json({ updated: true });
  });

  // Emails, Payments, Settings & Backups
  router.get('/admin/emails', requireAdmin, (_req, res) => {
    const db = getDb();
    const logs = db.prepare(`SELECT * FROM email_delivery_logs ORDER BY created_at DESC LIMIT 100`).all();
    const cfg = getEmailConfig();
    res.json({
      logs,
      config: {
        provider: cfg.provider,
        from: cfg.from,
        adminEmail: cfg.adminEmail,
        supportEmail: cfg.supportEmail,
        hasLiveCredentials: cfg.hasLiveCredentials,
      },
    });
  });

  router.post('/admin/emails/:id/resend', requireAdmin, async (req, res) => {
    try {
      const result = await resendEmailLog(req.params.id);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Resend failed.' });
    }
  });

  router.get('/admin/payments', requireAdmin, (_req, res) => {
    const db = getDb();
    const transactions = db
      .prepare(
        `SELECT pt.*, o.order_number, o.customer_email
         FROM payment_transactions pt
         JOIN orders o ON o.id = pt.order_id
         ORDER BY pt.created_at DESC LIMIT 100`,
      )
      .all();
    const webhooks = db
      .prepare(`SELECT * FROM webhook_events ORDER BY created_at DESC LIMIT 100`)
      .all();
    const auditLogs = db
      .prepare(`SELECT * FROM admin_audit_logs ORDER BY created_at DESC LIMIT 100`)
      .all();

    res.json({
      transactions,
      webhooks,
      auditLogs,
      diagnostics: {
        paypalClientId: PAYPAL_PUBLIC_CLIENT_ID,
        paypalMode: process.env.PAYPAL_MODE || 'live',
        ordersApiEnabled: isOrdersApiEnabled(),
        webhookIdConfigured: Boolean(process.env.PAYPAL_WEBHOOK_ID?.trim()),
        demoModeAllowed: isDemoModeAllowed(),
      },
    });
  });

  router.get('/admin/settings', requireAdmin, (_req, res) => {
    res.json({ settings: getAllSettingsMap() });
  });

  router.patch('/admin/settings', requireAdmin, (req, res) => {
    const db = getDb();
    const allowedKeys = [
      'theme_preset',
      'bg_color',
      'surface_color',
      'surface_alt_color',
      'accent_color',
      'secondary_accent_color',
      'text_color',
      'muted_text_color',
      'border_color',
      'font_style',
      'border_radius_style',
      'motion_style',
      'announcement_enabled',
      'announcement_text',
      'announcement_link_label',
      'brand_name',
      'tagline',
      'nav_catalog_label',
      'nav_licenses_label',
      'nav_services_label',
      'nav_orders_label',
      'nav_cta_label',
      'hero_kicker',
      'hero_headline',
      'hero_subheadline',
      'hero_primary_cta',
      'hero_secondary_cta',
      'hero_image_url',
      'hero_stat_1_title',
      'hero_stat_1_sub',
      'hero_stat_2_title',
      'hero_stat_2_sub',
      'hero_stat_3_title',
      'hero_stat_3_sub',
      'show_catalog_section',
      'catalog_kicker',
      'catalog_headline',
      'catalog_search_placeholder',
      'catalog_empty_text',
      'basic_button_prefix',
      'exclusive_button_prefix',
      'show_licenses_section',
      'licenses_kicker',
      'licenses_headline',
      'basic_badge_text',
      'exclusive_badge_text',
      'show_services_section',
      'services_kicker',
      'services_headline',
      'services_link_label',
      'services_cta_label',
      'services_page_kicker',
      'services_page_headline',
      'services_page_intro',
      'footer_copyright_text',
      'footer_orders_label',
      'footer_services_label',
      'support_email',
      'instagram_url',
      'youtube_url',
      'telegram_url',
      'beatstars_url',
      'spotify_url',
      'soundcloud_url',
      'discord_url',
      'admin_notification_email',
      'email_from',
      'email_provider',
    ];
    const now = new Date().toISOString();
    const upsert = db.prepare(
      `INSERT OR REPLACE INTO site_settings (key, value_json, updated_at) VALUES (?, ?, ?)`,
    );
    const tx = db.transaction(() => {
      for (const k of allowedKeys) {
        if (req.body?.[k] !== undefined) {
          const val = SOCIAL_SETTING_KEYS.has(k)
            ? sanitizeSocialUrl(String(req.body[k]))
            : String(req.body[k]);
          upsert.run(k, JSON.stringify(val), now);
        }
      }
      logAdminAudit(db, 'SITE_SETTINGS_UPDATED', 'settings', 'global', {}, req.ip || '');
    });
    tx();
    res.json({ updated: true, settings: getAllSettingsMap() });
  });

  // Live Site Visitors Analytics (Shopify-style Earth globe data)
  router.get('/admin/visitors', requireAdmin, (req, res) => {
    const db = getDb();
    const rawRange = String(req.query.range || 'all');
    const range: '24h' | '7d' | '30d' | 'all' =
      rawRange === '24h' || rawRange === '7d' || rawRange === '30d' ? rawRange : 'all';

    let cutoffIso = '';
    if (range === '24h') cutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    if (range === '7d') cutoffIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    if (range === '30d') cutoffIso = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

    const rows = (cutoffIso
      ? db
          .prepare(
            `SELECT session_id, country_code, country_name, city, region, latitude, longitude, page_path, device_type, visit_count, first_seen_at, last_seen_at
             FROM site_visitors
             WHERE last_seen_at >= ?
             ORDER BY last_seen_at DESC
             LIMIT 500`,
          )
          .all(cutoffIso)
      : db
          .prepare(
            `SELECT session_id, country_code, country_name, city, region, latitude, longitude, page_path, device_type, visit_count, first_seen_at, last_seen_at
             FROM site_visitors
             ORDER BY last_seen_at DESC
             LIMIT 500`,
          )
          .all()) as Array<{
      session_id: string;
      country_code: string;
      country_name: string;
      city: string;
      region: string;
      latitude: number | null;
      longitude: number | null;
      page_path: string;
      device_type: 'mobile' | 'tablet' | 'desktop';
      visit_count: number;
      first_seen_at: string;
      last_seen_at: string;
    }>;

    const activeCutoffMs = Date.now() - 5 * 60 * 1000;
    const countryMap = new Map<
      string,
      { country_code: string; country_name: string; visitors: number; active_now: number; page_views: number }
    >();

    let activeNow = 0;
    let totalPageViews = 0;

    const visitors = rows.map((r) => {
      const isActive = new Date(r.last_seen_at).getTime() >= activeCutoffMs;
      if (isActive) activeNow += 1;
      const views = Number(r.visit_count || 1);
      totalPageViews += views;

      const cKey = r.country_code || 'XX';
      const existing = countryMap.get(cKey) || {
        country_code: cKey,
        country_name: r.country_name || 'Unknown',
        visitors: 0,
        active_now: 0,
        page_views: 0,
      };
      existing.visitors += 1;
      if (isActive) existing.active_now += 1;
      existing.page_views += views;
      countryMap.set(cKey, existing);

      const idHash = crypto.createHash('sha256').update(r.session_id).digest('hex').slice(0, 8);
      return {
        id: idHash,
        country_code: cKey,
        country_name: r.country_name || 'Unknown',
        city: r.city || '',
        region: r.region || '',
        latitude: typeof r.latitude === 'number' && Number.isFinite(r.latitude) ? r.latitude : null,
        longitude: typeof r.longitude === 'number' && Number.isFinite(r.longitude) ? r.longitude : null,
        page_path: r.page_path || '/',
        device_type: r.device_type || 'desktop',
        visit_count: views,
        first_seen_at: r.first_seen_at,
        last_seen_at: r.last_seen_at,
        is_active: isActive,
      };
    });

    const countries = Array.from(countryMap.values()).sort(
      (a, b) => b.active_now - a.active_now || b.visitors - a.visitors,
    );
    const mapPoints = visitors.filter((v) => v.latitude !== null && v.longitude !== null);

    res.json({
      range,
      summary: {
        activeNow,
        totalVisitors: visitors.length,
        totalPageViews,
        countriesCount: countries.filter((c) => c.country_code !== 'XX').length,
      },
      countries,
      visitors: visitors.slice(0, 150),
      mapPoints,
    });
  });

  router.delete('/admin/visitors', requireAdmin, (req, res) => {
    const db = getDb();
    db.prepare(`DELETE FROM site_visitors`).run();
    logAdminAudit(db, 'VISITORS_LOG_CLEARED', 'analytics', 'site_visitors', {}, req.ip || '');
    res.json({ cleared: true });
  });

  router.post(
    '/admin/site-image',
    requireAdmin,
    adminAssetUploadMiddleware.single('siteImage'),
    (req, res) => {
      if (!req.file) {
        res.status(400).json({ error: 'No image file provided.' });
        return;
      }
      const targetKey = String(req.body?.targetKey || '');
      const allowedTargets = new Set(['hero_image_url']);
      const publicUrl = `/uploads/${path.basename(req.file.path)}`;

      if (allowedTargets.has(targetKey)) {
        const db = getDb();
        db.prepare(`INSERT OR REPLACE INTO site_settings (key, value_json, updated_at) VALUES (?, ?, ?)`).run(
          targetKey,
          JSON.stringify(publicUrl),
          new Date().toISOString(),
        );
        logAdminAudit(db, 'SITE_IMAGE_UPLOADED', 'settings', targetKey, { url: publicUrl }, req.ip || '');
      }

      res.status(201).json({ url: publicUrl, targetKey });
    },
  );

  router.post('/admin/backup', requireAdmin, (req, res) => {
    const db = getDb();
    const pathOut = createDatabaseBackup('manual');
    logAdminAudit(db, 'MANUAL_DB_BACKUP', 'database', 'sqlite', { pathOut }, req.ip || '');
    res.json({ backupCreated: Boolean(pathOut), path: pathOut ? path.basename(pathOut) : null });
  });

  return router;
}
