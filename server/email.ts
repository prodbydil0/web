import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getDb } from './db';
import { signOrderAccessToken } from './auth';
import { buildLicensePdfBuffer } from './pdf';
import type { LicenseTerms, Order } from '../src/types';

export interface EmailAttachment {
  filename: string;
  contentBase64: string;
  contentType: string;
}

const DEFAULT_BEAT_RECEIPT_TEMPLATE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Your prod.dil0 receipt</title>
</head>
<body style="margin:0;padding:0;background:#ececec;font-family:Helvetica,Arial,sans-serif;color:#111111;">
<div style="display:none;max-height:0;overflow:hidden;">Your beat is ready. Download it and keep this receipt as proof of purchase.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;">

<tr><td style="background:#000000;color:#ffffff;padding:20px 32px;font-size:22px;font-weight:900;letter-spacing:-0.5px;">prod.dil0</td></tr>

<tr><td style="padding:44px 32px 28px;">
  <h1 style="margin:0 0 16px;font-size:44px;line-height:1;font-weight:900;letter-spacing:-1.5px;">Your beat<br>is ready.</h1>
  <p style="margin:0 0 28px;font-size:16px;line-height:1.5;">Thanks, {{customer_name}}. Your payment went through.</p>
  <a href="{{download_url}}" style="display:inline-block;background:#000000;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;padding:16px 36px;border-radius:40px;">Download your files</a>
</td></tr>

<tr><td style="padding:0 32px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:2px solid #000000;border-bottom:1px solid #dddddd;">
  <tr>
    <td width="88" style="padding:20px 0;"><img src="{{cover_url}}" width="72" height="72" alt="Cover art" style="display:block;background:#000000;"></td>
    <td style="padding:20px 0;font-size:14px;line-height:1.6;">
      <strong style="font-size:17px;">{{beat_title}}</strong><br>
      <span style="color:#707070;">{{license_type}} license<br>{{bpm}} BPM, {{key}}<br>{{file_formats}}</span>
    </td>
    <td align="right" valign="top" style="padding:20px 0;font-size:16px;font-weight:700;">\${{price}}</td>
  </tr>
  </table>
</td></tr>

<tr><td style="padding:16px 32px 32px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;line-height:2;">
    <tr><td style="color:#707070;">Subtotal</td><td align="right">\${{subtotal}}</td></tr>
    <tr><td style="color:#707070;">Discount</td><td align="right">-\${{discount}}</td></tr>
    <tr><td style="font-size:20px;font-weight:900;">Total paid</td><td align="right" style="font-size:20px;font-weight:900;">\${{total}} USD</td></tr>
  </table>
</td></tr>

<tr><td style="background:#f5f5f5;padding:28px 32px;font-size:14px;line-height:1.8;">
  <strong style="font-size:16px;">Order details</strong><br>
  Order number: {{order_id}}<br>
  Date: {{order_date}}<br>
  Payment method: {{payment_method}}<br>
  Transaction ID: {{transaction_id}}<br>
  Billed to: {{customer_email}}
</td></tr>

<tr><td style="padding:28px 32px;font-size:14px;line-height:1.6;">
  <strong style="font-size:16px;">Your license</strong><br>
  Read what you can do with this beat before you release your song.<br>
  <a href="{{license_url}}" style="color:#000000;font-weight:700;">Download license agreement (PDF)</a><br><br>
  Credit the producer as: <strong>prod. dil0</strong>
</td></tr>

<tr><td style="background:#000000;color:#aaaaaa;padding:28px 32px;font-size:12px;line-height:1.8;">
  Questions about your order? Reply to this email or write to <a href="mailto:{{support_email}}" style="color:#ffffff;">{{support_email}}</a>.<br>
  <a href="{{instagram_url}}" style="color:#ffffff;">Instagram</a>&nbsp;&nbsp;&nbsp;<a href="{{youtube_url}}" style="color:#ffffff;">YouTube</a>&nbsp;&nbsp;&nbsp;<a href="{{beatstars_url}}" style="color:#ffffff;">BeatStars</a>
</td></tr>

