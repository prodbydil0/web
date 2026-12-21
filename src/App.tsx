import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Play,
  Pause,
  Search,
  ArrowUpRight,
  Check,
  Sliders,
  Disc3,
  AudioWaveform,
  Info,
} from 'lucide-react';
import type { Beat, LicenseConfig, PendingServiceFile, PublicSiteConfig, ServiceConfig } from './types';
import { AudioPlayerProvider, useAudioPlayer } from './lib/audioContext';
import { Navbar, type AppRoute } from './components/Navbar';
import { AudioPlayerBar } from './components/AudioPlayerBar';
import { CheckoutModal } from './components/CheckoutModal';
import { ServicesPage } from './components/ServicesPage';
import { OrderLookupPage } from './components/OrderLookupPage';
import { AdminDashboard } from './components/AdminDashboard';
import { TrackDetailDrawer } from './components/TrackDetailDrawer';
import { StoreFX, WaveAndSteps } from './components/StoreFX';
import { FooterSocialIcons } from './components/SocialIcons';

function getVisitorSessionId(): string {
  const key = 'proddil0_visitor_sid';
  try {
    let sid = localStorage.getItem(key);
    if (!sid || !/^[a-zA-Z0-9_-]{8,128}$/.test(sid)) {
      sid = `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
      localStorage.setItem(key, sid);
    }
    return sid;
  } catch {
    return `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  }
}

function detectDeviceType(): 'mobile' | 'tablet' | 'desktop' {
  const w = window.innerWidth;
  if (w < 640) return 'mobile';
  if (w < 1024) return 'tablet';
  return 'desktop';
}

function getSessionToken(): string {
  const key = 'proddil0_checkout_session';
  let tok = sessionStorage.getItem(key);
  if (!tok) {
    tok = `${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
    sessionStorage.setItem(key, tok);
  }
  return tok;
}

function resolveInitialRoute(): {
  route: AppRoute;
  orderNumber?: string;
  orderToken?: string;
  trackSlug?: string;
} {
  const path = window.location.pathname;
  const params = new URLSearchParams(window.location.search);
  if (path.startsWith('/studio-admin') || path.startsWith('/admin')) return { route: 'admin' };
  if (path.startsWith('/services')) return { route: 'services' };
  if (path.startsWith('/orders')) {
    const parts = path.split('/').filter(Boolean);
    return {
      route: 'orders',
      orderNumber: parts[1] ? decodeURIComponent(parts[1]) : undefined,
      orderToken: params.get('token') || undefined,
    };
  }
  return { route: 'home', trackSlug: params.get('track') || undefined };
}

function StorefrontContent() {
  const initial = useMemo(() => resolveInitialRoute(), []);
  const [route, setRoute] = useState<AppRoute>(initial.route);
  const [orderLookupInit, setOrderLookupInit] = useState<{ orderNumber?: string; token?: string }>({
    orderNumber: initial.orderNumber,
    token: initial.orderToken,
  });

  const [siteConfig, setSiteConfig] = useState<PublicSiteConfig | null>(null);
  const [draftTheme, setDraftTheme] = useState<Record<string, string> | null>(null);
  const [licenses, setLicenses] = useState<LicenseConfig[]>([]);
  const [services, setServices] = useState<ServiceConfig[]>([]);
  const [beats, setBeats] = useState<Beat[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [genreFilter, setGenreFilter] = useState('all');
  const [bpmFilter, setBpmFilter] = useState<'all' | 'under135' | '135_145' | '145plus'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'bpm_asc' | 'bpm_desc' | 'title'>('newest');
  const [inspectedBeat, setInspectedBeat] = useState<Beat | null>(null);

  const [checkoutState, setCheckoutState] = useState<{
    open: boolean;
    beat?: Beat | null;
    licenseSlug?: 'basic_lease' | 'exclusive_lease';
    service?: ServiceConfig | null;
    serviceDetails?: Record<string, string>;
    serviceFiles?: PendingServiceFile[];
  }>({ open: false });

  const sessionToken = useMemo(() => getSessionToken(), []);
  const { currentBeat, isPlaying, playBeat, setPlaylist } = useAudioPlayer();

  const loadData = useCallback(async () => {
    try {
      setLoadError(null);
      const [cfgResp, beatsResp] = await Promise.all([fetch('/api/config'), fetch('/api/beats')]);
      if (!cfgResp.ok || !beatsResp.ok) throw new Error('Failed to load catalog.');
      const cfgJson = await cfgResp.json();
      const beatsJson = await beatsResp.json();
      setSiteConfig(cfgJson.site);
      setDraftTheme(null);
      setLicenses(cfgJson.licenses || []);
      setServices(cfgJson.services || []);
      const fetchedBeats: Beat[] = beatsJson.beats || [];
      setBeats(fetchedBeats);
      setPlaylist(fetchedBeats);

      if (initial.trackSlug) {
        const matched = fetchedBeats.find((b) => b.slug === initial.trackSlug);
        if (matched) setInspectedBeat(matched);
      }
    } catch {
      setLoadError('Unable to reach catalog API.');
    } finally {
      setLoading(false);
    }
  }, [setPlaylist, initial.trackSlug]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const onPopState = () => {
      const next = resolveInitialRoute();
      setRoute(next.route);
      if (next.orderNumber) setOrderLookupInit({ orderNumber: next.orderNumber, token: next.orderToken });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Track real storefront visitors for the Admin Live Visitors Earth globe (never tracks admin routes)
  useEffect(() => {
    if (route === 'admin') return;
    const sendVisit = () => {
      if (document.visibilityState === 'hidden') return;
      const pathNow = window.location.pathname || '/';
      if (pathNow.startsWith('/studio-admin') || pathNow.startsWith('/admin')) return;
      fetch('/api/analytics/visit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: getVisitorSessionId(),
          pagePath: pathNow,
          referrer: document.referrer || '',
          deviceType: detectDeviceType(),
        }),
      }).catch(() => {});
    };

    sendVisit();
    const timer = window.setInterval(sendVisit, 90_000);
    return () => window.clearInterval(timer);
  }, [route]);

  const effectiveConfig: PublicSiteConfig | null = useMemo(() => {
    if (!siteConfig) return null;
    if (!draftTheme) return siteConfig;
    return { ...siteConfig, ...draftTheme } as PublicSiteConfig;
  }, [siteConfig, draftTheme]);

  // Apply Shopify-style Theme CSS variables dynamically across document root
  useEffect(() => {
    if (!effectiveConfig) return;
    const root = document.documentElement;
    root.style.setProperty('--bg', effectiveConfig.bg_color || '#040D09');
    root.style.setProperty('--surface', effectiveConfig.surface_color || '#081811');
    root.style.setProperty('--surface-alt', effectiveConfig.surface_alt_color || '#0F261C');
    root.style.setProperty('--accent', effectiveConfig.accent_color || '#10B981');
    root.style.setProperty('--accent-2', effectiveConfig.secondary_accent_color || '#F472B6');
    root.style.setProperty('--text', effectiveConfig.text_color || '#F3F7F4');
    root.style.setProperty('--muted', effectiveConfig.muted_text_color || '#9DB3A6');
    root.style.setProperty('--border', effectiveConfig.border_color || '#17382A');
    root.dataset.motion = effectiveConfig.motion_style || 'fluid';

    const radiusMap: Record<string, { card: string; btn: string }> = {
      sharp: { card: '0px', btn: '0px' },
      soft: { card: '0.75rem', btn: '0.5rem' },
      rounded: { card: '1.125rem', btn: '0.875rem' },
    };
    const radii = radiusMap[effectiveConfig.border_radius_style] || radiusMap.soft;
    root.style.setProperty('--radius-card', radii.card);
    root.style.setProperty('--radius-btn', radii.btn);

    const fontMap: Record<string, { display: string; body: string }> = {
      editorial: {
        display: "'Syne', sans-serif",
        body: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif",
      },
      luxury_serif: {
        display: "'Cormorant Garamond', Georgia, serif",
        body: "'DM Sans', -apple-system, BlinkMacSystemFont, sans-serif",
      },
      modern_grotesque: {
        display: "'Outfit', sans-serif",
        body: "'Manrope', -apple-system, BlinkMacSystemFont, sans-serif",
      },
    };
    const fonts = fontMap[effectiveConfig.font_style] || fontMap.editorial;
    root.style.setProperty('--font-display', fonts.display);
    root.style.setProperty('--font-body', fonts.body);

    if (effectiveConfig.brand_name) {
      document.title = `${effectiveConfig.brand_name} — ${effectiveConfig.tagline || 'Independent Sound Studio'}`;
    }
  }, [effectiveConfig]);

  const navigate = (nextRoute: AppRoute, hash?: string) => {
    setRoute(nextRoute);
    const urlMap: Record<AppRoute, string> = {
      home: '/',
      services: '/services',
      orders: '/orders',
      admin: '/studio-admin',
    };
    window.history.pushState({}, '', urlMap[nextRoute]);
    if (hash) {
      setTimeout(() => {
        document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const genres = useMemo(() => {
    const set = new Set<string>();
    beats.forEach((b) => set.add(b.genre));
    return ['all', ...Array.from(set)];
  }, [beats]);

  const filteredBeats = useMemo(() => {
    const list = beats.filter((b) => {
      if (genreFilter !== 'all' && b.genre !== genreFilter) return false;
      if (bpmFilter === 'under135' && b.bpm >= 135) return false;
      if (bpmFilter === '135_145' && (b.bpm < 135 || b.bpm > 145)) return false;
      if (bpmFilter === '145plus' && b.bpm <= 145) return false;
      if (searchQuery.trim()) {
        const hay = `${b.title} ${b.genre} ${b.mood} ${b.musical_key} ${b.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(searchQuery.trim().toLowerCase())) return false;
      }
      return true;
    });

    if (sortBy === 'bpm_asc') return [...list].sort((a, b) => a.bpm - b.bpm);
    if (sortBy === 'bpm_desc') return [...list].sort((a, b) => b.bpm - a.bpm);
    if (sortBy === 'title') return [...list].sort((a, b) => a.title.localeCompare(b.title));
    return list;
  }, [beats, genreFilter, bpmFilter, searchQuery, sortBy]);

  const basicLicense = licenses.find((l) => l.slug === 'basic_lease');
  const exclusiveLicense = licenses.find((l) => l.slug === 'exclusive_lease');

  if (loading || !effectiveConfig) {
    return (
      <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] flex items-center justify-center">
        <div className="text-xs font-mono-tabular tracking-widest uppercase text-[var(--muted)]">
          Loading studio catalog...
        </div>
      </div>
    );
  }

  // DEDICATED SEPARATE LINK #2: Studio Admin Dashboard (/studio-admin or /admin)
  if (route === 'admin') {
    return (
      <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] flex flex-col">
        <AdminDashboard
          licenses={licenses}
          services={services}
          siteConfig={effectiveConfig}
          onDataChanged={loadData}
          onNavigateClientStore={() => navigate('home')}
          onPreviewTheme={(draft) => setDraftTheme(draft)}
        />
      </div>
    );
  }

  const brandName = effectiveConfig.brand_name || 'prod.dil0';
  const motionFluid = effectiveConfig.motion_style !== 'minimal';
  const socialLinks = [
    { label: 'Spotify', url: effectiveConfig.spotify_url },
    { label: 'SoundCloud', url: effectiveConfig.soundcloud_url },
    { label: 'Discord', url: effectiveConfig.discord_url },
  ].filter((s) => s.url && /^https?:\/\//i.test(s.url.trim()));

  // DEDICATED SEPARATE LINK #1: Public Client Storefront (Zero Admin Links Exposed)
  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] flex flex-col">
      <Navbar activeRoute={route} onNavigate={navigate} siteConfig={effectiveConfig} />

      {loadError && (
        <div
          className="max-w-[1280px] mx-auto px-5 mt-4 p-3 border text-xs rounded-[var(--radius-btn)]"
          style={{
            borderColor: 'var(--accent-2)',
            backgroundColor: 'color-mix(in srgb, var(--accent-2) 15%, var(--surface))',
          }}
        >
          {loadError}
        </div>
      )}

      <StoreFX key={route} />

      {/* ROUTE: HOME */}
      {route === 'home' && (
        <main className="flex-1 pb-32">
          {/* 1. HERO SECTION */}
          <section
            className="border-b border-[var(--border)] relative overflow-hidden"
            style={{
              background:
                'radial-gradient(ellipse 80% 60% at 15% 10%, color-mix(in srgb, var(--accent) 12%, transparent), transparent), radial-gradient(ellipse 60% 50% at 90% 80%, color-mix(in srgb, var(--accent-2) 10%, transparent), transparent)',
            }}
          >
            <div className="max-w-[1280px] mx-auto px-5 md:px-8 py-14 md:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
              <div
                className={`lg:col-span-6 flex flex-col justify-between space-y-8 ${
                  motionFluid ? 'animate-reveal-up' : ''
                }`}
              >
                <div className="space-y-5">
                  <div className="text-xs font-mono-tabular uppercase tracking-widest text-[var(--accent)]">
                    {effectiveConfig.hero_kicker}
                  </div>
                  <h1 className="font-display text-4xl md:text-5xl lg:text-[3.4rem] font-extrabold tracking-tight leading-[1.06] text-[var(--text)] [text-wrap:balance]">
                    {effectiveConfig.hero_headline}
                  </h1>
                  <p className="text-base text-[var(--muted)] leading-relaxed max-w-xl">
                    {effectiveConfig.hero_subheadline}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <button
                    onClick={() => document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' })}
                    className="pro-btn-primary px-6 py-3.5 text-xs font-bold uppercase tracking-wider cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {effectiveConfig.hero_primary_cta || 'Explore Beat Catalog'}
                  </button>
                  <button
                    onClick={() => navigate('services')}
                    className="pro-btn-secondary px-6 py-3.5 text-xs font-semibold uppercase tracking-wider cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {effectiveConfig.hero_secondary_cta || 'Mix & Custom Production'}
                  </button>
                </div>

                <div className="pt-6 border-t border-[var(--border)] flex flex-wrap gap-8 text-xs font-mono-tabular text-[var(--muted)]">
                  <div>
                    <span className="block text-[var(--text)] font-semibold">{effectiveConfig.hero_stat_1_title}</span>
                    <span>{effectiveConfig.hero_stat_1_sub}</span>
                  </div>
                  <div>
                    <span className="block text-[var(--text)] font-semibold">{effectiveConfig.hero_stat_2_title}</span>
                    <span>{effectiveConfig.hero_stat_2_sub}</span>
                  </div>
                  <div>
                    <span className="block text-[var(--text)] font-semibold">{effectiveConfig.hero_stat_3_title}</span>
                    <span>{effectiveConfig.hero_stat_3_sub}</span>
                  </div>
                </div>
              </div>

              <div className={`lg:col-span-6 flex items-center ${motionFluid ? 'animate-reveal-up' : ''}`}>
                <div className="relative w-full">
                  <div className="hero-photo-aura rounded-[var(--radius-card)]" aria-hidden="true" />
                  <div className="hero-photo-frame relative z-10 w-full">
                    <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[calc(var(--radius-card)+3px)] bg-[var(--surface)] group">
                      <img
                        src={effectiveConfig.hero_image_url}
                        alt={`${brandName} studio console session`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent pointer-events-none" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <WaveAndSteps />

          {/* 2. BEAT CATALOG */}
          {effectiveConfig.show_catalog_section !== 'false' && (
            <section id="catalog" className="max-w-[1280px] mx-auto px-5 md:px-8 py-16 space-y-8">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-[var(--border)] pb-6">
                <div>
                  <div className="text-xs font-mono-tabular uppercase tracking-widest text-[var(--accent)]">
                    {effectiveConfig.catalog_kicker}
                  </div>
                  <h2 className="font-display text-2xl md:text-3xl font-bold text-[var(--text)] mt-1">
                    {effectiveConfig.catalog_headline} ({filteredBeats.length})
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
                  <div className="relative flex-1 min-w-[200px] md:w-56">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={effectiveConfig.catalog_search_placeholder || 'Search title, key, mood...'}
                      className="pro-input w-full pl-9 pr-3 py-2 text-xs"
                    />
                  </div>

                  {/* Pro BPM Filter & Sort Controls */}
                  <select
                    value={bpmFilter}
                    onChange={(e) => setBpmFilter(e.target.value as never)}
                    className="pro-input px-3 py-2 text-xs"
                    aria-label="Filter by BPM"
                  >
                    <option value="all">All Tempos</option>
                    <option value="under135">Under 135 BPM</option>
                    <option value="135_145">135 – 145 BPM</option>
                    <option value="145plus">146+ BPM</option>
                  </select>

                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as never)}
                    className="pro-input px-3 py-2 text-xs"
                    aria-label="Sort catalog"
                  >
                    <option value="newest">Newest First</option>
                    <option value="bpm_asc">BPM: Low → High</option>
                    <option value="bpm_desc">BPM: High → Low</option>
                    <option value="title">Title A → Z</option>
                  </select>
                </div>
              </div>

              {/* Genre Tabs */}
              <div className="flex flex-wrap items-center gap-1.5">
                {genres.map((g) => {
                  const active = genreFilter === g;
                  return (
                    <button
                      key={g}
                      onClick={() => setGenreFilter(g)}
                      style={
                        active
                          ? {
                              backgroundColor: 'var(--accent)',
                              color: '#03120B',
                              borderColor: 'var(--accent)',
                            }
                          : undefined
                      }
                      className={`px-3.5 py-1.5 text-xs border rounded-[var(--radius-btn)] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'font-bold'
                          : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--text)]'
                      }`}
                    >
                      {g === 'all' ? 'All Genres' : g}
                    </button>
                  );
                })}
              </div>

              {filteredBeats.length === 0 ? (
                <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-12 text-center text-sm text-[var(--muted)]">
                  {effectiveConfig.catalog_empty_text ||
                    'No instrumentals match your active filter. Clear search or switch genre to view available beats.'}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {filteredBeats.map((beat, idx) => {
                    const playingThis = currentBeat?.id === beat.id && isPlaying;
                    return (
                      <article
                        key={beat.id}
                        style={motionFluid ? { animationDelay: `${Math.min(idx * 45, 250)}ms` } : undefined}
                        className={`pro-card flex flex-col overflow-hidden ${motionFluid ? 'animate-reveal-up' : ''}`}
                      >
                        <div className="relative aspect-[4/3] bg-[var(--bg)] overflow-hidden group">
                          <img
                            src={beat.cover_url}
                            alt={beat.title}
                            referrerPolicy="no-referrer"
                            onClick={() => playBeat(beat, filteredBeats)}
                            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04] cursor-pointer"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent pointer-events-none" />
                          <button
                            onClick={() => playBeat(beat, filteredBeats)}
                            aria-label={playingThis ? `Pause ${beat.title}` : `Play ${beat.title}`}
                            className="pro-btn-primary absolute bottom-4 left-4 w-11 h-11 flex items-center justify-center cursor-pointer"
                          >
                            {playingThis ? <Pause size={18} /> : <Play size={18} className="ml-0.5" />}
                          </button>

                          {/* Equalizer live badge or quick details button */}
                          <div className="absolute bottom-4 right-4 flex items-center gap-2">
                            {playingThis && (
                              <div
                                className="flex items-end gap-[3px] h-5 px-2 py-1 rounded-[var(--radius-btn)] backdrop-blur-sm"
                                style={{ backgroundColor: 'rgba(0,0,0,0.65)' }}
                                aria-label="Now playing"
                              >
                                <span className="eq-bar w-[2px] h-3 bg-[var(--accent)]" />
                                <span className="eq-bar eq-bar-delay-1 w-[2px] h-3.5 bg-[var(--accent-2)]" />
                                <span className="eq-bar eq-bar-delay-2 w-[2px] h-2.5 bg-[var(--accent)]" />
                                <span className="eq-bar eq-bar-delay-3 w-[2px] h-3.5 bg-[var(--accent-2)]" />
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() => setInspectedBeat(beat)}
                              className="p-2 rounded-[var(--radius-btn)] border border-white/15 text-white/90 hover:text-white backdrop-blur-sm cursor-pointer"
                              style={{ backgroundColor: 'rgba(0,0,0,0.55)' }}
                              title="Inspect waveform & license breakdown"
                              aria-label={`Inspect ${beat.title}`}
                            >
                              <AudioWaveform size={15} />
                            </button>
                          </div>

                          {beat.is_reserved && (
                            <div
                              className="absolute top-3 right-3 px-2.5 py-1 text-[11px] font-mono-tabular text-white rounded-[var(--radius-btn)]"
                              style={{ backgroundColor: 'var(--accent-2)', color: '#1A0510' }}
                            >
                              Exclusive Checkout Active
                            </div>
                          )}
                        </div>

                        <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                          <div>
                            <div className="flex items-center justify-between gap-2 text-[11px] font-mono-tabular text-[var(--muted)] uppercase tracking-wider">
                              <span>
                                {beat.genre} · {beat.bpm} BPM · {beat.musical_key}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setInspectedBeat(beat)}
                              className="text-left font-display text-lg font-bold text-[var(--text)] hover:text-[var(--accent)] transition-colors mt-1 cursor-pointer flex items-center gap-1.5"
                            >
                              <span>{beat.title}</span>
                              <Info size={13} className="text-[var(--muted)] opacity-60" />
                            </button>
                            <p className="text-xs text-[var(--muted)] mt-1.5 line-clamp-2">{beat.description}</p>
                          </div>

                          <div className="pt-4 border-t border-[var(--border)] flex items-center justify-between gap-2">
                            <button
                              disabled={beat.is_reserved}
                              onClick={() => setCheckoutState({ open: true, beat, licenseSlug: 'basic_lease' })}
                              className="pro-btn-secondary flex-1 py-2.5 px-3 text-xs font-semibold disabled:opacity-40 cursor-pointer whitespace-nowrap"
                            >
                              {effectiveConfig.basic_button_prefix || 'Basic'} $
                              {basicLicense?.price_usd.toFixed(2) || '49.99'}
                            </button>
                            <button
                              disabled={beat.is_reserved}
                              onClick={() => setCheckoutState({ open: true, beat, licenseSlug: 'exclusive_lease' })}
                              className="pro-btn-rose flex-1 py-2.5 px-3 text-xs font-semibold disabled:opacity-40 cursor-pointer whitespace-nowrap"
                            >
                              {effectiveConfig.exclusive_button_prefix || 'Exclusive'} $
                              {exclusiveLicense?.price_usd.toFixed(2) || '299.99'}
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* 3. LICENSING STRUCTURE */}
          {effectiveConfig.show_licenses_section !== 'false' && (
            <section id="licenses" className="border-t border-b border-[var(--border)] bg-[var(--surface)] scroll-mt-16">
              <div className="max-w-[1280px] mx-auto px-5 md:px-8 py-16 space-y-8">
                <div>
                  <div className="text-xs font-mono-tabular uppercase tracking-widest text-[var(--accent)]">
                    {effectiveConfig.licenses_kicker}
                  </div>
                  <h2 className="font-display text-2xl md:text-3xl font-bold text-[var(--text)] mt-1">
                    {effectiveConfig.licenses_headline}
                  </h2>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {licenses.map((lic) => {
                    const isExcl = lic.slug === 'exclusive_lease';
                    return (
                      <div
                        key={lic.id}
                        style={
                          isExcl
                            ? {
                                borderColor: 'color-mix(in srgb, var(--accent-2) 55%, var(--border))',
                                backgroundColor: 'color-mix(in srgb, var(--accent-2) 4%, var(--bg))',
                              }
                            : undefined
                        }
                        className="border border-[var(--border)] bg-[var(--bg)] rounded-[var(--radius-card)] p-7 space-y-5"
                      >
                        <div className="flex items-baseline justify-between border-b border-[var(--border)] pb-4">
                          <div>
                            <div
                              className="text-xs font-mono-tabular uppercase"
                              style={{ color: isExcl ? 'var(--accent-2)' : 'var(--accent)' }}
                            >
                              {isExcl
                                ? effectiveConfig.exclusive_badge_text || 'Exclusive Rights + Auto Store Removal'
                                : effectiveConfig.basic_badge_text || 'Limited Non-Exclusive'}
                            </div>
                            <h3 className="font-display text-2xl font-bold text-[var(--text)] mt-1">{lic.name}</h3>
                          </div>
                          <div
                            className="font-mono-tabular text-2xl font-bold"
                            style={{ color: isExcl ? 'var(--accent-2)' : 'var(--accent)' }}
                          >
                            ${lic.price_usd.toFixed(2)}
                          </div>
                        </div>
                        <p className="text-sm text-[var(--muted)]">{lic.description}</p>
                        <ul className="space-y-2 text-xs text-[var(--text)]">
                          {lic.included_files.map((item) => (
                            <li key={item} className="flex items-center gap-2">
                              <Check size={14} className="text-[var(--accent)] shrink-0" />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                        <div className="pt-3 border-t border-[var(--border)] text-xs text-[var(--muted)] space-y-1">
                          <div>· {lic.terms.audio_streams_limit}</div>
                          <div>· {lic.terms.distributed_copies_limit}</div>
                          <div>· {lic.terms.producer_credit}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* 4. SERVICES HIGHLIGHT */}
          {effectiveConfig.show_services_section !== 'false' && (
            <section className="max-w-[1280px] mx-auto px-5 md:px-8 py-16 space-y-8">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <div className="text-xs font-mono-tabular uppercase tracking-widest text-[var(--accent)]">
                    {effectiveConfig.services_kicker}
                  </div>
                  <h2 className="font-display text-2xl md:text-3xl font-bold text-[var(--text)] mt-1">
                    {effectiveConfig.services_headline}
                  </h2>
                </div>
                <button
                  onClick={() => navigate('services')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text)] hover:text-[var(--accent)] cursor-pointer"
                >
                  <span>{effectiveConfig.services_link_label || 'Open Full Services Intake'}</span>
                  <ArrowUpRight size={14} />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {services.map((svc) => (
                  <div key={svc.id} className="pro-card p-7 flex flex-col justify-between gap-6">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-2 text-xs font-mono-tabular text-[var(--muted)]">
                          {svc.slug === 'mix_master' ? (
                            <Sliders size={14} className="text-[var(--accent)]" />
                          ) : (
                            <Disc3 size={14} className="text-[var(--accent-2)]" />
                          )}
                          {svc.slug === 'mix_master' ? 'VOCAL & MASTERING' : 'BESPOKE INSTRUMENTAL'}
                        </span>
                        <span className="font-mono-tabular text-lg font-bold text-[var(--text)]">
                          ${svc.price_usd.toFixed(2)} USD
                        </span>
                      </div>
                      <h3 className="font-display text-xl font-bold text-[var(--text)]">{svc.name}</h3>
                      <p className="text-sm text-[var(--muted)] leading-relaxed">{svc.description}</p>
                    </div>
                    <button
                      onClick={() => navigate('services')}
                      className="pro-btn-secondary w-full py-3 text-xs font-semibold cursor-pointer"
                    >
                      {effectiveConfig.services_cta_label || 'Submit Project Brief & Book'}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

        </main>
      )}

      {/* ROUTE: SERVICES */}
      {route === 'services' && (
        <ServicesPage
          services={services}
          siteConfig={effectiveConfig}
          onStartServiceCheckout={(service, details, files) =>
            setCheckoutState({ open: true, service, serviceDetails: details, serviceFiles: files })
          }
        />
      )}

      {/* ROUTE: ORDERS */}
      {route === 'orders' && (
        <OrderLookupPage
          initialOrderNumber={orderLookupInit.orderNumber}
          initialToken={orderLookupInit.token}
          supportEmail={effectiveConfig.support_email}
          brandName={brandName}
        />
      )}

      {/* CLIENT FOOTER (NO ADMIN LINK EXPOSED!) */}
      <footer className="no-print border-t border-[var(--border)] bg-[var(--bg)] py-8 px-5 md:px-8 pb-24">
        <div className="max-w-[1280px] mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-[var(--muted)]">
          <div className="flex items-center gap-3">
            <span className="font-display font-bold text-[var(--text)]">{brandName}</span>
            <span>· {effectiveConfig.footer_copyright_text || 'Independent Music Production & Licensing'}</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            {socialLinks.map((s) => (
              <a
                key={s.label}
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[var(--accent)] transition-colors"
              >
                {s.label}
              </a>
            ))}
            <button onClick={() => navigate('orders')} className="hover:text-[var(--text)] cursor-pointer">
              {effectiveConfig.footer_orders_label || 'Order Recovery'}
            </button>
            <button onClick={() => navigate('services')} className="hover:text-[var(--text)] cursor-pointer">
              {effectiveConfig.footer_services_label || 'Services'}
            </button>
            <span>Support: {effectiveConfig.support_email}</span>
            <FooterSocialIcons siteConfig={effectiveConfig} />
          </div>
        </div>
      </footer>

      <AudioPlayerBar
        onLicenseBeat={(b, licenseSlug = 'basic_lease') => setCheckoutState({ open: true, beat: b, licenseSlug })}
        onInspectBeat={(b) => setInspectedBeat(b)}
        basicPriceUsd={basicLicense?.price_usd || 49.99}
        exclusivePriceUsd={exclusiveLicense?.price_usd || 299.99}
        basicPrefix={effectiveConfig.basic_button_prefix}
        exclusivePrefix={effectiveConfig.exclusive_button_prefix}
      />

      <TrackDetailDrawer
        beat={inspectedBeat}
        onClose={() => setInspectedBeat(null)}
        licenses={licenses}
        basicPrefix={effectiveConfig.basic_button_prefix}
        exclusivePrefix={effectiveConfig.exclusive_button_prefix}
        onSelectLicense={(beat, licenseSlug) => {
          setInspectedBeat(null);
          setCheckoutState({ open: true, beat, licenseSlug });
        }}
      />

      <CheckoutModal
        open={checkoutState.open}
        onClose={() => setCheckoutState({ open: false })}
        siteConfig={effectiveConfig}
        beat={checkoutState.beat}
        licenses={licenses}
        initialLicenseSlug={checkoutState.licenseSlug}
        service={checkoutState.service}
        serviceDetails={checkoutState.serviceDetails}
        serviceFiles={checkoutState.serviceFiles}
        sessionToken={sessionToken}
        onOrderCompleted={(orderNumber, accessToken) => {
          setCheckoutState({ open: false });
          setOrderLookupInit({ orderNumber, token: accessToken });
          setRoute('orders');
          window.history.pushState(
            {},
            '',
            `/orders/${encodeURIComponent(orderNumber)}?token=${encodeURIComponent(accessToken || '')}`,
          );
          loadData();
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <AudioPlayerProvider>
      <StorefrontContent />
    </AudioPlayerProvider>
  );
}
