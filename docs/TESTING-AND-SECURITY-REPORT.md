# prod.dil0 Studio Storefront — Security, Architecture & Verification Report

## 1. Automated & Verified Testing Report

### Verification Scope (`npm test` + TypeScript + Production Build)
- Public licensing & service pricing parity (`Basic Lease $49.99 / PZJ83EHPPB5LN`, `Exclusive Lease $299.99 / QB2KMZ75PUNU6`, `Mix & Master $69.99 / QY6K8NED58S4J`, `Custom Beat Lease $399.00 / 2Z9VQHNBSGEG8`).
- Production NO-DEMO guarantee: `demo_mode_enabled` removed from `/api/config` and `/api/demo/simulate-payment` strictly gated (`403`) outside `NODE_ENV=test` with `ALLOW_TEST_HARNESS=true`.
- Forest Emerald & Rose visual defaults (`#040D09` background, `#10B981` emerald primary, `#F472B6` rose accent) plus live Shopify-style Admin customizer persistence via `PATCH /api/admin/settings` and `POST /api/admin/site-image`.
- Strict link separation: public storefront routes (`/`, `#catalog`, `#licenses`, `/services`, `/orders`) expose zero admin routes or controls; Studio Admin console isolated to `/studio-admin` (with `/admin` alias). Universal `4:3` landscape framing with glossy compositor-only button animations.
- Server-side Admin authorization (`401` unauthenticated rejection, `scrypt` / `timingSafeEqual` login, and `403` rejection of forged Bearer tokens on order PDFs).
- Audio preview streaming with HTTP `206 Partial Content` Range headers and strict private storage protection (`403` on unauthorized tokens).
- Concurrent Exclusive Lease reservation locking (`BEGIN IMMEDIATE` SQLite transaction), exclusive store removal, prior Basic Lease entitlement preservation, soft delete/Trash restore, permanent delete order protection (`409`), and Mix & Master service order email logging.

### External Credentials Required for Live Production
- `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID` for dynamic PayPal Orders API v2 capture verification and webhook fulfillment.
- `RESEND_API_KEY` (or `BREVO_API_KEY`), verified `EMAIL_FROM` domain DNS records (SPF/DKIM/DMARC), and `ADMIN_NOTIFICATION_EMAIL`.

---

## 2. Security Checklist
- [x] Private master assets (`MP3`, `WAV`, `Trackout ZIP`, customer stems) stored outside `public/` in `storage/private/` with `resolveConfinedPath`.
- [x] Server-side Admin auth required on all mutations, settings updates, beat uploads, and website image uploads.
- [x] Atomic SQLite `BEGIN IMMEDIATE` exclusive reservation locking.
- [x] Zero demo payment controls or simulation UI in client storefront (`NO DEMO`).
- [x] WebSocket HMR explicitly disabled in Express Vite middleware (`hmr: false`) for clean proxy preview execution.