</table>
</td></tr>
</table>
</body>
</html>`;

const DISCOUNT_ROW_REGEX = /\s*<tr>\s*<td[^>]*>\s*Discount\s*<\/td>\s*<td[^>]*>[\s\S]*?\{\{discount\}\}[\s\S]*?<\/td>\s*<\/tr>/i;
const SOCIAL_ROW_REGEX = /<a href="\{\{instagram_url\}\}"[^>]*>Instagram<\/a>[\s\S]*?<a href="\{\{beatstars_url\}\}"[^>]*>BeatStars<\/a>/i;

let cachedReceiptTemplate: string | null = null;
function loadBeatReceiptTemplate(): string {
  if (cachedReceiptTemplate) return cachedReceiptTemplate;
  const candidatePath = path.resolve(
    process.cwd(),
    'public',
    'assets',
    'aistudio',
    'prod-dil0-receipt_917bc9eb.html',
  );
  try {
    if (fs.existsSync(candidatePath)) {
      cachedReceiptTemplate = fs.readFileSync(candidatePath, 'utf8');
      return cachedReceiptTemplate;
    }
  } catch {
    // Fall back to exact embedded copy if asset file is unavailable at runtime
  }
  cachedReceiptTemplate = DEFAULT_BEAT_RECEIPT_TEMPLATE;
  return cachedReceiptTemplate;
}

export function escapeHtml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHttpUrl(raw: string, baseUrl?: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return '';
  try {
    const parsed = baseUrl ? new URL(trimmed, baseUrl) : new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

function getSetting(key: string, fallback = ''): string {
  const db = getDb();
  const row = db.prepare(`SELECT value_json FROM site_settings WHERE key = ?`).get(key) as
    | { value_json: string }
    | undefined;
  if (!row) return fallback;
  try {
    const val = JSON.parse(row.value_json);
    return typeof val === 'string' && val.trim() ? val.trim() : fallback;
  } catch {
    return fallback;
  }
}

export function getEmailConfig() {
  const provider = (
    process.env.EMAIL_PROVIDER?.trim() ||
    getSetting('email_provider', 'resend')
  ).toLowerCase();
  const resendKey = process.env.RESEND_API_KEY?.trim() || '';
  const brevoKey = process.env.BREVO_API_KEY?.trim() || '';
  const from =
    process.env.EMAIL_FROM?.trim() ||
    getSetting('email_from', 'prod.dil0 <orders@proddil0.com>');
  const adminEmail =
    process.env.ADMIN_NOTIFICATION_EMAIL?.trim() ||
    getSetting('admin_notification_email', '');
  const supportEmail =
    process.env.SUPPORT_EMAIL?.trim() ||
    getSetting('support_email', 'support@proddil0.com');
  const appUrl = (process.env.APP_URL?.trim() || 'http://localhost:3000').replace(/\/$/, '');

  const hasLiveCredentials =
    (provider === 'resend' && Boolean(resendKey)) ||
    (provider === 'brevo' && Boolean(brevoKey));

  return {
    provider,
    resendKey,
    brevoKey,
    from,
    adminEmail,
    supportEmail,
    appUrl,
    hasLiveCredentials,
  };
}

async function dispatchToProvider(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
  attachments?: EmailAttachment[];
}): Promise<{ ok: boolean; status: 'sent' | 'simulated' | 'failed'; error?: string }> {
  const cfg = getEmailConfig();
  if (!cfg.hasLiveCredentials) {
    return { ok: true, status: 'simulated' };
  }

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      if (cfg.provider === 'resend') {
        const payload: Record<string, unknown> = {
          from: cfg.from,
          to: [params.to],
          subject: params.subject,
          html: params.html,
          text: params.text,
          reply_to: cfg.supportEmail,
        };
        if (params.attachments && params.attachments.length > 0) {
          payload.attachments = params.attachments.map((att) => ({
            filename: att.filename,
            content: att.contentBase64,
            content_type: att.contentType,
          }));
        }
        const resp = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cfg.resendKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        });
        if (resp.ok) return { ok: true, status: 'sent' };
        const body = await resp.text();
        if (attempt === 2) return { ok: false, status: 'failed', error: `Resend HTTP ${resp.status}: ${body}` };
      } else if (cfg.provider === 'brevo') {
        const payload: Record<string, unknown> = {
          sender: { name: 'prod.dil0', email: cfg.from.match(/<(.+)>/)?.[1] || cfg.from },
          to: [{ email: params.to }],
          replyTo: { email: cfg.supportEmail },
          subject: params.subject,
          htmlContent: params.html,
          textContent: params.text,
        };
        if (params.attachments && params.attachments.length > 0) {
          payload.attachment = params.attachments.map((att) => ({
            name: att.filename,
            content: att.contentBase64,
          }));
        }
        const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: {
            'api-key': cfg.brevoKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        });
        if (resp.ok) return { ok: true, status: 'sent' };
        const body = await resp.text();
        if (attempt === 2) return { ok: false, status: 'failed', error: `Brevo HTTP ${resp.status}: ${body}` };
      }
    } catch (err) {
      if (attempt === 2) {
        return {
          ok: false,
          status: 'failed',
          error: err instanceof Error ? err.message : 'Unknown email dispatch error',
        };
      }
    }
  }
  return { ok: false, status: 'failed', error: 'Dispatch exhausted retries.' };
}

function wrapEditorialEmailHtml(title: string, bodyHtml: string, supportEmail: string): string {
  return `<!doctype html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#050505;color:#F5F5F5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#050505;padding:32px 16px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#0D0D0D;border:1px solid #222222;">
        <tr><td style="padding:28px 32px;border-bottom:1px solid #222222;">
          <div style="font-size:20px;font-weight:700;letter-spacing:-0.02em;color:#F5F5F5;">prod.dil0</div>
          <div style="font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#BFC2C7;margin-top:4px;">${escapeHtml(title)}</div>
        </td></tr>
        <tr><td style="padding:32px;font-size:15px;line-height:1.6;color:#E5E5E5;">
          ${bodyHtml}
        </td></tr>
        <tr><td style="padding:22px 32px;border-top:1px solid #222222;font-size:12px;color:#8E9299;">
          Thank you for supporting independent music.<br/>
          <strong style="color:#F5F5F5;">prod.dil0</strong> &middot; ${escapeHtml(supportEmail)}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function formatOrderDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
    timeZoneName: 'short',
  });
}

