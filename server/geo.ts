import crypto from 'crypto';
import net from 'net';
import type express from 'express';

export interface ResolvedGeo {
  country_code: string;
  country_name: string;
  city: string;
  region: string;
  latitude: number | null;
  longitude: number | null;
  ip_hash: string;
}

const IP_HASH_SALT = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const geoCache = new Map<string, { expiresAt: number; data: Omit<ResolvedGeo, 'ip_hash'> }>();
const CACHE_TTL_MS = 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 1000;

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });

function countryNameFromCode(code: string): string {
  const upper = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper) || upper === 'XX' || upper === 'ZZ') return 'Unknown';
  try {
    return regionNames.of(upper) || upper;
  } catch {
    return upper;
  }
}

function hashIp(ip: string): string {
  if (!ip) return '';
  return crypto.createHash('sha256').update(`${IP_HASH_SALT}:${ip}`).digest('hex').slice(0, 24);
}

function normalizeIp(raw: string): string {
  let ip = raw.trim();
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  return ip;
}

export function isPrivateOrLoopbackIp(ip: string): boolean {
  const clean = normalizeIp(ip);
  const version = net.isIP(clean);
  if (version === 0) return true;
  if (version === 4) {
    const parts = clean.split('.').map(Number);
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    return false;
  }
  const lower = clean.toLowerCase();
  return (
    lower === '::1' ||
    lower === '::' ||
    lower.startsWith('fe80:') ||
    lower.startsWith('fc') ||
    lower.startsWith('fd')
  );
}

function extractClientIp(req: express.Request): string {
  const headerCandidates = [
    req.headers['cf-connecting-ip'],
    req.headers['true-client-ip'],
    req.headers['x-real-ip'],
    req.headers['x-forwarded-for'],
  ];
  for (const cand of headerCandidates) {
    if (!cand) continue;
    const raw = Array.isArray(cand) ? cand[0] : cand;
    const first = raw.split(',')[0]?.trim();
    if (first && net.isIP(normalizeIp(first)) !== 0) {
      return normalizeIp(first);
    }
  }
  const sock = req.socket?.remoteAddress || '';
  return normalizeIp(sock);
}

function parseCoord(val: unknown, min: number, max: number): number | null {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

function readHeader(req: express.Request, name: string): string {
  const v = req.headers[name];
  if (!v) return '';
  return (Array.isArray(v) ? v[0] : v).trim();
}

function extractProxyGeo(req: express.Request): Omit<ResolvedGeo, 'ip_hash'> {
  const countryCodeRaw = (
    readHeader(req, 'cf-ipcountry') ||
    readHeader(req, 'x-vercel-ip-country') ||
    readHeader(req, 'x-appengine-country') ||
    readHeader(req, 'x-country-code')
  ).toUpperCase();
  const countryCode = /^[A-Z]{2}$/.test(countryCodeRaw) && countryCodeRaw !== 'XX' && countryCodeRaw !== 'ZZ'
    ? countryCodeRaw
    : 'XX';

  let city =
    readHeader(req, 'cf-ipcity') ||
    readHeader(req, 'x-vercel-ip-city') ||
    readHeader(req, 'x-appengine-city');
  try {
    if (city) city = decodeURIComponent(city);
  } catch {
    // Keep raw city string if decoding fails
  }

  const region =
    readHeader(req, 'cf-region') ||
    readHeader(req, 'x-vercel-ip-country-region') ||
    readHeader(req, 'x-appengine-region');

  let latitude = parseCoord(
    readHeader(req, 'cf-iplatitude') || readHeader(req, 'x-vercel-ip-latitude'),
    -90,
    90,
  );
  let longitude = parseCoord(
    readHeader(req, 'cf-iplongitude') || readHeader(req, 'x-vercel-ip-longitude'),
    -180,
    180,
  );

  const gaeLatLng = readHeader(req, 'x-appengine-citylatlong');
  if ((latitude === null || longitude === null) && gaeLatLng.includes(',')) {
    const [latStr, lngStr] = gaeLatLng.split(',');
    latitude = parseCoord(latStr, -90, 90);
    longitude = parseCoord(lngStr, -180, 180);
  }

  return {
    country_code: countryCode,
    country_name: countryNameFromCode(countryCode),
    city: city.slice(0, 80),
    region: region.slice(0, 80),
    latitude,
    longitude,
  };
}

async function lookupPublicIpGeo(ip: string): Promise<Omit<ResolvedGeo, 'ip_hash'> | null> {
  if (!ip || isPrivateOrLoopbackIp(ip)) return null;

  const cached = geoCache.get(ip);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const resp = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}?fields=success,country,country_code,region,city,latitude,longitude`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      success?: boolean;
      country?: string;
      country_code?: string;
      region?: string;
      city?: string;
      latitude?: number;
      longitude?: number;
    };
    if (!json.success) return null;

    const code = /^[A-Z]{2}$/.test(String(json.country_code || '').toUpperCase())
      ? String(json.country_code).toUpperCase()
      : 'XX';

    const data: Omit<ResolvedGeo, 'ip_hash'> = {
      country_code: code,
      country_name: String(json.country || countryNameFromCode(code)).slice(0, 80),
      city: String(json.city || '').slice(0, 80),
      region: String(json.region || '').slice(0, 80),
      latitude: parseCoord(json.latitude, -90, 90),
      longitude: parseCoord(json.longitude, -180, 180),
    };

    if (geoCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = geoCache.keys().next().value;
      if (oldestKey) geoCache.delete(oldestKey);
    }
    geoCache.set(ip, { expiresAt: Date.now() + CACHE_TTL_MS, data });
    return data;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveVisitorGeo(req: express.Request): Promise<ResolvedGeo> {
  const ip = extractClientIp(req);
  const ip_hash = hashIp(ip);
  const fromHeaders = extractProxyGeo(req);

  if (fromHeaders.country_code !== 'XX' && fromHeaders.latitude !== null && fromHeaders.longitude !== null) {
    return { ...fromHeaders, ip_hash };
  }

  // Skip outbound lookup during automated unit tests
  if (process.env.NODE_ENV === 'test') {
    return { ...fromHeaders, ip_hash };
  }

  const fromLookup = await lookupPublicIpGeo(ip);
  if (fromLookup) {
    return {
      country_code: fromHeaders.country_code !== 'XX' ? fromHeaders.country_code : fromLookup.country_code,
      country_name: fromHeaders.country_code !== 'XX' ? fromHeaders.country_name : fromLookup.country_name,
      city: fromHeaders.city || fromLookup.city,
      region: fromHeaders.region || fromLookup.region,
      latitude: fromHeaders.latitude ?? fromLookup.latitude,
      longitude: fromHeaders.longitude ?? fromLookup.longitude,
      ip_hash,
    };
  }

  return { ...fromHeaders, ip_hash };
}
