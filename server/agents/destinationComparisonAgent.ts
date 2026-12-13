import {
  executeStructuredAgentCall,
  getAiClient,
  type Schema,
  Type,
} from '../groqClient.ts';
import { geocodePlaceReal, haversineKm } from '../lib/geoUtils.ts';
import { SHARED_TRUST_RULES } from '../types.ts';

export interface DestinationComparisonInput {
  destinations: string[];
  origin: string;
  days: number;
  month: string;
  travelers: number;
  budgetInr: number;
  bypassCache?: boolean;
}

const COMPARISON_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    comparisonTakeaway: { type: Type.STRING },
    entries: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          destination: { type: Type.STRING },
          regionOrCountry: { type: Type.STRING },
          themesHint: { type: Type.STRING },
          estimatedTotalTripCostInr: { type: Type.STRING },
          budgetFitLabel: { type: Type.STRING },
          estimatedTravelTime: { type: Type.STRING },
          accommodationOptions: { type: Type.STRING },
          majorAttractions: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          localTransport: { type: Type.STRING },
          seasonalSuitability: { type: Type.STRING },
          travelConvenience: { type: Type.STRING },
        },
        required: [
          'destination',
          'regionOrCountry',
          'themesHint',
          'estimatedTotalTripCostInr',
          'budgetFitLabel',
          'estimatedTravelTime',
          'accommodationOptions',
          'majorAttractions',
          'localTransport',
          'seasonalSuitability',
          'travelConvenience',
        ],
      },
    },
  },
  required: ['comparisonTakeaway', 'entries'],
};

function inferCompareImageKey(name: string, hint: string): string {
  const hay = `${name} ${hint}`.toLowerCase();
  if (hay.includes('kashmir') || hay.includes('gulmarg')) return 'kashmir';
  if (hay.includes('goa')) return 'goa';
  if (hay.includes('darjeeling')) return 'darjeeling';
  if (hay.includes('jaipur') || hay.includes('udaipur')) return 'jaipur';
  if (hay.includes('kerala') || hay.includes('munnar') || hay.includes('kochi')) return 'kerala';
  if (/(beach|island|bali|coast|gokarna|andaman|phuket|krabi)/.test(hay)) return 'beaches';
  if (/(mountain|hill|valley|himalaya|coorg|shimla|manali|nepal)/.test(hay)) return 'mountains';
  if (/(heritage|fort|palace|temple|history|hampi)/.test(hay)) return 'heritage';
  if (/(city|singapore|bangkok|dubai|kuala lumpur)/.test(hay)) return 'cityscape';
  return 'default';
}

export async function runDestinationComparisonAgent(input: DestinationComparisonInput) {
  const ai = getAiClient();
  if (!ai) {
    throw new Error(
      'Groq API key is not configured on the server. Add GROQ_API_KEY in your server environment variables.'
    );
  }

  const dests = input.destinations.slice(0, 4);
  const prompt = [
    `Compare these ${dests.length} destinations side-by-side: ${dests.join(' | ')}`,
    `Traveller parameters: Origin = ${input.origin}, Duration = ${input.days} days, Month = ${input.month}, Travellers = ${input.travelers}, Stated Total Budget = ₹${input.budgetInr.toLocaleString(
      'en-IN'
    )} INR.`,
    `For EACH destination provide realistic INR estimates and practical details across: estimated total trip cost (and whether within ₹${input.budgetInr.toLocaleString(
      'en-IN'
    )}), estimated travel time from ${input.origin}, accommodation options & price bands, 3-4 major attractions, local transport, seasonal suitability in ${input.month}, and overall travel convenience.`,
  ].join('\n');

  const cacheKey = [
    'discover-compare',
    dests.map((d) => d.toLowerCase()).sort().join('|'),
    input.origin.toLowerCase(),
    input.days,
    input.month.toLowerCase(),
    input.travelers,
    input.budgetInr,
  ].join('::');

  const res = await executeStructuredAgentCall<{
    comparisonTakeaway: string;
    entries: Array<{
      destination: string;
      regionOrCountry: string;
      themesHint: string;
      estimatedTotalTripCostInr: string;
      budgetFitLabel: string;
      estimatedTravelTime: string;
      accommodationOptions: string;
      majorAttractions: string[];
      localTransport: string;
      seasonalSuitability: string;
      travelConvenience: string;
    }>;
  }>({
    ai,
    agentLabel: 'Destination Comparison Agent',
    systemInstruction: SHARED_TRUST_RULES,
    prompt,
    schema: COMPARISON_SCHEMA,
    cacheKey,
    bypassCache: Boolean(input.bypassCache),
  });

  const originGeo = await geocodePlaceReal(input.origin);
  const entries = await Promise.all(
    (res.data.entries ?? []).slice(0, 4).map(async (entry) => {
      const destGeo = await geocodePlaceReal(`${entry.destination}, ${entry.regionOrCountry}`);
      const distKm =
        originGeo.lat !== null && originGeo.lng !== null && destGeo.lat !== null && destGeo.lng !== null
          ? haversineKm(originGeo.lat, originGeo.lng, destGeo.lat, destGeo.lng)
          : null;

      return {
        destination: entry.destination,
        regionOrCountry: entry.regionOrCountry,
        imageKey: inferCompareImageKey(entry.destination, entry.themesHint),
        estimatedTotalTripCostInr: entry.estimatedTotalTripCostInr.includes('estimated')
          ? entry.estimatedTotalTripCostInr
          : `${entry.estimatedTotalTripCostInr} (estimated)`,
        budgetFitLabel: entry.budgetFitLabel,
        distanceFromOriginKm: distKm,
        distanceVerificationLabel:
          distKm !== null
            ? `${distKm.toLocaleString('en-IN')} km straight-line (verified coords)`
            : 'Distance unverified',
        estimatedTravelTime: entry.estimatedTravelTime,
        accommodationOptions: entry.accommodationOptions,
        majorAttractions: (entry.majorAttractions ?? []).slice(0, 4),
        localTransport: entry.localTransport,
        seasonalSuitability: entry.seasonalSuitability,
        travelConvenience: entry.travelConvenience,
        verificationNote: 'Distances verified via Google/OSM geocoding; costs & timings are AI estimates.',
      };
    })
  );

  return {
    data: {
      origin: input.origin,
      days: input.days,
      month: input.month,
      travelers: input.travelers,
      budgetInr: input.budgetInr,
      sourceAttribution: 'Groq AI Destination Comparison Agent + Verified Coordinates',
      entries,
      comparisonTakeaway: res.data.comparisonTakeaway,
      generatedAt: new Date().toISOString(),
    },
    cached: res.cached,
  };
}
