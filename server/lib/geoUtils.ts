export interface CachedGeocodeResult {
  lat: number | null;
  lng: number | null;
  formattedAddress?: string;
  placeId?: string;
  verificationStatus: 'verified_osm' | 'unverified';
  sourceLabel: string;
  countryCode?: string | null;
  expiresAt: number;
}

export interface VerifiedFacilityItem {
  name: string;
  category: string;
  distanceMeters: number;
  sourceName: 'OpenStreetMap Overpass';
}

export interface NearbyFacilitiesLookup {
  available: boolean;
  facilities: VerifiedFacilityItem[];
  statusNote: string;
}

const geocodeCache = new Map<string, CachedGeocodeResult>();
const facilitiesCache = new Map<string, { value: NearbyFacilitiesLookup; expiresAt: number }>();

const GEOCODE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_GEOCODE_CACHE = 500;
const MAX_FACILITIES_CACHE = 200;

function getCachedGeocode(key: string): CachedGeocodeResult | null {
  const hit = geocodeCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    geocodeCache.delete(key);
    return null;
  }
  return hit;
}

function setCachedGeocode(
  key: string,
  value: Omit<CachedGeocodeResult, 'expiresAt'>
): CachedGeocodeResult {
  if (geocodeCache.size >= MAX_GEOCODE_CACHE) {
    const oldest = geocodeCache.keys().next().value;
    if (oldest) geocodeCache.delete(oldest);
  }
  const entry: CachedGeocodeResult = {
    ...value,
    expiresAt: Date.now() + GEOCODE_CACHE_TTL_MS,
  };
  geocodeCache.set(key, entry);
  return entry;
}

export async function fetchJsonWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 7000
): Promise<{ ok: boolean; status: number; data: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    return { ok: res.ok, status: res.status, data: parsed };
  } finally {
    clearTimeout(timer);
  }
}

