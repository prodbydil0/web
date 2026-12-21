import crypto from 'crypto';
import { getDb, generateOrderNumber, generateReceiptNumber, logAdminAudit } from './db';
import { sendOrderConfirmedEmails, sendServiceNotificationEmail, getEmailConfig } from './email';

export const PAYPAL_PUBLIC_CLIENT_ID =
  process.env.PAYPAL_CLIENT_ID?.trim() ||
  'BAAThoF6XGlz9mYl_0qXtNFrC1tNo7eSmjv_TTxvdvBY3yNgj7PeTP3rzckzowIRUw4kXLuFAAV-410_yc';

export const HOSTED_BUTTON_MAP: Record<string, { buttonId: string; fixedPriceUsd: number }> = {
  basic_lease: { buttonId: 'PZJ83EHPPB5LN', fixedPriceUsd: 49.99 },
  exclusive_lease: { buttonId: 'QB2KMZ75PUNU6', fixedPriceUsd: 299.99 },
  custom_beat: { buttonId: '2Z9VQHNBSGEG8', fixedPriceUsd: 399.0 },
  mix_master: { buttonId: 'QY6K8NED58S4J', fixedPriceUsd: 69.99 },
};

export function isOrdersApiEnabled(): boolean {
  return Boolean(process.env.PAYPAL_CLIENT_SECRET?.trim());
}

export function isDemoModeAllowed(): boolean {
  return process.env.NODE_ENV === 'test' && process.env.ALLOW_TEST_HARNESS === 'true';
}

function getPayPalApiBase(): string {
  const mode = (process.env.PAYPAL_MODE || 'live').toLowerCase();
  return mode === 'sandbox' ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com';
}

