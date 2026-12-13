import {
  buildTripCacheKey,
  executeStructuredAgentCall,
  type GroqClient,
  type Schema,
  Type,
} from '../groqClient.ts';
import { SHARED_TRUST_RULES, type SimulateRequestBody } from '../types.ts';

const planBSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    sourceNote: { type: Type.STRING },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          triggerType: { type: Type.STRING },
          triggerLabel: { type: Type.STRING },
          originalRecommendation: { type: Type.STRING },
          originalCostInr: { type: Type.NUMBER },
          originalCostLabel: { type: Type.STRING },
          alternativeRecommendation: { type: Type.STRING },
          alternativeCostInr: { type: Type.NUMBER },
          alternativeCostLabel: { type: Type.STRING },
          costDifferenceInr: { type: Type.NUMBER },
          costDifferenceLabel: { type: Type.STRING },
          rationale: { type: Type.STRING },
          verificationStatus: { type: Type.STRING },
        },
        required: [
          'id',
          'triggerType',
          'triggerLabel',
          'originalRecommendation',
          'originalCostInr',
          'originalCostLabel',
          'alternativeRecommendation',
          'alternativeCostInr',
          'alternativeCostLabel',
          'costDifferenceInr',
          'costDifferenceLabel',
          'rationale',
          'verificationStatus',
        ],
      },
    },
  },
  required: ['summary', 'sourceNote', 'items'],
};

export interface PlanBRequestContext {
  scenarioFocus?: string;
  selectedTransport?: string;
  selectedStay?: string;
  targetBudgetInr?: number;
  simulationSummary: string;
}

export async function runPlanBAgent(
  ai: GroqClient,
  params: SimulateRequestBody,
  context: PlanBRequestContext,
  bypassCache = false
): Promise<{ data: Record<string, unknown>; cached: boolean }> {
  const focus = (context.scenarioFocus || 'all-scenarios').slice(0, 60);
  const cacheExtra = [
    focus,
    context.selectedTransport || '',
    context.selectedStay || '',
    String(context.targetBudgetInr || ''),
  ].join(':');
  const cacheKey = buildTripCacheKey('intel-plan-b', params, cacheExtra);

  const systemInstruction = [
    'You are the TripSim Plan B Contingency Agent.',
    'Identify practical, realistic fallback alternatives when a trip hits disruptions across these 4 triggers:',
    '1) "transport-unavailable" (e.g., primary flight/train/bus sold out or delayed)',
    '2) "stay-over-budget" (e.g., preferred hotel exceeds budget or sold out)',
    '3) "attraction-closed" (e.g., landmark closed for maintenance, weather, or holiday)',
    '4) "itinerary-impractical" (e.g., traffic delay, energy fatigue, or crowded transfer)',
    'For every item, reuse the supplied active trip simulation details where possible.',
    'Always provide originalCostInr (numeric estimate in INR), alternativeCostInr (numeric estimate in INR), and costDifferenceInr (= alternativeCostInr - originalCostInr, negative means savings, positive means extra cost).',
    'Never invent live seat/room availability or opening confirmations; label everything honestly as "(estimated)".',
    SHARED_TRUST_RULES,
  ].join('\n');

  const prompt = [
    `Trip: ${params.origin} -> ${params.destination}, ${params.days} days in ${params.month}, ${params.travelers} ${params.travelerType || 'travellers'}.`,
    `Style: ${params.budgetTier}, Diet: ${params.diet}, Target Budget: ${context.targetBudgetInr ? `₹${context.targetBudgetInr}` : 'Not specified'}.`,
    `Selected Transport: ${context.selectedTransport || 'Unspecified'}. Selected Stay: ${context.selectedStay || 'Unspecified'}.`,
    `Requested Scenario Focus: ${focus}.`,
    `Active Simulation Context:\n${context.simulationSummary.slice(0, 2400)}`,
    'Generate 4 concrete Plan B cards (one for each triggerType: transport-unavailable, stay-over-budget, attraction-closed, itinerary-impractical, or tailored deeply if one trigger was focused) with honest INR diffs.',
  ].join('\n');

  return executeStructuredAgentCall({
    ai,
    agentLabel: 'Plan B Contingency Agent',
    systemInstruction,
    prompt,
    schema: planBSchema,
    cacheKey,
    bypassCache,
    timeoutMs: 42000,
  });
}
