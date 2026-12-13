import {
  executeStructuredAgentCall,
  getAiClient,
  type Schema,
  Type,
} from '../groqClient.ts';
import { geocodePlaceReal, haversineKm } from '../lib/geoUtils.ts';
import { SHARED_TRUST_RULES } from '../types.ts';

export interface AlternativeDestinationInput {
  destination: string;
  origin: string;
  budgetInr: number;
  days: number;
  month: string;
  travelers: number;
  scope: 'Domestic' | 'International' | 'Either';
  bypassCache?: boolean;
}

const ALTERNATIVES_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    alternatives: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          regionOrCountry: { type: Type.STRING },
          themesHint: { type: Type.STRING },
          whySimilar: { type: Type.STRING },
          costDifferenceLabel: { type: Type.STRING },
          estimatedTotalCostInr: { type: Type.STRING },
          travelConvenience: { type: Type.STRING },
          experienceDifferences: { type: Type.STRING },
        },
        required: [
          'name',
          'regionOrCountry',
          'themesHint',
          'whySimilar',
          'costDifferenceLabel',
          'estimatedTotalCostInr',
          'travelConvenience',
          'experienceDifferences',
        ],
      },
    },
  },
  required: ['alternatives'],
};

function inferAltImageKey(name: string, hint: string): string {
  const hay = `${name} ${hint}`.toLowerCase();
  if (hay.includes('kashmir') || hay.includes('gulmarg')) return 'kashmir';
  if (hay.includes('goa')) return 'goa';
  if (hay.includes('darjeeling') || hay.includes('kalimpong')) return 'darjeeling';
  if (hay.includes('jaipur') || hay.includes('udaipur')) return 'jaipur';
  if (hay.includes('kerala') || hay.includes('munnar') || hay.includes('alleppey')) return 'kerala';
  if (/(beach|island|bali|coast|gokarna|andaman|phuket|krabi|varkala)/.test(hay)) return 'beaches';
  if (/(mountain|hill|valley|himalaya|coorg|shimla|manali|spiti|sikkim|nepal)/.test(hay)) return 'mountains';
  if (/(heritage|fort|palace|temple|history|hampi|mysuru)/.test(hay)) return 'heritage';
  if (/(city|shopping|singapore|bangkok|dubai|kuala lumpur)/.test(hay)) return 'cityscape';
  return 'default';
}

export async function runAlternativeDestinationAgent(input: AlternativeDestinationInput) {
  const ai = getAiClient();
  if (!ai) {
    throw new Error(
      'Groq API key is not configured on the server. Add GROQ_API_KEY in your server environment variables.'
    );
  }

  const prompt = [
    `Base destination: ${input.destination}`,
    `Trip parameters: Starting from ${input.origin}, ${input.days} days, ${input.travelers} ${
      input.travelers === 1 ? 'traveller' : 'travellers'
    }, budget ~₹${input.budgetInr.toLocaleString('en-IN')} INR, month: ${input.month}, scope: ${input.scope}.`,
    `Recommend 3 comparable alternative destinations to ${input.destination}. For each alternative explain: why it is similar, cost difference in INR (estimated), travel convenience from ${input.origin}, and major differences in overall experience.`,
  ].join('\n');

  const cacheKey = [
    'discover-alts',
    input.destination.toLowerCase(),
    input.origin.toLowerCase(),
    input.days,
    input.travelers,
    input.month.toLowerCase(),
    input.scope,
  ].join('|');

  const res = await executeStructuredAgentCall<{
    alternatives: Array<{
      name: string;
      regionOrCountry: string;
      themesHint: string;
      whySimilar: string;
      costDifferenceLabel: string;
      estimatedTotalCostInr: string;
      travelConvenience: string;
      experienceDifferences: string;
    }>;
  }>({
    ai,
    agentLabel: 'Alternative Destination Agent',
    systemInstruction: SHARED_TRUST_RULES,
    prompt,
    schema: ALTERNATIVES_SCHEMA,
    cacheKey,
    bypassCache: Boolean(input.bypassCache),
  });

  const originGeoPromise = geocodePlaceReal(input.origin);
  const toStr = (v: unknown, fallback: string) =>
    typeof v === 'string' && v.trim() ? v.trim() : fallback;

  const items = await Promise.all(
    (Array.isArray(res.data.alternatives) ? res.data.alternatives : []).slice(0, 3).map(async (rawAlt, idx) => {
      const alt = (rawAlt ?? {}) as Record<string, unknown>;
      const altName = toStr(alt.name, `Alternative ${idx + 1}`);
      const regionOrCountry = toStr(alt.regionOrCountry, 'India');
      const [originGeo, altGeo] = await Promise.all([
        originGeoPromise,
        geocodePlaceReal(`${altName}, ${regionOrCountry}`),
      ]);
      const distKm =
        originGeo.lat !== null && originGeo.lng !== null && altGeo.lat !== null && altGeo.lng !== null
          ? haversineKm(originGeo.lat, originGeo.lng, altGeo.lat, altGeo.lng)
          : null;

      const rawCost = toStr(alt.estimatedTotalCostInr, 'Varies (estimated)');
      const whySimilar = toStr(alt.whySimilar, `Offers a comparable travel mood to ${input.destination}.`);
      const themesHint = toStr(alt.themesHint, whySimilar);

      return {
        id: `alt-${idx}`,
        name: altName,
        regionOrCountry,
        imageKey: inferAltImageKey(altName, themesHint),
        whySimilar,
        costDifferenceLabel: toStr(alt.costDifferenceLabel, 'Comparable INR budget (estimated)'),
        estimatedTotalCostInr: rawCost.toLowerCase().includes('estimated')
          ? rawCost
          : `${rawCost} (estimated)`,
        travelConvenience: toStr(alt.travelConvenience, `Accessible from ${input.origin}.`),
        experienceDifferences: toStr(
          alt.experienceDifferences,
          'Distinct local landscape, pacing, and cultural character.'
        ),
        verifiedDistanceFromOriginKm: distKm,
        distanceVerificationLabel:
          distKm !== null
            ? `${distKm.toLocaleString('en-IN')} km straight-line (verified coords)`
            : 'Distance unverified',
        verificationStatus: 'AI Estimate + Verified Geocode Distance',
      };
    })
  );

  return {
    data: {
      baseDestination: input.destination,
      sourceAttribution: 'Groq AI Alternative Destination Agent + Verified Coordinates',
      alternatives: items,
      generatedAt: new Date().toISOString(),
    },
    cached: res.cached,
  };
}
