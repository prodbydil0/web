import React, { useState, useEffect, useCallback } from 'react';
import {
  Download,
  FileText,
  Printer,
  RefreshCw,
  Upload,
  Search,
  AlertCircle,
  Mail,
} from 'lucide-react';
import type { CustomerUpload, Order, ServiceProject } from '../types';
import { SERVICE_ORDER_STATUSES } from '../types';

interface OrderLookupPageProps {
  initialOrderNumber?: string;
  initialToken?: string;
  supportEmail: string;
  brandName?: string;
}

interface LookupPayload {
  accessToken: string;
  order: Order & {
    beat_bpm?: number;
    beat_key?: string;
    beat_cover_url?: string;
    license_slug?: string;
    file_formats?: string;
  };
  receipt: { receipt_number: string; issued_at: string } | null;
  emailReceipt?: {
    status: string;
    recipient_email: string;
    sent_at: string | null;
    provider: string;
    subject: string;
  } | null;
  socialLinks?: {
    instagram_url?: string;
    youtube_url?: string;
    beatstars_url?: string;
  };
  entitlement: {
    token: string;
    expires_at: string;
    download_count: number;
    max_downloads: number;
    mp3_url: string;
    wav_url: string;
    zip_url: string;
  } | null;
  serviceProject: ServiceProject | null;
  uploads: CustomerUpload[];
  supportEmail: string;
}