function formatFileFormats(includedFilesJson: string | undefined, licenseSlug: string | undefined): string {
  if (includedFilesJson) {
    try {
      const parsed = JSON.parse(includedFilesJson);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((item) => String(item).trim()).filter(Boolean).join(' · ');
      }
    } catch {
      // Fall through to default
    }
  }
  return licenseSlug === 'exclusive_lease'
    ? 'Untagged MP3 · WAV · Trackout Stems (ZIP)'
    : 'Untagged MP3 · WAV · Trackout Stems (ZIP)';
}

function normalizeLicenseTypeLabel(licenseName: string | undefined, licenseSlug: string | undefined): string {
  const raw = String(licenseName || '').trim();
  if (!raw) return licenseSlug === 'exclusive_lease' ? 'Exclusive' : 'Basic';
  const stripped = raw.replace(/\s+license$/i, '').trim();
  return stripped || raw;
}

type FullOrderRow = Order & {
  beat_title?: string;
  beat_bpm?: number;
  beat_key?: string;
  beat_cover_url?: string;
  license_name?: string;
  license_slug?: string;
  license_included_files_json?: string;
  accepted_terms_snapshot_json?: string;
};

function fetchFullOrder(orderId: string): FullOrderRow | undefined {
  const db = getDb();
  return db
    .prepare(
      `SELECT o.*,
              b.title as beat_title,
              b.bpm as beat_bpm,
              b.musical_key as beat_key,
              b.cover_url as beat_cover_url,
              l.name as license_name,
              l.slug as license_slug,
              l.included_files_json as license_included_files_json
       FROM orders o
       LEFT JOIN beats b ON b.id = o.beat_id
       LEFT JOIN licenses l ON l.id = o.license_id
       WHERE o.id = ?`,
    )
    .get(orderId) as FullOrderRow | undefined;
}

export function getOrCreateBeatDownloadEntitlement(order: FullOrderRow): {
  token: string;
  expires_at: string;
} | null {
  if (order.item_type !== 'beat_license' || order.payment_status !== 'paid' || !order.beat_id) {
    return null;
  }
  const db = getDb();
  const existing = db
    .prepare(
      `SELECT token, expires_at FROM download_entitlements
       WHERE order_id = ? AND revoked = 0
       ORDER BY created_at DESC LIMIT 1`,
    )
    .get(order.id) as { token: string; expires_at: string } | undefined;

  if (existing && new Date(existing.expires_at).getTime() > Date.now()) {
    return existing;
  }

  const token = crypto.randomBytes(24).toString('hex');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare(
    `INSERT INTO download_entitlements (id, order_id, beat_id, customer_email, token, mp3_allowed, wav_allowed, zip_allowed, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, 1, 1, 1, ?, ?)`,
  ).run(crypto.randomUUID(), order.id, order.beat_id, order.customer_email, token, expiresAt, now.toISOString());

  return { token, expires_at: expiresAt };
}

export async function generateOrderLicensePdfAttachment(order: FullOrderRow): Promise<EmailAttachment | null> {
  if (order.item_type !== 'beat_license' || order.payment_status !== 'paid') return null;

  let snapshot: {
    licenseName: string;
    licenseVersion: number;
    terms: LicenseTerms;
    contractTemplate: string;
  } = {
    licenseName: String(order.license_name || 'Beat License'),
    licenseVersion: 1,
    terms: {} as LicenseTerms,
    contractTemplate: 'prod.dil0 License Agreement for {{BEAT_TITLE}} — Order {{ORDER_NUMBER}}',
  };
  try {
    if (order.accepted_terms_snapshot_json) {
      const parsed = JSON.parse(order.accepted_terms_snapshot_json);
      snapshot = { ...snapshot, ...parsed };
    }
  } catch {
    // Use fallback snapshot
  }

  const pdfBuffer = await buildLicensePdfBuffer({
    orderNumber: String(order.order_number),
    effectiveDate: String(order.paid_at || order.created_at),
    licenseName: snapshot.licenseName,
    licenseVersion: snapshot.licenseVersion || 1,
    priceUsd: Number(order.total_usd),
    customerName: String(order.customer_name),
    customerEmail: String(order.customer_email),
    beatTitle: String(order.beat_title || 'Instrumental'),
    bpm: Number(order.beat_bpm || 140),
    musicalKey: String(order.beat_key || 'C Minor'),
    terms: snapshot.terms,
    contractTemplate: snapshot.contractTemplate,
  });

  return {
    filename: `prod-dil0-license-${order.order_number}.pdf`,
    contentBase64: pdfBuffer.toString('base64'),
    contentType: 'application/pdf',
  };
}

