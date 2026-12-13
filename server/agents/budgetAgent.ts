import {
  buildTripCacheKey,
  executeStructuredAgentCall,
  type GroqClient,
  type Schema,
  Type,
} from '../groqClient.ts';
import { SHARED_TRUST_RULES, type SimulateRequestBody } from '../types.ts';

const BUDGET_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    recommendedTier: {
      type: Type.STRING,
      description: 'Budget, Comfortable, or Premium',
    },
    travelerGroupType: {
      type: Type.STRING,
      description: 'Solo, Couple, Family, or Group',
    },
    minimumEstimateInr: { type: Type.STRING },
    expectedEstimateInr: { type: Type.STRING },
    higherCostEstimateInr: { type: Type.STRING },
    budgetRemainingLabel: { type: Type.STRING },
    assumptions: { type: Type.ARRAY, items: { type: Type.STRING } },
    suggestedSavings: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          area: { type: Type.STRING },
          potentialSavingInr: { type: Type.STRING },
          tip: { type: Type.STRING },
        },
        required: ['area', 'potentialSavingInr', 'tip'],
      },
    },
    tiers: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          tierName: {
            type: Type.STRING,
            description: 'Budget, Comfortable, or Premium',
          },
          estimatedTotalRangeInr: { type: Type.STRING },
          estimatedMidpointInr: { type: Type.INTEGER },
          perTravelerRangeInr: { type: Type.STRING },
          dailyAverageRangeInr: { type: Type.STRING },
          bufferNote: { type: Type.STRING },
          breakdown: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                category: { type: Type.STRING },
                details: { type: Type.STRING },
                estimatedCostRangeInr: { type: Type.STRING },
                minimumInr: { type: Type.STRING },
                expectedInr: { type: Type.STRING },
                higherInr: { type: Type.STRING },
                verificationStatus: { type: Type.STRING },
              },
              required: [
                'category',
                'details',
                'estimatedCostRangeInr',
                'minimumInr',
                'expectedInr',
                'higherInr',
                'verificationStatus',
              ],
            },
          },
        },
        required: [
          'tierName',
          'estimatedTotalRangeInr',
          'estimatedMidpointInr',
          'perTravelerRangeInr',
          'dailyAverageRangeInr',
          'bufferNote',
          'breakdown',
        ],
      },
    },
  },
  required: [
    'recommendedTier',
    'travelerGroupType',
    'minimumEstimateInr',
    'expectedEstimateInr',
    'higherCostEstimateInr',
    'budgetRemainingLabel',
    'assumptions',
    'suggestedSavings',
    'tiers',
  ],
};

const BUDGET_INSTRUCTION = `You are TripSim's Smart Budget Management Suite coordinating 7 specialized sub-agents:
- Transportation Budget Agent
- Accommodation Budget Agent
- Food Budget Agent
- Attraction and Activity Budget Agent
- Shopping and Miscellaneous Expense Agent
- Total Cost Calculation Agent (supporting Solo, Couple, Family, and Group sizing + 10–15% contingency buffer)
- Budget Optimisation Agent (practical savings tips + comparing against user target budget if supplied)

For EVERY tier ("Budget", "Comfortable", "Premium"), break down costs into:
1. Transportation
2. Accommodation
3. Food & Dining
4. Attractions & Activities
5. Shopping & Miscellaneous
6. Contingency Buffer (10–15%)
Show minimumInr, expectedInr, higherInr, and estimatedCostRangeInr for each category, plus total minimumEstimateInr, expectedEstimateInr, higherCostEstimateInr, explicit assumptions, and 3–4 practical suggestedSavings.
${SHARED_TRUST_RULES}`;

export async function runBudgetAgent(
  ai: GroqClient,
  params: SimulateRequestBody,
  bypassCache = false,
  contextNote = ''
) {
  const targetBudgetPrompt = params.totalBudgetInr
    ? `The user set a target total trip budget of ₹${params.totalBudgetInr.toLocaleString('en-IN')}. Compute budgetRemainingLabel honestly against the recommended tier's expected range (state clearly if within budget or over budget, and by roughly how much).`
    : `The user did not enter a fixed target budget cap; set budgetRemainingLabel to "No target budget cap specified — enter a budget target to calculate remaining margin."`;

  const prompt = [
    `Estimate full INR trip budgets for ${params.travelers} traveler(s) (${params.travelerType}) from ${params.origin} to ${params.destination} for ${params.days} days in ${params.month}.`,
    `User preference: ${params.budgetTier} tier, ${params.diet} diet, interests: ${params.interests.join(', ') || 'General'}.`,
    targetBudgetPrompt,
    contextNote ? `Returned domain context to align assumptions with:\n${contextNote}` : '',
    `Return all 3 tiers ("Budget", "Comfortable", "Premium") with realistic room-sharing assumptions for ${params.travelerType}, per-person & daily averages, minimum/expected/higher estimates, stated assumptions, and actionable savings suggestions.`,
  ]
    .filter(Boolean)
    .join('\n');

  const res = await executeStructuredAgentCall({
    ai,
    agentLabel: 'Smart Budget Management Agent',
    systemInstruction: BUDGET_INSTRUCTION,
    prompt,
    schema: BUDGET_SCHEMA,
    cacheKey: buildTripCacheKey('budget:v2', params, contextNote.slice(0, 120)),
    bypassCache,
  });

  if (params.totalBudgetInr) {
    return {
      ...res,
      data: {
        ...res.data,
        userTargetBudgetInr: params.totalBudgetInr,
      },
    };
  }

  return res;
}
