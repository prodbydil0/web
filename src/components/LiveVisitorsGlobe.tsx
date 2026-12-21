import React, { useMemo, useRef, useState, useEffect, useCallback } from 'react';
import {
  geoOrthographic,
  geoNaturalEarth1,
  geoPath,
  geoGraticule,
  geoDistance,
} from 'd3-geo';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { FeatureCollection, Geometry } from 'geojson';
import worldAtlas from 'world-atlas/countries-110m.json';
import {
  Globe2,
  Map as MapIcon,
  RefreshCw,
  RotateCw,
  Pause,
  Smartphone,
  Tablet,
  Monitor,
  Trash2,
  MapPin,
  Users,
  Activity,
  Eye,
  Compass,
} from 'lucide-react';
import type { VisitorAnalyticsResponse, VisitorLocation } from '../types';

interface LiveVisitorsGlobeProps {
  data: VisitorAnalyticsResponse | null;
  loading: boolean;
  range: '24h' | '7d' | '30d' | 'all';
  onRangeChange: (range: '24h' | '7d' | '30d' | 'all') => void;
  onRefresh: () => void;
  onClear: () => void;
}

const VIEW_WIDTH = 640;
const VIEW_HEIGHT = 440;
const GLOBE_RADIUS = 186;
const GLOBE_CENTER: [number, number] = [VIEW_WIDTH / 2, VIEW_HEIGHT / 2];

function countryFlag(code: string): string {
  const clean = (code || '').toUpperCase();
  if (!/^[A-Z]{2}$/.test(clean) || clean === 'XX' || clean === 'ZZ') return '🌐';
  const offset = 127397;
  return String.fromCodePoint(clean.charCodeAt(0) + offset, clean.charCodeAt(1) + offset);
}

function relativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 45) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

function normalizeCountryName(name: string): string {
  return name.toLowerCase().replace(/[^a-z]/g, '');
}

const COUNTRY_NAME_ALIASES: Record<string, string> = {
  unitedstates: 'unitedstatesofamerica',
  usa: 'unitedstatesofamerica',
  uk: 'unitedkingdom',
  moldova: 'moldova',
  republicofmoldova: 'moldova',
  russia: 'russia',
  russianfederation: 'russia',
  southkorea: 'southkorea',
  korearepublicof: 'southkorea',
  czechia: 'czechia',
  czechrepublic: 'czechia',
  uae: 'unitedarabemirates',
  vietnam: 'vietnam',
};

