import { Router } from 'express';
import { formatGroqError, getAiClient } from '../groqClient.ts';
import { sanitizeSimulationRequest } from '../types.ts';
import { runPlanBAgent } from '../agents/planBAgent.ts';
import { fetchJsonWithTimeout, geocodePlaceReal } from '../lib/geoUtils.ts';

function describeWmoWeatherCode(code: number): {
  label: string;
  risk: 'Low' | 'Moderate' | 'High';
  note: string;
} {
  if (code === 0) return { label: 'Clear sky', risk: 'Low', note: 'Favorable outdoor sightseeing conditions.' };
  if (code === 1 || code === 2) {
    return { label: 'Partly cloudy', risk: 'Low', note: 'Comfortable outdoor visibility.' };
  }
  if (code === 3) return { label: 'Overcast', risk: 'Low', note: 'Mild cloud cover; keep light layer handy.' };
  if (code === 45 || code === 48) {
    return { label: 'Fog / mist', risk: 'Moderate', note: 'Possible highway or early morning visibility delays.' };
  }
  if ((code >= 51 && code <= 57) || code === 61 || code === 80) {
    return { label: 'Light rain / drizzle', risk: 'Moderate', note: 'Carry umbrella/rain shell; keep indoor museum backups.' };
  }
  if (code === 63 || code === 65 || code === 81 || code === 82) {
    return { label: 'Moderate to heavy rain', risk: 'High', note: 'Likely road slowdowns and outdoor sightseeing disruption.' };
  }
  if (code >= 71 && code <= 77 || code === 85 || code === 86) {
    return { label: 'Snow / wintry mix', risk: 'High', note: 'Check mountain pass closures and transport delays.' };
  }
  if (code >= 95) {
    return { label: 'Thunderstorm risk', risk: 'High', note: 'Shift exposed outdoor activities to covered indoor venues.' };
  }
  return { label: 'Variable conditions', risk: 'Moderate', note: 'Monitor local updates closer to departure.' };
}

interface StaticEmergencyCountryRecord {
  countryName: string;
  contacts: Array<{ service: string; number: string; notes: string; officialSource: string }>;
}