export async function geocodePlaceReal(query: string): Promise<CachedGeocodeResult> {
  const normalized = query.trim().replace(/\s+/g, ' ');
  if (!normalized) {
    return {
      lat: null,
      lng: null,
      verificationStatus: 'unverified',
      sourceLabel: 'Empty query — coordinates unverified',
      countryCode: null,
      expiresAt: Date.now() + GEOCODE_CACHE_TTL_MS,
    };
  }

  const cacheKey = normalized.toLowerCase();
  const cached = getCachedGeocode(cacheKey);
  if (cached) return cached;

  try {
    const nominatimUrl = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=1&q=${encodeURIComponent(
      normalized
    )}`;
    const resp = await fetchJsonWithTimeout(
      nominatimUrl,
      {
        method: 'GET',
        headers: {
          'User-Agent': 'TripSim-Travel-Simulator/1.0 (https://tripsim.app)',
          Accept: 'application/json',
        },
      },
      2500
    );
    if (resp.ok && Array.isArray(resp.data) && resp.data.length > 0) {
      const top = resp.data[0] as {
        lat?: string;
        lon?: string;
        display_name?: string;
        address?: { country_code?: string };
      };
      const latNum = Number(top.lat);
      const lngNum = Number(top.lon);
      if (Number.isFinite(latNum) && Number.isFinite(lngNum)) {
        return setCachedGeocode(cacheKey, {
          lat: latNum,
          lng: lngNum,
          formattedAddress: top.display_name || normalized,
          countryCode: top.address?.country_code
            ? top.address.country_code.toUpperCase()
            : null,
          verificationStatus: 'verified_osm',
          sourceLabel: 'Verified via OpenStreetMap Nominatim',
        });
      }
    }
  } catch {
    // Return unverified below
  }

  return setCachedGeocode(cacheKey, {
    lat: null,
    lng: null,
    verificationStatus: 'unverified',
    sourceLabel: 'Coordinates unverified — excluded from distance calculations',
    countryCode: null,
  });
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function extractMidpointInrServer(text?: string, fallback = 0): number {
  if (!text) return fallback;
  const cleaned = text.replace(/,/g, '');
  const matches = cleaned.match(/\d+/g);
  if (!matches || matches.length === 0) return fallback;
  const nums = matches
    .map((n) => Number(n))
    .filter((n) => Number.isFinite(n) && n > 0 && n < 100_000_000);
  if (nums.length === 0) return fallback;
  if (nums.length === 1) return nums[0];
  return Math.round((nums[0] + nums[1]) / 2);
}

export async function fetchNearbyFacilitiesOsm(
  lat: number | null,
  lng: number | null,
  radiusMeters = 1500
): Promise<NearbyFacilitiesLookup> {
  if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return {
      available: false,
      facilities: [],
      statusNote: 'Property coordinates could not be verified, so nearby facilities were not guessed.',
    };
  }

  const cacheKey = `${lat.toFixed(3)},${lng.toFixed(3)},${radiusMeters}`;
  const cached = facilitiesCache.get(cacheKey);
  if (cached && Date.now() <= cached.expiresAt) {
    return cached.value;
  }

  const overpassQuery = `[out:json][timeout:4];(node["amenity"~"^(pharmacy|hospital|clinic|atm|restaurant|cafe|bus_station)$"](around:${radiusMeters},${lat},${lng});node["railway"="station"](around:${radiusMeters},${lat},${lng}););out body 18;`;

  try {
    const resp = await fetchJsonWithTimeout(
      'https://overpass-api.de/api/interpreter',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'User-Agent': 'TripSim-Travel-Simulator/1.0',
        },
        body: `data=${encodeURIComponent(overpassQuery)}`,
      },
      4500
    );

    if (!resp.ok || !resp.data || typeof resp.data !== 'object') {
      const unavailable: NearbyFacilitiesLookup = {
        available: false,
        facilities: [],
        statusNote: 'Live OpenStreetMap Overpass facility lookup unavailable right now.',
      };
      return unavailable;
    }

    const elements =
      (resp.data as {
        elements?: Array<{
          lat?: number;
          lon?: number;
          tags?: { name?: string; amenity?: string; railway?: string };
        }>;
      }).elements ?? [];

    const seen = new Set<string>();
    const items: VerifiedFacilityItem[] = [];

    for (const el of elements) {
      if (typeof el.lat !== 'number' || typeof el.lon !== 'number') continue;
      const rawName = el.tags?.name?.trim();
      const rawCat = el.tags?.amenity || (el.tags?.railway === 'station' ? 'transit station' : '');
      if (!rawName || !rawCat) continue;
      const dedupeKey = `${rawName.toLowerCase()}|${rawCat.toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const distMeters = Math.round(haversineKm(lat, lng, el.lat, el.lon) * 1000);
      items.push({
        name: rawName.slice(0, 80),
        category: rawCat.replace(/_/g, ' '),
        distanceMeters: distMeters,
        sourceName: 'OpenStreetMap Overpass',
      });
    }

    items.sort((a, b) => a.distanceMeters - b.distanceMeters);
    const sliced = items.slice(0, 6);

    const result: NearbyFacilitiesLookup = {
      available: sliced.length > 0,
      facilities: sliced,
      statusNote:
        sliced.length > 0
          ? `Verified ${sliced.length} nearby facilities within ${(radiusMeters / 1000).toFixed(1)} km via OpenStreetMap Overpass.`
          : `No named OSM facilities mapped within ${(radiusMeters / 1000).toFixed(1)} km; no unverified amenities invented.`,
    };

    if (facilitiesCache.size >= MAX_FACILITIES_CACHE) {
      const oldest = facilitiesCache.keys().next().value;
      if (oldest) facilitiesCache.delete(oldest);
    }
    facilitiesCache.set(cacheKey, {
      value: result,
      expiresAt: Date.now() + GEOCODE_CACHE_TTL_MS,
    });
    return result;
  } catch {
    return {
      available: false,
      facilities: [],
      statusNote: 'Live OpenStreetMap Overpass query timed out; no facilities invented.',
    };
  }
}