export function OrderLookupPage({
  initialOrderNumber,
  initialToken,
  supportEmail,
  brandName = 'prod.dil0',
}: OrderLookupPageProps) {
  const [orderNumberInput, setOrderNumberInput] = useState(initialOrderNumber || '');
  const [emailInput, setEmailInput] = useState('');
  const [tokenInput, setTokenInput] = useState(initialToken || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<LookupPayload | null>(null);

  const [uploading, setUploading] = useState(false);
  const [uploadRole, setUploadRole] = useState<'vocal_stems' | 'instrumental' | 'reference'>('vocal_stems');
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const [regenBusy, setRegenBusy] = useState(false);
  const [emailPreviewHtml, setEmailPreviewHtml] = useState<string | null>(null);
  const [emailPreviewLoading, setEmailPreviewLoading] = useState(false);
  const [showEmailPreview, setShowEmailPreview] = useState(false);

  const toggleEmailReceiptPreview = async () => {
    if (!data) return;
    if (showEmailPreview) {
      setShowEmailPreview(false);
      return;
    }
    setShowEmailPreview(true);
    if (emailPreviewHtml) return;
    setEmailPreviewLoading(true);
    try {
      const resp = await fetch(
        `/api/orders/${encodeURIComponent(data.order.order_number)}/receipt.html?token=${encodeURIComponent(
          data.accessToken,
        )}&format=json`,
      );
      if (resp.ok) {
        const json = await resp.json();
        setEmailPreviewHtml(json.html || '');
      }
    } finally {
      setEmailPreviewLoading(false);
    }
  };

  const fetchOrder = useCallback(async (ordNum: string, email: string, token: string) => {
    if (!ordNum.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/orders/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderNumber: ordNum.trim(), email: email.trim(), token: token.trim() }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        setError(json.error || 'Could not retrieve order.');
        setData(null);
        return;
      }
      setData(json);
      setEmailPreviewHtml(null);
      setShowEmailPreview(false);
      if (json.accessToken) setTokenInput(json.accessToken);
    } catch {
      setError('Network error while looking up order.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialOrderNumber && initialToken) {
      setOrderNumberInput(initialOrderNumber);
      setTokenInput(initialToken);
      fetchOrder(initialOrderNumber, '', initialToken);
    }
  }, [initialOrderNumber, initialToken, fetchOrder]);

  const handleRegenerateLinks = async () => {
    if (!data) return;
    setRegenBusy(true);
    try {
      const resp = await fetch(`/api/orders/${encodeURIComponent(data.order.order_number)}/regenerate-download`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: data.accessToken }),
      });
      const json = await resp.json();
      if (resp.ok) {
        setData((prev) => (prev ? { ...prev, entitlement: { ...prev.entitlement!, ...json } } : prev));
      }
    } finally {
      setRegenBusy(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !data) return;
    setUploading(true);
    setUploadMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('fileRole', uploadRole);
      fd.append('token', data.accessToken);

      const resp = await fetch(`/api/orders/${encodeURIComponent(data.order.order_number)}/service-files`, {
        method: 'POST',
        body: fd,
      });
      const json = await resp.json();
      if (!resp.ok) {
        setUploadMsg(json.error || 'Upload failed.');
      } else {
        setUploadMsg(`Uploaded "${file.name}" successfully.`);
        await fetchOrder(data.order.order_number, '', data.accessToken);
      }
    } catch {
      setUploadMsg('Network error during file upload.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  return (
    <div className="max-w-[1120px] mx-auto px-5 md:px-8 py-12 space-y-10 pb-32 animate-reveal-up">
      {/* Lookup Bar */}
      <section className="no-print border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-6 md:p-8">
        <div className="text-xs font-mono-tabular uppercase tracking-widest text-[var(--accent)]">
          Customer Library &amp; Order Recovery
        </div>
        <h1 className="font-display text-2xl md:text-3xl font-bold text-[var(--text)] mt-1">
          Orders, Receipts &amp; Digital Delivery
        </h1>
        <p className="text-sm text-[var(--muted)] mt-2 max-w-2xl">
          Retrieve your purchase receipt, download untagged stems and PDF license agreements, or upload stems and track
          your Mix &amp; Master or Custom Beat project.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            fetchOrder(orderNumberInput, emailInput, tokenInput);
          }}
          className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-3"
        >
          <input
            type="text"
            value={orderNumberInput}
            onChange={(e) => setOrderNumberInput(e.target.value)}
            placeholder="Order Number (e.g. DIL0-2026-000001)"
            required
            className="pro-input px-4 py-2.5 text-sm font-mono-tabular"
          />
          <input
            type="email"
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            placeholder="Purchase Email Address"
            required={!tokenInput}
            className="pro-input px-4 py-2.5 text-sm"
          />
          <button
            type="submit"
            disabled={loading}
            className="pro-btn-primary inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-bold uppercase tracking-wider cursor-pointer"
          >
            <Search size={14} />
            {loading ? 'Searching...' : 'Access Order'}
          </button>
        </form>

        {error && (
          <div
            className="mt-4 p-3 border text-xs text-[var(--text)] rounded-[var(--radius-btn)] flex items-center gap-2"
            style={{
              borderColor: 'var(--accent-2)',
              backgroundColor: 'color-mix(in srgb, var(--accent-2) 15%, var(--surface))',
            }}
          >
            <AlertCircle size={15} className="text-[var(--accent-2)]" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {data && (
        <div className="space-y-8">
          {/* Payment Pending Notice */}
          {data.order.payment_status !== 'paid' && (
            <div
              className="p-5 border text-sm text-[var(--text)] rounded-[var(--radius-card)]"
              style={{
                borderColor: 'var(--accent-2)',
                backgroundColor: 'color-mix(in srgb, var(--accent-2) 12%, var(--surface))',
              }}
            >
              <strong>Order #{data.order.order_number}</strong> has status:{' '}
              <span className="font-mono-tabular uppercase">{data.order.payment_status}</span>. Receipts, downloads,
              and license agreements are generated strictly after server-side payment verification.
            </div>
          )}

          {/* Digital Delivery Panel for Paid Beat Licenses */}
          {data.order.payment_status === 'paid' && data.order.item_type === 'beat_license' && (
            <section className="no-print border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-6 md:p-8 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-mono-tabular text-[var(--accent)] uppercase tracking-wider">
                    Verified Digital Delivery
                  </div>
                  <h2 className="font-display text-xl font-bold text-[var(--text)] mt-1">
                    {data.order.beat_title} — {data.order.license_name}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={handleRegenerateLinks}
                  disabled={regenBusy}
                  className="pro-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs cursor-pointer"
                >
                  <RefreshCw size={13} className={regenBusy ? 'animate-spin' : ''} />
                  Regenerate Temporary Links
                </button>
              </div>

              {data.entitlement ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <a
                    href={data.entitlement.mp3_url}
                    className="pro-btn-secondary flex items-center justify-between px-4 py-3 text-xs font-semibold"
                  >
                    <span>Untagged MP3</span>
                    <Download size={15} className="text-[var(--accent)]" />
                  </a>
                  <a
                    href={data.entitlement.wav_url}
                    className="pro-btn-secondary flex items-center justify-between px-4 py-3 text-xs font-semibold"
                  >
                    <span>Untagged WAV</span>
                    <Download size={15} className="text-[var(--accent)]" />
                  </a>
                  <a
                    href={data.entitlement.zip_url}
                    className="pro-btn-secondary flex items-center justify-between px-4 py-3 text-xs font-semibold"
                  >
                    <span>Trackout Stems ZIP</span>
                    <Download size={15} className="text-[var(--accent)]" />
                  </a>
                  <a
                    href={`/api/orders/${encodeURIComponent(data.order.order_number)}/license.pdf?token=${encodeURIComponent(
                      data.accessToken,
                    )}`}
                    className="pro-btn-primary flex items-center justify-between px-4 py-3 text-xs font-bold"
                  >
                    <span>License Agreement PDF</span>
                    <FileText size={15} />
                  </a>
                </div>
              ) : (
                <div className="text-xs text-[var(--muted)]">No active download entitlement found.</div>
              )}

              {data.entitlement && (
                <div className="text-[11px] font-mono-tabular text-[var(--muted)]">
                  Downloads used: {data.entitlement.download_count}/{data.entitlement.max_downloads} · Link expires:{' '}
                  {new Date(data.entitlement.expires_at).toUTCString()}
                </div>
              )}
            </section>
          )}

          {/* Service Project Tracking & File Upload */}
          {data.order.payment_status === 'paid' && data.serviceProject && (
            <section className="no-print border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-6 md:p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-mono-tabular text-[var(--accent)] uppercase tracking-wider">
                    Service Project Fulfillment
                  </div>
                  <h2 className="font-display text-xl font-bold text-[var(--text)] mt-1">
                    {data.serviceProject.service_slug === 'mix_master'
                      ? `Mix & Master — ${data.serviceProject.song_title || 'Project'}`
                      : `Custom Beat Lease — ${data.serviceProject.preferred_genre || 'Bespoke Production'}`}
                  </h2>
                </div>
                <div className="px-3 py-1.5 border border-[var(--accent)] rounded-[var(--radius-btn)] text-xs font-mono-tabular text-[var(--accent)]">
                  Status: {data.serviceProject.status}
                </div>
              </div>

              {/* Status Pipeline */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {SERVICE_ORDER_STATUSES.slice(0, 8).map((st) => {
                  const active = data.serviceProject?.status === st;
                  return (
                    <div
                      key={st}
                      style={
                        active
                          ? {
                              borderColor: 'var(--accent)',
                              backgroundColor: 'color-mix(in srgb, var(--accent) 12%, var(--surface))',
                              color: 'var(--accent)',
                            }
                          : undefined
                      }
                      className={`p-2.5 border rounded-[var(--radius-btn)] text-[11px] font-mono-tabular ${
                        active ? '' : 'border-[var(--border)] bg-[var(--bg)] text-[var(--muted)]'
                      }`}
                    >
                      {st}
                    </div>
                  );
                })}
              </div>

              {data.serviceProject.admin_notes && (
                <div className="p-4 bg-[var(--bg)] border border-[var(--border)] rounded-[var(--radius-btn)] text-xs text-[var(--text)]">
                  <div className="text-[var(--muted)] font-semibold mb-1">Producer Notes:</div>
                  {data.serviceProject.admin_notes}
                </div>
              )}

              {data.serviceProject.completed_deliverable_path && (
                <div
                  className="p-4 border border-[var(--accent)] rounded-[var(--radius-btn)] flex flex-wrap items-center justify-between gap-4"
                  style={{ backgroundColor: 'color-mix(in srgb, var(--accent) 10%, var(--surface))' }}
                >
                  <div className="text-xs text-[var(--text)]">
                    <strong>Final Project Deliverable Ready</strong> — Uploaded by {brandName}
                  </div>
                  <a
                    href={`/api/orders/${encodeURIComponent(data.order.order_number)}/deliverable?token=${encodeURIComponent(
                      data.accessToken,
                    )}`}
                    className="pro-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-bold"
                  >
                    <Download size={14} />
                    Download Completed Deliverable
                  </a>
                </div>
              )}

              {/* Upload Stems / References */}
              <div className="border-t border-[var(--border)] pt-5 space-y-3">
                <div className="text-xs font-semibold text-[var(--text)]">
                  Submit Vocal Stems, Instrumental, or Reference Files
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <select
                    value={uploadRole}
                    onChange={(e) => setUploadRole(e.target.value as never)}
                    className="pro-input px-3 py-2 text-xs"
                  >
                    <option value="vocal_stems">Vocal Stems (WAV / ZIP)</option>
                    <option value="instrumental">Instrumental Track</option>
                    <option value="reference">Reference Track</option>
                  </select>
                  <label className="pro-btn-secondary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold cursor-pointer">
                    <Upload size={14} className="text-[var(--accent)]" />
                    <span>{uploading ? 'Uploading...' : 'Select File to Upload'}</span>
                    <input
                      type="file"
                      disabled={uploading}
                      onChange={handleFileUpload}
                      accept=".wav,.mp3,.zip,.flac,.aiff,.aif,.m4a"
                      className="hidden"
                    />
                  </label>
                </div>
                {uploadMsg && <div className="text-xs text-[var(--accent)]">{uploadMsg}</div>}

                {data.uploads.length > 0 && (
                  <div className="mt-3 space-y-1.5">
                    {data.uploads.map((u) => (
                      <div
                        key={u.id}
                        className="flex items-center justify-between px-3 py-2 bg-[var(--bg)] border border-[var(--border)] rounded-[var(--radius-btn)] text-xs"
                      >
                        <span className="text-[var(--text)] truncate">
                          {u.original_filename}{' '}
                          <span className="text-[var(--muted)] font-mono-tabular">({u.file_role})</span>
                        </span>
                        <span className="font-mono-tabular text-[var(--muted)] shrink-0">
                          {(u.size_bytes / (1024 * 1024)).toFixed(2)} MB · {u.uploaded_by}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* On-Site prod.dil0 Purchase Receipt (matches the emailed HTML receipt) */}
          {data.order.payment_status === 'paid' && (() => {
            const isBeat = data.order.item_type === 'beat_license';
            const subtotal = Number(data.order.subtotal_usd || 0);
            const discount = Number(data.order.discount_usd || 0);
            const tax = Number(data.order.tax_usd || 0);
            const total = Number(data.order.total_usd || 0);
            const licenseLabel = String(data.order.license_name || (data.order.license_slug === 'exclusive_lease' ? 'Exclusive' : 'Basic'))
              .replace(/\s+license$/i, '')
              .trim();
            const orderDate = new Date(data.order.paid_at || data.order.created_at).toLocaleString('en-US', {
              year: 'numeric',
              month: 'long',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
              timeZone: 'UTC',
              timeZoneName: 'short',
            });
            const paymentMethod = data.order.payment_method === 'paypal' ? 'PayPal' : 'Demo Simulation';
            const txRef = data.order.paypal_capture_id || data.order.paypal_order_id || 'VERIFIED';
            const safeSupportEmail = data.supportEmail || supportEmail;
            const licensePdfUrl = `/api/orders/${encodeURIComponent(data.order.order_number)}/license.pdf?token=${encodeURIComponent(
              data.accessToken,
            )}`;
            const receiptPdfUrl = `/api/orders/${encodeURIComponent(data.order.order_number)}/receipt.pdf?token=${encodeURIComponent(
              data.accessToken,
            )}`;
            const socialItems = [
              { label: 'Instagram', url: data.socialLinks?.instagram_url },
              { label: 'YouTube', url: data.socialLinks?.youtube_url },
              { label: 'BeatStars', url: data.socialLinks?.beatstars_url },
            ].filter((item) => Boolean(item.url));

            return (
              <section className="space-y-4">
                {/* Action & Email Status Bar */}
                <div className="no-print flex flex-wrap items-center justify-between gap-3 px-4 py-3 border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] text-xs">
                  <div className="flex items-center gap-2 text-[var(--muted)]">
                    <Mail size={14} className="text-[var(--accent)] shrink-0" />
                    {data.emailReceipt?.status === 'sent' ? (
                      <span>
                        Receipt emailed to <strong className="text-[var(--text)]">{data.emailReceipt.recipient_email}</strong>
                      </span>
                    ) : data.emailReceipt?.status === 'failed' ? (
                      <span>
                        Email delivery pending for <strong className="text-[var(--text)]">{data.emailReceipt.recipient_email}</strong> — your receipt below is ready.
                      </span>
                    ) : (
                      <span>
                        Receipt ready for <strong className="text-[var(--text)]">{data.order.customer_email}</strong> (add an email provider key on the server for inbox delivery).
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={toggleEmailReceiptPreview}
                      className="pro-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold cursor-pointer"
                    >
                      <Mail size={13} />
                      {showEmailPreview ? 'Show Styled Receipt' : 'View Email Copy'}
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="pro-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold cursor-pointer"
                    >
                      <Printer size={13} />
                      Print
                    </button>
                    <a
                      href={receiptPdfUrl}
                      className="pro-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold"
                    >
                      <Download size={13} />
                      PDF Receipt
                    </a>
                  </div>
                </div>

                {showEmailPreview ? (
                  <div className="max-w-[640px] mx-auto bg-white border border-[#DCDCDC] rounded-[var(--radius-card)] overflow-hidden shadow-xl">
                    {emailPreviewLoading ? (
                      <div className="p-10 text-center text-sm text-[#555555]">Loading email receipt preview...</div>
                    ) : (
                      <iframe
                        sandbox=""
                        title="Email receipt preview"
                        srcDoc={emailPreviewHtml || ''}
                        className="w-full h-[780px] border-0 bg-white block"
                      />
                    )}
                  </div>
                ) : (
                  <div className="max-w-[600px] mx-auto bg-[#ffffff] text-[#111111] shadow-2xl overflow-hidden font-sans">
                    {/* Black Brand Header */}
                    <div className="bg-[#000000] text-[#ffffff] px-8 py-5 text-[22px] font-black tracking-[-0.5px]">
                      {brandName}
                    </div>

                    {/* Hero Confirmation */}
                    <div className="px-8 pt-11 pb-7">
                      <h3 className="text-[40px] sm:text-[44px] leading-none font-black tracking-[-1.5px] mb-4">
                        {isBeat ? (
                          <>
                            Your beat
                            <br />
                            is ready.
                          </>
                        ) : (
                          <>
                            Your order
                            <br />
                            is confirmed.
                          </>
                        )}
                      </h3>
                      <p className="text-[16px] leading-relaxed mb-7 text-[#111111]">
                        Thanks, {data.order.customer_name}. Your payment went through.
                      </p>
                      {isBeat && data.entitlement && (
                        <a
                          href={data.entitlement.zip_url}
                          className="inline-block bg-[#000000] text-[#ffffff] font-bold text-[16px] px-9 py-4 rounded-[40px] hover:bg-[#222222] transition-colors"
                        >
                          Download your files
                        </a>
                      )}
                    </div>

                    {/* Item Row */}
                    <div className="px-8">
                      <div className="border-t-2 border-[#000000] border-b border-b-[#dddddd] py-5 flex items-start gap-4">
                        {isBeat && data.order.beat_cover_url && (
                          <img
                            src={data.order.beat_cover_url}
                            alt="Cover art"
                            className="w-[72px] h-[72px] object-cover bg-[#000000] shrink-0"
                          />
                        )}
                        <div className="flex-1 min-w-0 text-[14px] leading-relaxed">
                          <div className="font-bold text-[17px] text-[#111111]">
                            {isBeat
                              ? data.order.beat_title || 'Instrumental'
                              : data.order.service_slug === 'mix_master'
                                ? 'Mix & Master Service'
                                : 'Custom Beat Lease'}
                          </div>
                          <div className="text-[#707070]">
                            {isBeat ? (
                              <>
                                {licenseLabel} license
                                <br />
                                {data.order.beat_bpm || 140} BPM, {data.order.beat_key || 'C Minor'}
                                <br />
                                {data.order.file_formats || 'Untagged MP3 · WAV · Trackout Stems (ZIP)'}
                              </>
                            ) : data.order.service_slug === 'mix_master' ? (
                              'Mixing & Mastering Engineering'
                            ) : (
                              'Bespoke Instrumental Production'
                            )}
                          </div>
                        </div>
                        <div className="text-[16px] font-bold text-[#111111] font-mono-tabular shrink-0">
                          ${subtotal.toFixed(2)}
                        </div>
                      </div>
                    </div>

                    {/* Totals (Discount row hidden when there is no discount) */}
                    <div className="px-8 pt-4 pb-8 text-[14px] leading-[2]">
                      <div className="flex justify-between">
                        <span className="text-[#707070]">Subtotal</span>
                        <span className="font-mono-tabular">${subtotal.toFixed(2)}</span>
                      </div>
                      {discount > 0 && (
                        <div className="flex justify-between">
                          <span className="text-[#707070]">Discount</span>
                          <span className="font-mono-tabular">-${discount.toFixed(2)}</span>
                        </div>
                      )}
                      {tax > 0 && (
                        <div className="flex justify-between">
                          <span className="text-[#707070]">Tax</span>
                          <span className="font-mono-tabular">${tax.toFixed(2)}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-[20px] font-black pt-1">
                        <span>Total paid</span>
                        <span className="font-mono-tabular">${total.toFixed(2)} USD</span>
                      </div>
                    </div>

                    {/* Order Details Block */}
                    <div className="bg-[#f5f5f5] px-8 py-7 text-[14px] leading-[1.8]">
                      <div className="font-bold text-[16px]">Order details</div>
                      <div>Order number: {data.order.order_number}</div>
                      <div>Date: {orderDate}</div>
                      <div>Payment method: {paymentMethod}</div>
                      <div>Transaction ID: {txRef}</div>
                      <div>Billed to: {data.order.customer_email}</div>
                    </div>

                    {/* License Section */}
                    {isBeat && (
                      <div className="px-8 py-7 text-[14px] leading-[1.6]">
                        <div className="font-bold text-[16px]">Your license</div>
                        <div>Read what you can do with this beat before you release your song.</div>
                        <a
                          href={licensePdfUrl}
                          className="text-[#000000] font-bold underline hover:opacity-75"
                        >
                          Download license agreement (PDF)
                        </a>
                        <div className="mt-4">
                          Credit the producer as: <strong>prod. dil0</strong>
                        </div>
                      </div>
                    )}

                    {/* Black Footer */}
                    <div className="bg-[#000000] text-[#aaaaaa] px-8 py-7 text-[12px] leading-[1.8]">
                      Questions about your order? Reply to this email or write to{' '}
                      <a href={`mailto:${safeSupportEmail}`} className="text-[#ffffff] underline">
                        {safeSupportEmail}
                      </a>
                      .
                      {socialItems.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-4">
                          {socialItems.map((item) => (
                            <a
                              key={item.label}
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#ffffff] underline"
                            >
                              {item.label}
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </section>
            );
          })()}
        </div>
      )}
    </div>
  );
}