async function getPayPalAccessToken(): Promise<string> {
  const secret = process.env.PAYPAL_CLIENT_SECRET?.trim();
  if (!secret) {
    throw new Error('PAYPAL_CLIENT_SECRET is not configured on the server.');
  }
  const auth = Buffer.from(`${PAYPAL_PUBLIC_CLIENT_ID}:${secret}`).toString('base64');
  const resp = await fetch(`${getPayPalApiBase()}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`PayPal OAuth failed (${resp.status}): ${errText}`);
  }
  const data = (await resp.json()) as { access_token: string };
  return data.access_token;
}

export function releaseExpiredReservations(): number {
  const db = getDb();
  const now = new Date().toISOString();
  const res = db
    .prepare(
      `UPDATE exclusive_reservations SET status = 'expired' WHERE status = 'active' AND expires_at <= ?`,
    )
    .run(now);
  return res.changes;
}

export interface CreateCheckoutInput {
  itemType: 'beat_license' | 'service';
  beatId?: string;
  licenseSlug?: 'basic_lease' | 'exclusive_lease';
  serviceSlug?: 'mix_master' | 'custom_beat';
  customerName: string;
  customerEmail: string;
  sessionToken: string;
  acceptedTerms: boolean;
  serviceDetails?: {
    artistName?: string;
    songTitle?: string;
    preferredGenre?: string;
    artistInspiration?: string;
    referenceTracks?: string;
    preferredBpm?: string;
    preferredKey?: string;
    mood?: string;
    creativeDirection?: string;
    additionalNotes?: string;
  };
}

export function createPendingCheckoutOrder(input: CreateCheckoutInput) {
  const db = getDb();
  const ordersApiEnabled = isOrdersApiEnabled();
  const now = new Date();
  const nowIso = now.toISOString();
  const reservationExpiresIso = new Date(now.getTime() + 15 * 60 * 1000).toISOString();

  if (!input.acceptedTerms) {
    throw Object.assign(new Error('You must accept the applicable agreement terms before checkout.'), {
      statusCode: 400,
    });
  }

  const tx = db.transaction(() => {
    releaseExpiredReservations();

    const orderId = crypto.randomUUID();
    const orderNumber = generateOrderNumber(db);

    if (input.itemType === 'beat_license') {
      if (!input.beatId || !input.licenseSlug) {
        throw Object.assign(new Error('Beat ID and license type are required.'), { statusCode: 400 });
      }
      const beat = db.prepare(`SELECT * FROM beats WHERE id = ?`).get(input.beatId) as
        | {
            id: string;
            title: string;
            bpm: number;
            musical_key: string;
            status: string;
          }
        | undefined;

      if (!beat || beat.status !== 'published') {
        throw Object.assign(
          new Error('This instrumental is no longer available for licensing.'),
          { statusCode: 409 },
        );
      }

      // Check active exclusive checkout reservations by another session
      const activeRes = db
        .prepare(
          `SELECT * FROM exclusive_reservations
           WHERE beat_id = ? AND status = 'active' AND expires_at > ?`,
        )
        .get(beat.id, nowIso) as { id: string; session_token: string; expires_at: string } | undefined;

      if (activeRes && activeRes.session_token !== input.sessionToken) {
        throw Object.assign(
          new Error(
            'This instrumental is currently reserved in an active Exclusive Lease checkout. Please try again shortly if the checkout expires.',
          ),
          { statusCode: 409 },
        );
      }

      const license = db
        .prepare(`SELECT * FROM licenses WHERE slug = ?`)
        .get(input.licenseSlug) as
        | {
            id: string;
            slug: 'basic_lease' | 'exclusive_lease';
            name: string;
            price_usd: number;
            fixed_hosted_button_price_usd: number;
            paypal_hosted_button_id: string;
            terms_json: string;
            contract_template: string;
            current_version: number;
          }
        | undefined;

      if (!license) {
        throw Object.assign(new Error('Selected license tier not found.'), { statusCode: 404 });
      }

      // Price synchronization safeguard for static Hosted Buttons
      if (
        !ordersApiEnabled &&
        Math.abs(license.price_usd - license.fixed_hosted_button_price_usd) > 0.001
      ) {
        throw Object.assign(
          new Error(
            `Checkout temporarily paused: configured price ($${license.price_usd.toFixed(
              2,
            )}) does not match the fixed PayPal Hosted Button amount ($${license.fixed_hosted_button_price_usd.toFixed(
              2,
            )}). Configure PayPal Orders API credentials or synchronize pricing in Admin.`,
          ),
          { statusCode: 409 },
        );
      }

      const latestVersion = db
        .prepare(
          `SELECT id FROM license_versions WHERE license_id = ? AND version = ?`,
        )
        .get(license.id, license.current_version) as { id: string } | undefined;

      const snapshot = {
        licenseName: license.name,
        licenseVersion: license.current_version,
        terms: JSON.parse(license.terms_json),
        contractTemplate: license.contract_template,
      };

      db.prepare(
        `INSERT INTO orders (id, order_number, item_type, beat_id, license_id, license_version_id, customer_name, customer_email, subtotal_usd, discount_usd, tax_usd, total_usd, currency, payment_method, payment_status, paypal_hosted_button_id, accepted_terms_at, accepted_terms_snapshot_json, created_at, updated_at)
         VALUES (?, ?, 'beat_license', ?, ?, ?, ?, ?, ?, 0, 0, ?, 'USD', 'paypal', 'pending', ?, ?, ?, ?, ?)`,
      ).run(
        orderId,
        orderNumber,
        beat.id,
        license.id,
        latestVersion?.id || null,
        input.customerName.trim(),
        input.customerEmail.trim().toLowerCase(),
        license.price_usd,
        license.price_usd,
        license.paypal_hosted_button_id,
        nowIso,
        JSON.stringify(snapshot),
        nowIso,
        nowIso,
      );

      db.prepare(
        `INSERT INTO order_items (id, order_id, item_type, item_ref_id, title, subtitle, unit_price_usd, quantity, total_usd, metadata_json)
         VALUES (?, ?, 'beat_license', ?, ?, ?, ?, 1, ?, ?)`,
      ).run(
        crypto.randomUUID(),
        orderId,
        beat.id,
        beat.title,
        `${license.name} (${beat.bpm} BPM · ${beat.musical_key})`,
        license.price_usd,
        license.price_usd,
        JSON.stringify({ bpm: beat.bpm, musicalKey: beat.musical_key, licenseSlug: license.slug }),
      );

      if (license.slug === 'exclusive_lease') {
        // Release any prior active reservation owned by the same session on this beat
        db.prepare(
          `UPDATE exclusive_reservations SET status = 'released' WHERE beat_id = ? AND session_token = ? AND status = 'active'`,
        ).run(beat.id, input.sessionToken);

        db.prepare(
          `INSERT INTO exclusive_reservations (id, beat_id, order_id, session_token, status, expires_at, created_at)
           VALUES (?, ?, ?, ?, 'active', ?, ?)`,
        ).run(crypto.randomUUID(), beat.id, orderId, input.sessionToken, reservationExpiresIso, nowIso);
      }

      return {
        orderId,
        orderNumber,
        itemType: 'beat_license' as const,
        productName: beat.title,
        productSubtitle: license.name,
        totalUsd: license.price_usd,
        hostedButtonId: license.paypal_hosted_button_id,
        reservationExpiresAt: license.slug === 'exclusive_lease' ? reservationExpiresIso : null,
      };
    }

    // Service checkout
    if (!input.serviceSlug) {
      throw Object.assign(new Error('Service type is required.'), { statusCode: 400 });
    }
    const svc = db
      .prepare(`SELECT * FROM service_configs WHERE slug = ?`)
      .get(input.serviceSlug) as
      | {
          id: string;
          slug: 'mix_master' | 'custom_beat';
          name: string;
          price_usd: number;
          fixed_hosted_button_price_usd: number;
          paypal_hosted_button_id: string;
        }
      | undefined;
    if (!svc) {
      throw Object.assign(new Error('Service configuration not found.'), { statusCode: 404 });
    }

    if (!ordersApiEnabled && Math.abs(svc.price_usd - svc.fixed_hosted_button_price_usd) > 0.001) {
      throw Object.assign(
        new Error(
          `Checkout temporarily paused: service price ($${svc.price_usd.toFixed(
            2,
          )}) differs from static Hosted Button ($${svc.fixed_hosted_button_price_usd.toFixed(2)}).`,
        ),
        { statusCode: 409 },
      );
    }

    db.prepare(
      `INSERT INTO orders (id, order_number, item_type, service_slug, customer_name, customer_email, subtotal_usd, discount_usd, tax_usd, total_usd, currency, payment_method, payment_status, paypal_hosted_button_id, accepted_terms_at, accepted_terms_snapshot_json, created_at, updated_at)
       VALUES (?, ?, 'service', ?, ?, ?, ?, 0, 0, ?, 'USD', 'paypal', 'pending', ?, ?, ?, ?, ?)`,
    ).run(
      orderId,
      orderNumber,
      svc.slug,
      input.customerName.trim(),
      input.customerEmail.trim().toLowerCase(),
      svc.price_usd,
      svc.price_usd,
      svc.paypal_hosted_button_id,
      nowIso,
      JSON.stringify({ serviceName: svc.name, details: input.serviceDetails || {} }),
      nowIso,
      nowIso,
    );

    db.prepare(
      `INSERT INTO order_items (id, order_id, item_type, item_ref_id, title, subtitle, unit_price_usd, quantity, total_usd, metadata_json)
       VALUES (?, ?, 'service', ?, ?, ?, ?, 1, ?, ?)`,
    ).run(
      crypto.randomUUID(),
      orderId,
      svc.id,
      svc.name,
      input.serviceDetails?.songTitle || input.serviceDetails?.preferredGenre || 'Custom Production Brief',
      svc.price_usd,
      svc.price_usd,
      JSON.stringify(input.serviceDetails || {}),
    );

    const d = input.serviceDetails || {};
    db.prepare(
      `INSERT INTO service_projects (id, order_id, service_slug, status, artist_name, email, song_title, preferred_genre, artist_inspiration, reference_tracks, preferred_bpm, preferred_key, mood, creative_direction, additional_notes, created_at, updated_at)
       VALUES (?, ?, ?, 'Awaiting Payment', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      crypto.randomUUID(),
      orderId,
      svc.slug,
      (d.artistName || input.customerName).trim(),
      input.customerEmail.trim().toLowerCase(),
      d.songTitle || '',
      d.preferredGenre || '',
      d.artistInspiration || '',
      d.referenceTracks || '',
      d.preferredBpm || '',
      d.preferredKey || '',
      d.mood || '',
      d.creativeDirection || '',
      d.additionalNotes || '',
      nowIso,
      nowIso,
    );

    return {
      orderId,
      orderNumber,
      itemType: 'service' as const,
      productName: svc.name,
      productSubtitle: svc.slug === 'mix_master' ? 'Audio Engineering Service' : 'Bespoke Production Service',
      totalUsd: svc.price_usd,
      hostedButtonId: svc.paypal_hosted_button_id,
      reservationExpiresAt: null,
    };
  });

  return tx.immediate();
}