function renderSocialLinksHtml(instagramUrl: string, youtubeUrl: string, beatstarsUrl: string): string {
  const links: string[] = [];
  if (instagramUrl) {
    links.push(`<a href="${escapeHtml(instagramUrl)}" style="color:#ffffff;">Instagram</a>`);
  }
  if (youtubeUrl) {
    links.push(`<a href="${escapeHtml(youtubeUrl)}" style="color:#ffffff;">YouTube</a>`);
  }
  if (beatstarsUrl) {
    links.push(`<a href="${escapeHtml(beatstarsUrl)}" style="color:#ffffff;">BeatStars</a>`);
  }
  return links.join('&nbsp;&nbsp;&nbsp;');
}

function buildBeatReceiptContent(order: FullOrderRow, cfg: ReturnType<typeof getEmailConfig>) {
  const accessToken = signOrderAccessToken(order.order_number, order.customer_email);
  const entitlement = getOrCreateBeatDownloadEntitlement(order);
  const downloadUrl = entitlement
    ? `${cfg.appUrl}/api/downloads/${encodeURIComponent(entitlement.token)}/zip`
    : `${cfg.appUrl}/orders/${encodeURIComponent(order.order_number)}?token=${encodeURIComponent(accessToken)}`;
  const licenseUrl = `${cfg.appUrl}/api/orders/${encodeURIComponent(order.order_number)}/license.pdf?token=${encodeURIComponent(accessToken)}`;
  const orderPageUrl = `${cfg.appUrl}/orders/${encodeURIComponent(order.order_number)}?token=${encodeURIComponent(accessToken)}`;
  const coverUrl = safeHttpUrl(order.beat_cover_url || '', cfg.appUrl);

  const subtotalUsd = Number(order.subtotal_usd || 0);
  const discountUsd = Number(order.discount_usd || 0);
  const totalUsd = Number(order.total_usd || 0);
  const hasDiscount = discountUsd > 0;

  const beatTitle = order.beat_title || 'Instrumental';
  const licenseTypeLabel = normalizeLicenseTypeLabel(order.license_name, order.license_slug);
  const bpm = String(order.beat_bpm ?? '');
  const musicalKey = String(order.beat_key || '');
  const fileFormats = formatFileFormats(order.license_included_files_json, order.license_slug);
  const orderDate = formatOrderDate(order.paid_at || order.created_at);
  const paymentMethod = order.payment_method === 'paypal' ? 'PayPal' : 'Demo Simulation';
  const txRef = order.paypal_capture_id || order.paypal_order_id || 'VERIFIED';

  const instagramUrl = safeHttpUrl(getSetting('instagram_url', ''));
  const youtubeUrl = safeHttpUrl(getSetting('youtube_url', ''));
  const beatstarsUrl = safeHttpUrl(getSetting('beatstars_url', ''));

  let html = loadBeatReceiptTemplate();

  if (!hasDiscount) {
    html = html.replace(DISCOUNT_ROW_REGEX, '');
  }

  const socialHtml = renderSocialLinksHtml(instagramUrl, youtubeUrl, beatstarsUrl);
  if (socialHtml) {
    html = html.replace(SOCIAL_ROW_REGEX, socialHtml);
  } else {
    html = html.replace(new RegExp(`<br>\\s*${SOCIAL_ROW_REGEX.source}`, 'i'), '');
    html = html.replace(SOCIAL_ROW_REGEX, '');
  }

  const replacements: Record<string, string> = {
    customer_name: escapeHtml(order.customer_name),
    download_url: escapeHtml(safeHttpUrl(downloadUrl)),
    cover_url: escapeHtml(coverUrl),
    beat_title: escapeHtml(beatTitle),
    license_type: escapeHtml(licenseTypeLabel),
    bpm: escapeHtml(bpm),
    key: escapeHtml(musicalKey),
    file_formats: escapeHtml(fileFormats),
    price: subtotalUsd.toFixed(2),
    subtotal: subtotalUsd.toFixed(2),
    discount: discountUsd.toFixed(2),
    total: totalUsd.toFixed(2),
    order_id: escapeHtml(order.order_number),
    order_date: escapeHtml(orderDate),
    payment_method: escapeHtml(paymentMethod),
    transaction_id: escapeHtml(txRef),
    customer_email: escapeHtml(order.customer_email),
    license_url: escapeHtml(safeHttpUrl(licenseUrl)),
    support_email: escapeHtml(cfg.supportEmail),
    instagram_url: escapeHtml(instagramUrl),
    youtube_url: escapeHtml(youtubeUrl),
    beatstars_url: escapeHtml(beatstarsUrl),
  };

  for (const [key, value] of Object.entries(replacements)) {
    html = html.split(`{{${key}}}`).join(value);
  }
  // Remove any unforeseen leftover placeholders so raw tokens never leak
  html = html.replace(/\{\{[a-zA-Z0-9_]+\}\}/g, '');

  const socialTextLines: string[] = [];
  if (instagramUrl) socialTextLines.push(`Instagram: ${instagramUrl}`);
  if (youtubeUrl) socialTextLines.push(`YouTube: ${youtubeUrl}`);
  if (beatstarsUrl) socialTextLines.push(`BeatStars: ${beatstarsUrl}`);

  const textLines = [
    `prod.dil0 — Your beat is ready.`,
    ``,
    `Thanks, ${order.customer_name}. Your payment went through.`,
    ``,
    `Download your files (unique expiring link):`,
    downloadUrl,
    ``,
    `View receipt & individual MP3/WAV/ZIP formats:`,
    orderPageUrl,
    ``,
    `ITEM`,
    `${beatTitle} — ${licenseTypeLabel} license`,
    `${bpm} BPM, ${musicalKey}`,
    `${fileFormats}`,
    `Price: $${subtotalUsd.toFixed(2)}`,
    ``,
    `Subtotal: $${subtotalUsd.toFixed(2)}`,
    ...(hasDiscount ? [`Discount: -$${discountUsd.toFixed(2)}`] : []),
    `Total paid: $${totalUsd.toFixed(2)} USD`,
    ``,
    `ORDER DETAILS`,
    `Order number: ${order.order_number}`,
    `Date: ${orderDate}`,
    `Payment method: ${paymentMethod}`,
    `Transaction ID: ${txRef}`,
    `Billed to: ${order.customer_email}`,
    ``,
    `YOUR LICENSE`,
    `Read what you can do with this beat before you release your song.`,
    `Download license agreement (PDF): ${licenseUrl}`,
    `(Also attached to this email as prod-dil0-license-${order.order_number}.pdf)`,
    `Credit the producer as: prod. dil0`,
    ``,
    `Questions about your order? Reply to this email or write to ${cfg.supportEmail}.`,
    ...socialTextLines,
  ];

  return {
    subject: `Your prod.dil0 receipt — #${order.order_number}`,
    html,
    text: textLines.join('\n'),
    downloadUrl,
    licenseUrl,
    orderPageUrl,
  };
}

