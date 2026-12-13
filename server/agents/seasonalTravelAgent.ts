import {
  executeStructuredAgentCall,
  getAiClient,
  type Schema,
  Type,
} from '../groqClient.ts';
import { fetchJsonWithTimeout, geocodePlaceReal } from '../lib/geoUtils.ts';
import { SHARED_TRUST_RULES } from '../types.ts';

export interface SeasonalTravelInput {
  destination: string;
  month: string;
  origin?: string;
  bypassCache?: boolean;
}

const SEASONAL_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    seasonClassification: { type: Type.STRING },
    historicalWeatherSummary: { type: Type.STRING },
    monsoonAndWeatherRisks: { type: Type.STRING },
    peakVsOffSeasonNote: { type: Type.STRING },
    seasonalActivities: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    travelAdvisories: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: [
    'seasonClassification',
    'historicalWeatherSummary',
    'monsoonAndWeatherRisks',
    'peakVsOffSeasonNote',
    'seasonalActivities',
    'travelAdvisories',
  ],
};

export async function runSeasonalTravelAgent(input: SeasonalTravelInput) {
  const ai = getAiClient();
  if (!ai) {
    throw new Error(
      'Groq API key is not configured on the server. Add GROQ_API_KEY in your server environment variables.'
    );
  }

  // 1. Check real Open-Meteo 7-day meteorological conditions for destination coordinates
  const geo = await geocodePlaceReal(input.destination);
  let liveWeatherAvailable = false;
  let liveWeatherWindowLabel = 'Current 7-day Open-Meteo check unavailable';
  let liveWeatherSummary = 'Could not verify destination coordinates for live Open-Meteo telemetry.';

  if (geo.lat !== null && geo.lng !== null) {
    try {
      const omUrl = `https://api.open-meteo.com/v1/forecast?latitude=${geo.lat}&longitude=${geo.lng}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=7`;
      const omResp = await fetchJsonWithTimeout(omUrl, {}, 5000);
      if (omResp.ok && omResp.data && typeof omResp.data === 'object') {
        const daily = (omResp.data as {
          daily?: {
            time?: string[];
            temperature_2m_max?: number[];
            temperature_2m_min?: number[];
            precipitation_probability_max?: number[];
          };
        }).daily;
        const times = daily?.time ?? [];
        const tMax = daily?.temperature_2m_max ?? [];
        const tMin = daily?.temperature_2m_min ?? [];
        const precip = daily?.precipitation_probability_max ?? [];
        if (times.length > 0 && tMax.length > 0 && tMin.length > 0) {
          liveWeatherAvailable = true;
          liveWeatherWindowLabel = `Live Open-Meteo 7-Day Snapshot (${times[0]} to ${times[times.length - 1]})`;
          const minLow = Math.min(...tMin);
          const maxHigh = Math.max(...tMax);
          const maxRain = precip.length > 0 ? Math.max(...precip) : 0;
          liveWeatherSummary = `Current 7-day real forecast near ${input.destination}: ${minLow.toFixed(
            0
          )}°C to ${maxHigh.toFixed(
            0
          )}°C, peak daily precipitation probability ${maxRain}%. Note: Live forecasts reflect the upcoming 7 days only; ${input.month} outlook below is based on historical seasonal patterns.`;
        }
      }
    } catch {
      liveWeatherAvailable = false;
    }
  }

  // 2. Run independent Groq Seasonal Travel Agent for month-specific historical analysis
  const prompt = [
    `Destination: ${input.destination}`,
    `Intended Travel Month: ${input.month}`,
    `Analyze seasonal travel suitability for ${input.destination} in ${input.month}:`,
    `- Classify strictly as one of: "Peak Season", "Shoulder Season", or "Off-Season / Monsoon"`,
    `- Summarize typical historical weather patterns for ${input.month}`,
    `- Assess monsoon rainfall, snow closures, or heat risks`,
    `- Explain peak vs off-season tariff/crowd dynamics`,
    `- List 3–4 seasonal activities best done in ${input.month}`,
    `- List 2–3 relevant travel advisories (confirming official IMD/local transport advisories)`,
  ].join('\n');

  const cacheKey = [
    'discover-seasonal',
    input.destination.toLowerCase(),
    input.month.toLowerCase(),
  ].join('|');

  const res = await executeStructuredAgentCall<{
    seasonClassification: string;
    historicalWeatherSummary: string;
    monsoonAndWeatherRisks: string;
    peakVsOffSeasonNote: string;
    seasonalActivities: string[];
    travelAdvisories: string[];
  }>({
    ai,
    agentLabel: 'Seasonal Travel Agent',
    systemInstruction: `${SHARED_TRUST_RULES}\nCRITICAL: Clearly distinguish historical seasonal climate averages for ${input.month} from live weather forecasts. Never pretend a multi-month forecast is live telemetry.`,
    prompt,
    schema: SEASONAL_SCHEMA,
    cacheKey,
    bypassCache: Boolean(input.bypassCache),
  });

  const raw = res.data as Partial<Record<string, unknown>>;
  const toStr = (v: unknown, fallback: string) =>
    typeof v === 'string' && v.trim() ? v.trim() : fallback;
  const toStrArr = (v: unknown, fallback: string[]) => {
    const arr = Array.isArray(v)
      ? v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim())
      : [];
    return arr.length > 0 ? arr : fallback;
  };

  const rawClass = toStr(raw.seasonClassification, 'Shoulder Season').toLowerCase();
  const seasonClassification: 'Peak Season' | 'Shoulder Season' | 'Off-Season / Monsoon' =
    rawClass.includes('off') || rawClass.includes('monsoon')
      ? 'Off-Season / Monsoon'
      : rawClass.includes('shoulder')
      ? 'Shoulder Season'
      : 'Peak Season';

  return {
    data: {
      destination: input.destination,
      travelMonth: input.month,
      seasonClassification,
      historicalPatternLabel: 'Historical Seasonal Pattern (Estimated)' as const,
      historicalWeatherSummary: toStr(
        raw.historicalWeatherSummary,
        `Typical ${input.month} seasonal conditions for ${input.destination} vary by elevation and regional monsoon timing.`
      ),
      monsoonAndWeatherRisks: toStr(
        raw.monsoonAndWeatherRisks,
        'Check official regional weather advisories before confirming outdoor or hill transit.'
      ),
      peakVsOffSeasonNote: toStr(
        raw.peakVsOffSeasonNote,
        'Room rates and local crowd levels shift noticeably between peak and shoulder windows.'
      ),
      seasonalActivities: toStrArr(raw.seasonalActivities, [`Sightseeing in ${input.destination}`]).slice(0, 5),
      travelAdvisories: toStrArr(raw.travelAdvisories, [
        'Verify local road and weather advisories 48 hours before departure.',
      ]).slice(0, 4),
      liveWeatherAvailable,
      liveWeatherWindowLabel,
      liveWeatherSummary,
      sourceAttribution:
        'Groq Seasonal Travel Agent (Historical Estimates) + Open-Meteo API (Live 7-Day Check)',
      generatedAt: new Date().toISOString(),
    },
    cached: res.cached,
  };
}
