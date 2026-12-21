import React, { useState, useEffect, useCallback } from 'react';
import {
  LayoutDashboard,
  Music2,
  Trash2,
  ShieldCheck,
  Receipt,
  Users,
  Sliders,
  Disc3,
  FileText,
  CreditCard,
  Mail,
  Palette,
  Settings,
  Plus,
  Copy,
  Edit3,
  Archive,
  RotateCcw,
  AlertTriangle,
  Download,
  Upload,
  RefreshCw,
  LogOut,
  Database,
  ExternalLink,
  Check,
  Sparkles,
  Eye,
  Globe2,
} from 'lucide-react';
import type {
  Beat,
  LicenseConfig,
  ServiceConfig,
  EmailDeliveryLog,
  ServiceOrderStatus,
  PublicSiteConfig,
  ThemePreset,
  VisitorAnalyticsResponse,
} from '../types';
import { SERVICE_ORDER_STATUSES, THEME_PRESETS } from '../types';
import { LiveVisitorsGlobe } from './LiveVisitorsGlobe';

type AdminTab =
  | 'overview'
  | 'visitors'
  | 'beats'
  | 'trash'
  | 'exclusive_sold'
  | 'orders'
  | 'customers'
  | 'mix_master'
  | 'custom_beats'
  | 'licenses'
  | 'payments'
  | 'emails'
  | 'customization'
  | 'settings';

type CustomizerSection = 'theme' | 'layout_photos' | 'header_hero' | 'sections_copy' | 'footer_socials';

interface AdminDashboardProps {
  licenses: LicenseConfig[];
  services: ServiceConfig[];
  siteConfig: PublicSiteConfig;
  onDataChanged: () => void;
  onNavigateClientStore: () => void;
  onPreviewTheme?: (draft: Record<string, string>) => void;
}

const DEFAULT_COVER = '/src/assets/images/cover_emerald_nocturne_1797542038552.jpg';

