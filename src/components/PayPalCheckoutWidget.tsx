import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Lock } from 'lucide-react';
import { loadPayPalSdk } from '../lib/paypalSdk';

interface PayPalCheckoutWidgetProps {
  clientId: string;
  hostedButtonId: string;
  ordersApiEnabled: boolean;
  orderNumber: string;
  onPaymentVerified: (orderNumber: string, accessToken?: string) => void;
  onPaymentFailed: (message: string) => void;
}

export function PayPalCheckoutWidget({
  clientId,
  hostedButtonId,
  ordersApiEnabled,
  orderNumber,
  onPaymentVerified,
  onPaymentFailed,
}: PayPalCheckoutWidgetProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [sdkError, setSdkError] = useState<string | null>(null);
  const [sdkReady, setSdkReady] = useState(false);

  useEffect(() => {
    let active = true;
    setSdkError(null);
    setSdkReady(false);

    const mountContainer = containerRef.current;
    if (mountContainer) mountContainer.innerHTML = '';

    loadPayPalSdk(clientId, ordersApiEnabled)
      .then(async () => {
        if (!active || !containerRef.current || !window.paypal) return;
        setSdkReady(true);

        if (ordersApiEnabled && window.paypal.Buttons) {
          await window.paypal
            .Buttons({
              style: { layout: 'vertical', color: 'black', shape: 'rect', label: 'paypal' },
              createOrder: async () => {
                const resp = await fetch('/api/paypal/create-order', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ orderNumber }),
                });
                const data = await resp.json();
                if (!resp.ok) throw new Error(data.error || 'Could not initialize PayPal order.');
                return data.paypalOrderId;
              },
              onApprove: async (data) => {
                const resp = await fetch('/api/paypal/capture-order', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ orderNumber, paypalOrderId: data.orderID }),
                });
                const json = await resp.json();
                if (!resp.ok || !json.verified) {
                  throw new Error(json.error || 'Payment capture could not be verified.');
                }
                onPaymentVerified(orderNumber);
              },
              onError: (err) => {
                onPaymentFailed(err instanceof Error ? err.message : 'PayPal checkout encountered an error.');
              },
            })
            .render(containerRef.current);
        } else if (window.paypal.HostedButtons) {
          await window.paypal
            .HostedButtons({
              hostedButtonId,
            })
            .render(containerRef.current);
        }
      })
      .catch((err) => {
        if (!active) return;
        setSdkError(err instanceof Error ? err.message : 'PayPal SDK unavailable.');
      });

    return () => {
      active = false;
      if (mountContainer) mountContainer.innerHTML = '';
    };
  }, [clientId, hostedButtonId, ordersApiEnabled, orderNumber, onPaymentVerified, onPaymentFailed]);

  return (
    <div className="border border-[var(--border)] bg-[var(--surface-alt)] p-4 rounded-[var(--radius-card)]">
      <div className="flex items-center justify-between text-xs text-[var(--muted)] mb-3">
        <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text)]">
          <Lock size={13} className="text-[var(--accent)]" />
          PayPal Secure Checkout
        </span>
        <span className="font-mono-tabular text-[11px]">{orderNumber}</span>
      </div>

      {!sdkReady && !sdkError && (
        <div className="py-6 text-center text-xs text-[var(--muted)]">Loading PayPal checkout...</div>
      )}

      {sdkError && (
        <div className="p-3 border border-[var(--accent-2)] bg-[var(--surface)] text-xs text-[var(--text)] flex items-start gap-2 rounded-[var(--radius-btn)]">
          <AlertCircle size={15} className="shrink-0 mt-0.5 text-[var(--accent-2)]" />
          <div>{sdkError}</div>
        </div>
      )}

      <div
        id={`paypal-container-${hostedButtonId}`}
        ref={containerRef}
        className="min-h-[48px] bg-white p-2 rounded-[var(--radius-btn)]"
      />

      {!ordersApiEnabled && (
        <p className="mt-3 text-[11px] leading-relaxed text-[var(--muted)]">
          After PayPal confirms your payment via verified webhook, your PDF receipt and downloads unlock automatically on
          order <strong className="text-[var(--text)]">#{orderNumber}</strong>.
        </p>
      )}
    </div>
  );
}