function buildServiceReceiptContent(order: FullOrderRow, cfg: ReturnType<typeof getEmailConfig>) {
  const accessToken = signOrderAccessToken(order.order_number, order.customer_email);
  const orderPageUrl = `${cfg.appUrl}/orders/${encodeURIComponent(order.order_number)}?token=${encodeURIComponent(accessToken)}`;
  const serviceName =
    order.service_slug === 'mix_master' ? 'Mix & Master Service' : 'Custom Beat Lease';
  const serviceDesc =
    order.service_slug === 'mix_master'
      ? 'Mixing & Mastering Engineering'
      : 'Bespoke Instrumental Production';

  const subtotalUsd = Number(order.subtotal_usd || 0);
  const discountUsd = Number(order.discount_usd || 0);
  const totalUsd = Number(order.total_usd || 0);
  const hasDiscount = discountUsd > 0;
  const orderDate = formatOrderDate(order.paid_at || order.created_at);
  const paymentMethod = order.payment_method === 'paypal' ? 'PayPal' : 'Demo Simulation';
  const txRef = order.paypal_capture_id || order.paypal_order_id || 'VERIFIED';

  const instagramUrl = safeHttpUrl(getSetting('instagram_url', ''));
  const youtubeUrl = safeHttpUrl(getSetting('youtube_url', ''));
  const beatstarsUrl = safeHttpUrl(getSetting('beatstars_url', ''));
  const socialHtml = renderSocialLinksHtml(instagramUrl, youtubeUrl, beatstarsUrl);

  const discountRowHtml = hasDiscount
    ? `<tr><td style="color:#707070;">Discount</td><td align="right">-$${discountUsd.toFixed(2)}</td></tr>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Your prod.dil0 receipt</title>
</head>
<body style="margin:0;padding:0;background:#ececec;font-family:Helvetica,Arial,sans-serif;color:#111111;">
<div style="display:none;max-height:0;overflow:hidden;">Your order is confirmed. Track your project and upload files anytime.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;">

<tr><td style="background:#000000;color:#ffffff;padding:20px 32px;font-size:22px;font-weight:900;letter-spacing:-0.5px;">prod.dil0</td></tr>

<tr><td style="padding:44px 32px 28px;">
  <h1 style="margin:0 0 16px;font-size:44px;line-height:1;font-weight:900;letter-spacing:-1.5px;">Your order<br>is confirmed.</h1>
  <p style="margin:0 0 28px;font-size:16px;line-height:1.5;">Thanks, ${escapeHtml(order.customer_name)}. Your payment went through.</p>
  <a href="${escapeHtml(safeHttpUrl(orderPageUrl))}" style="display:inline-block;background:#000000;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;padding:16px 36px;border-radius:40px;">Track order &amp; files</a>
</td></tr>

<tr><td style="padding:0 32px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:2px solid #000000;border-bottom:1px solid #dddddd;">
  <tr>
    <td style="padding:20px 0;font-size:14px;line-height:1.6;">
      <strong style="font-size:17px;">${escapeHtml(serviceName)}</strong><br>
      <span style="color:#707070;">${escapeHtml(serviceDesc)}</span>
    </td>
    <td align="right" valign="top" style="padding:20px 0;font-size:16px;font-weight:700;">$${subtotalUsd.toFixed(2)}</td>
  </tr>
  </table>
</td></tr>

<tr><td style="padding:16px 32px 32px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;line-height:2;">
    <tr><td style="color:#707070;">Subtotal</td><td align="right">$${subtotalUsd.toFixed(2)}</td></tr>
    ${discountRowHtml}
    <tr><td style="font-size:20px;font-weight:900;">Total paid</td><td align="right" style="font-size:20px;font-weight:900;">$${totalUsd.toFixed(2)} USD</td></tr>
  </table>
</td></tr>

<tr><td style="background:#f5f5f5;padding:28px 32px;font-size:14px;line-height:1.8;">
  <strong style="font-size:16px;">Order details</strong><br>
  Order number: ${escapeHtml(order.order_number)}<br>
  Date: ${escapeHtml(orderDate)}<br>
  Payment method: ${escapeHtml(paymentMethod)}<br>
  Transaction ID: ${escapeHtml(txRef)}<br>
  Billed to: ${escapeHtml(order.customer_email)}
</td></tr>

<tr><td style="background:#000000;color:#aaaaaa;padding:28px 32px;font-size:12px;line-height:1.8;">
  Questions about your order? Reply to this email or write to <a href="mailto:${escapeHtml(cfg.supportEmail)}" style="color:#ffffff;">${escapeHtml(cfg.supportEmail)}</a>.${socialHtml ? `<br>${socialHtml}` : ''}
</td></tr>

</table>
</td></tr>
</table>
</body>
</html>`;

  const textLines = [
    `prod.dil0 — Your order is confirmed.`,
    ``,
    `Thanks, ${order.customer_name}. Your payment went through.`,
    ``,
    `Track your project and upload or manage audio files here:`,
    orderPageUrl,
    ``,
    `ITEM`,
    `${serviceName} — ${serviceDesc}`,
    `Price: $${subtotalUsd.toFixed(2)}`,
    ``,
    `Subtotal: $${subtotalUsd.toFixed(2)}`,
    ...(hasDiscount ? [`Discount: -$${discountUsd.toFixed(2)}`] : []),
    `Total paid: $${totalUsd.toFixed(2)} USD`,
    ``,
    `ORDER DETAILS`,
    `Order number: ${order.order_number}`,
    `Date: ${orderDate}`,
    `Payment method: ${paymentMethod}`,
    `Transaction ID: ${txRef}`,
    `Billed to: ${order.customer_email}`,
    ``,
    `Questions about your order? Reply to this email or write to ${cfg.supportEmail}.`,
  ];

  return {
    subject: `Your prod.dil0 receipt — #${order.order_number}`,
    html,
    text: textLines.join('\n'),
    downloadUrl: orderPageUrl,
    licenseUrl: '',
    orderPageUrl,
  };
}

