import assert from 'assert';
import fs from 'fs';
import path from 'path';
import http from 'http';

const TEST_DB = path.resolve(process.cwd(), 'data/test-proddil0.db');
const TEST_STORAGE = path.resolve(process.cwd(), 'storage/test-private');

// Configure isolated test environment BEFORE importing app server
process.env.NODE_ENV = 'test';
process.env.ALLOW_TEST_HARNESS = 'true';
process.env.DATABASE_PATH = TEST_DB;
process.env.STORAGE_DIR = TEST_STORAGE;
process.env.ADMIN_NOTIFICATION_EMAIL = 'producer-test@gmail.com';
process.env.ADMIN_PASSWORD = 'TestAdminPassword2026!';

for (const suffix of ['', '-wal', '-shm']) {
  const f = `${TEST_DB}${suffix}`;
  if (fs.existsSync(f)) fs.unlinkSync(f);
}
if (fs.existsSync(TEST_STORAGE)) fs.rmSync(TEST_STORAGE, { recursive: true, force: true });

const { createAppServer } = await import('../server');
const app = await createAppServer();

const server = http.createServer(app);
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
const port = (server.address() as { port: number }).port;
const baseUrl = `http://127.0.0.1:${port}`;

let passed = 0;
async function test(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

try {
  await test('Public config exposes 2 licenses, 2 services, Emerald/Rose defaults, and NO demo mode flag', async () => {
    const r = await fetch(`${baseUrl}/api/config`);
    assert.strictEqual(r.status, 200);
    const data = await r.json();
    assert.strictEqual(data.licenses.length, 2);
    assert.strictEqual(data.services.length, 2);
    assert.strictEqual(data.site.demo_mode_enabled, undefined);
    assert.strictEqual(data.site.bg_color, '#040D09');
    assert.strictEqual(data.site.accent_color, '#10B981');
    assert.strictEqual(data.site.secondary_accent_color, '#F472B6');

    const basic = data.licenses.find((l: { slug: string }) => l.slug === 'basic_lease');
    const excl = data.licenses.find((l: { slug: string }) => l.slug === 'exclusive_lease');
    const mix = data.services.find((s: { slug: string }) => s.slug === 'mix_master');
    const custom = data.services.find((s: { slug: string }) => s.slug === 'custom_beat');

    assert.strictEqual(basic.price_usd, 49.99);
    assert.strictEqual(basic.paypal_hosted_button_id, 'PZJ83EHPPB5LN');
    assert.strictEqual(excl.price_usd, 299.99);
    assert.strictEqual(excl.paypal_hosted_button_id, 'QB2KMZ75PUNU6');
    assert.strictEqual(mix.price_usd, 69.99);
    assert.strictEqual(mix.paypal_hosted_button_id, 'QY6K8NED58S4J');
    assert.strictEqual(custom.price_usd, 399.0);
    assert.strictEqual(custom.paypal_hosted_button_id, '2Z9VQHNBSGEG8');
  });

  let adminToken = '';
  await test('Admin endpoints reject unauthenticated callers and accept valid admin login', async () => {
    const unauth = await fetch(`${baseUrl}/api/admin/beats`);
    assert.strictEqual(unauth.status, 401);

    const login = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'TestAdminPassword2026!' }),
    });
    assert.strictEqual(login.status, 200);
    const loginJson = await login.json();
    assert.ok(loginJson.token);
    adminToken = loginJson.token;
  });

  await test('Shopify-style Admin Customizer updates theme colors, copy & nav_licenses_label cleanly', async () => {
    const patchRes = await fetch(`${baseUrl}/api/admin/settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        accent_color: '#F472B6',
        hero_headline: 'Custom Updated Studio Headline.',
        nav_licenses_label: 'Pricing & Licenses',
      }),
    });
    assert.strictEqual(patchRes.status, 200);

    const cfgAfter = await (await fetch(`${baseUrl}/api/config`)).json();
    assert.strictEqual(cfgAfter.site.accent_color, '#F472B6');
    assert.strictEqual(cfgAfter.site.hero_headline, 'Custom Updated Studio Headline.');
    assert.strictEqual(cfgAfter.site.nav_licenses_label, 'Pricing & Licenses');
    assert.strictEqual(cfgAfter.site.show_vault_section, undefined);
    assert.strictEqual(cfgAfter.site.show_about_section, undefined);
    assert.strictEqual(cfgAfter.site.show_hero_visualizer, undefined);
  });

  await test('Audio preview streams with HTTP Range support & private master paths remain blocked publicly', async () => {
    const beatsRes = await fetch(`${baseUrl}/api/beats`);
    const { beats } = await beatsRes.json();
    assert.ok(beats.length >= 6);

    const first = beats[0];
    const audioRes = await fetch(`${baseUrl}${first.preview_audio_url}`, {
      headers: { Range: 'bytes=0-1023' },
    });
    assert.strictEqual(audioRes.status, 206);
    const buf = await audioRes.arrayBuffer();
    assert.strictEqual(buf.byteLength, 1024);

    // Invalid download token must return 403
    const badDownload = await fetch(`${baseUrl}/api/downloads/fake-token-123/wav`);
    assert.strictEqual(badDownload.status, 403);
  });

  let basicOrderNumber = '';
  let basicOrderToken = '';
  let targetBeatId = '';
  let targetBeatTitle = '';

  await test('Basic Lease checkout, failed payment safety, verified payment, PDF receipt, PDF license, and downloads', async () => {
    const beatsRes = await fetch(`${baseUrl}/api/beats`);
    const { beats } = await beatsRes.json();
    targetBeatId = beats[0].id;
    targetBeatTitle = beats[0].title;

    // 1. Failed payment simulation must NOT fulfill order
    const failInit = await fetch(`${baseUrl}/api/checkout/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        itemType: 'beat_license',
        beatId: targetBeatId,
        licenseSlug: 'basic_lease',
        customerName: 'Fail Test',
        customerEmail: 'fail@example.com',
        sessionToken: 'sess-fail-001',
        acceptedTerms: true,
      }),
    });
    const failOrder = await failInit.json();
    const failSim = await fetch(`${baseUrl}/api/demo/simulate-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderNumber: failOrder.orderNumber, outcome: 'failed' }),
    });
    assert.strictEqual(failSim.status, 200);
    const receiptBeforePay = await fetch(
      `${baseUrl}/api/orders/${failOrder.orderNumber}/receipt.pdf?token=${failOrder.accessToken}`,
    );
    assert.strictEqual(receiptBeforePay.status, 400);

    // 2. Successful Basic Lease verification
    const okInit = await fetch(`${baseUrl}/api/checkout/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        itemType: 'beat_license',
        beatId: targetBeatId,
        licenseSlug: 'basic_lease',
        customerName: 'Alex Artist',
        customerEmail: 'alex@example.com',
        sessionToken: 'sess-basic-001',
        acceptedTerms: true,
      }),
    });
    assert.strictEqual(okInit.status, 201);
    const okOrder = await okInit.json();
    assert.ok(okOrder.orderNumber.startsWith('DIL0-'));
    basicOrderNumber = okOrder.orderNumber;
    basicOrderToken = okOrder.accessToken;

    const simOk = await fetch(`${baseUrl}/api/demo/simulate-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderNumber: basicOrderNumber, outcome: 'completed' }),
    });
    assert.strictEqual(simOk.status, 200);

    // Lookup order and verify PDF receipt, PDF license, and ZIP download
    const lookupRes = await fetch(`${baseUrl}/api/orders/lookup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderNumber: basicOrderNumber, email: 'alex@example.com' }),
    });
    assert.strictEqual(lookupRes.status, 200);
    const lookup = await lookupRes.json();
    assert.strictEqual(lookup.order.payment_status, 'paid');
    assert.ok(lookup.entitlement.zip_url);

    const pdfReceipt = await fetch(
      `${baseUrl}/api/orders/${basicOrderNumber}/receipt.pdf?token=${basicOrderToken}`,
    );
    assert.strictEqual(pdfReceipt.status, 200);
    assert.ok(pdfReceipt.headers.get('content-type')?.includes('application/pdf'));

    // Forged admin Bearer token must NOT bypass order authorization
    const forgedReceipt = await fetch(
      `${baseUrl}/api/orders/${basicOrderNumber}/receipt.pdf`,
      { headers: { Authorization: 'Bearer forged.invalid.token' } },
    );
    assert.strictEqual(forgedReceipt.status, 403);

    const pdfLicense = await fetch(
      `${baseUrl}/api/orders/${basicOrderNumber}/license.pdf?token=${basicOrderToken}`,
    );
    assert.strictEqual(pdfLicense.status, 200);
    assert.ok(pdfLicense.headers.get('content-type')?.includes('application/pdf'));

    const zipDl = await fetch(`${baseUrl}${lookup.entitlement.zip_url}`);
    assert.strictEqual(zipDl.status, 200);
    assert.ok((await zipDl.arrayBuffer()).byteLength > 500);
  });

  await test('Exclusive reservation locking prevents simultaneous Exclusive AND conflicting Basic Lease purchases', async () => {
    const res1 = await fetch(`${baseUrl}/api/checkout/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        itemType: 'beat_license',
        beatId: targetBeatId,
        licenseSlug: 'exclusive_lease',
        customerName: 'Exclusive Buyer 1',
        customerEmail: 'buyer1@example.com',
        sessionToken: 'sess-excl-A',
        acceptedTerms: true,
      }),
    });
    assert.strictEqual(res1.status, 201);
    const order1 = await res1.json();

    // Conflicting Exclusive Lease by session B must return 409
    const res2 = await fetch(`${baseUrl}/api/checkout/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        itemType: 'beat_license',
        beatId: targetBeatId,
        licenseSlug: 'exclusive_lease',
        customerName: 'Exclusive Buyer 2',
        customerEmail: 'buyer2@example.com',
        sessionToken: 'sess-excl-B',
        acceptedTerms: true,
      }),
    });
    assert.strictEqual(res2.status, 409);

    // Conflicting Basic Lease by session C must also return 409 while lock is active
    const res3 = await fetch(`${baseUrl}/api/checkout/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        itemType: 'beat_license',
        beatId: targetBeatId,
        licenseSlug: 'basic_lease',
        customerName: 'Basic Buyer C',
        customerEmail: 'buyerc@example.com',
        sessionToken: 'sess-basic-C',
        acceptedTerms: true,
      }),
    });
    assert.strictEqual(res3.status, 409);

    // Complete Exclusive Lease payment
    const simExcl = await fetch(`${baseUrl}/api/demo/simulate-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderNumber: order1.orderNumber, outcome: 'completed' }),
    });
    assert.strictEqual(simExcl.status, 200);

    // Beat must now be gone from public catalog & direct URL
    const beatsAfter = await (await fetch(`${baseUrl}/api/beats`)).json();
    assert.strictEqual(beatsAfter.beats.some((b: { id: string }) => b.id === targetBeatId), false);

    const directBeat = await fetch(`${baseUrl}/api/beats/${targetBeatId}`);
    assert.strictEqual(directBeat.status, 404);

    // Prior Basic Lease buyer MUST still retain download access!
    const priorLookup = await (
      await fetch(`${baseUrl}/api/orders/lookup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderNumber: basicOrderNumber, email: 'alex@example.com' }),
      })
    ).json();
    const priorDl = await fetch(`${baseUrl}${priorLookup.entitlement.wav_url}`);
    assert.strictEqual(priorDl.status, 200);
  });

  await test('Soft delete removes beat from public store, Trash allows restore, and permanent delete protects sold beats', async () => {
    const beatsRes = await (await fetch(`${baseUrl}/api/beats`)).json();
    const beatToDelete = beatsRes.beats[0];

    const delRes = await fetch(`${baseUrl}/api/admin/beats/${beatToDelete.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.strictEqual(delRes.status, 200);

    const afterDel = await (await fetch(`${baseUrl}/api/beats`)).json();
    assert.strictEqual(afterDel.beats.some((b: { id: string }) => b.id === beatToDelete.id), false);

    // Restore from Trash
    const restoreRes = await fetch(`${baseUrl}/api/admin/beats/${beatToDelete.id}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ action: 'restore' }),
    });
    assert.strictEqual(restoreRes.status, 200);

    const afterRestore = await (await fetch(`${baseUrl}/api/beats`)).json();
    assert.strictEqual(afterRestore.beats.some((b: { id: string }) => b.id === beatToDelete.id), true);

    // Attempt permanent delete on beat with existing orders (targetBeatId) -> must return 409 Conflict
    const permProtected = await fetch(
      `${baseUrl}/api/admin/beats/${targetBeatId}?permanent=true&confirmTitle=${encodeURIComponent(targetBeatTitle)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      },
    );
    assert.strictEqual(permProtected.status, 409);
  });

  await test('Mix & Master service order workflow, customer upload, status update, and email logs', async () => {
    const svcInit = await fetch(`${baseUrl}/api/checkout/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        itemType: 'service',
        serviceSlug: 'mix_master',
        customerName: 'Vocalist',
        customerEmail: 'vocalist@example.com',
        sessionToken: 'sess-svc-001',
        acceptedTerms: true,
        serviceDetails: {
          artistName: 'Vocalist',
          songTitle: 'Night Drive',
          creativeDirection: 'Heavy distortion on hook',
        },
      }),
    });
    assert.strictEqual(svcInit.status, 201);
    const svcOrder = await svcInit.json();

    // Pre-payment audio attachment must succeed (201) and keep status Awaiting Payment
    const prePayFd = new FormData();
    prePayFd.append('file', new Blob([Buffer.from('RIFF....WAVEfmt ')], { type: 'audio/wav' }), 'lead-vocal.wav');
    prePayFd.append('fileRole', 'vocal_stems');
    prePayFd.append('token', svcOrder.accessToken);
    const prePayUpload = await fetch(`${baseUrl}/api/orders/${svcOrder.orderNumber}/service-files`, {
      method: 'POST',
      body: prePayFd,
    });
    assert.strictEqual(prePayUpload.status, 201);

    const beforePayLookup = await (
      await fetch(`${baseUrl}/api/orders/lookup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderNumber: svcOrder.orderNumber, email: 'vocalist@example.com' }),
      })
    ).json();
    assert.strictEqual(beforePayLookup.serviceProject.status, 'Awaiting Payment');
    assert.strictEqual(beforePayLookup.uploads.length, 1);
    assert.strictEqual(beforePayLookup.uploads[0].original_filename, 'lead-vocal.wav');

    await fetch(`${baseUrl}/api/demo/simulate-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderNumber: svcOrder.orderNumber, outcome: 'completed' }),
    });

    // Verify customer + admin emails were logged
    const emailsRes = await fetch(`${baseUrl}/api/admin/emails`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const emailsData = await emailsRes.json();
    assert.ok(emailsData.logs.some((e: { recipient_email: string }) => e.recipient_email === 'vocalist@example.com'));
    assert.ok(emailsData.logs.some((e: { recipient_email: string }) => e.recipient_email === 'producer-test@gmail.com'));
  });

  await test('Site Visitors globe analytics records geo headers, blocks public reads, and sanitizes social links', async () => {
    // Public caller cannot read visitor analytics
    const unauthVisitors = await fetch(`${baseUrl}/api/admin/visitors`);
    assert.strictEqual(unauthVisitors.status, 401);

    // Record a visitor using proxy geolocation headers (never stores raw IP)
    const visitRes = await fetch(`${baseUrl}/api/analytics/visit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'cf-ipcountry': 'MD',
        'cf-ipcity': 'Chisinau',
        'cf-iplatitude': '47.0105',
        'cf-iplongitude': '28.8638',
      },
      body: JSON.stringify({
        sessionId: 'visitor_test_md_001',
        pagePath: '/services',
        deviceType: 'mobile',
      }),
    });
    assert.strictEqual(visitRes.status, 200);
    assert.strictEqual((await visitRes.json()).recorded, true);

    // Admin route must NOT be recorded
    const adminVisitRes = await fetch(`${baseUrl}/api/analytics/visit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: 'visitor_test_admin_01', pagePath: '/studio-admin' }),
    });
    assert.strictEqual((await adminVisitRes.json()).recorded, false);

    // Admin reads visitors data
    const adminVisitors = await fetch(`${baseUrl}/api/admin/visitors?range=24h`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.strictEqual(adminVisitors.status, 200);
    const vData = await adminVisitors.json();
    assert.strictEqual(vData.summary.totalVisitors, 1);
    assert.strictEqual(vData.summary.countriesCount, 1);
    assert.strictEqual(vData.mapPoints.length, 1);
    assert.strictEqual(vData.mapPoints[0].country_code, 'MD');
    assert.strictEqual(vData.mapPoints[0].city, 'Chisinau');
    assert.strictEqual(vData.mapPoints[0].latitude, 47.0105);
    assert.strictEqual(vData.mapPoints[0].ip_hash, undefined);

    // Verify telegram_url saves safely and javascript: URLs are stripped
    const socialPatch = await fetch(`${baseUrl}/api/admin/settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        telegram_url: 't.me/proddil0',
        instagram_url: 'javascript:alert(1)',
        youtube_url: 'https://youtube.com/@proddil0',
      }),
    });
    assert.strictEqual(socialPatch.status, 200);
    const cfg = await (await fetch(`${baseUrl}/api/config`)).json();
    assert.strictEqual(cfg.site.telegram_url, 'https://t.me/proddil0');
    assert.strictEqual(cfg.site.instagram_url, '');
    assert.strictEqual(cfg.site.youtube_url, 'https://youtube.com/@proddil0');
  });

  await test('Attached prod.dil0 HTML email receipt escapes user input, hides zero discount, deduplicates, attaches license PDF, and renders on-site', async () => {
    const beatsRes = await (await fetch(`${baseUrl}/api/beats`)).json();
    const beat = beatsRes.beats[0];
    const xssName = 'Alex <script>alert(1)</script> Artist';

    // Create Basic Lease order with malicious HTML in customer name
    const initRes = await fetch(`${baseUrl}/api/checkout/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        itemType: 'beat_license',
        beatId: beat.id,
        licenseSlug: 'basic_lease',
        customerName: xssName,
        customerEmail: 'receipt-test@example.com',
        sessionToken: 'sess-receipt-001',
        acceptedTerms: true,
      }),
    });
    assert.strictEqual(initRes.status, 201);
    const ord = await initRes.json();

    // Unpaid receipt.html must be blocked with 400 (and unauthorized with 403)
    const unauthReceipt = await fetch(`${baseUrl}/api/orders/${ord.orderNumber}/receipt.html`);
    assert.strictEqual(unauthReceipt.status, 403);
    const unpaidReceipt = await fetch(`${baseUrl}/api/orders/${ord.orderNumber}/receipt.html?token=${ord.accessToken}`);
    assert.strictEqual(unpaidReceipt.status, 400);

    // Complete verified payment (triggers server-side receipt email)
    const simRes = await fetch(`${baseUrl}/api/demo/simulate-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderNumber: ord.orderNumber, outcome: 'completed' }),
    });
    assert.strictEqual(simRes.status, 200);

    // Calling sendOrderConfirmedEmails again must NOT send duplicate receipt for the same order
    const { sendOrderConfirmedEmails, generateOrderLicensePdfAttachment } = await import('../server/email');
    const simJson = await simRes.json();
    await sendOrderConfirmedEmails(simJson.orderId);
    await sendOrderConfirmedEmails(simJson.orderId);

    const emailsRes = await fetch(`${baseUrl}/api/admin/emails`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const emailsJson = await emailsRes.json();
    const customerLogs = emailsJson.logs.filter(
      (l: { recipient_email: string; event_type: string; order_id: string }) =>
        l.order_id === simJson.orderId && l.event_type === 'order_confirmed_customer',
    );
    assert.strictEqual(customerLogs.length, 1);

    const html: string = customerLogs[0].html_preview;
    const text: string = customerLogs[0].text_preview;
    // Exact template structure & zero unreplaced placeholders
    assert.ok(html.includes('Your beat<br>is ready.'));
    assert.ok(html.includes('Credit the producer as: <strong>prod. dil0</strong>'));
    assert.strictEqual(/\{\{[a-zA-Z0-9_]+\}\}/.test(html), false);
    assert.strictEqual(/\{\{[a-zA-Z0-9_]+\}\}/.test(text), false);
    // User input escaped (no raw <script> tag)
    assert.strictEqual(html.includes('<script>'), false);
    assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    // Discount row hidden when discount_usd === 0
    assert.strictEqual(html.includes('>Discount<'), false);
    assert.strictEqual(text.includes('Discount:'), false);
    // Unique expiring download_url and license_url present
    assert.ok(html.includes('/api/downloads/'));
    assert.ok(html.includes('/zip'));
    assert.ok(html.includes(`/api/orders/${ord.orderNumber}/license.pdf?token=`));
    assert.ok(text.includes('Download license agreement (PDF):'));

    // License PDF attachment generated for purchased beat license
    const { getDb } = await import('../server/db');
    const orderRow = getDb()
      .prepare(`SELECT o.*, b.title as beat_title, b.bpm as beat_bpm, b.musical_key as beat_key, l.name as license_name FROM orders o LEFT JOIN beats b ON b.id = o.beat_id LEFT JOIN licenses l ON l.id = o.license_id WHERE o.id = ?`)
      .get(simJson.orderId) as never;
    const att = await generateOrderLicensePdfAttachment(orderRow);
    assert.ok(att);
    assert.strictEqual(att.filename, `prod-dil0-license-${ord.orderNumber}.pdf`);
    assert.strictEqual(att.contentType, 'application/pdf');
    assert.ok(Buffer.from(att.contentBase64, 'base64').subarray(0, 4).toString() === '%PDF');

    // On-site receipt.html returns 200 with strict CSP and matches email HTML
    const onSiteReceipt = await fetch(
      `${baseUrl}/api/orders/${ord.orderNumber}/receipt.html?token=${ord.accessToken}`,
    );
    assert.strictEqual(onSiteReceipt.status, 200);
    assert.ok(onSiteReceipt.headers.get('content-security-policy')?.includes("default-src 'none'"));
    const onSiteHtml = await onSiteReceipt.text();
    assert.ok(onSiteHtml.includes('Your beat<br>is ready.'));
    assert.strictEqual(onSiteHtml.includes('<script>'), false);
    assert.strictEqual(onSiteHtml.includes('>Discount<'), false);
  });

  console.log(`\nALL ${passed} INTEGRATION TESTS PASSED.`);
} finally {
  server.close();
  for (const suffix of ['', '-wal', '-shm']) {
    const f = `${TEST_DB}${suffix}`;
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
  if (fs.existsSync(TEST_STORAGE)) fs.rmSync(TEST_STORAGE, { recursive: true, force: true });
  process.exit(typeof process.exitCode === 'number' ? process.exitCode : 0);
}
