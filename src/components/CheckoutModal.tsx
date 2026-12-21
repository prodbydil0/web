import React, { useState, useEffect } from 'react';
import { X, ShieldAlert, FileText, Check, Clock, AlertTriangle, FileAudio } from 'lucide-react';
import type { Beat, LicenseConfig, PendingServiceFile, PublicSiteConfig, ServiceConfig } from '../types';
import { PayPalCheckoutWidget } from './PayPalCheckoutWidget';

interface CheckoutModalProps {
  open: boolean;
  onClose: () => void;
  siteConfig: PublicSiteConfig;
  beat?: Beat | null;
  licenses: LicenseConfig[];
  initialLicenseSlug?: 'basic_lease' | 'exclusive_lease';
  service?: ServiceConfig | null;
  serviceDetails?: Record<string, string>;
  serviceFiles?: PendingServiceFile[];
  sessionToken: string;
  onOrderCompleted: (orderNumber: string, accessToken?: string) => void;
}

export function CheckoutModal({
  open,
  onClose,
  siteConfig,
  beat,
  licenses,
  initialLicenseSlug = 'basic_lease',
  service,
  serviceDetails,
  serviceFiles = [],
  sessionToken,
  onOrderCompleted,
}: CheckoutModalProps) {
  const [selectedSlug, setSelectedSlug] = useState<'basic_lease' | 'exclusive_lease'>(initialLicenseSlug);
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [showFullTerms, setShowFullTerms] = useState(false);
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [uploadedCount, setUploadedCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pendingOrder, setPendingOrder] = useState<{
    orderNumber: string;
    hostedButtonId: string;
    totalUsd: number;
    reservationExpiresAt: string | null;
    accessToken: string;
  } | null>(null);

  useEffect(() => {
    setSelectedSlug(initialLicenseSlug);
    setPendingOrder(null);
    setError(null);
    setUploadProgress(null);
    setUploadedCount(0);
    setAcceptedTerms(false);
  }, [beat?.id, service?.slug, initialLicenseSlug, open]);

  if (!open) return null;

  const isBeatCheckout = Boolean(beat);
  const activeLicense = licenses.find((l) => l.slug === selectedSlug) || licenses[0];
  const itemPrice = isBeatCheckout ? activeLicense?.price_usd || 0 : service?.price_usd || 0;
  const fixedButtonPrice = isBeatCheckout
    ? activeLicense?.fixed_hosted_button_price_usd || itemPrice
    : service?.fixed_hosted_button_price_usd || itemPrice;
  const priceMismatchBlocked =
    !siteConfig.paypal_orders_api_enabled && Math.abs(itemPrice - fixedButtonPrice) > 0.001;

  const handleInitializeOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!customerName.trim() || !customerEmail.trim()) {
      setError('Please enter your full name and email address.');
      return;
    }
    if (!acceptedTerms) {
      setError('Please review and accept the license / service terms to proceed.');
      return;
    }

    setCreatingOrder(true);
    try {
      const resp = await fetch('/api/checkout/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemType: isBeatCheckout ? 'beat_license' : 'service',
          beatId: beat?.id,
          licenseSlug: isBeatCheckout ? selectedSlug : undefined,
          serviceSlug: !isBeatCheckout ? service?.slug : undefined,
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim(),
          sessionToken,
          acceptedTerms,
          serviceDetails,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data.error || 'Could not create pending checkout order.');
        return;
      }

      // Upload attached service audio files securely right after order creation
      if (!isBeatCheckout && serviceFiles.length > 0) {
        let done = 0;
        for (let i = 0; i < serviceFiles.length; i++) {
          const item = serviceFiles[i];
          setUploadProgress(`Uploading audio file ${i + 1} of ${serviceFiles.length}: ${item.file.name}...`);
          const fd = new FormData();
          fd.append('file', item.file);
          fd.append('fileRole', item.fileRole);
          fd.append('token', data.accessToken);
          const upResp = await fetch(
            `/api/orders/${encodeURIComponent(data.orderNumber)}/service-files`,
            { method: 'POST', body: fd },
          );
          if (!upResp.ok) {
            const upJson = await upResp.json().catch(() => ({}));
            setError(
              upJson.error ||
                `Order #${data.orderNumber} was created, but "${item.file.name}" failed to upload. You can retry inside Orders after checkout.`,
            );
            break;
          }
          done += 1;
        }
        setUploadedCount(done);
        setUploadProgress(null);
      }

      setPendingOrder({
        orderNumber: data.orderNumber,
        hostedButtonId: data.hostedButtonId,
        totalUsd: data.totalUsd,
        reservationExpiresAt: data.reservationExpiresAt,
        accessToken: data.accessToken,
      });
    } catch {
      setError('Connection error while creating checkout order.');
    } finally {
      setUploadProgress(null);
      setCreatingOrder(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-2xl bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-card)] my-8 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)]">
          <div>
            <div className="text-[11px] font-mono-tabular uppercase tracking-widest text-[var(--accent)]">
              {siteConfig.brand_name || 'prod.dil0'} · Guest Checkout
            </div>
            <h2 className="font-display text-lg font-bold text-[var(--text)]">
              {isBeatCheckout ? beat?.title : service?.name}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-[var(--muted)] hover:text-[var(--text)] border border-[var(--border)] rounded-[var(--radius-btn)] cursor-pointer"
            aria-label="Close checkout"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Product Summary */}
          <div className="flex items-start gap-4 pb-5 border-b border-[var(--border)]">
            {isBeatCheckout && beat ? (
              <img
                src={beat.cover_url}
                alt={beat.title}
                referrerPolicy="no-referrer"
                className="w-28 aspect-[4/3] object-cover border border-[var(--border)] rounded-[var(--radius-btn)] shrink-0"
              />
            ) : (
              <div className="w-28 aspect-[4/3] bg-[var(--surface-alt)] border border-[var(--border)] rounded-[var(--radius-btn)] flex items-center justify-center shrink-0">
                <FileText size={24} className="text-[var(--accent)]" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold text-[var(--text)]">
                {isBeatCheckout ? beat?.title : service?.name}
              </div>
              <div className="text-xs font-mono-tabular text-[var(--muted)] mt-1">
                {isBeatCheckout && beat
                  ? `${beat.bpm} BPM · ${beat.musical_key} · ${beat.genre}`
                  : service?.description}
              </div>
              {isBeatCheckout && activeLicense && (
                <ul className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-[var(--muted)]">
                  {activeLicense.included_files.map((item) => (
                    <li key={item} className="flex items-center gap-1.5">
                      <Check size={12} className="text-[var(--accent)] shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              )}
              {!isBeatCheckout && serviceFiles.length > 0 && (
                <div className="mt-3 inline-flex items-center gap-1.5 text-xs text-[var(--accent)] font-mono-tabular">
                  <FileAudio size={13} />
                  <span>
                    {serviceFiles.length} audio {serviceFiles.length === 1 ? 'file' : 'files'} ready to attach
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* License Switcher for Beats */}
          {isBeatCheckout && !pendingOrder && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {licenses.map((lic) => {
                const active = lic.slug === selectedSlug;
                const isExclusive = lic.slug === 'exclusive_lease';
                return (
                  <button
                    key={lic.id}
                    type="button"
                    onClick={() => setSelectedSlug(lic.slug)}
                    style={
                      active
                        ? {
                            borderColor: isExclusive ? 'var(--accent-2)' : 'var(--accent)',
                            backgroundColor: isExclusive
                              ? 'color-mix(in srgb, var(--accent-2) 12%, var(--surface))'
                              : 'color-mix(in srgb, var(--accent) 10%, var(--surface))',
                          }
                        : undefined
                    }
                    className={`p-4 text-left border rounded-[var(--radius-btn)] transition-colors cursor-pointer ${
                      active ? '' : 'border-[var(--border)] bg-[var(--bg)] hover:border-[var(--muted)]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-[var(--text)]">{lic.name}</span>
                      <span className="font-mono-tabular text-sm font-bold text-[var(--text)]">
                        ${lic.price_usd.toFixed(2)}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--muted)] mt-1.5 line-clamp-2">{lic.description}</p>
                  </button>
                );
              })}
            </div>
          )}

          {/* Price Breakdown */}
          <div className="bg-[var(--bg)] border border-[var(--border)] rounded-[var(--radius-btn)] p-4 space-y-2 text-xs">
            <div className="flex justify-between text-[var(--muted)]">
              <span>{isBeatCheckout ? `${activeLicense?.name}` : `${service?.name}`}</span>
              <span className="font-mono-tabular">${itemPrice.toFixed(2)} USD</span>
            </div>
            <div className="flex justify-between text-[var(--muted)]">
              <span>Currency</span>
              <span className="font-mono-tabular">USD</span>
            </div>
            <div className="pt-2 border-t border-[var(--border)] flex justify-between text-sm font-bold text-[var(--text)]">
              <span>Total Amount</span>
              <span className="font-mono-tabular text-[var(--accent)]">${itemPrice.toFixed(2)} USD</span>
            </div>
          </div>

          {priceMismatchBlocked && (
            <div
              className="p-3.5 border text-xs text-[var(--text)] rounded-[var(--radius-btn)] flex items-start gap-2.5"
              style={{
                borderColor: 'var(--accent-2)',
                backgroundColor: 'color-mix(in srgb, var(--accent-2) 12%, var(--surface))',
              }}
            >
              <AlertTriangle size={16} className="text-[var(--accent-2)] shrink-0 mt-0.5" />
              <div>
                Checkout paused: Admin price (${itemPrice.toFixed(2)}) does not match static PayPal Hosted Button
                amount (${fixedButtonPrice.toFixed(2)}). Synchronize pricing or configure PayPal Orders API credentials.
              </div>
            </div>
          )}

          {error && (
            <div
              className="p-3.5 border text-xs text-[var(--text)] rounded-[var(--radius-btn)] flex items-start gap-2"
              style={{
                borderColor: 'var(--accent-2)',
                backgroundColor: 'color-mix(in srgb, var(--accent-2) 15%, var(--surface))',
              }}
            >
              <ShieldAlert size={15} className="shrink-0 mt-0.5 text-[var(--accent-2)]" />
              <span>{error}</span>
            </div>
          )}

          {!pendingOrder ? (
            <form onSubmit={handleInitializeOrder} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[var(--muted)] mb-1.5">Full Name / Artist Name</label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Alex Mercer"
                    className="pro-input w-full px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--muted)] mb-1.5">
                    Email Address (for Receipt &amp; Files)
                  </label>
                  <input
                    type="email"
                    required
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="artist@example.com"
                    className="pro-input w-full px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>

              {isBeatCheckout && activeLicense && (
                <div className="border border-[var(--border)] bg-[var(--bg)] rounded-[var(--radius-btn)] p-3.5">
                  <button
                    type="button"
                    onClick={() => setShowFullTerms((v) => !v)}
                    className="text-xs font-semibold text-[var(--text)] hover:text-[var(--accent)] cursor-pointer"
                  >
                    {showFullTerms ? 'Hide License Terms Summary ▴' : 'Inspect License Terms Summary ▾'}
                  </button>
                  {showFullTerms && (
                    <div className="mt-3 space-y-1.5 text-[11px] text-[var(--muted)] leading-relaxed">
                      <div>· Streams: {activeLicense.terms.audio_streams_limit}</div>
                      <div>· Copies: {activeLicense.terms.distributed_copies_limit}</div>
                      <div>
                        · Videos: {activeLicense.terms.monetized_music_videos_limit} (
                        {activeLicense.terms.music_video_views_limit})
                      </div>
                      <div>· Term: {activeLicense.terms.license_term_years}</div>
                      <div>· Credit: {activeLicense.terms.producer_credit}</div>
                      <div>· Publishing: {activeLicense.terms.publishing_splits}</div>
                      <div>· Ownership: {activeLicense.terms.ownership_clause}</div>
                    </div>
                  )}
                </div>
              )}

              <label className="flex items-start gap-2.5 text-xs text-[var(--muted)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  className="mt-0.5 accent-[var(--accent)]"
                />
                <span>
                  I accept the {isBeatCheckout ? `${activeLicense?.name} Agreement` : `${service?.name} Terms`} and
                  confirm my order details.
                </span>
              </label>

              <button
                type="submit"
                disabled={creatingOrder || priceMismatchBlocked}
                className="pro-btn-primary w-full py-3 text-xs font-bold uppercase tracking-wider disabled:opacity-40 cursor-pointer"
              >
                {creatingOrder
                  ? uploadProgress || 'Reserving & Creating Order...'
                  : `Continue to Payment — $${itemPrice.toFixed(2)} USD`}
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              {uploadedCount > 0 && (
                <div
                  className="p-3 border text-xs text-[var(--text)] rounded-[var(--radius-btn)] flex items-center gap-2"
                  style={{
                    borderColor: 'var(--accent)',
                    backgroundColor: 'color-mix(in srgb, var(--accent) 12%, var(--surface))',
                  }}
                >
                  <Check size={14} className="text-[var(--accent)] shrink-0" />
                  <span>
                    {uploadedCount} audio {uploadedCount === 1 ? 'file' : 'files'} securely attached to order{' '}
                    <strong>#{pendingOrder.orderNumber}</strong>.
                  </span>
                </div>
              )}

              {pendingOrder.reservationExpiresAt && (
                <div
                  className="p-3 border text-xs text-[var(--text)] rounded-[var(--radius-btn)] flex items-center gap-2"
                  style={{
                    borderColor: 'var(--accent-2)',
                    backgroundColor: 'color-mix(in srgb, var(--accent-2) 12%, var(--surface))',
                  }}
                >
                  <Clock size={14} className="text-[var(--accent-2)] shrink-0" />
                  <span>
                    Exclusive checkout lock active for 15 minutes (Order <strong>#{pendingOrder.orderNumber}</strong>).
                    Other buyers cannot purchase this beat while your checkout is active.
                  </span>
                </div>
              )}

              <PayPalCheckoutWidget
                clientId={siteConfig.paypal_client_id}
                hostedButtonId={pendingOrder.hostedButtonId}
                ordersApiEnabled={siteConfig.paypal_orders_api_enabled}
                orderNumber={pendingOrder.orderNumber}
                onPaymentVerified={(ordNum, token) => {
                  onOrderCompleted(ordNum, token || pendingOrder.accessToken);
                }}
                onPaymentFailed={(msg) => setError(msg)}
              />
            </div>
          )}

          <div className="pt-2 border-t border-[var(--border)] text-[11px] text-[var(--muted)] flex flex-wrap justify-between gap-2">
            <span>Support: {siteConfig.support_email}</span>
            <span>Guest checkout enabled · Instant order tracking</span>
          </div>
        </div>
      </div>
    </div>
  );
}