export function AdminDashboard({
  licenses,
  services,
  siteConfig,
  onDataChanged,
  onNavigateClientStore,
  onPreviewTheme,
}: AdminDashboardProps) {
  const [token, setToken] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<{
    configuredViaEnv: boolean;
    claimedInDb: boolean;
    needsInitialSetup: boolean;
  } | null>(null);
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  const [tab, setTab] = useState<AdminTab>('overview');
  const [customizerSection, setCustomizerSection] = useState<CustomizerSection>('theme');
  const [loading, setLoading] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [uploadingImageKey, setUploadingImageKey] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState<'client' | 'admin' | null>(null);

  // Data states
  const [analytics, setAnalytics] = useState<Record<string, number>>({});
  const [recentOrders, setRecentOrders] = useState<Array<Record<string, unknown>>>([]);
  const [beats, setBeats] = useState<Beat[]>([]);
  const [orders, setOrders] = useState<Array<Record<string, unknown>>>([]);
  const [customers, setCustomers] = useState<Array<Record<string, unknown>>>([]);
  const [serviceProjects, setServiceProjects] = useState<Array<Record<string, unknown>>>([]);
  const [serviceUploads, setServiceUploads] = useState<Array<Record<string, unknown>>>([]);
  const [emailLogs, setEmailLogs] = useState<EmailDeliveryLog[]>([]);
  const [emailCfg, setEmailCfg] = useState<Record<string, unknown>>({});
  const [paymentsData, setPaymentsData] = useState<{
    transactions: Array<Record<string, unknown>>;
    webhooks: Array<Record<string, unknown>>;
    auditLogs: Array<Record<string, unknown>>;
    diagnostics: Record<string, unknown>;
  } | null>(null);
  const [settingsMap, setSettingsMap] = useState<Record<string, string>>({});
  const [visitorsData, setVisitorsData] = useState<VisitorAnalyticsResponse | null>(null);
  const [visitorsRange, setVisitorsRange] = useState<'24h' | '7d' | '30d' | 'all'>('all');
  const [visitorsLoading, setVisitorsLoading] = useState(false);

  // Modals / Forms
  const [deleteTarget, setDeleteTarget] = useState<{ beat: Beat; permanent: boolean } | null>(null);
  const [permanentConfirmInput, setPermanentConfirmInput] = useState('');
  const [beatModal, setBeatModal] = useState<{ mode: 'create' | 'edit'; beat?: Beat } | null>(null);
  const [beatForm, setBeatForm] = useState({
    title: '',
    bpm: '140',
    musical_key: 'F# Minor',
    genre: 'Melodic Trap',
    mood: 'Late-Night · Analog Warmth',
    tags: 'trap, analog, studio',
    description: '',
    status: 'published',
    cover_url: DEFAULT_COVER,
  });
  const [beatFiles, setBeatFiles] = useState<Record<string, File | null>>({});

  const [editingLicense, setEditingLicense] = useState<LicenseConfig | null>(null);
  const [editingService, setEditingService] = useState<ServiceConfig | null>(null);
  const [previewEmail, setPreviewEmail] = useState<EmailDeliveryLog | null>(null);

  useEffect(() => {
    fetch('/api/admin/auth-status')
      .then((r) => r.json())
      .then(setAuthStatus)
      .catch(() => {});
  }, []);

  const authFetch = useCallback(
    async (url: string, init?: RequestInit) => {
      const headers = new Headers(init?.headers || {});
      if (token) headers.set('Authorization', `Bearer ${token}`);
      const resp = await fetch(url, { ...init, headers });
      if (resp.status === 401) {
        setToken(null);
      }
      return resp;
    },
    [token],
  );

  const loadAllAdminData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [ovR, beatsR, ordR, custR, svcR, mailR, payR, setR] = await Promise.all([
        authFetch('/api/admin/overview'),
        authFetch('/api/admin/beats'),
        authFetch('/api/admin/orders'),
        authFetch('/api/admin/customers'),
        authFetch('/api/admin/service-projects'),
        authFetch('/api/admin/emails'),
        authFetch('/api/admin/payments'),
        authFetch('/api/admin/settings'),
      ]);
      if (ovR.ok) {
        const d = await ovR.json();
        setAnalytics(d.analytics || {});
        setRecentOrders(d.recentOrders || []);
      }
      if (beatsR.ok) setBeats((await beatsR.json()).beats || []);
      if (ordR.ok) setOrders((await ordR.json()).orders || []);
      if (custR.ok) setCustomers((await custR.json()).customers || []);
      if (svcR.ok) {
        const d = await svcR.json();
        setServiceProjects(d.projects || []);
        setServiceUploads(d.uploads || []);
      }
      if (mailR.ok) {
        const d = await mailR.json();
        setEmailLogs(d.logs || []);
        setEmailCfg(d.config || {});
      }
      if (payR.ok) setPaymentsData(await payR.json());
      if (setR.ok) {
        const s = (await setR.json()).settings || {};
        setSettingsMap(s);
      }
    } finally {
      setLoading(false);
    }
  }, [token, authFetch]);

  const loadVisitors = useCallback(
    async (nextRange?: '24h' | '7d' | '30d' | 'all') => {
      if (!token) return;
      const r = nextRange || visitorsRange;
      setVisitorsLoading(true);
      try {
        const resp = await authFetch(`/api/admin/visitors?range=${encodeURIComponent(r)}`);
        if (resp.ok) {
          setVisitorsData((await resp.json()) as VisitorAnalyticsResponse);
        }
      } finally {
        setVisitorsLoading(false);
      }
    },
    [token, authFetch, visitorsRange],
  );

  const handleClearVisitors = useCallback(async () => {
    const resp = await authFetch('/api/admin/visitors', { method: 'DELETE' });
    if (resp.ok) {
      setVisitorsData({
        range: visitorsRange,
        summary: { activeNow: 0, totalVisitors: 0, totalPageViews: 0, countriesCount: 0 },
        countries: [],
        visitors: [],
        mapPoints: [],
      });
      notify('Visitor log cleared.');
    }
  }, [authFetch, visitorsRange]);

  useEffect(() => {
    if (token) {
      loadAllAdminData();
      loadVisitors();
    }
  }, [token, loadAllAdminData, loadVisitors]);

  useEffect(() => {
    if (!token || tab !== 'visitors') return;
    const timer = window.setInterval(() => {
      loadVisitors();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [token, tab, loadVisitors]);

  const updateSetting = (key: string, value: string) => {
    setSettingsMap((prev) => {
      const next = { ...prev, [key]: value };
      onPreviewTheme?.(next);
      return next;
    });
  };

  const applyPreset = (preset: ThemePreset) => {
    setSettingsMap((prev) => {
      const next = {
        ...prev,
        theme_preset: preset.id,
        bg_color: preset.bg_color,
        surface_color: preset.surface_color,
        surface_alt_color: preset.surface_alt_color,
        accent_color: preset.accent_color,
        secondary_accent_color: preset.secondary_accent_color,
        text_color: preset.text_color,
        muted_text_color: preset.muted_text_color,
        border_color: preset.border_color,
      };
      onPreviewTheme?.(next);
      return next;
    });
  };

  const notify = (msg: string) => {
    setBannerMsg(msg);
    setTimeout(() => setBannerMsg(null), 5000);
  };

  const copySeparateLink = async (type: 'client' | 'admin') => {
    const url = type === 'client' ? `${window.location.origin}/` : `${window.location.origin}/studio-admin`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(type);
      setTimeout(() => setCopiedLink(null), 2000);
    } catch {
      notify(`Copy manually: ${url}`);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (authStatus?.needsInitialSetup) {
      if (passwordInput.length < 8) {
        setAuthError('Choose a password with at least 8 characters.');
        return;
      }
      if (passwordInput !== confirmPasswordInput) {
        setAuthError('Passwords do not match.');
        return;
      }
      const resp = await fetch('/api/admin/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        setAuthError(json.error || 'Setup failed.');
        return;
      }
      setToken(json.token);
      setAuthStatus({ configuredViaEnv: false, claimedInDb: true, needsInitialSetup: false });
      return;
    }

    const resp = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: passwordInput }),
    });
    const json = await resp.json();
    if (!resp.ok) {
      setAuthError(json.error || 'Invalid password.');
      return;
    }
    setToken(json.token);
  };

  if (!token) {
    return (
      <div className="min-h-screen flex items-center justify-center px-5 py-16">
        <div className="w-full max-w-md border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-8 space-y-6 shadow-2xl animate-reveal-up">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-mono-tabular uppercase tracking-widest text-[var(--accent)]">
                {siteConfig.brand_name || 'prod.dil0'} · Studio Admin Link
              </div>
              <h1 className="font-display text-2xl font-bold text-[var(--text)] mt-1">
                {authStatus?.needsInitialSetup ? 'Claim Studio Admin Access' : 'Studio Admin Sign In'}
              </h1>
            </div>
            <button
              type="button"
              onClick={onNavigateClientStore}
              className="pro-btn-secondary px-3 py-1.5 text-[11px] inline-flex items-center gap-1 cursor-pointer"
            >
              <ExternalLink size={12} /> Client Store
            </button>
          </div>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            {authStatus?.needsInitialSetup
              ? 'First-run setup: set your administrator password to secure catalog uploads, storefront customization, and order management.'
              : 'Private studio control panel. Clients use the public storefront link and never see this console.'}
          </p>

          {authError && (
            <div
              className="p-3 border text-xs text-[var(--text)] rounded-[var(--radius-btn)]"
              style={{
                borderColor: 'var(--accent-2)',
                backgroundColor: 'color-mix(in srgb, var(--accent-2) 15%, var(--surface))',
              }}
            >
              {authError}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div>
              <label className="block text-xs text-[var(--muted)] mb-1.5">Administrator Password</label>
              <input
                type="password"
                required
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                className="pro-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>

            {authStatus?.needsInitialSetup && (
              <div>
                <label className="block text-xs text-[var(--muted)] mb-1.5">Confirm Password</label>
                <input
                  type="password"
                  required
                  value={confirmPasswordInput}
                  onChange={(e) => setConfirmPasswordInput(e.target.value)}
                  className="pro-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>
            )}

            <button type="submit" className="pro-btn-primary w-full py-3 text-xs font-bold uppercase tracking-wider cursor-pointer">
              {authStatus?.needsInitialSetup ? 'Set Password & Enter Dashboard' : 'Sign In'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Beat actions
  const handleBeatStatusAction = async (beatId: string, action: string) => {
    const resp = await authFetch(`/api/admin/beats/${beatId}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    if (resp.ok) {
      notify(`Beat status updated (${action}).`);
      await loadAllAdminData();
      onDataChanged();
    }
  };

  const handleDuplicateBeat = async (beatId: string) => {
    const resp = await authFetch(`/api/admin/beats/${beatId}/duplicate`, { method: 'POST' });
    if (resp.ok) {
      notify('Beat duplicated as draft.');
      await loadAllAdminData();
      onDataChanged();
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const { beat, permanent } = deleteTarget;
    const url = permanent
      ? `/api/admin/beats/${beat.id}?permanent=true&confirmTitle=${encodeURIComponent(permanentConfirmInput)}`
      : `/api/admin/beats/${beat.id}`;
    const resp = await authFetch(url, { method: 'DELETE' });
    const data = await resp.json();
    if (!resp.ok) {
      notify(data.error || 'Delete action blocked.');
      return;
    }
    setDeleteTarget(null);
    setPermanentConfirmInput('');
    notify(
      permanent
        ? `Permanently deleted "${beat.title}".`
        : `"${beat.title}" moved to Trash and removed from the public store.`,
    );
    await loadAllAdminData();
    onDataChanged();
  };

  const openCreateBeat = () => {
    setBeatForm({
      title: '',
      bpm: '140',
      musical_key: 'F# Minor',
      genre: 'Melodic Trap',
      mood: 'Late-Night · Analog Warmth',
      tags: 'trap, analog, studio',
      description: '',
      status: 'published',
      cover_url: DEFAULT_COVER,
    });
    setBeatFiles({});
    setBeatModal({ mode: 'create' });
  };

  const openEditBeat = (b: Beat) => {
    setBeatForm({
      title: b.title,
      bpm: String(b.bpm),
      musical_key: b.musical_key,
      genre: b.genre,
      mood: b.mood,
      tags: b.tags.join(', '),
      description: b.description,
      status: b.status,
      cover_url: b.cover_url,
    });
    setBeatFiles({});
    setBeatModal({ mode: 'edit', beat: b });
  };

  const handleSaveBeat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!beatModal) return;
    const fd = new FormData();
    Object.entries(beatForm).forEach(([k, v]) => fd.append(k, String(v)));
    Object.entries(beatFiles).forEach(([k, file]) => {
      if (file) fd.append(k, file);
    });

    const isEdit = beatModal.mode === 'edit' && beatModal.beat;
    const resp = await authFetch(isEdit ? `/api/admin/beats/${beatModal.beat!.id}` : '/api/admin/beats', {
      method: isEdit ? 'PATCH' : 'POST',
      body: fd,
    });
    const json = await resp.json();
    if (!resp.ok) {
      notify(json.error || 'Could not save beat.');
      return;
    }
    setBeatModal(null);
    notify(isEdit ? 'Beat updated successfully.' : 'New beat created and stored.');
    await loadAllAdminData();
    onDataChanged();
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const resp = await authFetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settingsMap),
      });
      if (resp.ok) {
        notify('All storefront copy, theme & settings saved live.');
        onDataChanged();
      } else {
        notify('Failed to save settings.');
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSiteImageUpload = async (targetKey: 'hero_image_url', file: File) => {
    setUploadingImageKey(targetKey);
    try {
      const fd = new FormData();
      fd.append('targetKey', targetKey);
      fd.append('siteImage', file);
      const resp = await authFetch('/api/admin/site-image', {
        method: 'POST',
        body: fd,
      });
      const json = await resp.json();
      if (resp.ok && json.url) {
        updateSetting(targetKey, json.url);
        notify('Photo uploaded and applied live to your storefront.');
        onDataChanged();
      } else {
        notify(json.error || 'Photo upload failed.');
      }
    } finally {
      setUploadingImageKey(null);
    }
  };

  const handleSaveLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLicense) return;
    const resp = await authFetch(`/api/admin/licenses/${editingLicense.slug}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        price_usd: editingLicense.price_usd,
        description: editingLicense.description,
        terms: editingLicense.terms,
        contract_template: editingLicense.contract_template,
      }),
    });
    if (resp.ok) {
      setEditingLicense(null);
      notify('License version updated. Historical customer agreements remain preserved.');
      onDataChanged();
    }
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingService) return;
    const resp = await authFetch(`/api/admin/services/${editingService.slug}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editingService),
    });
    if (resp.ok) {
      setEditingService(null);
      notify('Service configuration saved.');
      onDataChanged();
    }
  };

  const handleUpdateServiceProject = async (projectId: string, status: ServiceOrderStatus, admin_notes?: string) => {
    const resp = await authFetch(`/api/admin/service-projects/${projectId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, admin_notes, notifyCustomer: true }),
    });
    if (resp.ok) {
      notify(`Service order updated to "${status}" and customer notified.`);
      await loadAllAdminData();
    }
  };

  const handleUploadServiceDeliverable = async (projectId: string, file: File) => {
    const fd = new FormData();
    fd.append('deliverableFile', file);
    const resp = await authFetch(`/api/admin/service-projects/${projectId}/deliverable`, {
      method: 'POST',
      body: fd,
    });
    if (resp.ok) {
      notify('Completed deliverable uploaded and delivery notification dispatched.');
      await loadAllAdminData();
    }
  };

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard size={15} /> },
    {
      id: 'visitors',
      label: 'Site Visitors',
      icon: <Globe2 size={15} />,
      badge: visitorsData?.summary.activeNow || undefined,
    },
    { id: 'customization', label: 'Storefront Customizer', icon: <Palette size={15} /> },
    { id: 'beats', label: 'Beats Catalog', icon: <Music2 size={15} />, badge: analytics.activeBeatsCount },
    { id: 'trash', label: 'Deleted / Trash', icon: <Trash2 size={15} />, badge: analytics.trashedBeatsCount },
    { id: 'exclusive_sold', label: 'Exclusively Sold', icon: <ShieldCheck size={15} />, badge: analytics.exclusiveSoldCount },
    { id: 'orders', label: 'Orders', icon: <Receipt size={15} />, badge: analytics.totalPaidOrders },
    { id: 'customers', label: 'Customers', icon: <Users size={15} /> },
    {
      id: 'mix_master',
      label: 'Mix & Master',
      icon: <Sliders size={15} />,
      badge: serviceProjects.filter((p) => p.service_slug === 'mix_master' && p.payment_status === 'paid').length,
    },
    {
      id: 'custom_beats',
      label: 'Custom Beats',
      icon: <Disc3 size={15} />,
      badge: serviceProjects.filter((p) => p.service_slug === 'custom_beat' && p.payment_status === 'paid').length,
    },
    { id: 'licenses', label: 'Licenses & Pricing', icon: <FileText size={15} /> },
    { id: 'payments', label: 'Payments', icon: <CreditCard size={15} /> },
    { id: 'emails', label: 'Email Notifications', icon: <Mail size={15} />, badge: analytics.failedEmailsCount },
    { id: 'settings', label: 'Settings & Backups', icon: <Settings size={15} /> },
  ];

  const activeBeats = beats.filter((b) => b.status === 'published' || b.status === 'draft');
  const trashedBeats = beats.filter((b) => b.status === 'deleted' || b.status === 'archived');
  const exclusivelySoldBeats = beats.filter((b) => b.status === 'sold_exclusively');

  const liveBg = settingsMap.bg_color || siteConfig.bg_color || '#040D09';
  const liveSurface = settingsMap.surface_color || siteConfig.surface_color || '#081811';
  const liveAccent = settingsMap.accent_color || siteConfig.accent_color || '#10B981';
  const liveRose = settingsMap.secondary_accent_color || siteConfig.secondary_accent_color || '#F472B6';
  const liveText = settingsMap.text_color || siteConfig.text_color || '#F3F7F4';
  const liveBorder = settingsMap.border_color || siteConfig.border_color || '#17382A';

  return (
    <div className="max-w-[1440px] mx-auto px-4 md:px-8 py-8 pb-32 space-y-6">
      {/* Top Admin Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[var(--border)]">
        <div>
          <div className="text-xs font-mono-tabular uppercase tracking-widest text-[var(--accent)]">
            {settingsMap.brand_name || siteConfig.brand_name || 'prod.dil0'} · Studio Admin Console
          </div>
          <h1 className="font-display text-2xl font-bold text-[var(--text)] mt-1">
            Storefront Customizer &amp; Operations
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => {
              setTab('customization');
            }}
            className="pro-btn-rose inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold cursor-pointer"
          >
            <Palette size={14} /> Edit Theme &amp; Copy
          </button>
          <button
            onClick={openCreateBeat}
            className="pro-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-bold cursor-pointer"
          >
            <Plus size={14} /> Upload Beat
          </button>
          <button
            onClick={onNavigateClientStore}
            className="pro-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs cursor-pointer"
          >
            <ExternalLink size={13} /> View Client Store
          </button>
          <button
            onClick={() => loadAllAdminData()}
            className="pro-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs cursor-pointer"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
          <button
            onClick={() => setToken(null)}
            className="pro-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs text-[var(--muted)] cursor-pointer"
          >
            <LogOut size={13} /> Lock
          </button>
        </div>
      </div>

      {/* Dedicated Separate URLs Banner */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-[var(--accent)]">
              1. Public Client Storefront Link (Share With Artists)
            </div>
            <div className="text-xs font-mono-tabular text-[var(--text)] truncate mt-0.5">
              {typeof window !== 'undefined' ? `${window.location.origin}/` : '/'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => copySeparateLink('client')}
            className="pro-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            {copiedLink === 'client' ? <Check size={13} className="text-[var(--accent)]" /> : <Copy size={13} />}
            <span>{copiedLink === 'client' ? 'Copied' : 'Copy Client Link'}</span>
          </button>
        </div>

        <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-[var(--accent-2)]">
              2. Private Studio Admin Link (Keep Private For Yourself)
            </div>
            <div className="text-xs font-mono-tabular text-[var(--text)] truncate mt-0.5">
              {typeof window !== 'undefined' ? `${window.location.origin}/studio-admin` : '/studio-admin'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => copySeparateLink('admin')}
            className="pro-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            {copiedLink === 'admin' ? <Check size={13} className="text-[var(--accent)]" /> : <Copy size={13} />}
            <span>{copiedLink === 'admin' ? 'Copied' : 'Copy Admin Link'}</span>
          </button>
        </div>
      </div>

      {bannerMsg && (
        <div
          className="p-3.5 border border-[var(--accent)] rounded-[var(--radius-btn)] text-xs text-[var(--text)] flex items-center justify-between"
          style={{ backgroundColor: 'color-mix(in srgb, var(--accent) 12%, var(--surface))' }}
        >
          <span>{bannerMsg}</span>
          <button onClick={() => setBannerMsg(null)} className="text-[var(--accent)] font-semibold cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Sidebar */}
        <aside className="lg:col-span-3 border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-2 space-y-1">
          {navItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                style={
                  active
                    ? {
                        backgroundColor: 'var(--surface-alt)',
                        color: 'var(--accent)',
                        borderColor: 'color-mix(in srgb, var(--accent) 45%, var(--border))',
                      }
                    : undefined
                }
                className={`w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-medium rounded-[var(--radius-btn)] border transition-colors cursor-pointer ${
                  active ? '' : 'border-transparent text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--bg)]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="font-mono-tabular text-[11px] text-[var(--muted)]">{item.badge}</span>
                )}
              </button>
            );
          })}
        </aside>

        {/* Main Content */}
        <main className="lg:col-span-9 space-y-6">
          {/* 1. OVERVIEW */}
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-5">
                  <div className="text-[11px] font-mono-tabular text-[var(--muted)] uppercase">
                    Total Verified Revenue
                  </div>
                  <div className="font-mono-tabular text-2xl font-bold text-[var(--accent)] mt-2">
                    ${Number(analytics.totalRevenue || 0).toFixed(2)}
                  </div>
                  <div className="text-xs text-[var(--muted)] mt-1 font-mono-tabular">
                    {analytics.totalPaidOrders || 0} paid orders
                  </div>
                </div>
                <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-5">
                  <div className="text-[11px] font-mono-tabular text-[var(--muted)] uppercase">Basic Lease Sales</div>
                  <div className="font-mono-tabular text-2xl font-bold text-[var(--text)] mt-2">
                    ${Number(analytics.basicRevenue || 0).toFixed(2)}
                  </div>
                  <div className="text-xs text-[var(--muted)] mt-1 font-mono-tabular">
                    {analytics.basicCount || 0} licenses
                  </div>
                </div>
                <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-5">
                  <div className="text-[11px] font-mono-tabular text-[var(--muted)] uppercase">
                    Exclusive Lease Sales
                  </div>
                  <div className="font-mono-tabular text-2xl font-bold text-[var(--accent-2)] mt-2">
                    ${Number(analytics.exclusiveRevenue || 0).toFixed(2)}
                  </div>
                  <div className="text-xs text-[var(--muted)] mt-1 font-mono-tabular">
                    {analytics.exclusiveCount || 0} exclusives
                  </div>
                </div>
                <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-5">
                  <div className="text-[11px] font-mono-tabular text-[var(--muted)] uppercase">Service Revenue</div>
                  <div className="font-mono-tabular text-2xl font-bold text-[var(--text)] mt-2">
                    ${Number(analytics.serviceRevenue || 0).toFixed(2)}
                  </div>
                  <div className="text-xs text-[var(--muted)] mt-1 font-mono-tabular">
                    {analytics.pendingServices || 0} active · {analytics.completedServices || 0} done
                  </div>
                </div>
              </div>

              <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-6">
                <h2 className="font-display text-base font-bold text-[var(--text)] mb-4">Recent Transactions</h2>
                {recentOrders.length === 0 ? (
                  <p className="text-xs text-[var(--muted)]">
                    No orders recorded yet. Verified PayPal sales will appear here automatically.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[var(--border)] text-[var(--muted)] font-mono-tabular">
                          <th className="py-2 pr-4">Order #</th>
                          <th className="py-2 pr-4">Customer</th>
                          <th className="py-2 pr-4">Product</th>
                          <th className="py-2 pr-4">Status</th>
                          <th className="py-2 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {recentOrders.map((o) => (
                          <tr key={String(o.id)} className="border-b border-[var(--border)]/50">
                            <td className="py-2.5 pr-4 font-mono-tabular text-[var(--text)]">
                              {String(o.order_number)}
                            </td>
                            <td className="py-2.5 pr-4 text-[var(--muted)]">{String(o.customer_email)}</td>
                            <td className="py-2.5 pr-4 text-[var(--text)]">
                              {o.item_type === 'beat_license'
                                ? `${o.beat_title} (${o.license_name})`
                                : String(o.service_slug)}
                            </td>
                            <td className="py-2.5 pr-4 font-mono-tabular uppercase">
                              <span
                                className={
                                  o.payment_status === 'paid' ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
                                }
                              >
                                {String(o.payment_status)}
                              </span>
                            </td>
                            <td className="py-2.5 text-right font-mono-tabular text-[var(--text)]">
                              ${Number(o.total_usd).toFixed(2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 1B. LIVE SITE VISITORS GLOBE */}
          {tab === 'visitors' && (
            <LiveVisitorsGlobe
              data={visitorsData}
              loading={visitorsLoading}
              range={visitorsRange}
              onRangeChange={(next) => {
                setVisitorsRange(next);
                loadVisitors(next);
              }}
              onRefresh={() => loadVisitors()}
              onClear={handleClearVisitors}
            />
          )}

          {/* 2. BEATS CATALOG */}
          {tab === 'beats' && (
            <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-[var(--text)]">Active Beat Catalog</h2>
                <button
                  onClick={openCreateBeat}
                  className="pro-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold cursor-pointer"
                >
                  <Plus size={14} /> Add Beat
                </button>
              </div>
              <div className="space-y-3">
                {activeBeats.map((b) => (
                  <div
                    key={b.id}
                    className="border border-[var(--border)] bg-[var(--bg)] rounded-[var(--radius-btn)] p-4 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <img
                        src={b.cover_url}
                        alt={b.title}
                        referrerPolicy="no-referrer"
                        className="w-16 aspect-[4/3] object-cover border border-[var(--border)] rounded-[var(--radius-btn)] shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[var(--text)] truncate">{b.title}</div>
                        <div className="text-xs font-mono-tabular text-[var(--muted)]">
                          {b.bpm} BPM · {b.musical_key} · {b.genre} ·{' '}
                          <span className={b.status === 'published' ? 'text-[var(--accent)]' : 'text-[var(--muted)]'}>
                            {b.status.toUpperCase()}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <button
                        onClick={() => openEditBeat(b)}
                        className="pro-btn-secondary px-2.5 py-1.5 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 size={12} /> Edit
                      </button>
                      <button
                        onClick={() => handleDuplicateBeat(b.id)}
                        className="pro-btn-secondary px-2.5 py-1.5 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Copy size={12} /> Duplicate
                      </button>
                      {b.status === 'published' ? (
                        <button
                          onClick={() => handleBeatStatusAction(b.id, 'unpublish')}
                          className="pro-btn-secondary px-2.5 py-1.5 cursor-pointer"
                        >
                          Unpublish
                        </button>
                      ) : (
                        <button
                          onClick={() => handleBeatStatusAction(b.id, 'publish')}
                          className="px-2.5 py-1.5 border border-[var(--accent)] text-[var(--accent)] rounded-[var(--radius-btn)] cursor-pointer"
                        >
                          Publish
                        </button>
                      )}
                      <button
                        onClick={() => handleBeatStatusAction(b.id, 'archive')}
                        className="pro-btn-secondary px-2.5 py-1.5 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Archive size={12} /> Archive
                      </button>
                      <button
                        onClick={() => handleBeatStatusAction(b.id, 'mark_sold')}
                        className="pro-btn-secondary px-2.5 py-1.5 cursor-pointer"
                      >
                        Mark Sold
                      </button>
                      <button
                        onClick={() => setDeleteTarget({ beat: b, permanent: false })}
                        className="pro-btn-rose px-2.5 py-1.5 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 size={12} /> Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3. TRASH / ARCHIVED */}
          {tab === 'trash' && (
            <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-6 space-y-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--text)]">Deleted &amp; Archived Beats</h2>
                <p className="text-xs text-[var(--muted)] mt-1">
                  Soft-deleted and archived beats are hidden from public search and checkout while preserving past
                  customer download entitlements.
                </p>
              </div>
              {trashedBeats.length === 0 ? (
                <p className="text-xs text-[var(--muted)]">Trash is currently empty.</p>
              ) : (
                <div className="space-y-3">
                  {trashedBeats.map((b) => (
                    <div
                      key={b.id}
                      className="border border-[var(--border)] bg-[var(--bg)] rounded-[var(--radius-btn)] p-4 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div>
                        <div className="text-sm font-semibold text-[var(--text)]">{b.title}</div>
                        <div className="text-xs font-mono-tabular text-[var(--muted)]">
                          Status: {b.status.toUpperCase()} · {b.bpm} BPM · {b.musical_key}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        <button
                          onClick={() => handleBeatStatusAction(b.id, 'restore')}
                          className="px-3 py-1.5 border border-[var(--accent)] text-[var(--accent)] rounded-[var(--radius-btn)] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw size={12} /> Restore to Store
                        </button>
                        <button
                          onClick={() => setDeleteTarget({ beat: b, permanent: true })}
                          className="pro-btn-rose px-3 py-1.5 cursor-pointer"
                        >
                          Permanent Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 4. EXCLUSIVELY SOLD */}
          {tab === 'exclusive_sold' && (
            <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-[var(--text)]">Exclusively Sold Beats</h2>
              {exclusivelySoldBeats.length === 0 ? (
                <p className="text-xs text-[var(--muted)]">No exclusive sales recorded yet.</p>
              ) : (
                <div className="space-y-3">
                  {exclusivelySoldBeats.map((b) => (
                    <div
                      key={b.id}
                      className="border rounded-[var(--radius-btn)] bg-[var(--bg)] p-4 flex flex-wrap items-center justify-between gap-4"
                      style={{ borderColor: 'color-mix(in srgb, var(--accent-2) 55%, var(--border))' }}
                    >
                      <div>
                        <div className="text-sm font-semibold text-[var(--text)]">{b.title}</div>
                        <div className="text-xs font-mono-tabular text-[var(--muted)]">
                          SOLD EXCLUSIVELY · {b.exclusive_sold_at ? new Date(b.exclusive_sold_at).toUTCString() : 'Manual'}
                        </div>
                      </div>
                      <button
                        onClick={() => handleBeatStatusAction(b.id, 'restore')}
                        className="pro-btn-secondary px-3 py-1.5 text-xs cursor-pointer"
                      >
                        Admin Override: Relist
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 5. ORDERS */}
          {tab === 'orders' && (
            <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-[var(--text)]">All Orders</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-[var(--muted)] font-mono-tabular">
                      <th className="py-2 pr-3">Order #</th>
                      <th className="py-2 pr-3">Receipt #</th>
                      <th className="py-2 pr-3">Customer</th>
                      <th className="py-2 pr-3">Item</th>
                      <th className="py-2 pr-3">Method</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((o) => (
                      <tr key={String(o.id)} className="border-b border-[var(--border)]/50">
                        <td className="py-2.5 pr-3 font-mono-tabular text-[var(--text)]">{String(o.order_number)}</td>
                        <td className="py-2.5 pr-3 font-mono-tabular text-[var(--muted)]">
                          {o.receipt_number ? String(o.receipt_number) : '—'}
                        </td>
                        <td className="py-2.5 pr-3 text-[var(--muted)]">
                          {String(o.customer_name)} ({String(o.customer_email)})
                        </td>
                        <td className="py-2.5 pr-3 text-[var(--text)]">
                          {o.item_type === 'beat_license'
                            ? `${o.beat_title} · ${o.license_name}`
                            : String(o.service_slug)}
                        </td>
                        <td className="py-2.5 pr-3 font-mono-tabular">{String(o.payment_method)}</td>
                        <td className="py-2.5 pr-3 font-mono-tabular uppercase text-[var(--accent)]">
                          {String(o.payment_status)}
                        </td>
                        <td className="py-2.5 text-right font-mono-tabular">${Number(o.total_usd).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 6. CUSTOMERS */}
          {tab === 'customers' && (
            <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-[var(--text)]">Customers</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-[var(--muted)] font-mono-tabular">
                      <th className="py-2 pr-4">Name</th>
                      <th className="py-2 pr-4">Email</th>
                      <th className="py-2 pr-4">Paid Orders</th>
                      <th className="py-2 text-right">Total Spent</th>
                    </tr>
                  </thead>
                  <tbody>
                    {customers.map((c) => (
                      <tr key={String(c.customer_email)} className="border-b border-[var(--border)]/50">
                        <td className="py-2.5 pr-4 text-[var(--text)]">{String(c.customer_name)}</td>
                        <td className="py-2.5 pr-4 text-[var(--muted)]">{String(c.customer_email)}</td>
                        <td className="py-2.5 pr-4 font-mono-tabular">{Number(c.paid_orders)}</td>
                        <td className="py-2.5 text-right font-mono-tabular text-[var(--accent)]">
                          ${Number(c.total_spent_usd || 0).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 7 & 8. SERVICE PROJECTS */}
          {(tab === 'mix_master' || tab === 'custom_beats') && (
            <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-6 space-y-5">
              <h2 className="font-display text-lg font-bold text-[var(--text)]">
                {tab === 'mix_master' ? 'Mix & Master Service Orders' : 'Custom Beat Production Orders'}
              </h2>
              {serviceProjects
                .filter((p) => p.service_slug === (tab === 'mix_master' ? 'mix_master' : 'custom_beat'))
                .map((p) => {
                  const uploads = serviceUploads.filter((u) => u.service_project_id === p.id);
                  return (
                    <div
                      key={String(p.id)}
                      className="border border-[var(--border)] bg-[var(--bg)] rounded-[var(--radius-btn)] p-5 space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="font-mono-tabular text-xs text-[var(--accent)]">
                            Order #{String(p.order_number)} · Payment: {String(p.payment_status).toUpperCase()}
                          </div>
                          <div className="text-base font-bold text-[var(--text)] mt-0.5">
                            {String(p.artist_name)} ({String(p.email)})
                          </div>
                        </div>
                        <select
                          value={String(p.status)}
                          onChange={(e) =>
                            handleUpdateServiceProject(String(p.id), e.target.value as ServiceOrderStatus)
                          }
                          className="pro-input px-3 py-2 text-xs"
                        >
                          {SERVICE_ORDER_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-[var(--muted)] bg-[var(--surface)] p-3.5 border border-[var(--border)] rounded-[var(--radius-btn)]">
                        {p.song_title ? <div>Song Title: {String(p.song_title)}</div> : null}
                        {p.preferred_genre ? <div>Genre: {String(p.preferred_genre)}</div> : null}
                        {p.preferred_bpm ? <div>BPM: {String(p.preferred_bpm)}</div> : null}
                        {p.preferred_key ? <div>Key: {String(p.preferred_key)}</div> : null}
                        {p.mood ? <div>Mood: {String(p.mood)}</div> : null}
                        {p.reference_tracks ? <div>References: {String(p.reference_tracks)}</div> : null}
                        <div className="md:col-span-2">Creative Direction: {String(p.creative_direction || '—')}</div>
                      </div>

                      {uploads.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-xs font-semibold text-[var(--text)]">Project Files:</div>
                          {uploads.map((u) => (
                            <div
                              key={String(u.id)}
                              className="flex items-center justify-between px-3 py-2 bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-btn)] text-xs"
                            >
                              <span>
                                {String(u.original_filename)} ({String(u.file_role)} · {String(u.uploaded_by)})
                              </span>
                              <a
                                href={`/api/admin/service-uploads/${u.id}/download`}
                                onClick={(e) => {
                                  e.preventDefault();
                                  authFetch(`/api/admin/service-uploads/${u.id}/download`)
                                    .then((r) => r.blob())
                                    .then((blob) => {
                                      const url = URL.createObjectURL(blob);
                                      const a = document.createElement('a');
                                      a.href = url;
                                      a.download = String(u.original_filename);
                                      a.click();
                                    });
                                }}
                                className="text-[var(--accent)] inline-flex items-center gap-1"
                              >
                                <Download size={12} /> Download
                              </a>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[var(--border)]">
                        <label className="pro-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold cursor-pointer">
                          <Upload size={13} className="text-[var(--accent)]" />
                          Upload Final Deliverable &amp; Notify Client
                          <input
                            type="file"
                            className="hidden"
                            accept=".wav,.mp3,.zip,.pdf"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleUploadServiceDeliverable(String(p.id), f);
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}

          {/* 9. LICENSES & SERVICES */}
          {tab === 'licenses' && (
            <div className="space-y-6">
              <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-6 space-y-4">
                <h2 className="font-display text-lg font-bold text-[var(--text)]">
                  Beat License Agreements (2 Tiers)
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {licenses.map((lic) => (
                    <div
                      key={lic.id}
                      className="border border-[var(--border)] bg-[var(--bg)] rounded-[var(--radius-btn)] p-5 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-display font-bold text-[var(--text)]">{lic.name}</span>
                        <span className="font-mono-tabular text-lg font-bold text-[var(--accent)]">
                          ${lic.price_usd.toFixed(2)}
                        </span>
                      </div>
                      <div className="text-xs font-mono-tabular text-[var(--muted)]">
                        Version v{lic.current_version} · Hosted Button: {lic.paypal_hosted_button_id}
                      </div>
                      <button
                        onClick={() => setEditingLicense(JSON.parse(JSON.stringify(lic)))}
                        className="pro-btn-secondary px-3.5 py-2 text-xs cursor-pointer"
                      >
                        Edit Price &amp; Legal Terms
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-6 space-y-4">
                <h2 className="font-display text-lg font-bold text-[var(--text)]">
                  Professional Services Configuration
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {services.map((svc) => (
                    <div
                      key={svc.id}
                      className="border border-[var(--border)] bg-[var(--bg)] rounded-[var(--radius-btn)] p-5 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-display font-bold text-[var(--text)]">{svc.name}</span>
                        <span className="font-mono-tabular text-lg font-bold text-[var(--text)]">
                          ${svc.price_usd.toFixed(2)}
                        </span>
                      </div>
                      <div className="text-xs font-mono-tabular text-[var(--muted)]">
                        Hosted Button: {svc.paypal_hosted_button_id}
                      </div>
                      <button
                        onClick={() => setEditingService(JSON.parse(JSON.stringify(svc)))}
                        className="pro-btn-secondary px-3.5 py-2 text-xs cursor-pointer"
                      >
                        Edit Turnaround, Revisions &amp; Terms
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 10. PAYMENTS */}
          {tab === 'payments' && paymentsData && (
            <div className="space-y-6">
              <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-6 space-y-3">
                <h2 className="font-display text-lg font-bold text-[var(--text)]">PayPal Integration Diagnostics</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono-tabular">
                  <div className="p-3 bg-[var(--bg)] border border-[var(--border)] rounded-[var(--radius-btn)]">
                    Mode: {String(paymentsData.diagnostics.paypalMode).toUpperCase()}
                  </div>
                  <div className="p-3 bg-[var(--bg)] border border-[var(--border)] rounded-[var(--radius-btn)]">
                    Orders API v2 Secret:{' '}
                    {paymentsData.diagnostics.ordersApiEnabled ? 'CONFIGURED' : 'NOT SET (Hosted Buttons Active)'}
                  </div>
                  <div className="p-3 bg-[var(--bg)] border border-[var(--border)] rounded-[var(--radius-btn)]">
                    Webhook ID: {paymentsData.diagnostics.webhookIdConfigured ? 'CONFIGURED' : 'NOT SET'}
                  </div>
                  <div className="p-3 bg-[var(--bg)] border border-[var(--border)] rounded-[var(--radius-btn)]">
                    Checkout Simulation: DISABLED (Production-Ready)
                  </div>
                </div>
              </div>

              <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-6">
                <h3 className="font-display text-base font-bold text-[var(--text)] mb-3">
                  Verified Payment Transactions
                </h3>
                <div className="space-y-2 text-xs font-mono-tabular">
                  {paymentsData.transactions.map((t) => (
                    <div
                      key={String(t.id)}
                      className="p-3 bg-[var(--bg)] border border-[var(--border)] rounded-[var(--radius-btn)] flex justify-between"
                    >
                      <span>
                        {String(t.order_number)} · {String(t.transaction_id)} ({String(t.provider)})
                      </span>
                      <span className="text-[var(--accent)]">
                        ${Number(t.amount_usd).toFixed(2)} {String(t.currency)}
                      </span>
                    </div>
                  ))}
                  {paymentsData.transactions.length === 0 && (
                    <div className="text-[var(--muted)]">No transactions yet.</div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 11. EMAIL NOTIFICATIONS */}
          {tab === 'emails' && (
            <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold text-[var(--text)]">Transactional Email Logs</h2>
                  <p className="text-xs text-[var(--muted)]">
                    Provider: {String(emailCfg.provider || 'resend')} · Live Key:{' '}
                    {emailCfg.hasLiveCredentials ? 'Connected' : 'Pending RESEND_API_KEY in .env'} · Admin Gmail:{' '}
                    {String(emailCfg.adminEmail || 'Not configured in Settings')}
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                {emailLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-4 border border-[var(--border)] bg-[var(--bg)] rounded-[var(--radius-btn)] flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-[var(--text)]">{log.subject}</div>
                      <div className="font-mono-tabular text-[var(--muted)] mt-0.5">
                        To: {log.recipient_email} · Status:{' '}
                        <span className={log.status === 'failed' ? 'text-[var(--accent-2)]' : 'text-[var(--accent)]'}>
                          {log.status.toUpperCase()}
                        </span>{' '}
                        · Attempts: {log.attempt_count}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setPreviewEmail(log)}
                        className="pro-btn-secondary px-3 py-1.5 cursor-pointer"
                      >
                        Preview
                      </button>
                      <button
                        onClick={async () => {
                          const r = await authFetch(`/api/admin/emails/${log.id}/resend`, { method: 'POST' });
                          if (r.ok) {
                            notify('Email resend triggered.');
                            await loadAllAdminData();
                          }
                        }}
                        className="px-3 py-1.5 border border-[var(--accent)] text-[var(--accent)] rounded-[var(--radius-btn)] cursor-pointer"
                      >
                        Resend
                      </button>
                    </div>
                  </div>
                ))}
                {emailLogs.length === 0 && <div className="text-xs text-[var(--muted)]">No emails logged yet.</div>}
              </div>
            </div>
          )}

          {/* 12. SHOPIFY-STYLE FULL STOREFRONT CUSTOMIZER */}
          {tab === 'customization' && (
            <form onSubmit={handleSaveSettings} className="space-y-6">
              {/* Sub-navigation + Live Preview Banner */}
              <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-[11px] font-mono-tabular uppercase tracking-widest text-[var(--accent)] flex items-center gap-1.5">
                      <Sparkles size={13} /> Shopify-Style Theme &amp; Content Studio
                    </div>
                    <h2 className="font-display text-xl font-bold text-[var(--text)] mt-1">
                      Customize Every Color, Photo, Headline, Sentence &amp; Button
                    </h2>
                  </div>
                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="pro-btn-primary px-5 py-2.5 text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50"
                  >
                    {savingSettings ? 'Publishing...' : 'Publish All Changes'}
                  </button>
                </div>

                {/* Live Mini Preview */}
                <div
                  className="border p-5 rounded-[var(--radius-card)] transition-all"
                  style={{
                    backgroundColor: liveBg,
                    borderColor: liveBorder,
                    color: liveText,
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-3 border-b" style={{ borderColor: liveBorder }}>
                    <div className="flex items-center gap-2 text-xs font-mono-tabular">
                      <Eye size={13} style={{ color: liveAccent }} />
                      <span className="font-bold">{settingsMap.brand_name || 'prod.dil0'}</span>
                      <span style={{ color: settingsMap.muted_text_color || '#9DB3A6' }}>
                        · {settingsMap.tagline || 'Live Storefront Preview'}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono-tabular" style={{ color: liveRose }}>
                      {settingsMap.theme_preset || 'forest_emerald'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                    <div className="md:col-span-8 space-y-2">
                      <div className="text-[10px] font-mono-tabular uppercase tracking-widest" style={{ color: liveAccent }}>
                        {settingsMap.hero_kicker || 'Analog Grit · Independent Sound Architecture'}
                      </div>
                      <div className="font-display text-lg font-extrabold leading-snug">
                        {settingsMap.hero_headline || 'Human-Made Beats & Custom Sound.'}
                      </div>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <span
                          className="px-3 py-1.5 text-[11px] font-bold"
                          style={{ backgroundColor: liveAccent, color: '#03120B', borderRadius: 'var(--radius-btn)' }}
                        >
                          {settingsMap.hero_primary_cta || 'Explore Beat Catalog'}
                        </span>
                        <span
                          className="px-3 py-1.5 text-[11px] font-semibold border"
                          style={{
                            backgroundColor: liveSurface,
                            borderColor: liveRose,
                            color: liveText,
                            borderRadius: 'var(--radius-btn)',
                          }}
                        >
                          {settingsMap.hero_secondary_cta || 'Mix & Custom Production'}
                        </span>
                      </div>
                    </div>
                    <div className="md:col-span-4 aspect-[4/3] overflow-hidden border rounded-[var(--radius-btn)]" style={{ borderColor: liveBorder }}>
                      <img
                        src={settingsMap.hero_image_url || siteConfig.hero_image_url}
                        alt="Live hero preview"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </div>
                </div>

                {/* Customizer Section Switcher */}
                <div className="flex flex-wrap gap-2 pt-1">
                  {(
                    [
                      ['theme', 'Colors, Fonts & Style'],
                      ['layout_photos', 'Section Toggles & Photos'],
                      ['header_hero', 'Header, Announcement & Hero'],
                      ['sections_copy', 'Catalog, Licenses & Services Text'],
                      ['footer_socials', 'Footer & Social Links'],
                    ] as Array<[CustomizerSection, string]>
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setCustomizerSection(id)}
                      style={
                        customizerSection === id
                          ? {
                              backgroundColor: 'var(--accent)',
                              color: '#03120B',
                              borderColor: 'var(--accent)',
                            }
                          : undefined
                      }
                      className={`px-3.5 py-2 text-xs font-semibold rounded-[var(--radius-btn)] border cursor-pointer transition-colors ${
                        customizerSection === id
                          ? ''
                          : 'border-[var(--border)] bg-[var(--bg)] text-[var(--muted)] hover:text-[var(--text)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* SUB-SECTION 1: THEME COLORS, PRESETS, TYPOGRAPHY & MOTION */}
              {customizerSection === 'theme' && (
                <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-6 space-y-6 text-xs">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <h3 className="font-display text-base font-bold text-[var(--text)]">Curated Color Themes</h3>
                      <button
                        type="button"
                        onClick={() => applyPreset(THEME_PRESETS[0])}
                        className="text-[var(--accent)] hover:underline cursor-pointer"
                      >
                        Reset to Forest Emerald &amp; Rose
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {THEME_PRESETS.map((p) => {
                        const selected = settingsMap.theme_preset === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => applyPreset(p)}
                            style={
                              selected
                                ? {
                                    borderColor: 'var(--accent)',
                                    backgroundColor: 'color-mix(in srgb, var(--accent) 10%, var(--bg))',
                                  }
                                : undefined
                            }
                            className={`p-4 border rounded-[var(--radius-btn)] text-left flex items-center justify-between gap-3 cursor-pointer ${
                              selected ? '' : 'border-[var(--border)] bg-[var(--bg)] hover:border-[var(--muted)]'
                            }`}
                          >
                            <div>
                              <div className="font-semibold text-[var(--text)]">{p.label}</div>
                              <div className="text-[11px] font-mono-tabular text-[var(--muted)] mt-0.5">
                                {p.bg_color} · {p.accent_color} · {p.secondary_accent_color}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <span className="w-5 h-5 rounded-full border border-white/20" style={{ backgroundColor: p.bg_color }} />
                              <span className="w-5 h-5 rounded-full border border-white/20" style={{ backgroundColor: p.accent_color }} />
                              <span className="w-5 h-5 rounded-full border border-white/20" style={{ backgroundColor: p.secondary_accent_color }} />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Custom Hex Color Pickers */}
                  <div>
                    <h3 className="font-display text-base font-bold text-[var(--text)] mb-3">
                      Custom Palette Colors (Live Edit)
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      {(
                        [
                          ['bg_color', 'Page Background'],
                          ['surface_color', 'Card Surface'],
                          ['surface_alt_color', 'Elevated Surface'],
                          ['accent_color', 'Primary Accent (Emerald)'],
                          ['secondary_accent_color', 'Secondary Accent (Rose Pink)'],
                          ['text_color', 'Primary Text'],
                          ['muted_text_color', 'Muted / Secondary Text'],
                          ['border_color', 'Borders & Dividers'],
                        ] as Array<[string, string]>
                      ).map(([key, label]) => (
                        <div key={key} className="p-3 bg-[var(--bg)] border border-[var(--border)] rounded-[var(--radius-btn)] space-y-2">
                          <label className="block text-[11px] text-[var(--muted)]">{label}</label>
                          <div className="flex items-center gap-2">
                            <input
                              type="color"
                              value={settingsMap[key] || '#040D09'}
                              onChange={(e) => updateSetting(key, e.target.value)}
                              className="w-9 h-8 p-0.5 bg-transparent border border-[var(--border)] rounded cursor-pointer"
                            />
                            <input
                              type="text"
                              value={settingsMap[key] || ''}
                              onChange={(e) => updateSetting(key, e.target.value)}
                              className="pro-input flex-1 px-2.5 py-1.5 text-xs font-mono-tabular"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Fonts, Radius & Animation */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[var(--border)]">
                    <div>
                      <label className="block text-[var(--muted)] mb-1.5">Typography Pairing</label>
                      <select
                        value={settingsMap.font_style || 'editorial'}
                        onChange={(e) => updateSetting('font_style', e.target.value)}
                        className="pro-input w-full px-3 py-2.5 text-xs"
                      >
                        <option value="editorial">Editorial Modern (Syne + Plus Jakarta)</option>
                        <option value="luxury_serif">Luxury Studio Serif (Cormorant + DM Sans)</option>
                        <option value="modern_grotesque">Clean Grotesque (Outfit + Manrope)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[var(--muted)] mb-1.5">Corner Radius Style</label>
                      <select
                        value={settingsMap.border_radius_style || 'soft'}
                        onChange={(e) => updateSetting('border_radius_style', e.target.value)}
                        className="pro-input w-full px-3 py-2.5 text-xs"
                      >
                        <option value="sharp">Sharp Architectural (0px)</option>
                        <option value="soft">Soft Studio (12px / 8px)</option>
                        <option value="rounded">Rounded Modern (18px / 12px)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[var(--muted)] mb-1.5">Animations &amp; Motion</label>
                      <select
                        value={settingsMap.motion_style || 'fluid'}
                        onChange={(e) => updateSetting('motion_style', e.target.value)}
                        className="pro-input w-full px-3 py-2.5 text-xs"
                      >
                        <option value="fluid">Fluid Pro Animations &amp; Hover Glow</option>
                        <option value="minimal">Minimal / Instant Transitions</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* SUB-SECTION 2: VISIBILITY TOGGLES & WEBSITE PHOTOS */}
              {customizerSection === 'layout_photos' && (
                <div className="space-y-6 text-xs">
                  <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-6 space-y-4">
                    <h3 className="font-display text-base font-bold text-[var(--text)]">
                      Storefront Section Visibility (Show / Hide Any Block)
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {(
                        [
                          ['announcement_enabled', 'Top Announcement Bar'],
                          ['show_catalog_section', 'Instrumental Beat Catalog'],
                          ['show_licenses_section', 'Licensing Tiers Breakdown'],
                          ['show_services_section', 'Services Highlight Section'],
                        ] as Array<[string, string]>
                      ).map(([key, label]) => {
                        const checked = (settingsMap[key] ?? 'true') === 'true';
                        return (
                          <label
                            key={key}
                            className="flex items-center justify-between p-3.5 bg-[var(--bg)] border border-[var(--border)] rounded-[var(--radius-btn)] cursor-pointer"
                          >
                            <span className="text-[var(--text)] font-medium">{label}</span>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => updateSetting(key, e.target.checked ? 'true' : 'false')}
                              className="w-4 h-4 accent-[var(--accent)]"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-6 space-y-4">
                    <h3 className="font-display text-base font-bold text-[var(--text)]">
                      Website Photos (Replace With Your Own Studio Photography)
                    </h3>
                    <div className="max-w-md">
                      {(
                        [
                          ['hero_image_url', 'Hero Studio Photo (4:3 Landscape)'],
                        ] as Array<['hero_image_url', string]>
                      ).map(([key, label]) => (
                        <div
                          key={key}
                          className="p-4 bg-[var(--bg)] border border-[var(--border)] rounded-[var(--radius-btn)] space-y-3"
                        >
                          <div className="font-semibold text-[var(--text)]">{label}</div>
                          <div className="aspect-[4/3] overflow-hidden border border-[var(--border)] rounded-[var(--radius-btn)]">
                            <img
                              src={settingsMap[key] || siteConfig[key]}
                              alt={label}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <label className="pro-btn-secondary w-full py-2 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer">
                            <Upload size={13} className="text-[var(--accent)]" />
                            <span>{uploadingImageKey === key ? 'Uploading...' : 'Upload New Photo'}</span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) handleSiteImageUpload(key, f);
                                e.target.value = '';
                              }}
                            />
                          </label>
                          <input
                            type="text"
                            value={settingsMap[key] || ''}
                            onChange={(e) => updateSetting(key, e.target.value)}
                            placeholder="/src/assets/images/..."
                            className="pro-input w-full px-2.5 py-1.5 text-[11px] font-mono-tabular"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* SUB-SECTION 3: HEADER, ANNOUNCEMENT & HERO COPY */}
              {customizerSection === 'header_hero' && (
                <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-6 space-y-6 text-xs">
                  <div className="space-y-4">
                    <h3 className="font-display text-base font-bold text-[var(--text)]">
                      Brand Header, Navigation &amp; Announcement Bar
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[var(--muted)] mb-1">Brand Name</label>
                        <input
                          value={settingsMap.brand_name || ''}
                          onChange={(e) => updateSetting('brand_name', e.target.value)}
                          className="pro-input w-full px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-[var(--muted)] mb-1">Brand Tagline</label>
                        <input
                          value={settingsMap.tagline || ''}
                          onChange={(e) => updateSetting('tagline', e.target.value)}
                          className="pro-input w-full px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-[var(--muted)] mb-1">Announcement Text</label>
                        <input
                          value={settingsMap.announcement_text || ''}
                          onChange={(e) => updateSetting('announcement_text', e.target.value)}
                          className="pro-input w-full px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-[var(--muted)] mb-1">Announcement Link Text</label>
                        <input
                          value={settingsMap.announcement_link_label || ''}
                          onChange={(e) => updateSetting('announcement_link_label', e.target.value)}
                          className="pro-input w-full px-3 py-2 text-sm"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                      {(
                        [
                          ['nav_catalog_label', 'Nav 1 (Catalog)'],
                          ['nav_licenses_label', 'Nav 2 (Licenses)'],
                          ['nav_services_label', 'Nav 3 (Services)'],
                          ['nav_orders_label', 'Nav 4 (Orders)'],
                          ['nav_cta_label', 'Header CTA'],
                        ] as Array<[string, string]>
                      ).map(([k, lbl]) => (
                        <div key={k}>
                          <label className="block text-[var(--muted)] mb-1">{lbl}</label>
                          <input
                            value={settingsMap[k] || ''}
                            onChange={(e) => updateSetting(k, e.target.value)}
                            className="pro-input w-full px-3 py-2 text-xs"
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-4 pt-5 border-t border-[var(--border)]">
                    <h3 className="font-display text-base font-bold text-[var(--text)]">Hero Section Copy &amp; Stats</h3>
                    <div>
                      <label className="block text-[var(--muted)] mb-1">Hero Kicker (Top Small Line)</label>
                      <input
                        value={settingsMap.hero_kicker || ''}
                        onChange={(e) => updateSetting('hero_kicker', e.target.value)}
                        className="pro-input w-full px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[var(--muted)] mb-1">Hero Main Headline</label>
                      <input
                        value={settingsMap.hero_headline || ''}
                        onChange={(e) => updateSetting('hero_headline', e.target.value)}
                        className="pro-input w-full px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[var(--muted)] mb-1">Hero Subheadline Paragraph</label>
                      <textarea
                        rows={3}
                        value={settingsMap.hero_subheadline || ''}
                        onChange={(e) => updateSetting('hero_subheadline', e.target.value)}
                        className="pro-input w-full px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[var(--muted)] mb-1">Primary Hero Button</label>
                        <input
                          value={settingsMap.hero_primary_cta || ''}
                          onChange={(e) => updateSetting('hero_primary_cta', e.target.value)}
                          className="pro-input w-full px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-[var(--muted)] mb-1">Secondary Hero Button</label>
                        <input
                          value={settingsMap.hero_secondary_cta || ''}
                          onChange={(e) => updateSetting('hero_secondary_cta', e.target.value)}
                          className="pro-input w-full px-3 py-2 text-sm"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                      {[1, 2, 3].map((idx) => (
                        <div
                          key={idx}
                          className="p-3 bg-[var(--bg)] border border-[var(--border)] rounded-[var(--radius-btn)] space-y-2"
                        >
                          <label className="block text-[11px] text-[var(--muted)]">Hero Highlight {idx} Title</label>
                          <input
                            value={settingsMap[`hero_stat_${idx}_title`] || ''}
                            onChange={(e) => updateSetting(`hero_stat_${idx}_title`, e.target.value)}
                            className="pro-input w-full px-2.5 py-1.5 text-xs"
                          />
                          <label className="block text-[11px] text-[var(--muted)]">Subtitle</label>
                          <input
                            value={settingsMap[`hero_stat_${idx}_sub`] || ''}
                            onChange={(e) => updateSetting(`hero_stat_${idx}_sub`, e.target.value)}
                            className="pro-input w-full px-2.5 py-1.5 text-xs"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* SUB-SECTION 4: CATALOG, LICENSES, SERVICES, ABOUT & VAULT SENTENCES */}
              {customizerSection === 'sections_copy' && (
                <div className="space-y-6 text-xs">
                  {/* Catalog Copy */}
                  <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-6 space-y-4">
                    <h3 className="font-display text-base font-bold text-[var(--text)]">Catalog Copy &amp; Buttons</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[var(--muted)] mb-1">Catalog Kicker</label>
                        <input
                          value={settingsMap.catalog_kicker || ''}
                          onChange={(e) => updateSetting('catalog_kicker', e.target.value)}
                          className="pro-input w-full px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-[var(--muted)] mb-1">Catalog Headline</label>
                        <input
                          value={settingsMap.catalog_headline || ''}
                          onChange={(e) => updateSetting('catalog_headline', e.target.value)}
                          className="pro-input w-full px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-[var(--muted)] mb-1">Search Placeholder</label>
                        <input
                          value={settingsMap.catalog_search_placeholder || ''}
                          onChange={(e) => updateSetting('catalog_search_placeholder', e.target.value)}
                          className="pro-input w-full px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-[var(--muted)] mb-1">Empty Search Message</label>
                        <input
                          value={settingsMap.catalog_empty_text || ''}
                          onChange={(e) => updateSetting('catalog_empty_text', e.target.value)}
                          className="pro-input w-full px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-[var(--muted)] mb-1">Basic Lease Button Prefix</label>
                        <input
                          value={settingsMap.basic_button_prefix || ''}
                          onChange={(e) => updateSetting('basic_button_prefix', e.target.value)}
                          className="pro-input w-full px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-[var(--muted)] mb-1">Exclusive Lease Button Prefix</label>
                        <input
                          value={settingsMap.exclusive_button_prefix || ''}
                          onChange={(e) => updateSetting('exclusive_button_prefix', e.target.value)}
                          className="pro-input w-full px-3 py-2 text-sm"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Licenses & Services Copy */}
                  <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-6 space-y-4">
                    <h3 className="font-display text-base font-bold text-[var(--text)]">
                      Licenses &amp; Services Section Copy
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[var(--muted)] mb-1">Licenses Kicker</label>
                        <input
                          value={settingsMap.licenses_kicker || ''}
                          onChange={(e) => updateSetting('licenses_kicker', e.target.value)}
                          className="pro-input w-full px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-[var(--muted)] mb-1">Licenses Headline</label>
                        <input
                          value={settingsMap.licenses_headline || ''}
                          onChange={(e) => updateSetting('licenses_headline', e.target.value)}
                          className="pro-input w-full px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-[var(--muted)] mb-1">Basic License Badge Text</label>
                        <input
                          value={settingsMap.basic_badge_text || ''}
                          onChange={(e) => updateSetting('basic_badge_text', e.target.value)}
                          className="pro-input w-full px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-[var(--muted)] mb-1">Exclusive License Badge Text</label>
                        <input
                          value={settingsMap.exclusive_badge_text || ''}
                          onChange={(e) => updateSetting('exclusive_badge_text', e.target.value)}
                          className="pro-input w-full px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-[var(--muted)] mb-1">Services Home Kicker</label>
                        <input
                          value={settingsMap.services_kicker || ''}
                          onChange={(e) => updateSetting('services_kicker', e.target.value)}
                          className="pro-input w-full px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-[var(--muted)] mb-1">Services Home Headline</label>
                        <input
                          value={settingsMap.services_headline || ''}
                          onChange={(e) => updateSetting('services_headline', e.target.value)}
                          className="pro-input w-full px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-[var(--muted)] mb-1">Services Link Label</label>
                        <input
                          value={settingsMap.services_link_label || ''}
                          onChange={(e) => updateSetting('services_link_label', e.target.value)}
                          className="pro-input w-full px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-[var(--muted)] mb-1">Services Card CTA Button</label>
                        <input
                          value={settingsMap.services_cta_label || ''}
                          onChange={(e) => updateSetting('services_cta_label', e.target.value)}
                          className="pro-input w-full px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-[var(--muted)] mb-1">Services Page Kicker</label>
                        <input
                          value={settingsMap.services_page_kicker || ''}
                          onChange={(e) => updateSetting('services_page_kicker', e.target.value)}
                          className="pro-input w-full px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-[var(--muted)] mb-1">Services Page Headline</label>
                        <input
                          value={settingsMap.services_page_headline || ''}
                          onChange={(e) => updateSetting('services_page_headline', e.target.value)}
                          className="pro-input w-full px-3 py-2 text-sm"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[var(--muted)] mb-1">Services Page Intro Sentence</label>
                        <textarea
                          rows={2}
                          value={settingsMap.services_page_intro || ''}
                          onChange={(e) => updateSetting('services_page_intro', e.target.value)}
                          className="pro-input w-full px-3 py-2 text-sm"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* SUB-SECTION 5: FOOTER & SOCIAL LINKS */}
              {customizerSection === 'footer_socials' && (
                <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-6 space-y-4 text-xs">
                  <h3 className="font-display text-base font-bold text-[var(--text)]">
                    Footer Text &amp; Artist Social Links
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <label className="block text-[var(--muted)] mb-1">Footer Tagline / Copyright Note</label>
                      <input
                        value={settingsMap.footer_copyright_text || ''}
                        onChange={(e) => updateSetting('footer_copyright_text', e.target.value)}
                        className="pro-input w-full px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[var(--muted)] mb-1">Footer Order Link Label</label>
                      <input
                        value={settingsMap.footer_orders_label || ''}
                        onChange={(e) => updateSetting('footer_orders_label', e.target.value)}
                        className="pro-input w-full px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[var(--muted)] mb-1">Footer Services Link Label</label>
                      <input
                        value={settingsMap.footer_services_label || ''}
                        onChange={(e) => updateSetting('footer_services_label', e.target.value)}
                        className="pro-input w-full px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[var(--muted)] mb-1">Instagram URL</label>
                      <input
                        value={settingsMap.instagram_url || ''}
                        onChange={(e) => updateSetting('instagram_url', e.target.value)}
                        placeholder="https://instagram.com/proddil0"
                        className="pro-input w-full px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[var(--muted)] mb-1">YouTube URL</label>
                      <input
                        value={settingsMap.youtube_url || ''}
                        onChange={(e) => updateSetting('youtube_url', e.target.value)}
                        placeholder="https://youtube.com/@proddil0"
                        className="pro-input w-full px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[var(--muted)] mb-1">Telegram URL</label>
                      <input
                        value={settingsMap.telegram_url || ''}
                        onChange={(e) => updateSetting('telegram_url', e.target.value)}
                        placeholder="https://t.me/proddil0"
                        className="pro-input w-full px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[var(--muted)] mb-1">BeatStars URL (Receipt Footer)</label>
                      <input
                        value={settingsMap.beatstars_url || ''}
                        onChange={(e) => updateSetting('beatstars_url', e.target.value)}
                        placeholder="https://www.beatstars.com/proddil0"
                        className="pro-input w-full px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[var(--muted)] mb-1">Spotify URL</label>
                      <input
                        value={settingsMap.spotify_url || ''}
                        onChange={(e) => updateSetting('spotify_url', e.target.value)}
                        placeholder="https://open.spotify.com/artist/..."
                        className="pro-input w-full px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[var(--muted)] mb-1">SoundCloud URL</label>
                      <input
                        value={settingsMap.soundcloud_url || ''}
                        onChange={(e) => updateSetting('soundcloud_url', e.target.value)}
                        placeholder="https://soundcloud.com/proddil0"
                        className="pro-input w-full px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[var(--muted)] mb-1">Discord Invite URL</label>
                      <input
                        value={settingsMap.discord_url || ''}
                        onChange={(e) => updateSetting('discord_url', e.target.value)}
                        placeholder="https://discord.gg/..."
                        className="pro-input w-full px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <span className="text-xs text-[var(--muted)]">
                  Changes preview immediately here and apply globally across the client store once published.
                </span>
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="pro-btn-primary px-6 py-3 text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50"
                >
                  {savingSettings ? 'Saving...' : 'Save & Publish Storefront'}
                </button>
              </div>
            </form>
          )}

          {/* 14. SETTINGS */}
          {tab === 'settings' && (
            <form
              onSubmit={handleSaveSettings}
              className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-6 space-y-5"
            >
              <h2 className="font-display text-lg font-bold text-[var(--text)]">
                Notifications, Support &amp; Database Backups
              </h2>

              <div className="space-y-4 text-xs">
                <div>
                  <label className="block text-[var(--muted)] mb-1">Administrator Sale Notification Gmail</label>
                  <input
                    type="email"
                    value={settingsMap.admin_notification_email || ''}
                    onChange={(e) => updateSetting('admin_notification_email', e.target.value)}
                    placeholder="your-name@gmail.com"
                    className="pro-input w-full px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[var(--muted)] mb-1">Customer Support Email</label>
                  <input
                    type="email"
                    value={settingsMap.support_email || ''}
                    onChange={(e) => updateSetting('support_email', e.target.value)}
                    className="pro-input w-full px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[var(--muted)] mb-1">Transactional Email Provider</label>
                    <select
                      value={settingsMap.email_provider || 'resend'}
                      onChange={(e) => updateSetting('email_provider', e.target.value)}
                      className="pro-input w-full px-3.5 py-2.5 text-sm"
                    >
                      <option value="resend">Resend (Recommended)</option>
                      <option value="brevo">Brevo</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[var(--muted)] mb-1">Verified Sender (EMAIL_FROM)</label>
                    <input
                      value={settingsMap.email_from || ''}
                      onChange={(e) => updateSetting('email_from', e.target.value)}
                      className="pro-input w-full px-3.5 py-2.5 text-sm"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  className="pro-btn-primary px-5 py-2.5 text-xs font-bold uppercase tracking-wider cursor-pointer"
                >
                  Save Changes
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const r = await authFetch('/api/admin/backup', { method: 'POST' });
                    const d = await r.json();
                    if (r.ok) notify(`Database backup created: ${d.path}`);
                  }}
                  className="pro-btn-secondary inline-flex items-center gap-2 px-4 py-2.5 text-xs cursor-pointer"
                >
                  <Database size={14} /> Create SQLite Backup Now
                </button>
              </div>
            </form>
          )}
        </main>
      </div>

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            className="w-full max-w-md bg-[var(--surface)] border rounded-[var(--radius-card)] p-6 space-y-4"
            style={{ borderColor: 'var(--accent-2)' }}
          >
            <div className="flex items-center gap-2 text-[var(--accent-2)] font-bold text-sm">
              <AlertTriangle size={18} />
              <span>{deleteTarget.permanent ? 'Permanent Deletion Confirmation' : 'Delete Beat Confirmation'}</span>
            </div>
            <p className="text-xs text-[var(--text)] leading-relaxed">
              Target: <strong>{deleteTarget.beat.title}</strong>
            </p>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              {deleteTarget.permanent
                ? 'Permanent deletion removes the beat record irreversibly. Beats with existing customer orders are protected and cannot be purged.'
                : 'Soft deleting removes this beat immediately from the public store, search results, and active collections, and prevents new purchases. Previous customers retain their license agreements and download access. You can restore it anytime from Trash.'}
            </p>
            {deleteTarget.permanent && (
              <div>
                <label className="block text-xs text-[var(--muted)] mb-1">
                  Type exact title <strong>{deleteTarget.beat.title}</strong> to confirm:
                </label>
                <input
                  value={permanentConfirmInput}
                  onChange={(e) => setPermanentConfirmInput(e.target.value)}
                  className="pro-input w-full px-3 py-2 text-xs"
                />
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => {
                  setDeleteTarget(null);
                  setPermanentConfirmInput('');
                }}
                className="pro-btn-secondary px-4 py-2 text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDelete}
                className="pro-btn-rose px-4 py-2 text-xs font-bold cursor-pointer"
              >
                {deleteTarget.permanent ? 'Permanently Delete' : 'Move to Trash'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Beat Modal */}
      {beatModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveBeat}
            className="w-full max-w-xl bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-card)] p-6 space-y-4 my-8"
          >
            <h3 className="font-display text-lg font-bold text-[var(--text)]">
              {beatModal.mode === 'create' ? 'Upload New Instrumental' : `Edit ${beatModal.beat?.title}`}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block text-[var(--muted)] mb-1">Beat Title</label>
                <input
                  required
                  value={beatForm.title}
                  onChange={(e) => setBeatForm({ ...beatForm, title: e.target.value })}
                  className="pro-input w-full px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">BPM</label>
                <input
                  type="number"
                  required
                  value={beatForm.bpm}
                  onChange={(e) => setBeatForm({ ...beatForm, bpm: e.target.value })}
                  className="pro-input w-full px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">Musical Key</label>
                <input
                  required
                  value={beatForm.musical_key}
                  onChange={(e) => setBeatForm({ ...beatForm, musical_key: e.target.value })}
                  className="pro-input w-full px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">Genre</label>
                <input
                  required
                  value={beatForm.genre}
                  onChange={(e) => setBeatForm({ ...beatForm, genre: e.target.value })}
                  className="pro-input w-full px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">Mood</label>
                <input
                  required
                  value={beatForm.mood}
                  onChange={(e) => setBeatForm({ ...beatForm, mood: e.target.value })}
                  className="pro-input w-full px-3 py-2"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[var(--muted)] mb-1">Description</label>
                <textarea
                  rows={2}
                  value={beatForm.description}
                  onChange={(e) => setBeatForm({ ...beatForm, description: e.target.value })}
                  className="pro-input w-full px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">Cover Artwork (4:3 Landscape JPG/PNG/WEBP)</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setBeatFiles({ ...beatFiles, coverFile: e.target.files?.[0] || null })}
                  className="w-full text-[var(--muted)]"
                />
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">Tagged Preview Audio (MP3/WAV)</label>
                <input
                  type="file"
                  accept="audio/*"
                  onChange={(e) => setBeatFiles({ ...beatFiles, previewFile: e.target.files?.[0] || null })}
                  className="w-full text-[var(--muted)]"
                />
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">Private Untagged MP3</label>
                <input
                  type="file"
                  accept=".mp3,audio/mpeg"
                  onChange={(e) => setBeatFiles({ ...beatFiles, mp3File: e.target.files?.[0] || null })}
                  className="w-full text-[var(--muted)]"
                />
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">Private Untagged WAV</label>
                <input
                  type="file"
                  accept=".wav,audio/wav"
                  onChange={(e) => setBeatFiles({ ...beatFiles, wavFile: e.target.files?.[0] || null })}
                  className="w-full text-[var(--muted)]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[var(--muted)] mb-1">Private Trackout Stems ZIP</label>
                <input
                  type="file"
                  accept=".zip"
                  onChange={(e) => setBeatFiles({ ...beatFiles, zipFile: e.target.files?.[0] || null })}
                  className="w-full text-[var(--muted)]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border)]">
              <button
                type="button"
                onClick={() => setBeatModal(null)}
                className="pro-btn-secondary px-4 py-2 text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button type="submit" className="pro-btn-primary px-4 py-2 text-xs font-bold cursor-pointer">
                Save Instrumental
              </button>
            </div>
          </form>
        </div>
      )}

      {/* License Editor Modal */}
      {editingLicense && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveLicense}
            className="w-full max-w-2xl bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-card)] p-6 space-y-4 my-8"
          >
            <h3 className="font-display text-lg font-bold text-[var(--text)]">
              Edit {editingLicense.name} (Creates Version v{editingLicense.current_version + 1})
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs max-h-[60vh] overflow-y-auto pr-1">
              <div>
                <label className="block text-[var(--muted)] mb-1">Price (USD)</label>
                <input
                  type="number"
                  step="0.01"
                  value={editingLicense.price_usd}
                  onChange={(e) => setEditingLicense({ ...editingLicense, price_usd: Number(e.target.value) })}
                  className="pro-input w-full px-3 py-2"
                />
              </div>
              {Object.entries(editingLicense.terms).map(([k, v]) => (
                <div key={k} className="sm:col-span-2">
                  <label className="block text-[var(--muted)] mb-1">{k.replace(/_/g, ' ')}</label>
                  <input
                    value={v || ''}
                    onChange={(e) =>
                      setEditingLicense({
                        ...editingLicense,
                        terms: { ...editingLicense.terms, [k]: e.target.value },
                      })
                    }
                    className="pro-input w-full px-3 py-2"
                  />
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border)]">
              <button
                type="button"
                onClick={() => setEditingLicense(null)}
                className="pro-btn-secondary px-4 py-2 text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button type="submit" className="pro-btn-primary px-4 py-2 text-xs font-bold cursor-pointer">
                Publish License Version
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Service Editor Modal */}
      {editingService && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveService}
            className="w-full max-w-xl bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-card)] p-6 space-y-3 text-xs my-8"
          >
            <h3 className="font-display text-lg font-bold text-[var(--text)]">Edit {editingService.name}</h3>
            <div>
              <label className="block text-[var(--muted)] mb-1">Price (USD)</label>
              <input
                type="number"
                step="0.01"
                value={editingService.price_usd}
                onChange={(e) => setEditingService({ ...editingService, price_usd: Number(e.target.value) })}
                className="pro-input w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">Turnaround Policy</label>
              <input
                value={editingService.turnaround_text}
                onChange={(e) => setEditingService({ ...editingService, turnaround_text: e.target.value })}
                className="pro-input w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">Revisions Policy</label>
              <input
                value={editingService.revisions_text}
                onChange={(e) => setEditingService({ ...editingService, revisions_text: e.target.value })}
                className="pro-input w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">Supported Formats</label>
              <input
                value={editingService.supported_formats_text}
                onChange={(e) => setEditingService({ ...editingService, supported_formats_text: e.target.value })}
                className="pro-input w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">Delivery Conditions</label>
              <textarea
                rows={2}
                value={editingService.delivery_conditions_text}
                onChange={(e) => setEditingService({ ...editingService, delivery_conditions_text: e.target.value })}
                className="pro-input w-full px-3 py-2"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border)]">
              <button
                type="button"
                onClick={() => setEditingService(null)}
                className="pro-btn-secondary px-4 py-2 cursor-pointer"
              >
                Cancel
              </button>
              <button type="submit" className="pro-btn-primary px-4 py-2 font-bold cursor-pointer">
                Save Service
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Email Preview Modal */}
      {previewEmail && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-card)] p-6 space-y-4 my-8">
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-[var(--text)]">{previewEmail.subject}</div>
              <button onClick={() => setPreviewEmail(null)} className="text-xs text-[var(--muted)] cursor-pointer">
                Close
              </button>
            </div>
            <pre className="p-4 bg-[var(--bg)] border border-[var(--border)] rounded-[var(--radius-btn)] text-xs text-[var(--muted)] whitespace-pre-wrap font-mono-tabular">
              {previewEmail.text_preview}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
