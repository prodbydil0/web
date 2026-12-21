import React, { useState } from 'react';
import type { PublicSiteConfig } from '../types';

export function getSafeSocialHref(raw?: string | null): string {
  const trimmed = (raw || '').trim();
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

function InstagramIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" />
      <circle cx="12" cy="12" r="4.2" />
      <circle cx="17.6" cy="6.4" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function YouTubeIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.2" y="5" width="19.6" height="14" rx="4.2" />
      <path d="M10 9.2l5.2 2.8-5.2 2.8V9.2z" fill="currentColor" stroke="none" />
    </svg>
  );
}

function TelegramIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21.4 4.2L2.8 11.4c-1.1.4-1.1 1.9.1 2.2l4.7 1.5 1.8 5.4c.3.9 1.5 1.1 2.1.4l2.7-2.8 4.8 3.5c.9.6 2.1.1 2.3-.9l2.4-14.9c.2-1.2-.9-2.2-2.3-1.6z" />
      <path d="M7.6 15.1L19.4 6.8" />
    </svg>
  );
}

export function FooterSocialIcons({ siteConfig }: { siteConfig: PublicSiteConfig }) {
  const [notice, setNotice] = useState<string | null>(null);

  const items: Array<{
    key: 'instagram' | 'youtube' | 'telegram';
    label: string;
    href: string;
    hoverColor: string;
    icon: React.ReactNode;
  }> = [
    {
      key: 'instagram',
      label: 'Instagram',
      href: getSafeSocialHref(siteConfig.instagram_url),
      hoverColor: '#F472B6',
      icon: <InstagramIcon />,
    },
    {
      key: 'youtube',
      label: 'YouTube',
      href: getSafeSocialHref(siteConfig.youtube_url),
      hoverColor: '#FF4E4E',
      icon: <YouTubeIcon />,
    },
    {
      key: 'telegram',
      label: 'Telegram',
      href: getSafeSocialHref(siteConfig.telegram_url),
      hoverColor: '#38BDF8',
      icon: <TelegramIcon />,
    },
  ];

  const handleUnsetClick = (label: string) => {
    setNotice(`${label} link isn't set yet.`);
    setTimeout(() => setNotice(null), 2600);
  };

  return (
    <div className="relative flex items-center gap-2.5">
      {items.map((item) =>
        item.href ? (
          <a
            key={item.key}
            href={item.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${siteConfig.brand_name || 'prod.dil0'} on ${item.label}`}
            title={`Follow on ${item.label}`}
            className="footer-social-icon w-9 h-9 rounded-[var(--radius-btn)] border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--text)] inline-flex items-center justify-center"
            style={{ ['--social-hover' as string]: item.hoverColor }}
          >
            {item.icon}
          </a>
        ) : (
          <button
            key={item.key}
            type="button"
            onClick={() => handleUnsetClick(item.label)}
            aria-label={`${item.label} (link not configured yet)`}
            title={`Add your ${item.label} URL in Studio Admin → Footer & Social Links`}
            className="footer-social-icon w-9 h-9 rounded-[var(--radius-btn)] border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] opacity-75 hover:opacity-100 hover:text-[var(--text)] inline-flex items-center justify-center cursor-pointer"
          >
            {item.icon}
          </button>
        ),
      )}

      {notice && (
        <span
          role="status"
          className="absolute bottom-full right-0 mb-2 whitespace-nowrap px-2.5 py-1 text-[11px] rounded-[var(--radius-btn)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] shadow-lg"
        >
          {notice}
        </span>
      )}
    </div>
  );
}
