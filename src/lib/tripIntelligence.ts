import {
  formatInr,
  type BudgetTier,
  type ExpenseCategory,
  type ExpenseEntry,
  type GeocodeLookupItem,
  type GroupMemberProfile,
  type PackingChecklistItem,
  type PlanBItem,
  type TripPlan,
  type WeatherIntelResponse,
} from '../types/trip';

export function getTripStorageKey(trip: TripPlan): string {
  if (trip.id) return `id-${trip.id}`;
  const slug = `${trip.origin}-${trip.destination}-${trip.days}-${trip.month}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');
  return slug;
}

export function extractMidpointInr(text?: string, fallback = 0): number {
  if (!text) return fallback;
  const cleaned = text.replace(/,/g, '');
  const matches = cleaned.match(/\d+/g);
  if (!matches || matches.length === 0) return fallback;
  const nums = matches
    .map((n) => Number(n))
    .filter((n) => Number.isFinite(n) && n > 0 && n < 100_000_000);
  if (nums.length === 0) return fallback;
  if (nums.length === 1) return nums[0];
  return Math.round((nums[0] + nums[1]) / 2);
}

/* ============================================================================
 * 1. WHAT-IF TRIP SIMULATOR ENGINE
 * ============================================================================ */
export interface WhatIfScenarioInputs {
  startDate: string;
  days: number;
  travelers: number;
  totalBudgetInr: number;
  transportMode: string;
  stayTier: BudgetTier;
}

export interface WhatIfCategoryDiff {
  category: string;
  originalInr: number;
  updatedInr: number;
  deltaInr: number;
  basisNote: string;
}

export interface WhatIfComparisonResult {
  originalTotalInr: number;
  updatedTotalInr: number;
  totalDeltaInr: number;
  perPersonUpdatedInr: number;
  withinTargetBudget: boolean;
  targetDeltaInr: number;
  categoryDiffs: WhatIfCategoryDiff[];
  itineraryAdjustments: string[];
  recommendedTransportRatePerPerson: number;
  recommendedStayRatePerNight: number;
}

function estimatePerPersonTransportRate(trip: TripPlan, selectedMode: string): number {
  const intercity = trip.simulationData.transport?.intercity ?? [];
  const matched = intercity.find(
    (item) => item.mode.toLowerCase() === selectedMode.toLowerCase()
  );
  const rawMid = matched
    ? extractMidpointInr(matched.estimatedFareRangeInr, 0)
    : intercity[0]
    ? extractMidpointInr(intercity[0].estimatedFareRangeInr, 0)
    : 0;

  if (rawMid > 0) {
    // Check if the simulation fare text already scaled for group
    const fareLower = (matched?.estimatedFareRangeInr || '').toLowerCase();
    const mentionsGroup =
      fareLower.includes('group') ||
      fareLower.includes(`${trip.travelers} `) ||
      rawMid > 28000;
    return mentionsGroup && trip.travelers > 1 ? Math.round(rawMid / trip.travelers) : rawMid;
  }

  const modeLower = selectedMode.toLowerCase();
  if (modeLower.includes('flight') || modeLower.includes('air')) return 11500;
  if (modeLower.includes('train')) return 3200;
  if (modeLower.includes('bus')) return 2400;
  if (modeLower.includes('road') || modeLower.includes('car')) return 4800;
  return 5500;
}

function estimateStayNightlyRate(trip: TripPlan, tier: BudgetTier): number {
  const stay = trip.simulationData.stay;
  const pool =
    tier === 'Budget'
      ? stay?.budget
      : tier === 'Luxury'
      ? stay?.luxury
      : stay?.midRange;
  const candidate = pool?.[0] || stay?.midRange?.[0] || stay?.budget?.[0] || stay?.luxury?.[0];
  const parsed = candidate ? extractMidpointInr(candidate.estimatedPricePerNightInr, 0) : 0;
  if (parsed > 0) return parsed;
  if (tier === 'Budget') return 2200;
  if (tier === 'Luxury') return 14500;
  return 5600;
}

export function computeWhatIfComparison(
  trip: TripPlan,
  originalTransportMode: string,
  scenario: WhatIfScenarioInputs
): WhatIfComparisonResult {
  const origDays = Math.max(1, trip.days);
  const origNights = Math.max(1, origDays - 1);
  const origTravelers = Math.max(1, trip.travelers);
  const origRooms = Math.max(1, Math.ceil(origTravelers / 2));

  const nextDays = Math.max(1, scenario.days);
  const nextNights = Math.max(1, nextDays - 1);
  const nextTravelers = Math.max(1, scenario.travelers);
  const nextRooms = Math.max(1, Math.ceil(nextTravelers / 2));

  const origTransportPerPerson = estimatePerPersonTransportRate(trip, originalTransportMode);
  const nextTransportPerPerson = estimatePerPersonTransportRate(trip, scenario.transportMode);
  const origTransportInr = origTransportPerPerson * origTravelers;
  const nextTransportInr = nextTransportPerPerson * nextTravelers;

  const origNightlyRate = estimateStayNightlyRate(trip, trip.budgetTier);
  const nextNightlyRate = estimateStayNightlyRate(trip, scenario.stayTier);
  const origStayInr = origNightlyRate * origNights * origRooms;
  const nextStayInr = nextNightlyRate * nextNights * nextRooms;

  const dailyFoodPerPerson =
    Math.max(
      550,
      extractMidpointInr(
        trip.simulationData.food?.dailyFoodBudgetEstimateInr,
        trip.budgetTier === 'Budget' ? 750 : trip.budgetTier === 'Luxury' ? 2600 : 1350
      )
    ) * (scenario.stayTier === 'Luxury' ? 1.35 : scenario.stayTier === 'Budget' ? 0.85 : 1);

  const origDailyFood =
    Math.max(
      550,
      extractMidpointInr(
        trip.simulationData.food?.dailyFoodBudgetEstimateInr,
        trip.budgetTier === 'Budget' ? 750 : trip.budgetTier === 'Luxury' ? 2600 : 1350
      )
    );
  const origFoodInr = Math.round(origDailyFood * origDays * origTravelers);
  const nextFoodInr = Math.round(dailyFoodPerPerson * nextDays * nextTravelers);

  const avgDailySightseeing = Math.max(
    450,
    extractMidpointInr(trip.simulationData.itinerary?.days?.[0]?.estimatedDayCostInr, 1200)
  );
  const origActivitiesInr = Math.round(avgDailySightseeing * origDays * Math.max(1, origTravelers * 0.75));
  const nextActivitiesInr = Math.round(avgDailySightseeing * nextDays * Math.max(1, nextTravelers * 0.75));

  const origSubtotal = origTransportInr + origStayInr + origFoodInr + origActivitiesInr;
  const origBufferInr = Math.round(origSubtotal * 0.12);
  const origComputedTotal =
    trip.estimatedTotalInr > 0 ? trip.estimatedTotalInr : origSubtotal + origBufferInr;

  const nextSubtotal = nextTransportInr + nextStayInr + nextFoodInr + nextActivitiesInr;
  const nextBufferInr = Math.round(nextSubtotal * 0.12);
  const nextTotalInr = nextSubtotal + nextBufferInr;

  const itineraryAdjustments: string[] = [];
  if (nextDays < origDays) {
    const dropCount = origDays - nextDays;
    itineraryAdjustments.push(
      `Compressed schedule (-${dropCount} ${dropCount === 1 ? 'day' : 'days'}): Prioritize top ${
        Math.min(4, nextDays * 2)
      } major landmarks and skip peripheral day trips to avoid transit fatigue.`
    );
  } else if (nextDays > origDays) {
    const addCount = nextDays - origDays;
    itineraryAdjustments.push(
      `Extended duration (+${addCount} ${addCount === 1 ? 'day' : 'days'}): Add ${addCount} unhurried hidden-gem or rest afternoon(s) without crowding sightseeing.`
    );
  } else {
    itineraryAdjustments.push(
      `Same ${nextDays}-day pacing preserved across planned morning, afternoon, and evening blocks.`
    );
  }

  if (nextTravelers > origTravelers) {
    itineraryAdjustments.push(
      `Group scaled from ${origTravelers} to ${nextTravelers} (${nextRooms} rooms needed): Consider private SUV/tempo traveller vs separate autos for local sightseeing.`
    );
  } else if (nextTravelers < origTravelers) {
    itineraryAdjustments.push(
      `Smaller group (${nextTravelers} ${nextTravelers === 1 ? 'person' : 'people'}): Reduces room count to ${nextRooms} and simplifies station transfers.`
    );
  }

  if (scenario.stayTier !== trip.budgetTier) {
    itineraryAdjustments.push(
      `Accommodation shifted from ${trip.budgetTier} to ${scenario.stayTier}: Nightly rate adjusted to ~${formatInr(
        nextNightlyRate
      )}/room (estimated).`
    );
  }

  if (scenario.transportMode !== originalTransportMode) {
    itineraryAdjustments.push(
      `Primary transit swapped to ${scenario.transportMode}: Adjust arrival buffer on Day 1 & departure checkout on Day ${nextDays}.`
    );
  }

  const targetBudget = scenario.totalBudgetInr > 0 ? scenario.totalBudgetInr : nextTotalInr;

  return {
    originalTotalInr: origComputedTotal,
    updatedTotalInr: nextTotalInr,
    totalDeltaInr: nextTotalInr - origComputedTotal,
    perPersonUpdatedInr: Math.round(nextTotalInr / nextTravelers),
    withinTargetBudget: nextTotalInr <= targetBudget,
    targetDeltaInr: nextTotalInr - targetBudget,
    recommendedTransportRatePerPerson: nextTransportPerPerson,
    recommendedStayRatePerNight: nextNightlyRate,
    categoryDiffs: [
      {
        category: `Intercity Transport (${scenario.transportMode})`,
        originalInr: origTransportInr,
        updatedInr: nextTransportInr,
        deltaInr: nextTransportInr - origTransportInr,
        basisNote: `${formatInr(nextTransportPerPerson)}/person × ${nextTravelers} (estimated)`,
      },
      {
        category: `Accommodation (${scenario.stayTier})`,
        originalInr: origStayInr,
        updatedInr: nextStayInr,
        deltaInr: nextStayInr - origStayInr,
        basisNote: `${formatInr(nextNightlyRate)}/night × ${nextNights} nights × ${nextRooms} ${
          nextRooms === 1 ? 'room' : 'rooms'
        }`,
      },
      {
        category: 'Food & Local Dining',
        originalInr: origFoodInr,
        updatedInr: nextFoodInr,
        deltaInr: nextFoodInr - origFoodInr,
        basisNote: `~${formatInr(dailyFoodPerPerson)}/person/day × ${nextDays} days`,
      },
      {
        category: 'Local Transit & Sightseeing',
        originalInr: origActivitiesInr,
        updatedInr: nextActivitiesInr,
        deltaInr: nextActivitiesInr - origActivitiesInr,
        basisNote: `Entry tickets + local rides across ${nextDays} days`,
      },
      {
        category: 'Contingency Buffer (12%)',
        originalInr: origBufferInr,
        updatedInr: nextBufferInr,
        deltaInr: nextBufferInr - origBufferInr,
        basisNote: '10–15% emergency & price-swing reserve',
      },
    ],
    itineraryAdjustments,
  };
}

/* ============================================================================
 * 2. MAP MARKER EXTRACTION (Strict Real Geocode Queue — zero invented coords)
 * ============================================================================ */
export function buildGeocodeCandidates(trip: TripPlan): GeocodeLookupItem[] {
  const dest = trip.destination;
  const items: GeocodeLookupItem[] = [
    {
      id: 'origin-city',
      label: `${trip.origin} (Origin)`,
      query: trip.origin,
      category: 'origin',
      subtitle: 'Trip starting point',
    },
    {
      id: 'dest-city',
      label: `${dest} (Destination)`,
      query: dest,
      category: 'destination',
      subtitle: `${trip.days}-day main destination`,
    },
  ];

  // Stays (up to 4 across tiers)
  const stays = [
    ...(trip.simulationData.stay?.budget?.slice(0, 1) ?? []),
    ...(trip.simulationData.stay?.midRange?.slice(0, 2) ?? []),
    ...(trip.simulationData.stay?.luxury?.slice(0, 1) ?? []),
  ];
  stays.forEach((stay, idx) => {
    const cleanName = stay.name.replace(/\(unverified\)/gi, '').trim();
    const areaHint = stay.area?.replace(/\(unverified\)/gi, '').trim();
    items.push({
      id: `stay-${idx}`,
      label: stay.name,
      query: areaHint ? `${areaHint}, ${dest}` : `${cleanName}, ${dest}`,
      category: 'stay',
      subtitle: `${stay.area || dest} · Stay`,
      priceHint: stay.estimatedPricePerNightInr,
    });
  });

  // Restaurants (up to 4)
  (trip.simulationData.food?.restaurants ?? []).slice(0, 4).forEach((rest, idx) => {
    const cleanName = rest.name.replace(/\(unverified\)/gi, '').trim();
    const areaHint = rest.area?.replace(/\(unverified\)/gi, '').trim();
    items.push({
      id: `food-${idx}`,
      label: rest.name,
      query: areaHint ? `${cleanName}, ${areaHint}, ${dest}` : `${cleanName}, ${dest}`,
      category: 'food',
      subtitle: `${rest.area || dest} · Order: ${rest.whatToOrder}`,
      priceHint: rest.estimatedPricePerPersonInr,
    });
  });

  // Major attractions + hidden gems mapped to days
  const daysList = trip.simulationData.itinerary?.days ?? [];
  const findDayForPlace = (placeName: string): number | undefined => {
    const firstWord = placeName.toLowerCase().split(/[\s,(]/)[0];
    if (!firstWord || firstWord.length < 3) return undefined;
    const matchDay = daysList.find((d) =>
      `${d.dayTitle} ${d.morning} ${d.afternoon} ${d.evening}`.toLowerCase().includes(firstWord)
    );
    return matchDay?.dayNumber;
  };

  const attractions = [
    ...(trip.simulationData.places?.majorAttractions ?? []).slice(0, 5),
    ...(trip.simulationData.places?.hiddenGems ?? []).slice(0, 3),
  ];
  attractions.forEach((place, idx) => {
    const cleanName = place.name.replace(/\(unverified\)/gi, '').trim();
    items.push({
      id: `place-${idx}`,
      label: place.name,
      query: `${cleanName}, ${dest}`,
      category: 'attraction',
      subtitle: `${place.timeNeeded || 'Sightseeing'} · Best: ${place.bestTimeToVisit || 'Daytime'}`,
      priceHint: place.entryFeeInr,
      dayNumber: findDayForPlace(cleanName) ?? ((idx % Math.max(1, trip.days)) + 1),
    });
  });

  // Transit hubs / stations at destination
  if (trip.simulationData.transport?.flight?.nearestAirports) {
    const airportText = trip.simulationData.transport.flight.nearestAirports.split(/[,(]/)[0].trim();
    if (airportText && !airportText.toLowerCase().includes('unavailable')) {
      items.push({
        id: 'station-airport',
        label: `Nearest Airport (${airportText})`,
        query: `${airportText} airport, ${dest}`,
        category: 'station',
        subtitle: 'Air transit gateway',
      });
    }
  }
  const destRailway = `${dest.split(',')[0].trim()} railway station`;
  items.push({
    id: 'station-rail',
    label: `${dest.split(',')[0].trim()} Railway / Transit Hub`,
    query: destRailway,
    category: 'station',
    subtitle: 'Rail / intercity transit hub',
  });

  return items;
}

/* ============================================================================
 * 3. CLIENT-DERIVED PLAN B SNAPSHOTS (Reusable even before/without AI call)
 * ============================================================================ */
export function buildLocalPlanBFallbacks(
  trip: TripPlan,
  selectedTransportMode: string | null,
  selectedStayName: string | null
): PlanBItem[] {
  const sim = trip.simulationData;
  const items: PlanBItem[] = [];

  // 1. Transport Fallback
  const intercity = sim.transport?.intercity ?? [];
  const primaryT =
    intercity.find((t) => selectedTransportMode && t.mode === selectedTransportMode) || intercity[0];
  const altT = intercity.find((t) => t.mode !== primaryT?.mode) || intercity[1];
  const origTCost = primaryT ? extractMidpointInr(primaryT.estimatedFareRangeInr, 5000) : 5000;
  const altTCost = altT ? extractMidpointInr(altT.estimatedFareRangeInr, 3200) : 3200;
  const diffT = altTCost - origTCost;

  items.push({
    id: 'local-planb-transport',
    triggerType: 'transport-unavailable',
    triggerLabel: 'Transport Option Sold Out / Delayed',
    originalRecommendation: primaryT
      ? `${primaryT.mode}: ${primaryT.routeTitle}`
      : `Primary ${selectedTransportMode || 'Flight/Train'} from ${trip.origin}`,
    originalCostInr: origTCost,
    originalCostLabel: primaryT?.estimatedFareRangeInr || `${formatInr(origTCost)} (estimated)`,
    alternativeRecommendation: altT
      ? `Switch to ${altT.mode}: ${altT.routeTitle} (${altT.duration})`
      : `Overnight AC Sleeper Bus or highway cab to ${trip.destination}`,
    alternativeCostInr: altTCost,
    alternativeCostLabel: altT?.estimatedFareRangeInr || `${formatInr(altTCost)} (estimated)`,
    costDifferenceInr: diffT,
    costDifferenceLabel:
      diffT === 0
        ? 'No net change (estimated)'
        : `${diffT > 0 ? '+' : '-'}${formatInr(Math.abs(diffT))} ${diffT > 0 ? 'extra' : 'saved'}`,
    rationale:
      'Preserves Day 1 arrival using the next viable intercity corridor from your simulated transport table.',
    verificationStatus: 'Derived from active simulation data (estimated)',
  });

  // 2. Stay Over Budget Fallback
  const midStay =
    sim.stay?.midRange?.find((s) => s.name === selectedStayName) ||
    sim.stay?.luxury?.[0] ||
    sim.stay?.midRange?.[0];
  const budgetAlt = sim.stay?.homestays?.[0] || sim.stay?.budget?.[0] || sim.stay?.hostels?.[0];
  const nights = Math.max(1, trip.days - 1);
  const origNight = midStay ? extractMidpointInr(midStay.estimatedPricePerNightInr, 5500) : 5500;
  const altNight = budgetAlt
    ? extractMidpointInr(budgetAlt.estimatedPricePerNightInr, 2400)
    : 2400;
  const stayDiffTotal = (altNight - origNight) * nights;

  items.push({
    id: 'local-planb-stay',
    triggerType: 'stay-over-budget',
    triggerLabel: 'Selected Stay Exceeds Target Budget / Full',
    originalRecommendation: midStay
      ? `${midStay.name} (${midStay.area}) — ${nights} nights`
      : `Primary ${trip.budgetTier} stay in ${trip.destination}`,
    originalCostInr: origNight * nights,
    originalCostLabel: `${formatInr(origNight * nights)} total (${nights} nights, estimated)`,
    alternativeRecommendation: budgetAlt
      ? `Shift to ${budgetAlt.name} (${budgetAlt.area})`
      : `Verified budget guesthouse or homestay near central transit in ${trip.destination}`,
    alternativeCostInr: altNight * nights,
    alternativeCostLabel: `${formatInr(altNight * nights)} total (${nights} nights, estimated)`,
    costDifferenceInr: stayDiffTotal,
    costDifferenceLabel: `${stayDiffTotal > 0 ? '+' : '-'}${formatInr(Math.abs(stayDiffTotal))} ${
      stayDiffTotal > 0 ? 'extra' : 'saved'
    }`,
    rationale:
      'Cuts accommodation spend while keeping proximity to local transit and primary attraction clusters.',
    verificationStatus: 'Derived from active simulation data (estimated)',
  });

  // 3. Attraction Closed Fallback
  const topPlace = sim.places?.majorAttractions?.[0];
  const altGem = sim.places?.hiddenGems?.[0] || sim.places?.majorAttractions?.[1];
  const origFee = topPlace ? extractMidpointInr(topPlace.entryFeeInr, 250) : 250;
  const altFee = altGem ? extractMidpointInr(altGem.entryFeeInr, 100) : 0;
  const feeDiff = (altFee - origFee) * Math.max(1, trip.travelers);

  items.push({
    id: 'local-planb-attraction',
    triggerType: 'attraction-closed',
    triggerLabel: 'Major Attraction Closed / Weather Closure',
    originalRecommendation: topPlace
      ? `${topPlace.name} (${topPlace.timeNeeded})`
      : `Primary outdoor landmark in ${trip.destination}`,
    originalCostInr: origFee * Math.max(1, trip.travelers),
    originalCostLabel: topPlace?.entryFeeInr || 'Estimated entry',
    alternativeRecommendation: altGem
      ? `Replace with ${altGem.name} (${altGem.bestTimeToVisit || 'Flexible hours'})`
      : `Local craft market, museum, and regional food trail in ${trip.destination}`,
    alternativeCostInr: altFee * Math.max(1, trip.travelers),
    alternativeCostLabel: altGem?.entryFeeInr || '₹0 – ₹200 (estimated)',
    costDifferenceInr: feeDiff,
    costDifferenceLabel:
      feeDiff === 0
        ? 'No net change'
        : `${feeDiff > 0 ? '+' : '-'}${formatInr(Math.abs(feeDiff))} ${feeDiff > 0 ? 'extra' : 'saved'}`,
    rationale:
      'Swaps a closed or weather-impacted highlight with a verified nearby hidden gem or covered venue.',
    verificationStatus: 'Derived from active simulation data (estimated)',
  });

  // 4. Impractical Itinerary Fallback
  const dayOne = sim.itinerary?.days?.[0];
  items.push({
    id: 'local-planb-itinerary',
    triggerType: 'itinerary-impractical',
    triggerLabel: 'Schedule Overpacked or Delayed in Transit',
    originalRecommendation: dayOne
      ? `Full Day 1: ${dayOne.dayTitle} (Morning + Afternoon + Evening)`
      : `Back-to-back cross-town sightseeing on Day 1`,
    originalCostInr: 1800,
    originalCostLabel: dayOne?.estimatedDayCostInr || '₹1,800 (estimated)',
    alternativeRecommendation:
      'Split into Half-Day Anchor Walk near accommodation + move evening food walk to Day 2',
    alternativeCostInr: 1100,
    alternativeCostLabel: '₹1,100 (estimated reduced cab hops)',
    costDifferenceInr: -700,
    costDifferenceLabel: '-₹700 saved on rush transfers (estimated)',
    rationale:
      'Eliminates cross-city backtracking when arrival flights/trains run late, reducing stress and local cab costs.',
    verificationStatus: 'Heuristic itinerary optimization (estimated)',
  });

  return items;
}

/* ============================================================================
 * 4. GROUP TRAVEL COORDINATOR COMPROMISE ENGINE
 * ============================================================================ */
export interface GroupCompromiseResult {
  commonInterests: string[];
  rankedInterests: Array<{ interest: string; votes: number }>;
  recommendedBudgetCapInr: number;
  medianBudgetInr: number;
  recommendedStayTier: BudgetTier;
  recommendedDietPolicy: string;
  recommendedPace: 'Relaxed' | 'Balanced' | 'Packed';
  conflicts: string[];
  matchedAttractions: string[];
  matchedDishes: string[];
  compromiseSummary: string;
}

export function computeGroupCompromise(
  members: GroupMemberProfile[],
  trip: TripPlan
): GroupCompromiseResult {
  if (members.length === 0) {
    return {
      commonInterests: trip.interests,
      rankedInterests: trip.interests.map((i) => ({ interest: i, votes: 1 })),
      recommendedBudgetCapInr: trip.totalBudgetInr || trip.estimatedTotalInr || 35000,
      medianBudgetInr: trip.totalBudgetInr || trip.estimatedTotalInr || 35000,
      recommendedStayTier: trip.budgetTier,
      recommendedDietPolicy: trip.diet,
      recommendedPace: 'Balanced',
      conflicts: [],
      matchedAttractions: [],
      matchedDishes: [],
      compromiseSummary: 'Add at least one traveller profile to compute group intersections.',
    };
  }

  const budgets = members.map((m) => m.maxBudgetInr).filter((b) => b > 0).sort((a, b) => a - b);
  const minBudget = budgets[0] ?? 20000;
  const maxBudget = budgets[budgets.length - 1] ?? 40000;
  const medianBudget = budgets[Math.floor(budgets.length / 2)] ?? minBudget;
  // Safe group budget respects lowest spender with slight flex
  const recommendedBudgetCapInr = Math.round(minBudget * 0.75 + medianBudget * 0.25);

  const recommendedStayTier: BudgetTier =
    recommendedBudgetCapInr < 18000
      ? 'Budget'
      : recommendedBudgetCapInr > 55000
      ? 'Luxury'
      : 'Mid-range';

  const hasVeg = members.some((m) => m.diet === 'Veg');
  const hasNonVeg = members.some((m) => m.diet === 'Non-veg');
  const recommendedDietPolicy =
    hasVeg && hasNonVeg
      ? 'Mixed Veg + Non-Veg: Choose multi-cuisine & regional spots offering strong vegetarian menus alongside local meats.'
      : hasVeg
      ? 'Pure Vegetarian priority across all planned meals.'
      : 'Flexible / Non-Veg regional specialties with standard veg sides.';

  const paceScore =
    members.reduce(
      (sum, m) => sum + (m.pace === 'Relaxed' ? 1 : m.pace === 'Balanced' ? 2 : 3),
      0
    ) / members.length;
  const recommendedPace: 'Relaxed' | 'Balanced' | 'Packed' =
    paceScore < 1.6 ? 'Relaxed' : paceScore > 2.4 ? 'Packed' : 'Balanced';

  const counts: Record<string, number> = {};
  for (const m of members) {
    for (const interest of m.interests) {
      counts[interest] = (counts[interest] || 0) + 1;
    }
  }
  const rankedInterests = Object.entries(counts)
    .map(([interest, votes]) => ({ interest, votes }))
    .sort((a, b) => b.votes - a.votes);

  const majorityThreshold = Math.max(1, Math.ceil(members.length / 2));
  const commonInterests = rankedInterests
    .filter((item) => item.votes >= majorityThreshold)
    .map((item) => item.interest);

  const conflicts: string[] = [];
  if (maxBudget > minBudget * 1.9 && members.length > 1) {
    conflicts.push(
      `Budget spread is wide (${formatInr(minBudget)} vs ${formatInr(
        maxBudget
      )}/person). Anchor shared stays in ${recommendedStayTier} and leave optional upgrades individual.`
    );
  }
  const hasRelaxed = members.some((m) => m.pace === 'Relaxed');
  const hasPacked = members.some((m) => m.pace === 'Packed');
  if (hasRelaxed && hasPacked) {
    conflicts.push(
      'Pace mismatch: Some members prefer Relaxed days while others want Packed sightseeing. Use morning anchors together and optional afternoon splits.'
    );
  }
  if (hasVeg && hasNonVeg) {
    conflicts.push(
      'Dietary split (Veg & Non-Veg): Avoid meat-only stalls for group dinners; pick mixed regional dining spots.'
    );
  }

  const allPlaces = [
    ...(trip.simulationData.places?.majorAttractions ?? []),
    ...(trip.simulationData.places?.hiddenGems ?? []),
  ];
  const interestKeywords = (commonInterests.length > 0
    ? commonInterests
    : rankedInterests.map((r) => r.interest)
  ).map((s) => s.toLowerCase());

  const matchedAttractions = allPlaces
    .filter((p) => {
      const hay = `${p.name} ${p.description} ${(p.categoryTags ?? []).join(' ')}`.toLowerCase();
      return interestKeywords.some((k) => hay.includes(k));
    })
    .slice(0, 5)
    .map((p) => p.name);

  const dishes = trip.simulationData.food?.famousDishes ?? [];
  const matchedDishes = dishes
    .filter((d) => !hasVeg || d.dietTag.toLowerCase().includes('veg'))
    .slice(0, 4)
    .map((d) => d.name);

  return {
    commonInterests: commonInterests.length > 0 ? commonInterests : rankedInterests.slice(0, 3).map((r) => r.interest),
    rankedInterests,
    recommendedBudgetCapInr,
    medianBudgetInr: medianBudget,
    recommendedStayTier,
    recommendedDietPolicy,
    recommendedPace,
    conflicts,
    matchedAttractions:
      matchedAttractions.length > 0
        ? matchedAttractions
        : allPlaces.slice(0, 4).map((p) => p.name),
    matchedDishes: matchedDishes.length > 0 ? matchedDishes : dishes.slice(0, 3).map((d) => d.name),
    compromiseSummary: `Balanced ${members.length}-person plan targeting ~${formatInr(
      recommendedBudgetCapInr
    )}/person (${recommendedStayTier} stay, ${recommendedPace} daily pace) prioritizing ${
      (commonInterests.length > 0 ? commonInterests : rankedInterests.slice(0, 2).map((r) => r.interest)).join(
        ' & '
      ) || 'core highlights'
    }.`,
  };
}

/* ============================================================================
 * 5. SMART PACKING GENERATOR & PERSISTENCE
 * ============================================================================ */
export function generateSmartPackingChecklist(
  trip: TripPlan,
  weather: WeatherIntelResponse | null,
  selectedStayName: string | null
): PackingChecklistItem[] {
  const items: PackingChecklistItem[] = [];
  const push = (
    id: string,
    category: PackingChecklistItem['category'],
    label: string,
    reason: string
  ) => {
    items.push({ id, category, label, reason, checked: false });
  };

  push('doc-id', 'Documents & Essentials', 'Government Photo ID / Passport & digital copies', 'Required for hotel check-in and flights/trains');
  push('doc-tickets', 'Documents & Essentials', 'Confirmed transit & stay reservation copies', 'Offline backup in low-connectivity zones');
  push('doc-cash', 'Documents & Essentials', 'UPI app + ₹2,000–₹4,000 small-denomination cash', 'Local autos, market stalls & entry booths');

  const topsCount = Math.min(8, Math.max(3, trip.days + 1));
  push('cloth-tops', 'Clothing', `${topsCount} breathable tops / shirts + comfortable walking pants`, `Sized for ${trip.days}-day duration`);
  push('cloth-shoes', 'Clothing', 'Broken-in cushioned walking shoes + extra socks', 'Daily sightseeing & walking stretches');

  // Weather-driven intelligence
  const liveDays = weather?.liveForecastAvailable ? weather.dailyForecast : [];
  const minTemp = liveDays.length > 0 ? Math.min(...liveDays.map((d) => d.tempMinC)) : null;
  const maxTemp = liveDays.length > 0 ? Math.max(...liveDays.map((d) => d.tempMaxC)) : null;
  const maxPrecip =
    liveDays.length > 0
      ? Math.max(...liveDays.map((d) => d.precipProbabilityPct ?? 0))
      : null;

  const destLower = `${trip.destination} ${trip.month}`.toLowerCase();
  const isColdSignal =
    (minTemp !== null && minTemp <= 14) ||
    /kashmir|gulmarg|leh|ladakh|manali|shimla|darjeeling|munnar|gangtok|winter|dec|jan|feb/.test(destLower);
  const isRainSignal =
    (maxPrecip !== null && maxPrecip >= 35) ||
    /monsoon|kerala|goa|darjeeling|shillong|jul|aug|sep/.test(destLower);
  const isSunHeatSignal =
    (maxTemp !== null && maxTemp >= 29) ||
    /jaipur|rajasthan|goa|udaipur|jodhpur|april|may|jun/.test(destLower);

  if (isColdSignal) {
    push(
      'w-cold-layers',
      'Weather Protection',
      'Thermal base layer, fleece mid-layer & insulated windproof jacket',
      minTemp !== null ? `Live forecast drops to ${minTemp}°C` : `Cool mountain climate in ${trip.destination}`
    );
  }
  if (isRainSignal) {
    push(
      'w-rain-gear',
      'Weather Protection',
      'Compact foldable umbrella / waterproof poncho & dry pouch for phone',
      maxPrecip !== null ? `Forecast shows up to ${maxPrecip}% rain probability` : `Shower risk in ${trip.destination}`
    );
  }
  if (isSunHeatSignal) {
    push(
      'w-sun',
      'Weather Protection',
      'SPF 50 sunscreen, UV sunglasses & wide-brim cap',
      maxTemp !== null ? `Daytime highs near ${maxTemp}°C` : 'Strong daytime UV exposure during outdoor sightseeing'
    );
  }

  // Activity-driven gear
  const allActivityText = `${trip.interests.join(' ')} ${(trip.simulationData.places?.majorAttractions ?? [])
    .map((p) => `${p.name} ${(p.categoryTags ?? []).join(' ')}`)
    .join(' ')}`.toLowerCase();

  if (/trek|adventure|hill|valley|nature|gulmarg|hike/.test(allActivityText)) {
    push('act-daypack', 'Activity & Stay Gear', '20L light daypack + reusable 1L water bottle', 'Outdoor excursions & scenic trails');
  }
  if (/temple|shrine|mosque|heritage|culture|monastery/.test(allActivityText)) {
    push('act-modest', 'Activity & Stay Gear', 'Lightweight scarf/stole & slip-on socks', 'Easy entry at temples and heritage sites');
  }
  if (/beach|boat|backwater|pool|goa|kerala|lake/.test(allActivityText)) {
    push('act-water', 'Activity & Stay Gear', 'Quick-dry microfiber towel & flip-flops', 'Lakeside, boat, or coastal stops');
  }

  // Stay amenity adjustments
  const stayLabel = (selectedStayName || trip.budgetTier).toLowerCase();
  if (stayLabel.includes('hostel') || trip.budgetTier === 'Budget') {
    push('stay-lock', 'Activity & Stay Gear', 'Small combination padlock, earplugs & travel towel', 'Essential for hostels & budget rooms');
  }

  push('health-meds', 'Health & Hygiene', 'Personal medications, band-aids, ORS packets & hand sanitizer', 'First-aid & hydration support');
  push('tech-power', 'Tech & Power', '10,000mAh power bank, charging cables & universal plug adapter', 'Navigation maps & camera battery all day');

  return items;
}

export function loadSavedPackingState(trip: TripPlan): {
  checkedIds: Record<string, boolean>;
  customItems: PackingChecklistItem[];
} {
  try {
    const raw = window.localStorage.getItem(`tripsim:packing:${getTripStorageKey(trip)}`);
    if (!raw) return { checkedIds: {}, customItems: [] };
    const parsed = JSON.parse(raw) as {
      checkedIds?: Record<string, boolean>;
      customItems?: PackingChecklistItem[];
    };
    return {
      checkedIds: parsed.checkedIds ?? {},
      customItems: Array.isArray(parsed.customItems) ? parsed.customItems : [],
    };
  } catch {
    return { checkedIds: {}, customItems: [] };
  }
}

export function savePackingState(
  trip: TripPlan,
  checkedIds: Record<string, boolean>,
  customItems: PackingChecklistItem[]
): void {
  try {
    window.localStorage.setItem(
      `tripsim:packing:${getTripStorageKey(trip)}`,
      JSON.stringify({ checkedIds, customItems })
    );
  } catch {
    // Ignore storage quota errors
  }
}

/* ============================================================================
 * 6. EXPENSE TRACKER STORAGE & BUDGET COMPARISON
 * ============================================================================ */
export function loadSavedExpenses(trip: TripPlan): ExpenseEntry[] {
  try {
    const raw = window.localStorage.getItem(`tripsim:expenses:${getTripStorageKey(trip)}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ExpenseEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveExpenses(trip: TripPlan, entries: ExpenseEntry[]): void {
  try {
    window.localStorage.setItem(`tripsim:expenses:${getTripStorageKey(trip)}`, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors
  }
}

export function derivePlannedCategoryBudgets(trip: TripPlan): Record<ExpenseCategory, number> {
  const total = Math.max(
    10000,
    trip.estimatedTotalInr ||
      trip.simulationData.budget?.tiers?.find(
        (t) => t.tierName === trip.simulationData.budget?.recommendedTier
      )?.estimatedMidpointInr ||
      30000
  );

  // Pull from structured budget lines when available
  const budgetTierPlan =
    trip.simulationData.budget?.tiers?.find(
      (t) => t.tierName === trip.simulationData.budget?.recommendedTier
    ) || trip.simulationData.budget?.tiers?.[0];

  const mapped: Record<ExpenseCategory, number> = {
    Transport: Math.round(total * 0.25),
    Accommodation: Math.round(total * 0.34),
    Food: Math.round(total * 0.17),
    Attractions: Math.round(total * 0.1),
    'Local Transit': Math.round(total * 0.08),
    'Shopping & Misc': Math.round(total * 0.06),
  };

  if (budgetTierPlan?.breakdown?.length) {
    for (const line of budgetTierPlan.breakdown) {
      const cat = line.category.toLowerCase();
      const val = extractMidpointInr(line.expectedInr || line.estimatedCostRangeInr, 0);
      if (val <= 0) continue;
      if (cat.includes('intercity') || cat.includes('flight') || cat.includes('train')) {
        mapped.Transport = val;
      } else if (cat.includes('stay') || cat.includes('hotel') || cat.includes('accommod')) {
        mapped.Accommodation = val;
      } else if (cat.includes('food') || cat.includes('dining') || cat.includes('meal')) {
        mapped.Food = val;
      } else if (cat.includes('entry') || cat.includes('sight') || cat.includes('activit')) {
        mapped.Attractions = val;
      } else if (cat.includes('local')) {
        mapped['Local Transit'] = val;
      }
    }
  }

  return mapped;
}

/* ============================================================================
 * 7. TRIP EXPORT MARKDOWN GENERATOR
 * ============================================================================ */
export function buildTripExportMarkdown(options: {
  trip: TripPlan;
  selectedTransportMode: string | null;
  selectedStayName: string | null;
  packingItems: PackingChecklistItem[];
  expenses: ExpenseEntry[];
  includeSections: {
    summary: boolean;
    budget: boolean;
    itinerary: boolean;
    packing: boolean;
    expenses: boolean;
  };
}): string {
  const { trip, selectedTransportMode, selectedStayName, packingItems, expenses, includeSections } =
    options;
  const lines: string[] = [];

  lines.push(`# ${trip.title}`);
  lines.push(
    `**Route:** ${trip.origin} -> ${trip.destination} | **Duration:** ${trip.days} days | **Travellers:** ${trip.travelers} (${trip.budgetTier}, ${trip.diet})`
  );
  lines.push(
    `**Dates:** ${
      trip.startDate && trip.endDate ? `${trip.startDate} to ${trip.endDate}` : `${trip.month} 2026`
    }`
  );
  lines.push('');

  if (includeSections.summary) {
    lines.push('## Selected Transport & Accommodation');
    lines.push(`- **Transport:** ${selectedTransportMode || trip.simulationData.transport?.intercity?.[0]?.mode || 'See options'}`);
    lines.push(
      `- **Accommodation:** ${
        selectedStayName ||
        trip.simulationData.stay?.midRange?.[0]?.name ||
        trip.simulationData.stay?.budget?.[0]?.name ||
        'See shortlisted stays'
      }`
    );
    lines.push('');
  }

  if (includeSections.budget) {
    lines.push('## Estimated Budget (INR)');
    lines.push(`- **Headline Estimate:** ${trip.estimatedTotalLabel || formatInr(trip.estimatedTotalInr)}`);
    for (const tier of trip.simulationData.budget?.tiers ?? []) {
      lines.push(`- **${tier.tierName}:** ${tier.estimatedTotalRangeInr} (${tier.bufferNote})`);
    }
    lines.push('');
  }

  if (includeSections.itinerary && trip.simulationData.itinerary?.days?.length) {
    lines.push('## Day-by-Day Itinerary');
    for (const day of trip.simulationData.itinerary.days) {
      lines.push(`### Day ${day.dayNumber}: ${day.dayTitle}`);
      lines.push(`- **Morning:** ${day.morning}`);
      lines.push(`- **Afternoon:** ${day.afternoon}`);
      lines.push(`- **Evening:** ${day.evening}`);
      if (day.estimatedDayCostInr) {
        lines.push(`- **Est. Day Cost:** ${day.estimatedDayCostInr}`);
      }
      lines.push('');
    }
  }

  if (includeSections.packing && packingItems.length > 0) {
    lines.push('## Packing Checklist');
    for (const item of packingItems) {
      lines.push(`- [${item.checked ? 'x' : ' '}] **${item.label}** (${item.category}) — ${item.reason}`);
    }
    lines.push('');
  }

  if (includeSections.expenses && expenses.length > 0) {
    const spent = expenses.reduce((sum, e) => sum + e.amountInr, 0);
    lines.push(`## Recorded Expenses (Total: ${formatInr(spent)})`);
    for (const e of expenses) {
      lines.push(`- Day ${e.dayNumber} · ${e.category}: **${e.title}** — ${formatInr(e.amountInr)}`);
    }
    lines.push('');
  }

  lines.push('_Generated by TripSim. All non-live prices and timings are estimates._');
  return lines.join('\n');
}