export function buildOrderReceiptPreview(orderId: string): {
  subject: string;
  html: string;
  text: string;
  downloadUrl: string;
  licenseUrl: string;
} | null {
  const order = fetchFullOrder(orderId);
  if (!order || order.payment_status !== 'paid') return null;
  const cfg = getEmailConfig();
  return order.item_type === 'beat_license'
    ? buildBeatReceiptContent(order, cfg)
    : buildServiceReceiptContent(order, cfg);
}

export async function recordAndSendEmail(params: {
  orderId?: string | null;
  serviceProjectId?: string | null;
  eventType: string;
  recipientEmail: string;
  subject: string;
  html: string;
  text: string;
  dedupeKey: string;
  attachments?: EmailAttachment[];
}): Promise<void> {
  if (!params.recipientEmail) return;
  const db = getDb();
  const cfg = getEmailConfig();
  const logId = crypto.randomUUID();
  const now = new Date().toISOString();

  // Atomic dedupe claim using UNIQUE constraint on dedupe_key so concurrent webhook/capture calls never double-send
  const claim = db
    .prepare(
      `INSERT OR IGNORE INTO email_delivery_logs (id, order_id, service_project_id, event_type, recipient_email, subject, provider, status, attempt_count, error_message, html_preview, text_preview, dedupe_key, created_at, sent_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'sending', 1, NULL, ?, ?, ?, ?, NULL)`,
    )
    .run(
      logId,
      params.orderId || null,
      params.serviceProjectId || null,
      params.eventType,
      params.recipientEmail,
      params.subject,
      cfg.hasLiveCredentials ? cfg.provider : 'demo_log',
      params.html,
      params.text,
      params.dedupeKey,
      now,
    );

  if (claim.changes === 0) {
    return;
  }

  const result = await dispatchToProvider({
    to: params.recipientEmail,
    subject: params.subject,
    html: params.html,
    text: params.text,
    attachments: params.attachments,
  });

  const sentAt = new Date().toISOString();
  db.prepare(
    `UPDATE email_delivery_logs
     SET status = ?, error_message = ?, sent_at = ?
     WHERE id = ?`,
  ).run(result.status, result.error || null, result.ok ? sentAt : null, logId);
}