export async function createDynamicPayPalOrder(orderNumber: string) {
  const db = getDb();
  const order = db.prepare(`SELECT * FROM orders WHERE order_number = ?`).get(orderNumber) as
    | {
        id: string;
        order_number: string;
        total_usd: number;
        currency: string;
        payment_status: string;
      }
    | undefined;
  if (!order) throw new Error('Order not found.');
  if (order.payment_status === 'paid') throw new Error('Order is already paid.');

  const token = await getPayPalAccessToken();
  const resp = await fetch(`${getPayPalApiBase()}/v2/checkout/orders`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      intent: 'CAPTURE',
      purchase_units: [
        {
          reference_id: order.order_number,
          custom_id: order.order_number,
          invoice_id: order.order_number,
          amount: {
            currency_code: order.currency,
            value: order.total_usd.toFixed(2),
          },
        },
      ],
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`PayPal Create Order failed (${resp.status}): ${errText}`);
  }

  const data = (await resp.json()) as { id: string };
  db.prepare(`UPDATE orders SET paypal_order_id = ?, updated_at = ? WHERE id = ?`).run(
    data.id,
    new Date().toISOString(),
    order.id,
  );
  return { paypalOrderId: data.id };
}

export async function captureAndVerifyPayPalOrder(orderNumber: string, paypalOrderId: string) {
  const token = await getPayPalAccessToken();
  const resp = await fetch(`${getPayPalApiBase()}/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });

  const payload = (await resp.json()) as {
    id?: string;
    status?: string;
    purchase_units?: Array<{
      custom_id?: string;
      payee?: { merchant_id?: string };
      payments?: {
        captures?: Array<{
          id: string;
          status: string;
          amount: { currency_code: string; value: string };
        }>;
      };
    }>;
  };

  if (!resp.ok || payload.status !== 'COMPLETED') {
    throw new Error(`PayPal capture not completed (HTTP ${resp.status}, status=${payload.status || 'unknown'}).`);
  }

  const unit = payload.purchase_units?.[0];
  const capture = unit?.payments?.captures?.[0];
  if (!capture || capture.status !== 'COMPLETED') {
    throw new Error('PayPal capture record missing or not COMPLETED.');
  }

  const result = finalizeVerifiedPayment({
    orderNumber: unit?.custom_id || orderNumber,
    provider: 'paypal',
    transactionId: capture.id,
    paypalOrderId: payload.id || paypalOrderId,
    amountUsd: Number(capture.amount.value),
    currency: capture.amount.currency_code,
    merchantId: unit?.payee?.merchant_id || '',
    eventType: 'CHECKOUT.ORDER.CAPTURED',
    rawPayload: payload,
    isDemo: false,
  });

  await sendOrderConfirmedEmails(result.orderId);
  return result;
}

export function finalizeVerifiedPayment(params: {
  orderNumber: string;
  provider: 'paypal' | 'demo_simulation';
  transactionId: string;
  paypalOrderId?: string;
  amountUsd: number;
  currency: string;
  merchantId?: string;
  eventType: string;
  rawPayload: unknown;
  isDemo: boolean;
}) {
  const db = getDb();
  const nowIso = new Date().toISOString();

  const tx = db.transaction(() => {
    // 1. Duplicate transaction idempotency check
    const existingTx = db
      .prepare(`SELECT order_id FROM payment_transactions WHERE transaction_id = ?`)
      .get(params.transactionId) as { order_id: string } | undefined;
    if (existingTx) {
      return { orderId: existingTx.order_id, alreadyProcessed: true };
    }

    const order = db
      .prepare(
        `SELECT o.*, l.slug as license_slug, l.name as license_name, b.title as beat_title, b.status as beat_status
         FROM orders o
         LEFT JOIN licenses l ON l.id = o.license_id
         LEFT JOIN beats b ON b.id = o.beat_id
         WHERE o.order_number = ?`,
      )
      .get(params.orderNumber) as
      | {
          id: string;
          order_number: string;
          item_type: 'beat_license' | 'service';
          beat_id: string | null;
          beat_title?: string;
          beat_status?: string;
          license_id: string | null;
          license_slug?: string;
          license_name?: string;
          service_slug: 'mix_master' | 'custom_beat' | null;
          customer_name: string;
          customer_email: string;
          total_usd: number;
          currency: string;
          payment_status: string;
        }
      | undefined;

    if (!order) {
      throw new Error(`Order ${params.orderNumber} not found.`);
    }

    if (order.payment_status === 'paid') {
      return { orderId: order.id, alreadyProcessed: true };
    }

    // 2. Amount, currency & merchant validation
    if (params.currency.toUpperCase() !== order.currency.toUpperCase()) {
      throw new Error(`Currency mismatch: expected ${order.currency}, got ${params.currency}`);
    }
    if (Math.abs(params.amountUsd - order.total_usd) > 0.01) {
      throw new Error(`Amount mismatch: expected $${order.total_usd.toFixed(2)}, got $${params.amountUsd.toFixed(2)}`);
    }
    const configuredMerchantId = process.env.PAYPAL_MERCHANT_ID?.trim();
    if (configuredMerchantId && params.merchantId && params.merchantId !== configuredMerchantId) {
      throw new Error(`Merchant ID mismatch.`);
    }

    // 3. Exclusive collision guard
    if (
      order.item_type === 'beat_license' &&
      order.license_slug === 'exclusive_lease' &&
      order.beat_status === 'sold_exclusively'
    ) {
      throw new Error('This beat was already sold exclusively before this payment settled. Manual review required.');
    }

    // 4. Record transaction & mark order paid
    db.prepare(
      `INSERT INTO payment_transactions (id, order_id, provider, transaction_id, event_type, amount_usd, currency, status, merchant_id, raw_payload_json, verified_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'COMPLETED', ?, ?, ?, ?)`,
    ).run(
      crypto.randomUUID(),
      order.id,
      params.provider,
      params.transactionId,
      params.eventType,
      params.amountUsd,
      params.currency,
      params.merchantId || '',
      JSON.stringify(params.rawPayload),
      nowIso,
      nowIso,
    );

    db.prepare(
      `UPDATE orders SET payment_method = ?, payment_status = 'paid', paypal_order_id = COALESCE(?, paypal_order_id), paypal_capture_id = ?, is_demo = ?, paid_at = ?, updated_at = ? WHERE id = ?`,
    ).run(
      params.provider,
      params.paypalOrderId || null,
      params.transactionId,
      params.isDemo ? 1 : 0,
      nowIso,
      nowIso,
      order.id,
    );

    // 5. Issue Receipt
    const receiptNumber = generateReceiptNumber(db);
    db.prepare(
      `INSERT OR IGNORE INTO receipts (id, receipt_number, order_id, issued_at, snapshot_json)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(
      crypto.randomUUID(),
      receiptNumber,
      order.id,
      nowIso,
      JSON.stringify({
        receiptNumber,
        orderNumber: order.order_number,
        issuedAt: nowIso,
        totalUsd: order.total_usd,
        currency: order.currency,
        transactionId: params.transactionId,
      }),
    );

    // 6. Fulfillment by product type
    if (order.item_type === 'beat_license' && order.beat_id) {
      const downloadToken = crypto.randomBytes(24).toString('hex');
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

      db.prepare(
        `INSERT INTO download_entitlements (id, order_id, beat_id, customer_email, token, mp3_allowed, wav_allowed, zip_allowed, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, 1, 1, 1, ?, ?)`,
      ).run(crypto.randomUUID(), order.id, order.beat_id, order.customer_email, downloadToken, expiresAt, nowIso);

      if (order.license_slug === 'exclusive_lease') {
        db.prepare(
          `UPDATE beats SET status = 'sold_exclusively', exclusive_order_id = ?, exclusive_sold_at = ?, updated_at = ? WHERE id = ?`,
        ).run(order.id, nowIso, nowIso, order.beat_id);

        db.prepare(
          `UPDATE exclusive_reservations SET status = 'converted' WHERE order_id = ?`,
        ).run(order.id);

        db.prepare(
          `UPDATE exclusive_reservations SET status = 'released' WHERE beat_id = ? AND order_id != ? AND status = 'active'`,
        ).run(order.beat_id, order.id);

        logAdminAudit(db, 'EXCLUSIVE_BEAT_SOLD', 'beat', order.beat_id, {
          orderNumber: order.order_number,
          transactionId: params.transactionId,
          customerEmail: order.customer_email,
        });
      }
    } else if (order.item_type === 'service') {
      const nextStatus =
        order.service_slug === 'mix_master' ? 'Awaiting Customer Files' : 'Payment Confirmed';
      db.prepare(`UPDATE service_projects SET status = ?, updated_at = ? WHERE order_id = ?`).run(
        nextStatus,
        nowIso,
        order.id,
      );
    }

    return { orderId: order.id, alreadyProcessed: false, receiptNumber };
  });

  return tx.immediate();
}