// Verified national emergency numbers from official government directories ONLY.
// For any unlisted country, the API explicitly returns emergencyNumbersVerified: false and NEVER invents numbers.
const VERIFIED_EMERGENCY_DIRECTORY: Record<string, StaticEmergencyCountryRecord> = {
  IN: {
    countryName: 'India',
    contacts: [
      {
        service: 'National Single Emergency Number (Police / Fire / Medical)',
        number: '112',
        notes: 'Pan-India Emergency Response Support System (ERSS), works across mobile & landline networks.',
        officialSource: 'Ministry of Home Affairs / india.gov.in',
      },
      {
        service: 'Police',
        number: '100',
        notes: 'Direct police helpline (also routed via 112).',
        officialSource: 'india.gov.in Emergency Helplines',
      },
      {
        service: 'Medical / Ambulance',
        number: '108 / 102',
        notes: '108 for emergency ambulance & trauma response; 102 for maternal/patient transport.',
        officialSource: 'National Health Mission / india.gov.in',
      },
      {
        service: 'Fire Brigade',
        number: '101',
        notes: 'Fire and rescue emergency dispatch.',
        officialSource: 'india.gov.in Emergency Helplines',
      },
      {
        service: 'Tourist Helpline (24x7 Multilingual)',
        number: '1363 (or 1800-11-1363)',
        notes: 'Ministry of Tourism 24x7 assistance in 12 languages for domestic and international travellers.',
        officialSource: 'Ministry of Tourism, Govt. of India (tourism.gov.in)',
      },
      {
        service: 'Women Helpline',
        number: '1091 / 181',
        notes: '24-hour emergency women safety helpline.',
        officialSource: 'india.gov.in',
      },
    ],
  },
  US: {
    countryName: 'United States',
    contacts: [
      {
        service: 'Police / Fire / Medical Emergency',
        number: '911',
        notes: 'Nationwide emergency dispatch for police, fire, and ambulance.',
        officialSource: 'usa.gov / FCC',
      },
    ],
  },
  CA: {
    countryName: 'Canada',
    contacts: [
      {
        service: 'Police / Fire / Medical Emergency',
        number: '911',
        notes: 'Nationwide emergency dispatch across provinces and territories.',
        officialSource: 'publicsafety.gc.ca',
      },
    ],
  },
  GB: {
    countryName: 'United Kingdom',
    contacts: [
      {
        service: 'Police / Fire / Medical Emergency',
        number: '999 / 112',
        notes: 'Emergency services across England, Scotland, Wales & Northern Ireland.',
        officialSource: 'gov.uk',
      },
      {
        service: 'NHS Non-Emergency Medical Advice',
        number: '111',
        notes: '24/7 urgent medical guidance when not life-threatening.',
        officialSource: 'nhs.uk',
      },
    ],
  },
  AE: {
    countryName: 'United Arab Emirates',
    contacts: [
      { service: 'Police Emergency', number: '999', notes: 'UAE Police emergency response.', officialSource: 'u.ae' },
      { service: 'Ambulance', number: '998', notes: 'National medical emergency ambulance.', officialSource: 'u.ae' },
      { service: 'Fire / Civil Defence', number: '997', notes: 'Fire and rescue.', officialSource: 'u.ae' },
    ],
  },
  SG: {
    countryName: 'Singapore',
    contacts: [
      { service: 'Police Emergency', number: '999', notes: 'Singapore Police Force.', officialSource: 'gov.sg' },
      { service: 'Ambulance & Fire (SCDF)', number: '995', notes: 'Emergency medical & fire rescue.', officialSource: 'scdf.gov.sg' },
    ],
  },
  TH: {
    countryName: 'Thailand',
    contacts: [
      { service: 'Police Emergency', number: '191', notes: 'Royal Thai Police.', officialSource: 'touristpolice.go.th' },
      { service: 'Medical Emergency', number: '1669', notes: 'National Institute for Emergency Medicine.', officialSource: 'niems.go.th' },
      { service: 'Tourist Police', number: '1155', notes: '24-hour English-speaking Tourist Police support.', officialSource: 'touristpolice.go.th' },
    ],
  },
  JP: {
    countryName: 'Japan',
    contacts: [
      { service: 'Police', number: '110', notes: 'National police emergency.', officialSource: 'japan.travel / JNTO' },
      { service: 'Fire & Ambulance', number: '119', notes: 'Medical ambulance and fire rescue.', officialSource: 'japan.travel / JNTO' },
    ],
  },
  AU: {
    countryName: 'Australia',
    contacts: [
      { service: 'Police / Fire / Ambulance', number: '000', notes: 'Triple Zero nationwide emergency.', officialSource: 'triplezero.gov.au' },
    ],
  },
  FR: {
    countryName: 'France',
    contacts: [
      { service: 'EU Emergency (All Services)', number: '112', notes: 'Pan-European emergency number.', officialSource: 'service-public.fr' },
      { service: 'Medical (SAMU)', number: '15', notes: 'Urgent medical response.', officialSource: 'service-public.fr' },
    ],
  },
  DE: {
    countryName: 'Germany',
    contacts: [
      { service: 'Police', number: '110', notes: 'Police dispatch.', officialSource: 'bmi.bund.de' },
      { service: 'Fire & Ambulance / EU Emergency', number: '112', notes: 'Emergency medical & fire.', officialSource: 'bmi.bund.de' },
    ],
  },
  IT: {
    countryName: 'Italy',
    contacts: [
      { service: 'Single Emergency Number', number: '112', notes: 'Unified emergency services.', officialSource: 'interno.gov.it' },
    ],
  },
  CH: {
    countryName: 'Switzerland',
    contacts: [
      { service: 'Police', number: '117', notes: 'Swiss Police emergency.', officialSource: 'ch.ch' },
      { service: 'Ambulance / EU Emergency', number: '144 / 112', notes: 'Medical emergency (144) or universal 112.', officialSource: 'ch.ch' },
    ],
  },
  NP: {
    countryName: 'Nepal',
    contacts: [
      { service: 'Police', number: '100', notes: 'Nepal Police emergency.', officialSource: 'nepalpolice.gov.np' },
      { service: 'Tourist Police', number: '1144', notes: 'Nepal Tourist Police assistance.', officialSource: 'ntb.gov.np' },
    ],
  },
  LK: {
    countryName: 'Sri Lanka',
    contacts: [
      { service: 'Police Emergency', number: '119', notes: 'Sri Lanka Police emergency.', officialSource: 'police.lk' },
      { service: 'Suwa Seriya Ambulance', number: '1990', notes: 'Free pre-hospital ambulance service.', officialSource: '1990.lk' },
    ],
  },
  ID: {
    countryName: 'Indonesia',
    contacts: [
      { service: 'National Emergency', number: '112', notes: 'Unified emergency dispatch in major regions.', officialSource: 'indonesia.go.id' },
      { service: 'Police / Ambulance', number: '110 / 118', notes: 'Direct police (110) and medical ambulance (118).', officialSource: 'indonesia.go.id' },
    ],
  },
  VN: {
    countryName: 'Vietnam',
    contacts: [
      { service: 'Police', number: '113', notes: 'Public Security emergency.', officialSource: 'vietnam.travel' },
      { service: 'Medical Ambulance', number: '115', notes: 'Emergency medical services.', officialSource: 'vietnam.travel' },
    ],
  },
  MY: {
    countryName: 'Malaysia',
    contacts: [
      { service: 'Police / Ambulance / Fire', number: '999', notes: 'MERS 999 nationwide emergency dispatch.', officialSource: 'malaysia.gov.my' },
    ],
  },
};