export function LiveVisitorsGlobe({
  data,
  loading,
  range,
  onRangeChange,
  onRefresh,
  onClear,
}: LiveVisitorsGlobeProps) {
  const [viewMode, setViewMode] = useState<'globe' | 'map'>('globe');
  const [rotation, setRotation] = useState<[number, number, number]>([-18, -28, 0]);
  const [autoRotate, setAutoRotate] = useState(true);
  const [hoveredPoint, setHoveredPoint] = useState<{
    visitor: VisitorLocation;
    x: number;
    y: number;
  } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const draggingRef = useRef<{ startX: number; startY: number; startRot: [number, number, number] } | null>(null);
  const animRef = useRef<number | null>(null);
  const focusedRef = useRef(false);

  const worldFeatures = useMemo(() => {
    const topo = worldAtlas as unknown as Topology<{
      countries: GeometryCollection<{ name?: string }>;
    }>;
    return feature(topo, topo.objects.countries) as FeatureCollection<Geometry, { name?: string }>;
  }, []);

  const graticuleGeo = useMemo(() => geoGraticule().step([20, 20])(), []);

  // Build set of country names with visitors for soft landmass illumination
  const highlightedCountries = useMemo(() => {
    const map = new Map<string, { visitors: number; active: boolean }>();
    for (const c of data?.countries || []) {
      const raw = normalizeCountryName(c.country_name);
      const aliased = COUNTRY_NAME_ALIASES[raw] || raw;
      map.set(raw, { visitors: c.visitors, active: c.active_now > 0 });
      map.set(aliased, { visitors: c.visitors, active: c.active_now > 0 });
    }
    return map;
  }, [data?.countries]);

  // Smooth fly-to animation when selecting a visitor/country
  const focusLocation = useCallback((lng: number, lat: number, visitorId?: string) => {
    setAutoRotate(false);
    focusedRef.current = true;
    if (visitorId) setSelectedId(visitorId);
    if (viewMode !== 'globe') return;

    if (animRef.current) cancelAnimationFrame(animRef.current);
    const targetLng = -lng;
    const targetLat = Math.max(-68, Math.min(68, -lat));

    setRotation((current) => {
      const startLng = current[0];
      const startLat = current[1];
      let deltaLng = ((targetLng - startLng + 540) % 360) - 180;
      const deltaLat = targetLat - startLat;
      const startTime = performance.now();
      const duration = 700;

      const step = (now: number) => {
        const t = Math.min(1, (now - startTime) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        setRotation([startLng + deltaLng * eased, startLat + deltaLat * eased, 0]);
        if (t < 1) {
          animRef.current = requestAnimationFrame(step);
        }
      };
      animRef.current = requestAnimationFrame(step);
      return current;
    });
  }, [viewMode]);

  // Auto-focus first visitor once when real points arrive
  useEffect(() => {
    const pts = data?.mapPoints || [];
    if (pts.length > 0 && !focusedRef.current) {
      const first = pts[0];
      if (first.longitude !== null && first.latitude !== null) {
        focusedRef.current = true;
        setRotation([-first.longitude, Math.max(-60, Math.min(60, -first.latitude)), 0]);
      }
    }
  }, [data?.mapPoints]);

  // Gentle auto-rotate for 3D Earth Globe
  useEffect(() => {
    if (viewMode !== 'globe' || !autoRotate) return;
    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(48, now - last);
      last = now;
      if (!draggingRef.current && !hoveredPoint) {
        setRotation((prev) => [(prev[0] + dt * 0.011) % 360, prev[1], 0]);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [viewMode, autoRotate, hoveredPoint]);

  useEffect(() => {
    return () => {
      if (animRef.current) cancelAnimationFrame(animRef.current);
    };
  }, []);

  const projection = useMemo(() => {
    if (viewMode === 'map') {
      return geoNaturalEarth1().fitExtent(
        [
          [16, 18],
          [VIEW_WIDTH - 16, VIEW_HEIGHT - 18],
        ],
        worldFeatures,
      );
    }
    return geoOrthographic()
      .scale(GLOBE_RADIUS)
      .translate(GLOBE_CENTER)
      .clipAngle(90)
      .rotate(rotation);
  }, [viewMode, rotation, worldFeatures]);

  const pathGenerator = useMemo(() => geoPath(projection), [projection]);

  const centerLonLat: [number, number] = useMemo(() => [-rotation[0], -rotation[1]], [rotation]);

  const visiblePoints = useMemo(() => {
    const pts = data?.mapPoints || [];
    const out: Array<{ visitor: VisitorLocation; x: number; y: number }> = [];
    for (const v of pts) {
      if (v.latitude === null || v.longitude === null) continue;
      if (viewMode === 'globe') {
        const dist = geoDistance([v.longitude, v.latitude], centerLonLat);
        if (dist > Math.PI / 2 - 0.02) continue;
      }
      const projected = projection([v.longitude, v.latitude]);
      if (!projected) continue;
      out.push({ visitor: v, x: projected[0], y: projected[1] });
    }
    return out;
  }, [data?.mapPoints, viewMode, projection, centerLonLat]);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (viewMode !== 'globe') return;
    if (animRef.current) cancelAnimationFrame(animRef.current);
    (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
    draggingRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startRot: rotation,
    };
    setHoveredPoint(null);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingRef.current || viewMode !== 'globe') return;
    const dx = e.clientX - draggingRef.current.startX;
    const dy = e.clientY - draggingRef.current.startY;
    setRotation([
      draggingRef.current.startRot[0] + dx * 0.35,
      Math.max(-72, Math.min(72, draggingRef.current.startRot[1] - dy * 0.35)),
      0,
    ]);
  };

  const handlePointerUp = () => {
    draggingRef.current = null;
  };

  const summary = data?.summary || { activeNow: 0, totalVisitors: 0, totalPageViews: 0, countriesCount: 0 };
  const countries = data?.countries || [];
  const visitors = data?.visitors || [];
  const maxCountryVisitors = Math.max(1, ...countries.map((c) => c.visitors));

  const renderDeviceIcon = (type: VisitorLocation['device_type']) => {
    if (type === 'mobile') return <Smartphone size={12} className="text-[var(--muted)]" />;
    if (type === 'tablet') return <Tablet size={12} className="text-[var(--muted)]" />;
    return <Monitor size={12} className="text-[var(--muted)]" />;
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-5">
          <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-[var(--muted)] flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[var(--accent)] animate-pulse" />
            Active Now (5m)
          </div>
          <div className="font-mono-tabular text-2xl font-bold text-[var(--accent)] mt-1.5">
            {summary.activeNow}
          </div>
        </div>
        <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-5">
          <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-[var(--muted)] flex items-center gap-1.5">
            <Users size={12} className="text-[var(--accent)]" />
            Unique Visitors
          </div>
          <div className="font-mono-tabular text-2xl font-bold text-[var(--text)] mt-1.5">
            {summary.totalVisitors}
          </div>
        </div>
        <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-5">
          <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-[var(--muted)] flex items-center gap-1.5">
            <Eye size={12} className="text-[var(--accent-2)]" />
            Page Views
          </div>
          <div className="font-mono-tabular text-2xl font-bold text-[var(--text)] mt-1.5">
            {summary.totalPageViews}
          </div>
        </div>
        <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-5">
          <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-[var(--muted)] flex items-center gap-1.5">
            <Compass size={12} className="text-[var(--accent-2)]" />
            Countries Reached
          </div>
          <div className="font-mono-tabular text-2xl font-bold text-[var(--text)] mt-1.5">
            {summary.countriesCount}
          </div>
        </div>
      </div>

      {/* Main Earth Globe + Countries Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Interactive Earth Globe / 2D World Map */}
        <div className="xl:col-span-8 border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-[var(--text)] flex items-center gap-2">
                <Globe2 size={18} className="text-[var(--accent)]" />
                Live Visitor Globe
              </h2>
              <p className="text-xs text-[var(--muted)] mt-0.5">
                {viewMode === 'globe'
                  ? 'Drag to spin Earth · Click any country or visitor to fly to their location'
                  : 'Flat world projection · Hover pins to inspect country & active page'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Time Range Filter */}
              <div className="flex items-center border border-[var(--border)] bg-[var(--bg)] rounded-[var(--radius-btn)] p-0.5 text-[11px]">
                {(['24h', '7d', '30d', 'all'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => onRangeChange(r)}
                    className={`px-2.5 py-1 rounded-[calc(var(--radius-btn)-2px)] font-mono-tabular cursor-pointer transition-colors ${
                      range === r
                        ? 'bg-[var(--accent)] text-[#03120B] font-bold'
                        : 'text-[var(--muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    {r === 'all' ? 'All' : r.toUpperCase()}
                  </button>
                ))}
              </div>

              {/* 3D Globe vs 2D Map */}
              <button
                type="button"
                onClick={() => setViewMode((m) => (m === 'globe' ? 'map' : 'globe'))}
                className="pro-btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                title="Switch projection"
              >
                {viewMode === 'globe' ? <MapIcon size={13} /> : <Globe2 size={13} />}
                <span>{viewMode === 'globe' ? '2D Map' : '3D Earth'}</span>
              </button>

              {viewMode === 'globe' && (
                <button
                  type="button"
                  onClick={() => setAutoRotate((a) => !a)}
                  className="pro-btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer"
                  title={autoRotate ? 'Pause rotation' : 'Resume rotation'}
                >
                  {autoRotate ? <Pause size={13} /> : <RotateCw size={13} />}
                </button>
              )}

              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                className="pro-btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                title="Refresh visitors"
              >
                <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>

          {/* Interactive SVG Globe Canvas */}
          <div
            className="relative rounded-[var(--radius-card)] border border-[var(--border)] overflow-hidden select-none"
            style={{
              background:
                'radial-gradient(circle at 50% 48%, color-mix(in srgb, var(--accent) 16%, #030907), #020604 72%)',
            }}
          >
            <svg
              viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
              className={`w-full h-auto block ${viewMode === 'globe' ? 'cursor-grab active:cursor-grabbing' : ''}`}
              style={{ touchAction: 'none' }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onPointerLeave={() => {
                draggingRef.current = null;
                setHoveredPoint(null);
              }}
            >
              <defs>
                <radialGradient id="oceanGlow" cx="42%" cy="35%" r="70%">
                  <stop offset="0%" stopColor="#0E2B20" />
                  <stop offset="55%" stopColor="#06140E" />
                  <stop offset="100%" stopColor="#020806" />
                </radialGradient>
                <radialGradient id="limbAura" cx="50%" cy="50%" r="50%">
                  <stop offset="76%" stopColor="#10B981" stopOpacity="0" />
                  <stop offset="93%" stopColor="#10B981" stopOpacity="0.16" />
                  <stop offset="100%" stopColor="#F472B6" stopOpacity="0.28" />
                </radialGradient>
                <filter id="pinGlow" x="-80%" y="-80%" width="260%" height="260%">
                  <feGaussianBlur stdDeviation="3.5" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              {viewMode === 'globe' && (
                <>
                  <circle cx={GLOBE_CENTER[0]} cy={GLOBE_CENTER[1]} r={GLOBE_RADIUS + 20} fill="url(#limbAura)" />
                  <circle
                    cx={GLOBE_CENTER[0]}
                    cy={GLOBE_CENTER[1]}
                    r={GLOBE_RADIUS}
                    fill="url(#oceanGlow)"
                    stroke="rgba(16, 185, 129, 0.35)"
                    strokeWidth="1.2"
                  />
                </>
              )}

              {/* Graticule grid */}
              <path
                d={pathGenerator(graticuleGeo) || ''}
                fill="none"
                stroke="rgba(157, 179, 166, 0.1)"
                strokeWidth="0.6"
              />

              {/* Countries */}
              <g>
                {worldFeatures.features.map((feat, idx) => {
                  const name = String(feat.properties?.name || '');
                  const info = highlightedCountries.get(normalizeCountryName(name));
                  const fill = info
                    ? info.active
                      ? '#155D41'
                      : '#123F2E'
                    : '#0B2017';
                  const stroke = info
                    ? info.active
                      ? '#34D399'
                      : '#1E6A4C'
                    : '#1A3E2F';
                  return (
                    <path
                      key={feat.id ?? idx}
                      d={pathGenerator(feat) || ''}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={info ? 0.9 : 0.45}
                    />
                  );
                })}
              </g>

              {/* Visitor Location Points */}
              <g>
                {visiblePoints.map(({ visitor, x, y }) => {
                  const isSelected = selectedId === visitor.id;
                  const pinColor = visitor.is_active ? '#34D399' : '#F472B6';
                  return (
                    <g
                      key={visitor.id}
                      transform={`translate(${x}, ${y})`}
                      className="cursor-pointer"
                      onPointerEnter={() => setHoveredPoint({ visitor, x, y })}
                      onPointerLeave={() => setHoveredPoint(null)}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (visitor.longitude !== null && visitor.latitude !== null) {
                          focusLocation(visitor.longitude, visitor.latitude, visitor.id);
                        }
                        setHoveredPoint({ visitor, x, y });
                      }}
                    >
                      {visitor.is_active && (
                        <circle
                          r={8}
                          fill="none"
                          stroke={pinColor}
                          strokeWidth="1.6"
                          className="visitor-pulse-ring"
                        />
                      )}
                      {isSelected && (
                        <circle r={12} fill="none" stroke="#ffffff" strokeWidth="1.2" opacity="0.85" />
                      )}
                      <circle r={isSelected ? 5.5 : 4.2} fill={pinColor} filter="url(#pinGlow)" />
                      <circle r={1.8} fill="#ffffff" />
                      {/* Larger invisible hit area */}
                      <circle r={14} fill="transparent" />
                    </g>
                  );
                })}
              </g>
            </svg>

            {/* Floating Hover Tooltip */}
            {hoveredPoint && (
              <div
                className="pointer-events-none absolute z-20 px-3 py-2 rounded-[var(--radius-btn)] border border-[var(--border)] shadow-xl text-xs max-w-[230px]"
                style={{
                  backgroundColor: 'rgba(8, 24, 17, 0.95)',
                  left: `${Math.min(72, Math.max(4, (hoveredPoint.x / VIEW_WIDTH) * 100))}%`,
                  top: `${Math.max(4, (hoveredPoint.y / VIEW_HEIGHT) * 100 - 15)}%`,
                  transform: 'translate(-50%, -100%)',
                }}
              >
                <div className="font-semibold text-[var(--text)] flex items-center gap-1.5">
                  <span>{countryFlag(hoveredPoint.visitor.country_code)}</span>
                  <span className="truncate">
                    {hoveredPoint.visitor.city ? `${hoveredPoint.visitor.city}, ` : ''}
                    {hoveredPoint.visitor.country_name}
                  </span>
                </div>
                <div className="text-[11px] font-mono-tabular text-[var(--muted)] mt-0.5 flex items-center justify-between gap-3">
                  <span>{hoveredPoint.visitor.page_path}</span>
                  <span className={hoveredPoint.visitor.is_active ? 'text-[var(--accent)]' : 'text-[var(--accent-2)]'}>
                    {hoveredPoint.visitor.is_active ? 'Active' : relativeTime(hoveredPoint.visitor.last_seen_at)}
                  </span>
                </div>
              </div>
            )}

            {/* Legend */}
            <div
              className="absolute bottom-3 left-3 flex flex-wrap items-center gap-3 px-3 py-1.5 rounded-[var(--radius-btn)] border border-[var(--border)] text-[11px] text-[var(--muted)]"
              style={{ backgroundColor: 'rgba(4, 13, 9, 0.86)' }}
            >
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />
                Active (5m)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--accent-2)]" />
                Recent
              </span>
              <span className="font-mono-tabular text-[var(--text)]">
                {visiblePoints.length} mapped
              </span>
            </div>

            {data && data.mapPoints.length === 0 && (
              <div
                className="absolute bottom-3 right-3 max-w-[260px] px-3 py-2 rounded-[var(--radius-btn)] border border-[var(--border)] text-[11px] text-[var(--muted)]"
                style={{ backgroundColor: 'rgba(4, 13, 9, 0.88)' }}
              >
                Real location points appear automatically as visitors open your storefront from public networks.
              </div>
            )}
          </div>
        </div>

        {/* Top Countries Breakdown */}
        <div className="xl:col-span-4 border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
              <h3 className="font-display text-base font-bold text-[var(--text)] flex items-center gap-2">
                <MapPin size={15} className="text-[var(--accent)]" />
                Visitors by Country
              </h3>
              <span className="text-[11px] font-mono-tabular text-[var(--muted)]">
                {countries.length} regions
              </span>
            </div>

            {countries.length === 0 ? (
              <div className="text-xs text-[var(--muted)] py-8 text-center">
                No storefront visitors recorded in this time window yet.
              </div>
            ) : (
              <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
                {countries.map((c) => {
                  const pct = Math.max(6, Math.round((c.visitors / maxCountryVisitors) * 100));
                  const matchingPoint = data?.mapPoints.find(
                    (p) => p.country_code === c.country_code && p.latitude !== null && p.longitude !== null,
                  );
                  return (
                    <button
                      key={c.country_code}
                      type="button"
                      onClick={() => {
                        if (matchingPoint?.longitude != null && matchingPoint?.latitude != null) {
                          focusLocation(matchingPoint.longitude, matchingPoint.latitude, matchingPoint.id);
                        }
                      }}
                      className="w-full text-left p-2.5 rounded-[var(--radius-btn)] border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)] transition-colors space-y-1.5 cursor-pointer"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[var(--text)] font-medium flex items-center gap-2 truncate">
                          <span>{countryFlag(c.country_code)}</span>
                          <span className="truncate">{c.country_name}</span>
                          {c.active_now > 0 && (
                            <span
                              className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0"
                              title={`${c.active_now} active now`}
                            />
                          )}
                        </span>
                        <span className="font-mono-tabular text-[var(--text)] font-bold shrink-0 ml-2">
                          {c.visitors}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[var(--surface-alt)] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${pct}%`,
                            background: c.active_now > 0
                              ? 'linear-gradient(90deg, var(--accent), #34D399)'
                              : 'linear-gradient(90deg, var(--accent-2), var(--accent))',
                          }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Clear Log Control (inline confirmation, no window.confirm) */}
          <div className="pt-3 border-t border-[var(--border)] flex items-center justify-between gap-2 text-[11px]">
            <span className="text-[var(--muted)]">IP addresses are anonymized (hashed)</span>
            {confirmClear ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmClear(false);
                    onClear();
                  }}
                  className="px-2.5 py-1 rounded-[var(--radius-btn)] font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-2)', color: '#16050E' }}
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-2 py-1 text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                disabled={visitors.length === 0}
                className="inline-flex items-center gap-1 text-[var(--muted)] hover:text-[var(--accent-2)] disabled:opacity-40 cursor-pointer"
              >
                <Trash2 size={12} />
                Clear
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Recent Visitors Feed */}
      <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius-card)] p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
          <h3 className="font-display text-base font-bold text-[var(--text)] flex items-center gap-2">
            <Activity size={15} className="text-[var(--accent-2)]" />
            Recent Storefront Visitors
          </h3>
          <span className="text-xs font-mono-tabular text-[var(--muted)]">{visitors.length} sessions</span>
        </div>

        {visitors.length === 0 ? (
          <div className="text-xs text-[var(--muted)] py-6 text-center">
            Visit the public storefront from any browser or phone to see real sessions recorded here.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-[11px] font-mono-tabular uppercase tracking-wider text-[var(--muted)] border-b border-[var(--border)]">
                  <th className="py-2.5 pr-4">Location</th>
                  <th className="py-2.5 pr-4">Coordinates</th>
                  <th className="py-2.5 pr-4">Page</th>
                  <th className="py-2.5 pr-4">Device</th>
                  <th className="py-2.5 pr-4">Views</th>
                  <th className="py-2.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {visitors.map((v) => {
                  const hasCoords = v.latitude !== null && v.longitude !== null;
                  return (
                    <tr
                      key={v.id}
                      onClick={() => {
                        if (v.longitude !== null && v.latitude !== null) {
                          focusLocation(v.longitude, v.latitude, v.id);
                        }
                      }}
                      className={`${
                        hasCoords ? 'cursor-pointer hover:bg-[var(--bg)]' : ''
                      } ${selectedId === v.id ? 'bg-[var(--bg)]' : ''} transition-colors`}
                    >
                      <td className="py-3 pr-4 whitespace-nowrap">
                        <div className="flex items-center gap-2 text-[var(--text)] font-medium">
                          <span>{countryFlag(v.country_code)}</span>
                          <span>
                            {v.city ? `${v.city}, ` : ''}
                            {v.country_name}
                          </span>
                        </div>
                        {v.region && <div className="text-[11px] text-[var(--muted)] pl-6">{v.region}</div>}
                      </td>
                      <td className="py-3 pr-4 font-mono-tabular text-[var(--muted)] whitespace-nowrap">
                        {hasCoords ? `${v.latitude!.toFixed(2)}, ${v.longitude!.toFixed(2)}` : 'Local / Private'}
                      </td>
                      <td className="py-3 pr-4 font-mono-tabular text-[var(--text)] whitespace-nowrap">
                        {v.page_path}
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-[var(--muted)] capitalize">
                          {renderDeviceIcon(v.device_type)}
                          {v.device_type}
                        </span>
                      </td>
                      <td className="py-3 pr-4 font-mono-tabular text-[var(--text)]">{v.visit_count}</td>
                      <td className="py-3 text-right whitespace-nowrap font-mono-tabular">
                        {v.is_active ? (
                          <span className="text-[var(--accent)] font-semibold">● Live</span>
                        ) : (
                          <span className="text-[var(--muted)]">{relativeTime(v.last_seen_at)}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
