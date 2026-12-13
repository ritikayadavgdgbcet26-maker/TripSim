import {
  buildTripCacheKey,
  executeStructuredAgentCall,
  type GroqClient,
  type Schema,
  Type,
} from '../groqClient.ts';
import { SHARED_TRUST_RULES, type SimulateRequestBody } from '../types.ts';

const PLACE_ITEM_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    name: { type: Type.STRING },
    subAgentCategory: { type: Type.STRING },
    categoryTags: { type: Type.ARRAY, items: { type: Type.STRING } },
    entryFeeInr: { type: Type.STRING },
    bestTimeToVisit: { type: Type.STRING },
    timeNeeded: { type: Type.STRING },
    openingHours: { type: Type.STRING },
    openingHoursStatus: { type: Type.STRING },
    distanceAndAccessibility: { type: Type.STRING },
    crowdLevel: { type: Type.STRING },
    description: { type: Type.STRING },
    verificationStatus: { type: Type.STRING },
    priceLabel: { type: Type.STRING },
    sourceName: { type: Type.STRING },
    lastChecked: { type: Type.STRING },
    approxMapCoords: {
      type: Type.OBJECT,
      properties: {
        x: { type: Type.INTEGER },
        y: { type: Type.INTEGER },
        zone: { type: Type.STRING },
      },
      required: ['x', 'y', 'zone'],
    },
  },
  required: [
    'name',
    'subAgentCategory',
    'categoryTags',
    'entryFeeInr',
    'bestTimeToVisit',
    'timeNeeded',
    'openingHours',
    'openingHoursStatus',
    'distanceAndAccessibility',
    'crowdLevel',
    'description',
    'verificationStatus',
    'priceLabel',
    'sourceName',
    'lastChecked',
    'approxMapCoords',
  ],
};

const PLACES_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    majorAttractions: { type: Type.ARRAY, items: PLACE_ITEM_SCHEMA },
    hiddenGems: { type: Type.ARRAY, items: PLACE_ITEM_SCHEMA },
    openingHoursAdvisory: { type: Type.STRING },
    accessibilityOverview: { type: Type.STRING },
  },
  required: [
    'majorAttractions',
    'hiddenGems',
    'openingHoursAdvisory',
    'accessibilityOverview',
  ],
};

const PLACES_INSTRUCTION = `You are TripSim's Tourist Attractions Intelligence Suite coordinating 9 specialized sub-agents:
- Tourist Attraction Discovery Agent
- Historical Places Agent
- Nature and Adventure Agent
- Religious and Cultural Places Agent
- Museums and Heritage Agent
- Hidden Gems Agent
- Ticket and Entry Fee Agent
- Opening Hours Verification Agent
- Distance and Accessibility Agent

Rules:
1. For categoryTags on each place, choose strictly from: "Free", "Paid", "Nature", "History", "Culture", "Adventure", "Family-friendly", "Less crowded". Every item MUST include either "Free" or "Paid".
2. NEVER invent exact opening hours, weekly closure days, or entry fees if unsure — state "Unverified — confirm locally / official site" for openingHoursStatus and "unverified" for uncertain fees.
3. Provide approxMapCoords { x: 15..85, y: 15..85, zone: string } reflecting relative spatial spread (North/South/East/West/Central) across the destination for interactive schematic mapping.
${SHARED_TRUST_RULES}`;

export async function runPlacesAgent(
  ai: GroqClient,
  params: SimulateRequestBody,
  bypassCache = false
) {
  const prompt = [
    `Curate sightseeing attractions in and around ${params.destination} for a ${params.days}-day trip in ${params.month} (${params.travelers} ${params.travelerType} travelers).`,
    `Focus interests: ${params.interests.join(', ') || 'Nature, History, Culture'}.`,
    `Return 5 majorAttractions spanning History, Nature/Adventure, Religious/Cultural, and Museums/Heritage, plus 4 hiddenGems (less crowded).`,
    `Include entryFeeInr ("Free", estimated INR range, or "unverified"), openingHours + openingHoursStatus, distanceAndAccessibility, crowdLevel, categoryTags, and relative approxMapCoords (x, y between 15 and 85, plus zone name).`,
  ].join('\n');

  return executeStructuredAgentCall({
    ai,
    agentLabel: 'Tourist Attractions Intelligence Agent',
    systemInstruction: PLACES_INSTRUCTION,
    prompt,
    schema: PLACES_SCHEMA,
    cacheKey: buildTripCacheKey('places:v2', params),
    bypassCache,
  });
}