function inferCountryCodeFromText(destination: string): string | null {
  const lower = destination.toLowerCase();
  const indianSignals = [
    'india', 'kashmir', 'srinagar', 'gulmarg', 'pahalgam', 'goa', 'panjim', 'jaipur',
    'udaipur', 'jodhpur', 'darjeeling', 'kerala', 'munnar', 'kochi', 'alleppey', 'delhi',
    'mumbai', 'bengaluru', 'bangalore', 'chennai', 'hyderabad', 'kolkata', 'manali',
    'shimla', 'leh', 'ladakh', 'rishikesh', 'varanasi', 'agra', 'ooty', 'coorg', 'mysuru',
    'hampi', 'gangtok', 'shillong', 'andaman', 'pondicherry', 'puducherry', 'pune',
  ];
  if (indianSignals.some((s) => lower.includes(s))) return 'IN';
  if (lower.includes('dubai') || lower.includes('abu dhabi') || lower.includes('uae')) return 'AE';
  if (lower.includes('singapore')) return 'SG';
  if (lower.includes('bangkok') || lower.includes('phuket') || lower.includes('krabi') || lower.includes('thailand')) return 'TH';
  if (lower.includes('bali') || lower.includes('jakarta') || lower.includes('indonesia')) return 'ID';
  if (lower.includes('tokyo') || lower.includes('kyoto') || lower.includes('osaka') || lower.includes('japan')) return 'JP';
  if (lower.includes('london') || lower.includes('edinburgh') || lower.includes('uk')) return 'GB';
  if (lower.includes('paris') || lower.includes('nice') || lower.includes('france')) return 'FR';
  if (lower.includes('zurich') || lower.includes('interlaken') || lower.includes('switzerland')) return 'CH';
  if (lower.includes('rome') || lower.includes('venice') || lower.includes('milan') || lower.includes('italy')) return 'IT';
  if (lower.includes('kathmandu') || lower.includes('pokhara') || lower.includes('nepal')) return 'NP';
  if (lower.includes('colombo') || lower.includes('kandy') || lower.includes('sri lanka')) return 'LK';
  if (lower.includes('hanoi') || lower.includes('da nang') || lower.includes('vietnam')) return 'VN';
  if (lower.includes('kuala lumpur') || lower.includes('langkawi') || lower.includes('malaysia')) return 'MY';
  return null;
}

