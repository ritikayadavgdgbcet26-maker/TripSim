import {
  executeStructuredAgentCall,
  getAiClient,
  type Schema,
  Type,
} from '../groqClient.ts';
import { extractMidpointInrServer } from '../lib/geoUtils.ts';
import { SHARED_TRUST_RULES, type BudgetTier, type DietPreference, type TravelerGroupType } from '../types.ts';

export interface SmartSavingsInput {
  destination: string;
  days: number;
  travelers: number;
  budgetTier: BudgetTier;
  diet: DietPreference;
  travelerType?: TravelerGroupType;
  totalBudgetInr?: number;
  estimatedTotalInr: number;
  transportOptions: Array<{ mode: string; routeTitle: string; estimatedFareRangeInr: string; duration: string }>;
  selectedTransportMode?: string | null;
  stayData?: {
    budget?: Array<{ name: string; area: string; estimatedPricePerNightInr: string }>;
    midRange?: Array<{ name: string; area: string; estimatedPricePerNightInr: string }>;
    luxury?: Array<{ name: string; area: string; estimatedPricePerNightInr: string }>;
    hostels?: Array<{ name: string; area: string; estimatedPricePerNightInr: string }>;
    homestays?: Array<{ name: string; area: string; estimatedPricePerNightInr: string }>;
  } | null;
  selectedStayName?: string | null;
  foodData?: {
    dailyFoodBudgetEstimateInr?: string;
    restaurants?: Array<{
      name: string;
      area: string;
      estimatedPricePerPersonInr: string;
      whatToOrder: string;
      dietSuitability?: string;
    }>;
    vegetarianOptions?: Array<{
      name: string;
      area: string;
      estimatedPricePerPersonInr: string;
      whatToOrder: string;
      dietSuitability?: string;
    }>;
    streetFood?: Array<{
      name: string;
      area: string;
      estimatedPricePerPersonInr: string;
      whatToOrder: string;
      dietSuitability?: string;
    }>;
  } | null;
  useAi?: boolean;
}

const NON_VEG_KEYWORDS = /\b(chicken|mutton|lamb|goat|fish|prawn|seafood|crab|pork|beef|meat|non-veg|non veg|wazwan|rogan|gushtaba|tabak|kabab|kebab|egg)\b/i;

function isCompliantWithDiet(text: string, diet: DietPreference): boolean {
  if (diet !== 'Veg') return true;
  return !NON_VEG_KEYWORDS.test(text);
}

const AI_SAVINGS_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    aiSavingsNote: { type: Type.STRING },
  },
  required: ['aiSavingsNote'],
};

