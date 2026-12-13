import {
  buildTripCacheKey,
  executeStructuredAgentCall,
  type GroqClient,
  type Schema,
  Type,
} from '../groqClient.ts';
import { SHARED_TRUST_RULES, type SimulateRequestBody } from '../types.ts';

const RESTAURANT_ITEM_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    name: { type: Type.STRING },
    area: { type: Type.STRING },
    distanceFromCenter: { type: Type.STRING },
    estimatedPricePerPersonInr: { type: Type.STRING },
    whatToOrder: { type: Type.STRING },
    dietSuitability: { type: Type.STRING },
    notes: { type: Type.STRING },
    verificationStatus: { type: Type.STRING },
    priceLabel: { type: Type.STRING },
    sourceName: { type: Type.STRING },
    lastChecked: { type: Type.STRING },
  },
  required: [
    'name',
    'area',
    'distanceFromCenter',
    'estimatedPricePerPersonInr',
    'whatToOrder',
    'dietSuitability',
    'notes',
    'verificationStatus',
    'priceLabel',
    'sourceName',
    'lastChecked',
  ],
};

const FOOD_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    famousDishes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          dietTag: { type: Type.STRING },
          estimatedPriceRangeInr: { type: Type.STRING },
          description: { type: Type.STRING },
          regionalOrigin: { type: Type.STRING },
          verificationStatus: { type: Type.STRING },
        },
        required: [
          'name',
          'dietTag',
          'estimatedPriceRangeInr',
          'description',
          'regionalOrigin',
          'verificationStatus',
        ],
      },
    },
    restaurants: { type: Type.ARRAY, items: RESTAURANT_ITEM_SCHEMA },
    streetFood: { type: Type.ARRAY, items: RESTAURANT_ITEM_SCHEMA },
    cafes: { type: Type.ARRAY, items: RESTAURANT_ITEM_SCHEMA },
    familyFriendly: { type: Type.ARRAY, items: RESTAURANT_ITEM_SCHEMA },
    vegetarianOptions: { type: Type.ARRAY, items: RESTAURANT_ITEM_SCHEMA },
    dailyFoodBudgetEstimateInr: { type: Type.STRING },
    regionalSpecialtiesSummary: { type: Type.STRING },
  },
  required: [
    'famousDishes',
    'restaurants',
    'streetFood',
    'cafes',
    'familyFriendly',
    'vegetarianOptions',
    'dailyFoodBudgetEstimateInr',
    'regionalSpecialtiesSummary',
  ],
};

const FOOD_INSTRUCTION = `You are TripSim's Food Intelligence Coordinator combining 7 specialized sub-agents:
- Restaurant Discovery Agent
- Local Cuisine Agent
- Budget Food Agent
- Vegetarian Food Agent
- Regional Specialities Agent
- Restaurant Distance Agent
- Food Budget Estimator Agent

Organize output into:
- famousDishes (4-6 local must-try dishes strictly respecting diet preference)
- restaurants (3-4 budget-friendly / iconic local eateries)
- streetFood (2-3 hygienic street food markets/stalls)
- cafes (2-3 popular cafés)
- familyFriendly (2-3 family-friendly dining spots)
- vegetarianOptions (2-3 dedicated pure-veg or strong-veg dining options)
- dailyFoodBudgetEstimateInr (per person per day INR estimate)
- regionalSpecialtiesSummary

NEVER invent restaurant ratings or live seating availability. Mark uncertain names as "(unverified)" and label all costs "estimated".
${SHARED_TRUST_RULES}`;

export async function runFoodAgent(
  ai: GroqClient,
  params: SimulateRequestBody,
  bypassCache = false
) {
  const prompt = [
    `Curate culinary recommendations in ${params.destination} in ${params.month} strictly honoring diet preference: "${params.diet}" (Budget tier: ${params.budgetTier}, ${params.travelers} ${params.travelerType} travelers).`,
    `Provide famousDishes, budget-friendly restaurants, streetFood, cafes, familyFriendly dining, and vegetarianOptions with area, distanceFromCenter, price per person in INR (estimated), whatToOrder, and verificationStatus.`,
  ].join('\n');

  return executeStructuredAgentCall({
    ai,
    agentLabel: 'Food Intelligence Agent',
    systemInstruction: FOOD_INSTRUCTION,
    prompt,
    schema: FOOD_SCHEMA,
    cacheKey: buildTripCacheKey('food:v2', params),
    bypassCache,
  });
}
