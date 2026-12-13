import {
  buildTripCacheKey,
  executeStructuredAgentCall,
  type GroqClient,
  type Schema,
  Type,
} from '../groqClient.ts';
import { SHARED_TRUST_RULES, type SimulateRequestBody } from '../types.ts';

const STAY_ITEM_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    name: { type: Type.STRING },
    area: { type: Type.STRING },
    estimatedPricePerNightInr: { type: Type.STRING },
    distanceFromAttractions: { type: Type.STRING },
    amenities: { type: Type.ARRAY, items: { type: Type.STRING } },
    safetyAndSuitability: { type: Type.STRING },
    pros: { type: Type.ARRAY, items: { type: Type.STRING } },
    cons: { type: Type.ARRAY, items: { type: Type.STRING } },
    verificationStatus: { type: Type.STRING },
    priceLabel: { type: Type.STRING },
    sourceName: { type: Type.STRING },
    lastChecked: { type: Type.STRING },
  },
  required: [
    'name',
    'area',
    'estimatedPricePerNightInr',
    'distanceFromAttractions',
    'amenities',
    'safetyAndSuitability',
    'pros',
    'cons',
    'verificationStatus',
    'priceLabel',
    'sourceName',
    'lastChecked',
  ],
};

const STAY_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    budget: { type: Type.ARRAY, items: STAY_ITEM_SCHEMA },
    midRange: { type: Type.ARRAY, items: STAY_ITEM_SCHEMA },
    luxury: { type: Type.ARRAY, items: STAY_ITEM_SCHEMA },
    hostels: { type: Type.ARRAY, items: STAY_ITEM_SCHEMA },
    homestays: { type: Type.ARRAY, items: STAY_ITEM_SCHEMA },
    priceComparisonSummary: { type: Type.STRING },
    locationConnectivitySummary: { type: Type.STRING },
    safetyAdvisory: { type: Type.STRING },
  },
  required: [
    'budget',
    'midRange',
    'luxury',
    'hostels',
    'homestays',
    'priceComparisonSummary',
    'locationConnectivitySummary',
    'safetyAdvisory',
  ],
};

const STAY_INSTRUCTION = `You are TripSim's Accommodation Intelligence Coordinator combining 7 specialized sub-agents:
- Hotel Discovery Agent
- Hostel and Budget Stay Agent
- Homestay Agent
- Price Comparison Agent
- Location and Connectivity Agent (distance from major attractions & transit)
- Amenities Agent
- Safety and Suitability Information Agent (suitability for Solo, Couple, Family, or Group travelers)

Organize results into 5 categories:
1. budget (3 budget stays)
2. midRange (3 mid-range stays)
3. luxury (3 premium stays)
4. hostels (2-3 hostels and shared accommodation options)
5. homestays (2-3 homestays / guesthouses)

NEVER invent live hotel room availability, guest review scores, or live booking tariffs. Mark uncertain property names explicitly with "(unverified)". Label all nightly prices "estimated".
${SHARED_TRUST_RULES}`;

export async function runStayAgent(
  ai: GroqClient,
  params: SimulateRequestBody,
  bypassCache = false
) {
  const prompt = [
    `Plan stays in ${params.destination} for ${params.travelers} traveler(s) (${params.travelerType}) visiting in ${params.month} for ${params.days} days.`,
    `Preferred tier: ${params.budgetTier}. Interests: ${params.interests.join(', ') || 'General sightseeing'}.`,
    `Provide 3 options each for budget, midRange, and luxury, plus 2-3 options each for hostels and homestays.`,
    `For every property include neighborhood/area, estimated nightly INR price range, distance from key attractions, key amenities, safety & suitability for a ${params.travelerType}, pros/cons, and honest verificationStatus.`,
  ].join('\n');

  return executeStructuredAgentCall({
    ai,
    agentLabel: 'Accommodation Intelligence Agent',
    systemInstruction: STAY_INSTRUCTION,
    prompt,
    schema: STAY_SCHEMA,
    cacheKey: buildTripCacheKey('stay:v2', params),
    bypassCache,
  });
}