export async function verifyAndHandlePayPalWebhook(headers: Record<string, string | string[] | undefined>, body: unknown) {
  const db = getDb();
  const payload = body as {
    id?: string;
    event_type?: string;
    resource?: {
      id?: string;
      status?: string;
      custom_id?: string;
      invoice_id?: string;
      amount?: { value?: string; currency_code?: string };
      supplementary_data?: { related_ids?: { order_id?: string } };
    };
  };

  const eventId = payload?.id || crypto.randomUUID();
  const eventType = payload?.event_type || 'UNKNOWN';
  const nowIso = new Date().toISOString();

  // Duplicate webhook idempotency guard
  const existingEvent = db.prepare(`SELECT id, status FROM webhook_events WHERE event_id = ?`).get(eventId) as
    | { id: string; status: string }
    | undefined;
  if (existingEvent) {
    return { duplicate: true, status: existingEvent.status };
  }

  const webhookId = process.env.PAYPAL_WEBHOOK_ID?.trim();
  const clientSecret = process.env.PAYPAL_CLIENT_SECRET?.trim();
  if (!webhookId || !clientSecret) {
    db.prepare(
      `INSERT INTO webhook_events (id, provider, event_id, event_type, verified, status, payload_json, created_at)
       VALUES (?, 'paypal', ?, ?, 0, 'rejected_missing_credentials', ?, ?)`,
    ).run(crypto.randomUUID(), eventId, eventType, JSON.stringify(payload), nowIso);
    throw Object.assign(new Error('PayPal webhook credentials not configured on server.'), { statusCode: 503 });
  }

  // Official PayPal webhook signature verification API
  const accessToken = await getPayPalAccessToken();
  const verifyResp = await fetch(`${getPayPalApiBase()}/v1/notifications/verify-webhook-signature`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      auth_algo: headers['paypal-auth-algo'],
      cert_url: headers['paypal-cert-url'],
      transmission_id: headers['paypal-transmission-id'],
      transmission_sig: headers['paypal-transmission-sig'],
      transmission_time: headers['paypal-transmission-time'],
      webhook_id: webhookId,
      webhook_event: payload,
    }),
  });

  const verifyJson = (await verifyResp.json()) as { verification_status?: string };
  const verified = verifyResp.ok && verifyJson.verification_status === 'SUCCESS';

  if (!verified) {
    db.prepare(
      `INSERT INTO webhook_events (id, provider, event_id, event_type, verified, status, payload_json, created_at)
       VALUES (?, 'paypal', ?, ?, 0, 'invalid_signature', ?, ?)`,
    ).run(crypto.randomUUID(), eventId, eventType, JSON.stringify(payload), nowIso);
    throw Object.assign(new Error('Invalid PayPal webhook signature.'), { statusCode: 401 });
  }

  db.prepare(
    `INSERT INTO webhook_events (id, provider, event_id, event_type, verified, status, payload_json, processed_at, created_at)
     VALUES (?, 'paypal', ?, ?, 1, 'verified', ?, ?, ?)`,
  ).run(crypto.randomUUID(), eventId, eventType, JSON.stringify(payload), nowIso, nowIso);

  const resource = payload.resource || {};
  const orderNumber = resource.custom_id || resource.invoice_id || '';

  if (eventType === 'PAYMENT.CAPTURE.COMPLETED' && orderNumber) {
    const result = finalizeVerifiedPayment({
      orderNumber,
      provider: 'paypal',
      transactionId: resource.id || eventId,
      paypalOrderId: resource.supplementary_data?.related_ids?.order_id,
      amountUsd: Number(resource.amount?.value || 0),
      currency: resource.amount?.currency_code || 'USD',
      eventType,
      rawPayload: payload,
      isDemo: false,
    });
    await sendOrderConfirmedEmails(result.orderId);
  } else if (eventType === 'PAYMENT.CAPTURE.REFUNDED' && orderNumber) {
    // Handle refunds safely: never auto-relist an exclusively sold beat without admin review!
    const order = db
      .prepare(`SELECT id, customer_email, item_type FROM orders WHERE order_number = ?`)
      .get(orderNumber) as { id: string; customer_email: string; item_type: string } | undefined;
    if (order) {
      db.prepare(`UPDATE orders SET payment_status = 'refunded', updated_at = ? WHERE id = ?`).run(nowIso, order.id);
      db.prepare(`UPDATE download_entitlements SET revoked = 1 WHERE order_id = ?`).run(order.id);
      if (order.item_type === 'service') {
        db.prepare(`UPDATE service_projects SET status = 'Refunded', updated_at = ? WHERE order_id = ?`).run(
          nowIso,
          order.id,
        );
      }
      logAdminAudit(db, 'ORDER_REFUNDED_WEBHOOK', 'order', order.id, {
        orderNumber,
        note: 'Exclusively sold beats are NOT auto-relisted after refund.',
      });
      const cfg = getEmailConfig();
      await sendServiceNotificationEmail({
        orderNumber,
        orderId: order.id,
        serviceProjectId: '',
        recipientEmail: order.customer_email,
        eventType: 'refund_confirmation',
        subject: `Refund confirmation for order #${orderNumber} — prod.dil0`,
        headline: 'Refund Processed',
        message: `A refund has been recorded for order #${orderNumber}. Associated download access has been deactivated. Contact ${cfg.supportEmail} for assistance.`,
      });
    }
  }

  return { duplicate: false, verified: true, eventType };
}