export async function resendEmailLog(logId: string): Promise<{ ok: boolean; status: string; error?: string }> {
  const db = getDb();
  const row = db.prepare(`SELECT * FROM email_delivery_logs WHERE id = ?`).get(logId) as
    | {
        id: string;
        order_id: string | null;
        event_type: string;
        recipient_email: string;
        subject: string;
        html_preview: string;
        text_preview: string;
        attempt_count: number;
      }
    | undefined;
  if (!row) throw new Error('Email log not found.');

  let attachments: EmailAttachment[] | undefined;
  if (row.event_type === 'order_confirmed_customer' && row.order_id) {
    const order = fetchFullOrder(row.order_id);
    if (order && order.item_type === 'beat_license' && order.payment_status === 'paid') {
      const pdfAtt = await generateOrderLicensePdfAttachment(order);
      if (pdfAtt) attachments = [pdfAtt];
    }
  }

  const result = await dispatchToProvider({
    to: row.recipient_email,
    subject: row.subject,
    html: row.html_preview,
    text: row.text_preview,
    attachments,
  });

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE email_delivery_logs SET status = ?, attempt_count = ?, error_message = ?, sent_at = COALESCE(?, sent_at) WHERE id = ?`,
  ).run(result.status, row.attempt_count + 1, result.error || null, result.ok ? now : null, logId);

  return { ok: result.ok, status: result.status, error: result.error };
}

export async function sendOrderConfirmedEmails(orderId: string): Promise<void> {
  const order = fetchFullOrder(orderId);
  // Strict server-side guard: receipts are ONLY dispatched for verified paid orders
  if (!order || order.payment_status !== 'paid') return;

  const cfg = getEmailConfig();

  // 1. Customer Email Receipt (uses attached prod.dil0 HTML template + plain text + License PDF attachment)
  if (order.item_type === 'beat_license') {
    const content = buildBeatReceiptContent(order, cfg);
    const licenseAttachment = await generateOrderLicensePdfAttachment(order);
    await recordAndSendEmail({
      orderId: order.id,
      eventType: 'order_confirmed_customer',
      recipientEmail: order.customer_email,
      subject: content.subject,
      html: content.html,
      text: content.text,
      dedupeKey: `order_confirmed_customer:${order.id}`,
      attachments: licenseAttachment ? [licenseAttachment] : undefined,
    });
  } else {
    const content = buildServiceReceiptContent(order, cfg);
    await recordAndSendEmail({
      orderId: order.id,
      eventType: 'order_confirmed_customer',
      recipientEmail: order.customer_email,
      subject: content.subject,
      html: content.html,
      text: content.text,
      dedupeKey: `order_confirmed_customer:${order.id}`,
    });
  }

  // 2. Administrator Sale Notification Email
  if (cfg.adminEmail) {
    const productName =
      order.item_type === 'beat_license'
        ? order.beat_title || 'Instrumental'
        : order.service_slug === 'mix_master'
          ? 'Mix & Master Service'
          : 'Custom Beat Lease';
    const productType =
      order.item_type === 'beat_license'
        ? order.license_name || 'Beat License'
        : order.service_slug === 'mix_master'
          ? 'Mix & Master Service'
          : 'Custom Beat Lease';

    const isExclusive = order.item_type === 'beat_license' && order.license_slug === 'exclusive_lease';
    const isService = order.item_type === 'service';
    const txRef = order.paypal_capture_id || order.paypal_order_id || 'DEMO-SIMULATION';
    const dashboardUrl = `${cfg.appUrl}/studio-admin`;
    const adminSubject = `Your sale #${order.order_number} — $${order.total_usd.toFixed(2)} USD`;

    const specialBannerText = isExclusive
      ? `\nEXCLUSIVE SALE CONFIRMED\nThis beat has been automatically removed from the public store.\n`
      : isService
        ? `\nACTION REQUIRED — Review customer project requirements.\n`
        : '';

    const specialBannerHtml = isExclusive
      ? `<div style="background:#8B0000;color:#F5F5F5;padding:14px 18px;margin-bottom:20px;font-weight:700;font-size:13px;">
           EXCLUSIVE SALE CONFIRMED<br/>
           <span style="font-weight:400;">This beat has been automatically removed from the public store.</span>
         </div>`
      : isService
        ? `<div style="background:#181818;border:1px solid #10B981;color:#10B981;padding:14px 18px;margin-bottom:20px;font-weight:700;font-size:13px;">
             ACTION REQUIRED — Review customer project requirements.
           </div>`
        : '';

    const adminText = [
      `New sale confirmed.`,
      ``,
      `You have received a new order on prod.dil0.`,
      ``,
      `Order: #${order.order_number}`,
      `Customer: ${order.customer_name}`,
      `Email: ${order.customer_email}`,
      `Product: ${productName}`,
      `License / Service: ${productType}`,
      `Total received: $${order.total_usd.toFixed(2)} USD`,
      `Payment status: Confirmed`,
      `Payment method: ${order.payment_method === 'paypal' ? 'PayPal' : 'Demo Simulation'}`,
      `Transaction ID: ${txRef}`,
      `Date: ${new Date(order.paid_at || order.created_at).toUTCString()}`,
      specialBannerText,
      `View order in dashboard: ${dashboardUrl}`,
    ].join('\n');

    const adminHtml = wrapEditorialEmailHtml(
      `ADMIN SALE NOTIFICATION · #${order.order_number}`,
      `
        <p style="margin:0 0 12px;font-size:18px;font-weight:600;color:#F5F5F5;">New sale confirmed.</p>
        <p style="margin:0 0 20px;">You have received a new order on <strong>prod.dil0</strong>.</p>
        ${specialBannerHtml}
        <table width="100%" cellpadding="0" cellspacing="0" style="background:#181818;border:1px solid #2A2A2A;margin-bottom:24px;">
          <tr><td style="padding:16px 20px;font-size:14px;line-height:1.7;">
            <div><span style="color:#BFC2C7;">Order:</span> #${escapeHtml(order.order_number)}</div>
            <div><span style="color:#BFC2C7;">Customer:</span> ${escapeHtml(order.customer_name)}</div>
            <div><span style="color:#BFC2C7;">Email:</span> ${escapeHtml(order.customer_email)}</div>
            <div><span style="color:#BFC2C7;">Product:</span> ${escapeHtml(productName)}</div>
            <div><span style="color:#BFC2C7;">License / Service:</span> ${escapeHtml(productType)}</div>
            <div><span style="color:#BFC2C7;">Total received:</span> <strong style="color:#10B981;">$${order.total_usd.toFixed(2)} USD</strong></div>
            <div><span style="color:#BFC2C7;">Payment status:</span> Confirmed</div>
            <div><span style="color:#BFC2C7;">Payment method:</span> ${escapeHtml(order.payment_method === 'paypal' ? 'PayPal' : 'Demo Simulation')}</div>
            <div><span style="color:#BFC2C7;">Transaction ID:</span> ${escapeHtml(txRef)}</div>
            <div><span style="color:#BFC2C7;">Date:</span> ${escapeHtml(new Date(order.paid_at || order.created_at).toUTCString())}</div>
          </td></tr>
        </table>
        <p style="margin:0;">
          <a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;background:#F5F5F5;color:#050505;font-weight:700;text-decoration:none;padding:12px 24px;font-size:13px;">
            VIEW ORDER IN DASHBOARD
          </a>
        </p>
      `,
      cfg.supportEmail,
    );

    await recordAndSendEmail({
      orderId: order.id,
      eventType: isExclusive ? 'exclusive_beat_sold_admin' : isService ? 'service_order_admin' : 'order_confirmed_admin',
      recipientEmail: cfg.adminEmail,
      subject: adminSubject,
      html: adminHtml,
      text: adminText,
      dedupeKey: `order_confirmed_admin:${order.id}`,
    });
  }
}

