let sdkLoadPromise: Promise<void> | null = null;
let loadedKey = '';

declare global {
  interface Window {
    paypal?: {
      HostedButtons?: (config: { hostedButtonId: string }) => {
        render: (selector: string | HTMLElement) => Promise<void>;
      };
      Buttons?: (config: {
        createOrder: () => Promise<string>;
        onApprove: (data: { orderID: string }) => Promise<void>;
        onError?: (err: unknown) => void;
        style?: Record<string, unknown>;
      }) => {
        render: (selector: string | HTMLElement) => Promise<void>;
      };
    };
  }
}

export function loadPayPalSdk(clientId: string, includeButtonsComponent: boolean): Promise<void> {
  const components = includeButtonsComponent ? 'buttons,hosted-buttons' : 'hosted-buttons';
  const key = `${clientId}:${components}`;

  if (window.paypal && loadedKey === key) {
    return Promise.resolve();
  }
  if (sdkLoadPromise && loadedKey === key) {
    return sdkLoadPromise;
  }

  loadedKey = key;
  sdkLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-proddil0-paypal="true"]');
    if (existing) {
      if (window.paypal) {
        resolve();
        return;
      }
      existing.remove();
    }

    const script = document.createElement('script');
    script.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(
      clientId,
    )}&components=${components}&disable-funding=venmo&currency=USD`;
    script.async = true;
    script.dataset.proddil0Paypal = 'true';
    script.onload = () => resolve();
    script.onerror = () => {
      sdkLoadPromise = null;
      reject(new Error('Failed to load PayPal SDK. Check network connection or ad-blockers.'));
    };
    document.head.appendChild(script);
  });

  return sdkLoadPromise;
}