export function createIntelRouter(): Router {
  const router = Router();

  // 1. Real Coordinate Geocoding (OSM Nominatim; NEVER invents coordinates)
  router.post('/geocode', async (req, res) => {
    const body = (req.body ?? {}) as { items?: Array<Record<string, unknown>> };
    const rawItems = Array.isArray(body.items) ? body.items.slice(0, 35) : [];

    if (rawItems.length === 0) {
      res.status(400).json({ error: 'Provide at least one place item to geocode.' });
      return;
    }

    const results: Array<Record<string, unknown>> = [];
    for (const item of rawItems) {
      const id = typeof item.id === 'string' ? item.id.slice(0, 80) : `loc-${results.length}`;
      const label = typeof item.label === 'string' ? item.label.slice(0, 140) : 'Location';
      const query = typeof item.query === 'string' ? item.query.trim().slice(0, 200) : label;
      const category = typeof item.category === 'string' ? item.category : 'attraction';
      const subtitle = typeof item.subtitle === 'string' ? item.subtitle.slice(0, 180) : undefined;
      const priceHint = typeof item.priceHint === 'string' ? item.priceHint.slice(0, 80) : undefined;
      const dayNumber =
        typeof item.dayNumber === 'number' && Number.isInteger(item.dayNumber)
          ? item.dayNumber
          : undefined;

      if (!query) {
        results.push({
          id,
          label,
          query,
          category,
          subtitle,
          dayNumber,
          priceHint,
          lat: null,
          lng: null,
          verificationStatus: 'unverified',
          sourceLabel: 'Empty query — coordinates unverified',
        });
        continue;
      }

      const geo = await geocodePlaceReal(query);
      results.push({
        id,
        label,
        query,
        category,
        subtitle,
        dayNumber,
        priceHint,
        lat: geo.lat,
        lng: geo.lng,
        formattedAddress: geo.formattedAddress,
        placeId: geo.placeId,
        verificationStatus: geo.verificationStatus,
        sourceLabel: geo.sourceLabel,
      });
    }

    res.json({ points: results });
  });

  // 2. Weather Intelligence Agent (Real Open-Meteo / Google Weather API — NEVER invents weather numbers)
  router.get('/weather', async (req, res) => {
    const destination = String(req.query.destination || '').trim().slice(0, 100);
    const startDateRaw = String(req.query.startDate || '').trim();
    const daysRaw = Number(req.query.days) || 5;
    const days = Math.min(14, Math.max(1, Math.round(daysRaw)));

    if (!destination) {
      res.status(400).json({ error: 'destination query parameter is required.' });
      return;
    }

    try {
      const geo = await geocodePlaceReal(destination);
      let lat = geo.lat;
      let lng = geo.lng;
      let resolvedName = geo.formattedAddress || destination;

      // Secondary Open-Meteo Geocoding lookup if general geocode didn't resolve
      if (lat === null || lng === null) {
        const omGeoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
          destination.split(',')[0].trim()
        )}&count=1&language=en&format=json`;
        const omGeoResp = await fetchJsonWithTimeout(omGeoUrl);
        if (omGeoResp.ok && omGeoResp.data && typeof omGeoResp.data === 'object') {
          const first = (omGeoResp.data as { results?: Array<Record<string, unknown>> }).results?.[0];
          if (typeof first?.latitude === 'number' && typeof first?.longitude === 'number') {
            lat = first.latitude;
            lng = first.longitude;
            resolvedName = `${first.name || destination}${first.country ? `, ${first.country}` : ''}`;
          }
        }
      }

      const nowIso = new Date().toISOString().slice(0, 10);
      if (lat === null || lng === null) {
        res.json({
          destination,
          resolvedLocationName: null,
          lat: null,
          lng: null,
          liveForecastAvailable: false,
          sourceName: 'Open-Meteo Meteorological API',
          lastChecked: nowIso,
          reasonIfUnavailable: `Could not verify exact geographic coordinates for "${destination}", so no live forecast could be retrieved.`,
          forecastUncertaintyNote:
            'No meteorological data was fabricated. Verify your destination spelling or check national meteorological bulletins directly.',
          dailyForecast: [],
          disruptionAlerts: [],
        });
        return;
      }

      // Determine forecast horizon relative to today (Open-Meteo supports up to 16 days ahead)
      const todayMs = Date.UTC(
        new Date().getUTCFullYear(),
        new Date().getUTCMonth(),
        new Date().getUTCDate()
      );
      const hasValidStartDate = /^\d{4}-\d{2}-\d{2}$/.test(startDateRaw);
      let withinLiveWindow = true;
      let windowNotice = '';

      if (hasValidStartDate) {
        const [y, m, d] = startDateRaw.split('-').map(Number);
        const targetMs = Date.UTC(y, m - 1, d);
        const diffDays = Math.round((targetMs - todayMs) / (24 * 60 * 60 * 1000));
        if (diffDays > 15) {
          withinLiveWindow = false;
          windowNotice = `Selected start date (${startDateRaw}) is ${diffDays} days away. Live deterministic forecasts cover up to 16 days ahead; showing no invented forecast beyond the reliable meteorological window.`;
        } else if (diffDays < -2) {
          withinLiveWindow = false;
          windowNotice = `Selected start date (${startDateRaw}) is in the past. Showing current 7-day forecast conditions only when trips are upcoming.`;
        }
      }

      if (!withinLiveWindow) {
        res.json({
          destination,
          resolvedLocationName: resolvedName,
          lat,
          lng,
          liveForecastAvailable: false,
          sourceName: 'Open-Meteo (16-day forecast limit)',
          lastChecked: nowIso,
          reasonIfUnavailable: windowNotice,
          forecastUncertaintyNote:
            'Medium-range forecasts beyond 10–16 days carry substantial synoptic uncertainty. Re-check live forecast intelligence within 7–10 days of departure before finalizing outdoor excursions.',
          dailyForecast: [],
          disruptionAlerts: [
            'Check live meteorological updates 5–7 days prior to travel before locking non-refundable outdoor activities.',
          ],
        });
        return;
      }

      // Fetch real forecast from Open-Meteo (zero API key rate exhaustion risk)
      const omUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&daily=weathercode,temperature_2m_max,temperature_2m_min,precipitation_probability_max,windspeed_10m_max&timezone=auto&forecast_days=${Math.min(
        16,
        Math.max(7, days + 2)
      )}`;
      const omResp = await fetchJsonWithTimeout(omUrl);
      if (!omResp.ok || !omResp.data || typeof omResp.data !== 'object') {
        res.json({
          destination,
          resolvedLocationName: resolvedName,
          lat,
          lng,
          liveForecastAvailable: false,
          sourceName: 'Open-Meteo Meteorological API',
          lastChecked: nowIso,
          reasonIfUnavailable: 'Live weather provider is temporarily unreachable.',
          forecastUncertaintyNote:
            'Weather conditions are not guessed when the live meteorological feed is unreachable.',
          dailyForecast: [],
          disruptionAlerts: [],
        });
        return;
      }

      const daily = (omResp.data as {
        daily?: {
          time?: string[];
          weathercode?: number[];
          temperature_2m_max?: number[];
          temperature_2m_min?: number[];
          precipitation_probability_max?: number[];
          windspeed_10m_max?: number[];
        };
      }).daily;

      const times = daily?.time ?? [];
      const codes = daily?.weathercode ?? [];
      const tMax = daily?.temperature_2m_max ?? [];
      const tMin = daily?.temperature_2m_min ?? [];
      const precip = daily?.precipitation_probability_max ?? [];
      const wind = daily?.windspeed_10m_max ?? [];

      const startIndex = hasValidStartDate
        ? Math.max(0, times.findIndex((t) => t >= startDateRaw))
        : 0;

      const sliced = times.slice(startIndex, startIndex + days);
      const forecasts = sliced.map((date, idx) => {
        const i = startIndex + idx;
        const code = typeof codes[i] === 'number' ? codes[i] : 0;
        const pProb = typeof precip[i] === 'number' ? precip[i] : null;
        const windSpeed = typeof wind[i] === 'number' ? wind[i] : null;
        const maxC = typeof tMax[i] === 'number' ? tMax[i] : 0;
        const minC = typeof tMin[i] === 'number' ? tMin[i] : 0;
        const desc = describeWmoWeatherCode(code);

        let risk = desc.risk;
        let note = desc.note;
        if (pProb !== null && pProb >= 65 && risk === 'Low') {
          risk = 'Moderate';
          note = `High precipitation chance (${pProb}%) — pack rain gear and prepare covered backups.`;
        }
        if (windSpeed !== null && windSpeed >= 40) {
          risk = 'High';
          note = `Strong wind gusts (${Math.round(windSpeed)} km/h) may affect cable cars, ferries, or exposed viewpoints.`;
        }
        if (maxC >= 39) {
          risk = risk === 'Low' ? 'Moderate' : risk;
          note = `Peak heat near ${Math.round(maxC)}°C — schedule outdoor sightseeing early morning or late afternoon.`;
        } else if (minC <= 2) {
          risk = risk === 'Low' ? 'Moderate' : risk;
          note = `Near-freezing overnight lows (${Math.round(minC)}°C) — verify thermal gear and road frost advisories.`;
        }

        return {
          date,
          tempMinC: Number(minC.toFixed(1)),
          tempMaxC: Number(maxC.toFixed(1)),
          precipProbabilityPct: pProb,
          windMaxKmh: windSpeed !== null ? Math.round(windSpeed) : null,
          weatherCode: code,
          conditionLabel: desc.label,
          disruptionRisk: risk,
          disruptionNote: note,
        };
      });

      const disruptionAlerts: string[] = [];
      const highDays = forecasts.filter((f) => f.disruptionRisk === 'High');
      const modDays = forecasts.filter((f) => f.disruptionRisk === 'Moderate');
      if (highDays.length > 0) {
        disruptionAlerts.push(
          `High-disruption weather flagged on ${highDays.map((d) => d.date).join(', ')} (${highDays[0].conditionLabel}). Prioritize indoor alternatives on these days.`
        );
      }
      if (modDays.length > 0) {
        disruptionAlerts.push(
          `Moderate weather caution on ${modDays.map((d) => d.date).join(', ')}. Keep flexible morning/afternoon slots.`
        );
      }
      if (disruptionAlerts.length === 0 && forecasts.length > 0) {
        disruptionAlerts.push('No major meteorological disruptions detected in the active forecast window.');
      }

      res.json({
        destination,
        resolvedLocationName: resolvedName,
        lat,
        lng,
        liveForecastAvailable: forecasts.length > 0,
        sourceName: hasValidStartDate
          ? 'Open-Meteo Daily Forecast (Real API)'
          : 'Open-Meteo Next 7-Day Live Outlook (no exact dates specified)',
        lastChecked: nowIso,
        forecastUncertaintyNote: hasValidStartDate
          ? 'Days 1–3 typically carry high temperature/precipitation confidence; days 4–10+ carry growing timing uncertainty. Microclimates in hills, islands, or valleys can shift rapidly.'
          : 'Showing the current live forecast starting today because exact travel dates were not specified. Add exact dates in What-If Simulator or Trip Form for date-aligned forecasting (within 16 days).',
        dailyForecast: forecasts,
        disruptionAlerts,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to fetch weather forecast.',
      });
    }
  });

  // 3. Hidden Gems Discovery (Real Wikipedia Geosearch + Verified External Source URLs)
  router.get('/hidden-gems', async (req, res) => {
    const destination = String(req.query.destination || '').trim().slice(0, 100);
    if (!destination) {
      res.status(400).json({ error: 'destination query parameter is required.' });
      return;
    }

    try {
      const geo = await geocodePlaceReal(destination);
      const places: Array<{
        title: string;
        summary: string;
        sourceUrl: string;
        sourceName: string;
        distanceMeters?: number;
        lat?: number;
        lng?: number;
        verificationStatus: 'Verified Source Link';
      }> = [];

      const NON_TRAVEL_NOISE =
        /constituency|lok sabha|vidhan sabha|assembly|municipality|municipal|railway station|metro station|cricket ground|stadium|airport|tehsil|taluk|district|ward |list of |tourism in |history of |architecture of /i;
      const seenTitles = new Set<string>();

      if (geo.lat !== null && geo.lng !== null) {
        const gsUrl = `https://en.wikipedia.org/w/api.php?action=query&list=geosearch&gscoord=${geo.lat}|${geo.lng}&gsradius=10000&gslimit=25&format=json&origin=*`;
        const gsResp = await fetchJsonWithTimeout(gsUrl, {
          headers: { 'User-Agent': 'TripSim-Travel-Simulator/1.0' },
        });
        const geosearch =
          ((gsResp.data as { query?: { geosearch?: Array<Record<string, unknown>> } })?.query
            ?.geosearch ?? []);
        const pageIds = geosearch
          .filter((g) => typeof g.title === 'string' && !NON_TRAVEL_NOISE.test(g.title))
          .map((g) => g.pageid)
          .filter((id): id is number => typeof id === 'number')
          .slice(0, 12);

        if (pageIds.length > 0) {
          const detailUrl = `https://en.wikipedia.org/w/api.php?action=query&pageids=${pageIds.join(
            '|'
          )}&prop=extracts|info&exintro=true&explaintext=true&exsentences=2&inprop=url&format=json&origin=*`;
          const detailResp = await fetchJsonWithTimeout(detailUrl, {
            headers: { 'User-Agent': 'TripSim-Travel-Simulator/1.0' },
          });
          const pagesMap =
            (detailResp.data as {
              query?: { pages?: Record<string, Record<string, unknown>> };
            })?.query?.pages ?? {};

          for (const g of geosearch) {
            const pageId = String(g.pageid ?? '');
            const page = pagesMap[pageId];
            if (!page || typeof page.title !== 'string') continue;
            const titleLower = page.title.toLowerCase();
            if (
              titleLower === destination.toLowerCase().split(',')[0].trim() ||
              NON_TRAVEL_NOISE.test(page.title) ||
              seenTitles.has(titleLower)
            ) {
              continue;
            }
            seenTitles.add(titleLower);
            const fullurl =
              typeof page.fullurl === 'string'
                ? page.fullurl
                : `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`;
            const extract =
              typeof page.extract === 'string' && page.extract.trim()
                ? page.extract.trim()
                : 'Verified regional landmark documented on Wikipedia.';

            places.push({
              title: page.title,
              summary: extract,
              sourceUrl: fullurl,
              sourceName: 'Wikipedia Geosearch',
              distanceMeters: typeof g.dist === 'number' ? Math.round(g.dist) : undefined,
              lat: typeof g.lat === 'number' ? g.lat : undefined,
              lng: typeof g.lon === 'number' ? g.lon : undefined,
              verificationStatus: 'Verified Source Link',
            });
          }
        }
      }

      if (places.length < 4) {
        const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
          `"${destination.split(',')[0].trim()}" (museum OR fort OR lake OR palace OR temple OR sanctuary)`
        )}&srlimit=8&format=json&origin=*`;
        const searchResp = await fetchJsonWithTimeout(searchUrl, {
          headers: { 'User-Agent': 'TripSim-Travel-Simulator/1.0' },
        });
        const searchHits =
          (searchResp.data as { query?: { search?: Array<{ title?: string; snippet?: string }> } })
            ?.query?.search ?? [];

        for (const h of searchHits) {
          if (!h.title) continue;
          const lowerTitle = h.title.toLowerCase();
          if (
            lowerTitle === destination.toLowerCase().split(',')[0].trim() ||
            NON_TRAVEL_NOISE.test(h.title) ||
            seenTitles.has(lowerTitle)
          ) {
            continue;
          }
          seenTitles.add(lowerTitle);
          const cleanSnippet = (h.snippet || '').replace(/<[^>]+>/g, '').trim();
          places.push({
            title: h.title,
            summary: cleanSnippet
              ? `${cleanSnippet}...`
              : 'Documented local heritage, cultural, or natural site.',
            sourceUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(
              h.title.replace(/ /g, '_')
            )}`,
            sourceName: 'Wikipedia Travel Discovery',
            verificationStatus: 'Verified Source Link',
          });
        }
      }

      res.json({
        destination,
        resolvedCoords: geo.lat !== null && geo.lng !== null ? { lat: geo.lat, lng: geo.lng } : null,
        items: places.slice(0, 8),
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Could not fetch verified hidden gem sources.',
      });
    }
  });

  // 4. Travel Safety Agent (Deterministic Verified Directory + Official Advisories — NEVER fabricates numbers)
  router.get('/safety', async (req, res) => {
    const destination = String(req.query.destination || '').trim().slice(0, 100);
    if (!destination) {
      res.status(400).json({ error: 'destination query parameter is required.' });
      return;
    }

    const nowIso = new Date().toISOString().slice(0, 10);
    const geo = await geocodePlaceReal(destination);
    const countryCode = geo.countryCode || inferCountryCodeFromText(destination);
    const directoryEntry = countryCode ? VERIFIED_EMERGENCY_DIRECTORY[countryCode] : undefined;

    let liveAdvisoryAvailable = false;
    let liveAdvisoryScore: number | undefined;
    let liveAdvisoryMessage: string | undefined;
    let liveAdvisorySource: string | undefined;

    if (countryCode) {
      try {
        const advResp = await fetchJsonWithTimeout(
          `https://www.travel-advisory.info/api?countrycode=${encodeURIComponent(countryCode)}`,
          {},
          3500
        );
        if (advResp.ok && advResp.data && typeof advResp.data === 'object') {
          const entry = (
            advResp.data as {
              data?: Record<
                string,
                { advisory?: { score?: number; message?: string; source?: string } }
              >;
            }
          ).data?.[countryCode];
          if (entry?.advisory && typeof entry.advisory.score === 'number') {
            liveAdvisoryAvailable = true;
            liveAdvisoryScore = entry.advisory.score;
            liveAdvisoryMessage = entry.advisory.message;
            liveAdvisorySource = entry.advisory.source || 'travel-advisory.info';
          }
        }
      } catch {
        // Leave liveAdvisoryAvailable as false gracefully
      }
    }

    const officialAdvisoryLinks = [
      ...(countryCode === 'IN'
        ? [
            {
              label: 'Ministry of Tourism — Incredible India Safe Travel',
              url: 'https://www.incredibleindia.gov.in/',
              issuer: 'Government of India',
            },
            {
              label: 'National Disaster Management Authority (NDMA Alerts)',
              url: 'https://ndma.gov.in/',
              issuer: 'NDMA India',
            },
          ]
        : []),
      {
        label: 'Ministry of External Affairs (MEA India) Advisories',
        url: 'https://www.mea.gov.in/travel-advisories.htm',
        issuer: 'MEA India',
      },
      {
        label: 'UK Foreign Travel Advice',
        url: 'https://www.gov.uk/foreign-travel-advice',
        issuer: 'UK FCDO',
      },
      {
        label: 'US State Department Travel Advisories',
        url: 'https://travel.state.gov/content/travel/en/traveladvisories/traveladvisories.html',
        issuer: 'US Dept. of State',
      },
      {
        label: 'WHO International Travel & Health',
        url: 'https://www.who.int/health-topics/travel-and-health',
        issuer: 'World Health Organization',
      },
    ];

    res.json({
      destination,
      countryCode: countryCode || null,
      countryName: directoryEntry?.countryName || (countryCode === 'IN' ? 'India' : null),
      emergencyNumbersVerified: Boolean(directoryEntry),
      emergencyContacts: directoryEntry?.contacts ?? [],
      ...(directoryEntry
        ? {}
        : {
            unverifiedWarning: `Verified official emergency numbers are not cached in TripSim's static registry for "${destination}". Rather than guessing or inventing emergency phone numbers, please verify official local police/ambulance numbers via your hotel concierge or national government portal upon arrival.`,
          }),
      liveAdvisoryAvailable,
      liveAdvisoryScore,
      liveAdvisoryMessage,
      liveAdvisorySource,
      officialAdvisoryLinks,
      localSafetyGuidance: [
        'Keep digital and offline copies of ID/passport, booking confirmations, and emergency contacts.',
        'Save your accommodation pin and verified local transit station before heading into low-connectivity zones.',
        'Check local weather/road warnings before mountain passes, coastal ferry crossings, or late-night intercity drives.',
      ],
      lastChecked: nowIso,
    });
  });

  // 5. Independent Plan B Contingency Agent
  router.post('/plan-b', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const parsed = sanitizeSimulationRequest(body);
    if (typeof parsed === 'string') {
      res.status(400).json({ error: parsed });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(500).json({
        error:
          'Groq API key is not configured on the server. Add GROQ_API_KEY in your server environment variables.',
      });
      return;
    }

    const scenarioFocus =
      typeof body.scenarioFocus === 'string' ? body.scenarioFocus.slice(0, 80) : undefined;
    const selectedTransport =
      typeof body.selectedTransport === 'string'
        ? body.selectedTransport.slice(0, 120)
        : undefined;
    const selectedStay =
      typeof body.selectedStay === 'string' ? body.selectedStay.slice(0, 140) : undefined;
    const simulationSummary =
      typeof body.simulationSummary === 'string' ? body.simulationSummary.slice(0, 2600) : '';
    const bypassCache = Boolean(body.forceRefresh);

    try {
      const result = await runPlanBAgent(
        ai,
        parsed,
        {
          scenarioFocus,
          selectedTransport,
          selectedStay,
          targetBudgetInr: parsed.totalBudgetInr,
          simulationSummary,
        },
        bypassCache
      );
      res.json({ agent: 'plan-b', data: result.data, cached: result.cached });
    } catch (err) {
      const { status, message } = formatGroqError(err);
      res.status(status).json({ error: message });
    }
  });

  return router;
}
