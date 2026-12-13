import {
  buildTripCacheKey,
  executeStructuredAgentCall,
  type GroqClient,
  type Schema,
  Type,
} from '../groqClient.ts';
import { SHARED_TRUST_RULES, type SimulateRequestBody } from '../types.ts';

const ITINERARY_STOP_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    timeOfVisit: { type: Type.STRING },
    attraction: { type: Type.STRING },
    estimatedTimeRequired: { type: Type.STRING },
    distanceToNext: { type: Type.STRING },
    suggestedTransport: { type: Type.STRING },
    estimatedActivityCostInr: { type: Type.STRING },
    mealBreak: { type: Type.STRING },
    alternativeActivity: { type: Type.STRING },
    verificationStatus: { type: Type.STRING },
  },
  required: [
    'timeOfVisit',
    'attraction',
    'estimatedTimeRequired',
    'distanceToNext',
    'suggestedTransport',
    'estimatedActivityCostInr',
    'mealBreak',
    'alternativeActivity',
    'verificationStatus',
  ],
};

const ITINERARY_DAY_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    dayNumber: { type: Type.INTEGER },
    dayTitle: { type: Type.STRING },
    morning: { type: Type.STRING },
    afternoon: { type: Type.STRING },
    evening: { type: Type.STRING },
    routeOptimizationNote: { type: Type.STRING },
    weatherNote: { type: Type.STRING },
    conflictCheckNote: { type: Type.STRING },
    estimatedDayCostInr: { type: Type.STRING },
    stops: { type: Type.ARRAY, items: ITINERARY_STOP_SCHEMA },
  },
  required: [
    'dayNumber',
    'dayTitle',
    'morning',
    'afternoon',
    'evening',
    'routeOptimizationNote',
    'weatherNote',
    'conflictCheckNote',
    'estimatedDayCostInr',
    'stops',
  ],
};

const ITINERARY_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    days: { type: Type.ARRAY, items: ITINERARY_DAY_SCHEMA },
    routeOptimizationSummary: { type: Type.STRING },
    conflictDetectionSummary: { type: Type.STRING },
    weatherPlanningNote: { type: Type.STRING },
  },
  required: [
    'days',
    'routeOptimizationSummary',
    'conflictDetectionSummary',
    'weatherPlanningNote',
  ],
};

const ITINERARY_INSTRUCTION = `You are TripSim's Smart Itinerary Generator coordinating 6 specialized sub-agents:
- Daily Schedule Agent
- Route Optimisation Agent (cluster nearby attractions on the same day; never schedule distant corners back-to-back unnecessarily)
- Travel Time Agent (realistic buffer & distanceToNext estimates)
- Activity Recommendation Agent (matching traveler type, diet, interests)
- Weather-Aware Planning Agent (CRITICAL: no live forecast API is connected — explicitly note "Live weather unavailable; general seasonal advice only" in weatherNote/weatherPlanningNote)
- Schedule Conflict Detection Agent (flag arrival/departure transit windows, realistic pace, and museum/evening constraints)

For every day, include BOTH concise morning/afternoon/evening summaries AND 3–4 structured stops with timeOfVisit, attraction, estimatedTimeRequired, distanceToNext, suggestedTransport, estimatedActivityCostInr, mealBreak, and alternativeActivity.
${SHARED_TRUST_RULES}`;

export async function runItineraryAgent(
  ai: GroqClient,
  params: SimulateRequestBody,
  bypassCache = false
) {
  const prompt = [
    `Build an exact ${params.days}-day optimized itinerary (Day 1 through Day ${params.days}) for ${params.travelers} traveler(s) (${params.travelerType}) from ${params.origin} to ${params.destination} in ${params.month}.`,
    `Budget tier: ${params.budgetTier}. Diet: ${params.diet}. Interests: ${params.interests.join(', ') || 'Nature, Culture, Food'}.`,
    `Group nearby attractions on the same day, avoid schedule conflicts, include meal breaks and rain/crowd backup activities per stop, and state clearly that live weather is unavailable.`,
  ].join('\n');

  return executeStructuredAgentCall({
    ai,
    agentLabel: 'Smart Itinerary Agent',
    systemInstruction: ITINERARY_INSTRUCTION,
    prompt,
    schema: ITINERARY_SCHEMA,
    cacheKey: buildTripCacheKey('itinerary:v2', params),
    bypassCache,
    timeoutMs: 60000,
  });
}

export async function regenerateSingleItineraryDay(
  ai: GroqClient,
  params: SimulateRequestBody,
  dayNumber: number,
  existingDaysSummary: string
) {
  const prompt = [
    `Regenerate ONLY Day ${dayNumber} of a ${params.days}-day trip from ${params.origin} to ${params.destination} in ${params.month} for ${params.travelers} ${params.travelerType} traveler(s).`,
    `Budget tier: ${params.budgetTier}. Diet: ${params.diet}. Interests: ${params.interests.join(', ') || 'Nature, Culture, Food'}.`,
    `Keep it fresh, geographically clustered, and free of duplicates or conflicts with the other planned days below:`,
    existingDaysSummary || 'No other day context provided.',
    `Return a single day object with dayNumber=${dayNumber}.`,
  ].join('\n');

  return executeStructuredAgentCall({
    ai,
    agentLabel: `Itinerary Day ${dayNumber} Regenerator`,
    systemInstruction: ITINERARY_INSTRUCTION,
    prompt,
    schema: ITINERARY_DAY_SCHEMA,
    bypassCache: true,
    timeoutMs: 45000,
  });
}
