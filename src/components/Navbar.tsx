import React from 'react';
import { Menu, X } from 'lucide-react';
import type { PublicSiteConfig } from '../types';

export type AppRoute = 'home' | 'services' | 'orders' | 'admin';

interface NavbarProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute, hash?: string) => void;
  siteConfig: PublicSiteConfig;
}

/**
 * Pure Client Storefront Navigation Bar (Zero Admin Links Exposed to Clients).
 * Follows the 3-Zone Top Bar Contract: [Brand Wordmark] — [4 Text Links] — [1 Primary CTA].
 */
export function Navbar({ activeRoute, onNavigate, siteConfig }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const handleNav = (route: AppRoute, hash?: string) => {
    setMobileOpen(false);
    onNavigate(route, hash);
  };

  return (
    <>
      {siteConfig.announcement_enabled === 'true' && siteConfig.announcement_text && (
        <div
          className="no-print border-b border-[var(--border)] px-4 py-2 text-center text-[11px] font-mono-tabular flex items-center justify-center gap-3"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--accent) 10%, var(--bg))',
            color: 'var(--text)',
          }}
        >
          <span className="truncate">{siteConfig.announcement_text}</span>
          {siteConfig.announcement_link_label && (
            <button
              type="button"
              onClick={() => handleNav('home', 'catalog')}
              className="underline underline-offset-2 font-semibold text-[var(--accent)] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {siteConfig.announcement_link_label}
            </button>
          )}
        </div>
      )}

      <header
        className="no-print sticky top-0 z-40 border-b border-[var(--border)] backdrop-blur-md"
        style={{ backgroundColor: 'color-mix(in srgb, var(--bg) 88%, transparent)' }}
      >
        <div className="max-w-[1280px] mx-auto px-5 md:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            onClick={() => handleNav('home')}
            className="font-display text-lg font-extrabold tracking-tight text-[var(--text)] whitespace-nowrap shrink-0 hover:text-[var(--accent)] transition-colors cursor-pointer"
          >
            {siteConfig.brand_name || 'prod.dil0'}
          </button>

          {/* Zone 2: 4 concise single-line text nav links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[var(--muted)]">
            <button
              onClick={() => handleNav('home', 'catalog')}
              data-active={activeRoute === 'home'}
              className={`pro-nav-link whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeRoute === 'home' ? 'text-[var(--text)]' : 'hover:text-[var(--text)]'
              }`}
            >
              {siteConfig.nav_catalog_label || 'Catalog'}
            </button>
            <button
              onClick={() => handleNav('home', 'licenses')}
              className="pro-nav-link whitespace-nowrap shrink-0 transition-colors cursor-pointer hover:text-[var(--text)]"
            >
              {siteConfig.nav_licenses_label || 'Licenses'}
            </button>
            <button
              onClick={() => handleNav('services')}
              data-active={activeRoute === 'services'}
              className={`pro-nav-link whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeRoute === 'services' ? 'text-[var(--text)]' : 'hover:text-[var(--text)]'
              }`}
            >
              {siteConfig.nav_services_label || 'Services'}
            </button>
            <button
              onClick={() => handleNav('orders')}
              data-active={activeRoute === 'orders'}
              className={`pro-nav-link whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeRoute === 'orders' ? 'text-[var(--text)]' : 'hover:text-[var(--text)]'
              }`}
            >
              {siteConfig.nav_orders_label || 'Orders'}
            </button>
          </nav>

          {/* Zone 3: 1 primary client CTA */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => handleNav('home', 'catalog')}
              className="pro-btn-primary hidden md:inline-flex items-center px-4 py-2 text-xs font-bold tracking-wide whitespace-nowrap shrink-0 cursor-pointer"
            >
              {siteConfig.nav_cta_label || 'Browse Beats'}
            </button>

            <button
              onClick={() => setMobileOpen((v) => !v)}
              className="md:hidden p-2.5 text-[var(--text)] border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-btn)]"
              aria-label="Toggle navigation menu"
            >
              {mobileOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="md:hidden border-t border-[var(--border)] bg-[var(--surface)] px-5 py-4 flex flex-col gap-3">
            <button
              onClick={() => handleNav('home', 'catalog')}
              className="text-left py-2 text-sm text-[var(--text)] border-b border-[var(--border)]"
            >
              {siteConfig.nav_catalog_label || 'Catalog'}
            </button>
            <button
              onClick={() => handleNav('home', 'licenses')}
              className="text-left py-2 text-sm text-[var(--text)] border-b border-[var(--border)]"
            >
              {siteConfig.nav_licenses_label || 'Licenses'}
            </button>
            <button
              onClick={() => handleNav('services')}
              className="text-left py-2 text-sm text-[var(--text)] border-b border-[var(--border)]"
            >
              {siteConfig.nav_services_label || 'Services'}
            </button>
            <button
              onClick={() => handleNav('orders')}
              className="text-left py-2 text-sm font-semibold text-[var(--accent)]"
            >
              {siteConfig.nav_orders_label || 'Orders'}
            </button>
          </div>
        )}
      </header>
    </>
  );
}