export async function sendServiceNotificationEmail(params: {
  orderNumber: string;
  orderId: string;
  serviceProjectId: string;
  recipientEmail: string;
  eventType:
    | 'customer_file_submission'
    | 'service_status_update'
    | 'service_completed_delivery'
    | 'refund_confirmation';
  subject: string;
  headline: string;
  message: string;
}): Promise<void> {
  const cfg = getEmailConfig();
  const accessToken = signOrderAccessToken(params.orderNumber, params.recipientEmail);
  const orderUrl = `${cfg.appUrl}/orders/${encodeURIComponent(params.orderNumber)}?token=${encodeURIComponent(accessToken)}`;

  const html = wrapEditorialEmailHtml(
    params.headline.toUpperCase(),
    `
      <p style="margin:0 0 14px;font-size:18px;font-weight:600;color:#F5F5F5;">${escapeHtml(params.headline)}</p>
      <p style="margin:0 0 20px;white-space:pre-line;">${escapeHtml(params.message)}</p>
      <p style="margin:0;">
        <a href="${escapeHtml(orderUrl)}" style="display:inline-block;background:#10B981;color:#050505;font-weight:700;text-decoration:none;padding:12px 24px;font-size:13px;">
          Open Order #${escapeHtml(params.orderNumber)}
        </a>
      </p>
    `,
    cfg.supportEmail,
  );

  const text = `${params.headline}\n\n${params.message}\n\nOrder URL: ${orderUrl}\n\nprod.dil0`;
  const dedupeSuffix = `${Date.now()}:${crypto.randomBytes(4).toString('hex')}`;

  await recordAndSendEmail({
    orderId: params.orderId,
    serviceProjectId: params.serviceProjectId,
    eventType: params.eventType,
    recipientEmail: params.recipientEmail,
    subject: params.subject,
    html,
    text,
    dedupeKey: `${params.eventType}:${params.orderId}:${dedupeSuffix}`,
  });
}