export async function runSmartSavingsAgent(input: SmartSavingsInput) {
  const days = Math.max(1, Number(input.days) || 4);
  const nights = Math.max(1, days - 1);
  const travelers = Math.max(1, Number(input.travelers) || 1);
  const rooms = Math.max(1, Math.ceil(travelers / 2));
  const groupType = input.travelerType || (travelers === 1 ? 'Solo' : travelers === 2 ? 'Couple' : 'Family');

  const activeConstraints: string[] = [
    `Diet strictly respected: ${input.diet === 'Veg' ? 'Pure Vegetarian only' : 'Non-veg / Mixed allowed'}`,
    `Duration & group preserved: ${days} days, ${travelers} ${travelers === 1 ? 'traveller' : 'travellers'} (${groupType})`,
  ];
  if (groupType === 'Family') {
    activeConstraints.push('Family-safe accommodation filter active (no dorm-only hostel downgrades)');
  }

  const opportunities: Array<{
    id: string;
    category: 'Transport' | 'Accommodation' | 'Food';
    currentOptionLabel: string;
    currentEstimatedCostInr: number;
    cheaperAlternativeLabel: string;
    alternativeEstimatedCostInr: number;
    estimatedSavingsInr: number;
    calculationBasis: string;
    comfortTradeoff: string;
    constraintsRespected: string[];
    verificationStatus: string;
  }> = [];

  // 1. Transport savings analysis using actual transportOptions
  const transportWithCosts = (input.transportOptions || [])
    .map((t) => ({
      ...t,
      midpoint: extractMidpointInrServer(t.estimatedFareRangeInr, 0),
    }))
    .filter((t) => t.midpoint > 0);

  if (transportWithCosts.length >= 2) {
    const selectedOrMostExpensive =
      (input.selectedTransportMode
        ? transportWithCosts.find((t) =>
            t.mode.toLowerCase().includes(input.selectedTransportMode!.toLowerCase())
          )
        : null) || [...transportWithCosts].sort((a, b) => b.midpoint - a.midpoint)[0];

    // Pick cheapest option that stays practical for the trip duration
    const cheaperCandidates = transportWithCosts
      .filter((t) => t.mode !== selectedOrMostExpensive.mode && t.midpoint < selectedOrMostExpensive.midpoint)
      .sort((a, b) => a.midpoint - b.midpoint);

    const bestCheaper = cheaperCandidates[0];
    if (bestCheaper && selectedOrMostExpensive.midpoint - bestCheaper.midpoint >= 500) {
      const savings = selectedOrMostExpensive.midpoint - bestCheaper.midpoint;
      opportunities.push({
        id: 'savings-transport',
        category: 'Transport',
        currentOptionLabel: `${selectedOrMostExpensive.mode}: ${selectedOrMostExpensive.routeTitle}`,
        currentEstimatedCostInr: selectedOrMostExpensive.midpoint,
        cheaperAlternativeLabel: `${bestCheaper.mode}: ${bestCheaper.routeTitle}`,
        alternativeEstimatedCostInr: bestCheaper.midpoint,
        estimatedSavingsInr: savings,
        calculationBasis: `Derived from simulated intercity fare midpoints (${selectedOrMostExpensive.estimatedFareRangeInr} vs ${bestCheaper.estimatedFareRangeInr}).`,
        comfortTradeoff: `Longer transit time (${bestCheaper.duration} vs ${selectedOrMostExpensive.duration}) and potentially extra station transfers.`,
        constraintsRespected: [`Preserves ${travelers}-traveller origin-destination corridor`],
        verificationStatus: 'Calculated from simulated transport ranges (estimated)',
      });
    }
  }

  // 2. Accommodation savings analysis using actual stayData
  const stayData = input.stayData;
  if (stayData) {
    const currentPool =
      input.budgetTier === 'Luxury'
        ? stayData.luxury ?? []
        : input.budgetTier === 'Budget'
        ? stayData.budget ?? []
        : stayData.midRange ?? [];
    const currentStay =
      (input.selectedStayName
        ? [...(stayData.luxury ?? []), ...(stayData.midRange ?? []), ...(stayData.budget ?? []), ...(stayData.homestays ?? [])].find(
            (s) => s.name === input.selectedStayName
          )
        : null) || currentPool[0] || stayData.midRange?.[0];

    const cheaperStayPool = [
      ...(stayData.homestays ?? []),
      ...(stayData.budget ?? []),
      // Only allow hostels if NOT Family
      ...(groupType !== 'Family' ? stayData.hostels ?? [] : []),
    ];

    const currentNightly = currentStay ? extractMidpointInrServer(currentStay.estimatedPricePerNightInr, 0) : 0;
    const validCheaperStays = cheaperStayPool
      .map((s) => ({ ...s, nightly: extractMidpointInrServer(s.estimatedPricePerNightInr, 0) }))
      .filter((s) => s.nightly > 0 && currentNightly > 0 && s.nightly < currentNightly * 0.85)
      .sort((a, b) => a.nightly - b.nightly);

    const bestCheaperStay = validCheaperStays[0];
    if (currentStay && bestCheaperStay) {
      const currentTotal = currentNightly * nights * rooms;
      const altTotal = bestCheaperStay.nightly * nights * rooms;
      const savings = currentTotal - altTotal;
      if (savings >= 800) {
        opportunities.push({
          id: 'savings-stay',
          category: 'Accommodation',
          currentOptionLabel: `${currentStay.name} (${currentStay.area})`,
          currentEstimatedCostInr: currentTotal,
          cheaperAlternativeLabel: `${bestCheaperStay.name} (${bestCheaperStay.area})`,
          alternativeEstimatedCostInr: altTotal,
          estimatedSavingsInr: savings,
          calculationBasis: `${nights} nights × ${rooms} ${rooms === 1 ? 'room' : 'rooms'}: ~₹${currentNightly.toLocaleString(
            'en-IN'
          )}/night vs ~₹${bestCheaperStay.nightly.toLocaleString('en-IN')}/night.`,
          comfortTradeoff:
            'Smaller room footprint, fewer full-service resort amenities, or slightly farther from prime tourist boulevards.',
          constraintsRespected: [
            `Preserves ${nights} nights & ${rooms} ${rooms === 1 ? 'room' : 'rooms'} for ${travelers} ${
              travelers === 1 ? 'traveller' : 'travellers'
            }`,
            ...(groupType === 'Family' ? ['Private-room / family-suitable stay kept'] : []),
          ],
          verificationStatus: 'Calculated from simulated accommodation nightly rates (estimated)',
        });
      }
    }
  }

  // 3. Food savings analysis using strictly diet-compliant simulated restaurants
  if (input.foodData) {
    const allDining = [
      ...(input.foodData.vegetarianOptions ?? []),
      ...(input.foodData.restaurants ?? []),
      ...(input.foodData.streetFood ?? []),
    ].filter((r) => isCompliantWithDiet(`${r.name} ${r.whatToOrder} ${r.dietSuitability || ''}`, input.diet));

    const pricedDining = allDining
      .map((r) => ({
        ...r,
        perMeal: extractMidpointInrServer(r.estimatedPricePerPersonInr, 0),
      }))
      .filter((r) => r.perMeal > 0)
      .sort((a, b) => b.perMeal - a.perMeal);

    if (pricedDining.length >= 2) {
      const higherSpot = pricedDining[0];
      const cheaperSpot = pricedDining[pricedDining.length - 1];
      const mealDiffPerPersonPerDay = (higherSpot.perMeal - cheaperSpot.perMeal) * 2;
      const totalFoodSavings = mealDiffPerPersonPerDay * days * travelers;
      if (totalFoodSavings >= 400) {
        const currentFoodTotal = higherSpot.perMeal * 2 * days * travelers;
        const altFoodTotal = cheaperSpot.perMeal * 2 * days * travelers;
        opportunities.push({
          id: 'savings-food',
          category: 'Food',
          currentOptionLabel: `${higherSpot.name} (${higherSpot.area}) — ~₹${higherSpot.perMeal}/meal`,
          currentEstimatedCostInr: currentFoodTotal,
          cheaperAlternativeLabel: `${cheaperSpot.name} (${cheaperSpot.area}) — Order: ${cheaperSpot.whatToOrder}`,
          alternativeEstimatedCostInr: altFoodTotal,
          estimatedSavingsInr: totalFoodSavings,
          calculationBasis: `2 main meals/day × ${days} days × ${travelers} ${
            travelers === 1 ? 'person' : 'people'
          } using simulated per-person ranges.`,
          comfortTradeoff:
            'Casual dhaba / quick-service dining atmosphere instead of sit-down cafes or multi-course restaurants.',
          constraintsRespected: [
            input.diet === 'Veg'
              ? 'Strictly Pure Vegetarian option verified — zero non-veg recommendations'
              : 'Matches user dietary preference',
          ],
          verificationStatus: 'Calculated from simulated dining price ranges (estimated)',
        });
      }
    }
  }

  const originalEstimatedTotalInr =
    input.estimatedTotalInr > 0 ? input.estimatedTotalInr : input.totalBudgetInr || 35000;
  const totalPotentialSavingsInr = opportunities.reduce((sum, o) => sum + o.estimatedSavingsInr, 0);
  const safeSavings = Math.min(totalPotentialSavingsInr, Math.round(originalEstimatedTotalInr * 0.65));
  const optimisedEstimatedTotalInr = Math.max(0, originalEstimatedTotalInr - safeSavings);
  const savingsPercent =
    originalEstimatedTotalInr > 0 ? Math.round((safeSavings / originalEstimatedTotalInr) * 100) : 0;

  let aiSavingsNote: string | undefined;
  if (input.useAi) {
    const ai = getAiClient();
    if (ai) {
      const res = await executeStructuredAgentCall<{ aiSavingsNote: string }>({
        ai,
        agentLabel: 'Smart Savings Advisor',
        systemInstruction: `${SHARED_TRUST_RULES}\nCRITICAL CONSTRAINT: User diet is "${input.diet}". If Veg, NEVER mention or recommend any non-vegetarian food, meat, fish, or egg dishes.`,
        prompt: `Destination: ${input.destination}, ${days} days, ${travelers} ${groupType} (${input.diet} diet), Budget Tier: ${input.budgetTier}. Estimated baseline total: ₹${originalEstimatedTotalInr}. Identified savings: ₹${safeSavings}. Write a concise 2-sentence practical money-saving tip respecting ${input.diet} diet and group safety.`,
        schema: AI_SAVINGS_SCHEMA,
      });
      // Enforce post-AI guard if Veg
      if (isCompliantWithDiet(res.data.aiSavingsNote, input.diet)) {
        aiSavingsNote = res.data.aiSavingsNote;
      }
    }
  }

  return {
    originalEstimatedTotalInr,
    totalPotentialSavingsInr: safeSavings,
    optimisedEstimatedTotalInr,
    savingsPercent,
    activeConstraints,
    opportunities,
    ...(opportunities.length === 0
      ? {
          noSafeSavingsNote:
            'Your selected plan is already near the lowest simulated cost bracket while honoring your diet and group requirements. No further downgrades were suggested.',
        }
      : {}),
    methodologyNote:
      'All savings are computed strictly from available INR estimate ranges in your active trip simulation and respect your stated diet, days, and group constraints.',
    ...(aiSavingsNote ? { aiSavingsNote } : {}),
    generatedAt: new Date().toISOString(),
  };
}
