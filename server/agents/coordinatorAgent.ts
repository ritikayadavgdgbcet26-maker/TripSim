import {
  buildTripCacheKey,
  executeStructuredAgentCall,
  type GroqClient,
  type Schema,
  Type,
} from '../groqClient.ts';
import { SHARED_TRUST_RULES, type SimulateRequestBody } from '../types.ts';

const COORDINATOR_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    tripBrief: { type: Type.STRING },
    normalizedGroupSummary: { type: Type.STRING },
    missingInformation: { type: Type.ARRAY, items: { type: Type.STRING } },
    inconsistencies: { type: Type.ARRAY, items: { type: Type.STRING } },
    weatherAdvisory: {
      type: Type.OBJECT,
      properties: {
        available: { type: Type.BOOLEAN },
        summary: { type: Type.STRING },
        verificationStatus: { type: Type.STRING },
      },
      required: ['available', 'summary', 'verificationStatus'],
    },
    taskDistribution: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          agentName: { type: Type.STRING },
          objective: { type: Type.STRING },
          keyInputsUsed: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['agentName', 'objective', 'keyInputsUsed'],
      },
    },
    consistencyNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
    reliabilityNotice: { type: Type.STRING },
  },
  required: [
    'tripBrief',
    'normalizedGroupSummary',
    'missingInformation',
    'inconsistencies',
    'weatherAdvisory',
    'taskDistribution',
    'consistencyNotes',
    'reliabilityNotice',
  ],
};

const COORDINATOR_INSTRUCTION = `You are TripSim's Central Trip Coordinator Agent.
Responsibilities:
1. Extract and confirm origin, destination, travel dates/month, duration, number of travelers, group type (Solo/Couple/Family/Group), and budget target/tier.
2. Identify missing information (e.g., exact departure dates not supplied, optional target budget not set, dietary specifics) and practical inconsistencies (e.g., long overland distance for short trip days, peak-season demand vs tight budget, high-altitude travel speed).
3. Coordinate the 6 specialist agent groups (Transport Intelligence, Accommodation Intelligence, Food Intelligence, Tourist Attractions Intelligence, Smart Itinerary Generator, Smart Budget Management) with non-overlapping tasks and shared rules to avoid duplicate or contradictory recommendations.
4. For weatherAdvisory: NO live weather API is connected. Always set available to false and verificationStatus to "Unavailable (no live weather feed)" while giving only general seasonal notes if relevant.
${SHARED_TRUST_RULES}`;

export async function runCoordinatorAgent(
  ai: GroqClient,
  params: SimulateRequestBody,
  bypassCache = false
) {
  const dateText =
    params.startDate && params.endDate
      ? `${params.startDate} to ${params.endDate} (${params.month})`
      : `${params.month} (exact dates unspecified)`;
  const budgetText = params.totalBudgetInr
    ? `${params.budgetTier} tier with target cap ₹${params.totalBudgetInr.toLocaleString('en-IN')}`
    : `${params.budgetTier} tier (no explicit cap given)`;

  const prompt = [
    `Analyze and coordinate this trip simulation:`,
    `- Origin: ${params.origin}`,
    `- Destination: ${params.destination}`,
    `- Dates / Month: ${dateText}`,
    `- Duration: ${params.days} day(s)`,
    `- Travelers: ${params.travelers} (${params.travelerType})`,
    `- Budget: ${budgetText}`,
    `- Diet: ${params.diet}`,
    `- Interests: ${params.interests.join(', ') || 'General sightseeing'}`,
    `Provide a concise tripBrief, identify missingInformation & inconsistencies honestly, distribute tasks across all 6 specialist domains, and list consistency rules so agents do not contradict one another.`,
  ].join('\n');

  return executeStructuredAgentCall({
    ai,
    agentLabel: 'Trip Coordinator Agent',
    systemInstruction: COORDINATOR_INSTRUCTION,
    prompt,
    schema: COORDINATOR_SCHEMA,
    cacheKey: buildTripCacheKey('coordinator', params),
    bypassCache,
  });
}
