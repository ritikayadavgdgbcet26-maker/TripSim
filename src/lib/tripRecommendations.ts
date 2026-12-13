import type {
  BudgetAgentData,
  FoodAgentData,
  PlaceItem,
  PlacesAgentData,
  PreferenceFocus,
  RestaurantItem,
  StayAgentData,
  StayOption,
  TransportAgentData,
  TransportComparisonRow,
  TripPlan,
} from '../types/trip';

export interface SmartRecommendationCard {
  badge: string;
  title: string;
  highlightValue: string;
  reason: string;
  targetActionLabel?: string;
  targetValue?: string;
}

export interface CostTransparencySpec {
  scopeLabel: string;
  cadenceLabel: string;
  reliabilityLabel: string;
  included: string;
  excluded: string;
}

export const PREFERENCE_OPTIONS: {
  id: PreferenceFocus;
  label: string;
  shortHint: string;
  icon: string;
}[] = [
  { id: 'lowest-cost', label: 'Lowest cost', shortHint: 'Prioritize savings', icon: 'savings' },
  {
    id: 'shortest-time',
    label: 'Shortest travel time',
    shortHint: 'Fastest routes',
    icon: 'bolt',
  },
  {
    id: 'fewer-transfers',
    label: 'Fewer transfers',
    shortHint: 'Direct & simple',
    icon: 'route',
  },
  {
    id: 'more-comfortable',
    label: 'More comfortable travel',
    shortHint: 'Extra comfort',
    icon: 'airline_seat_recline_extra',
  },
  {
    id: 'family-friendly',
    label: 'Family-friendly options',
    shortHint: 'Safe & spacious',
    icon: 'family_restroom',
  },
];

export function extractMinInr(text?: string): number {
  if (!text) return Number.POSITIVE_INFINITY;
  const normalized = text.replace(/,/g, '');
  const matches = normalized.match(/\d+/g);
  if (!matches || matches.length === 0) return Number.POSITIVE_INFINITY;
  const nums = matches.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0);
  return nums.length > 0 ? Math.min(...nums) : Number.POSITIVE_INFINITY;
}

export function extractHoursDuration(text?: string): number {
  if (!text) return Number.POSITIVE_INFINITY;
  const lower = text.toLowerCase();
  if (lower.includes('varies') || lower.includes('unverified')) return Number.POSITIVE_INFINITY;
  const hrMatch = lower.match(/(\d+(?:\.\d+)?)\s*h/);
  const minMatch = lower.match(/(\d+)\s*m/);
  if (hrMatch) {
    return Number(hrMatch[1]) + (minMatch ? Number(minMatch[1]) / 60 : 0);
  }
  const dayMatch = lower.match(/(\d+)\s*day/);
  if (dayMatch) return Number(dayMatch[1]) * 24;
  const numMatch = lower.match(/(\d+(?:\.\d+)?)/);
  if (numMatch && lower.includes('hour')) return Number(numMatch[1]);
  if (numMatch && lower.includes('min')) return Number(numMatch[1]) / 60;
  return Number.POSITIVE_INFINITY;
}

export function formatReliabilityLabel(verificationStatus?: string): string {
  const raw = (verificationStatus ?? '').trim().toLowerCase();
  if (!raw) return 'Estimated (AI estimate)';
  if (raw.includes('live') && !raw.includes('unconfirmed')) return 'Verified live';
  if (raw.includes('unavailable')) return 'Unavailable';
  if (raw.includes('unverified')) return 'Estimated · Unverified live';
  return 'Estimated (AI estimate)';
}

export function buildCostTransparency(
  kind: 'transport' | 'stay' | 'food' | 'attraction' | 'budget',
  options: {
    travelers?: number;
    days?: number;
    verificationStatus?: string;
    extraExcluded?: string;
  } = {}
): CostTransparencySpec {
  const travelers = options.travelers ?? 2;
  const reliabilityLabel = formatReliabilityLabel(options.verificationStatus);

  if (kind === 'transport') {
    return {
      scopeLabel: travelers > 1 ? `Total for ${travelers} travellers` : 'Per person',
      cadenceLabel: 'Intercity journey',
      reliabilityLabel,
      included: 'Base transit fare / fuel estimate',
      excluded: options.extraExcluded || 'Last-mile station cabs, baggage & meals',
    };
  }
  if (kind === 'stay') {
    return {
      scopeLabel: 'Per room / unit',
      cadenceLabel: 'Per night',
      reliabilityLabel,
      included: 'Standard room tariff estimate',
      excluded: options.extraExcluded || 'GST/local taxes, extra beds & paid meals',
    };
  }
  if (kind === 'food') {
    return {
      scopeLabel: 'Per person',
      cadenceLabel: 'Per meal / order',
      reliabilityLabel,
      included: 'Main dish or meal portion',
      excluded: options.extraExcluded || 'Beverages, desserts & service charges',
    };
  }
  if (kind === 'attraction') {
    return {
      scopeLabel: 'Per person',
      cadenceLabel: 'Per entry',
      reliabilityLabel,
      included: 'Standard visitor entry ticket',
      excluded: options.extraExcluded || 'Local guide, camera pass & internal rides',
    };
  }
  return {
    scopeLabel: travelers > 1 ? `Total for ${travelers} travellers` : 'Per person total',
    cadenceLabel: `${options.days ?? 1} ${options.days === 1 ? 'day' : 'days'}`,
    reliabilityLabel,
    included: 'Transit, stay, meals, entry passes & 10–15% buffer',
    excluded: options.extraExcluded || 'Personal shopping & emergency changes',
  };
}

/* ---------------- TRANSPORTATION COMPARISON & RECOMMENDATIONS ---------------- */
export function buildEffectiveComparisonRows(
  data: TransportAgentData | null
): TransportComparisonRow[] {
  if (!data) return [];
  if (data.comparison?.rows && data.comparison.rows.length > 0) {
    return data.comparison.rows;
  }
  return (data.intercity ?? []).map((item) => {
    const modeLower = item.mode.toLowerCase();
    const isDirectish = modeLower.includes('flight') || modeLower.includes('train');
    return {
      mode: item.mode,
      estimatedTotalCostInr: item.estimatedFareRangeInr,
      duration: item.duration,
      transfers: isDirectish ? '0–1 transfer (varies)' : '1+ transfer or direct highway',
      convenience: modeLower.includes('flight')
        ? 'High speed, airport check-in'
        : modeLower.includes('road')
        ? 'Door-to-door flexible stops'
        : 'Moderate',
      informationReliability: formatReliabilityLabel(item.verificationStatus),
      notes: item.tips,
    };
  });
}

export function getTransportRecommendations(
  data: TransportAgentData | null,
  preferences: PreferenceFocus[]
): {
  cards: SmartRecommendationCard[];
  insufficientWarning: string | null;
} {
  const rows = buildEffectiveComparisonRows(data);
  if (rows.length < 2) {
    return {
      cards: [],
      insufficientWarning:
        'Fewer than two comparable transport modes are available right now, so TripSim avoids declaring an overall winner.',
    };
  }

  const withScores = rows.map((row) => {
    const cost = extractMinInr(row.estimatedTotalCostInr);
    const hrs = extractHoursDuration(row.duration);
    const text = `${row.mode} ${row.transfers} ${row.convenience} ${row.notes}`.toLowerCase();
    const unavailable =
      text.includes('unavailable') || text.includes('no direct') || !Number.isFinite(cost);
    const lowTransfer =
      text.includes('0 ') || text.includes('non-stop') || text.includes('direct') ? 1 : 0;
    const comfortBonus =
      text.includes('flight') || text.includes('private') || text.includes('2ac') || text.includes('suv')
        ? 1
        : 0;
    const familyBonus =
      text.includes('train') || text.includes('flight') || text.includes('cab') || text.includes('suv')
        ? 1
        : 0;
    return { row, cost, hrs, unavailable, lowTransfer, comfortBonus, familyBonus };
  });

  const valid = withScores.filter((item) => !item.unavailable);
  if (valid.length === 0) {
    return {
      cards: [],
      insufficientWarning:
        'Transport cost estimates could not be verified reliably across modes. Compare individual tabs below.',
    };
  }

  const cheapest = [...valid].sort((a, b) => a.cost - b.cost)[0];
  const validBySpeed = [...valid].filter((x) => Number.isFinite(x.hrs)).sort((a, b) => a.hrs - b.hrs);
  const fastest = validBySpeed[0] ?? valid[0];

  // Score Best Overall Value dynamically based on active user preferences
  const scoredValue = [...valid]
    .map((item) => {
      let score = 0;
      const costRank = [...valid].sort((a, b) => a.cost - b.cost).indexOf(item);
      const speedRank = validBySpeed.includes(item) ? validBySpeed.indexOf(item) : 2;

      // Balanced base score
      score += (valid.length - costRank) * 1.5;
      score += (valid.length - speedRank) * 1.5;
      score += item.lowTransfer * 1.5 + item.comfortBonus * 1;

      if (preferences.includes('lowest-cost')) score += (valid.length - costRank) * 3;
      if (preferences.includes('shortest-time')) score += (valid.length - speedRank) * 3;
      if (preferences.includes('fewer-transfers')) score += item.lowTransfer * 3.5;
      if (preferences.includes('more-comfortable')) score += item.comfortBonus * 3.5;
      if (preferences.includes('family-friendly')) score += (item.familyBonus + item.lowTransfer) * 2.5;

      return { item, score };
    })
    .sort((a, b) => b.score - a.score);

  const bestValue = scoredValue[0].item;

  const prefPhrase =
    preferences.length > 0
      ? `Matches your priority (${preferences
          .map((p) => PREFERENCE_OPTIONS.find((o) => o.id === p)?.label)
          .filter(Boolean)
          .join(', ')})`
      : 'Strongest balance between estimated cost, total journey time, and transfer effort';

  return {
    insufficientWarning: null,
    cards: [
      {
        badge: 'Cheapest Option',
        title: cheapest.row.mode,
        highlightValue: cheapest.row.estimatedTotalCostInr,
        reason: `Lowest estimated spend (${cheapest.row.duration}) for budget-conscious travel.`,
        targetActionLabel: `Select ${cheapest.row.mode}`,
        targetValue: cheapest.row.mode,
      },
      {
        badge: 'Fastest Option',
        title: fastest.row.mode,
        highlightValue: fastest.row.duration,
        reason: `Minimizes transit hours (${fastest.row.estimatedTotalCostInr}) so you spend more time exploring.`,
        targetActionLabel: `Select ${fastest.row.mode}`,
        targetValue: fastest.row.mode,
      },
      {
        badge: 'Best Overall Value',
        title: bestValue.row.mode,
        highlightValue: `${bestValue.row.estimatedTotalCostInr} · ${bestValue.row.duration}`,
        reason: `${prefPhrase}.`,
        targetActionLabel: `Select ${bestValue.row.mode}`,
        targetValue: bestValue.row.mode,
      },
    ],
  };
}

/* ---------------- ACCOMMODATION RECOMMENDATIONS & SORTING ---------------- */
export function getStayRecommendations(
  data: StayAgentData | null,
  preferences: PreferenceFocus[]
): SmartRecommendationCard[] {
  if (!data) return [];
  const all: Array<{ opt: StayOption; tier: string; speedScore: number }> = [
    ...(data.budget ?? []).map((opt) => ({ opt, tier: 'Budget', speedScore: 1 })),
    ...(data.midRange ?? []).map((opt) => ({ opt, tier: 'Mid-range', speedScore: 3 })),
    ...(data.luxury ?? []).map((opt) => ({ opt, tier: 'Premium', speedScore: 2 })),
    ...(data.hostels ?? []).map((opt) => ({ opt, tier: 'Hostel', speedScore: 2 })),
    ...(data.homestays ?? []).map((opt) => ({ opt, tier: 'Homestay', speedScore: 2 })),
  ];
  if (all.length === 0) return [];

  const withPrice = all.map((entry) => {
    const minPrice = extractMinInr(entry.opt.estimatedPricePerNightInr);
    const text = `${entry.opt.area} ${entry.opt.distanceFromAttractions ?? ''} ${entry.opt.safetyAndSuitability ?? ''} ${entry.opt.pros.join(' ')}`.toLowerCase();
    const centralScore =
      text.includes('central') ||
      text.includes('walk') ||
      text.includes('mall') ||
      text.includes('boulevard') ||
      text.includes('main') ||
      text.includes('0.') ||
      text.includes('1 km')
        ? 3
        : 1;
    const familyScore =
      text.includes('family') ||
      text.includes('safe') ||
      text.includes('quiet') ||
      entry.tier === 'Mid-range' ||
      entry.tier === 'Homestay'
        ? 2
        : 0;
    const comfortScore =
      entry.tier === 'Premium' ? 4 : entry.tier === 'Mid-range' ? 3 : entry.tier === 'Homestay' ? 2 : 1;

    return { ...entry, minPrice, centralScore, familyScore, comfortScore };
  });

  const cheapest = [...withPrice].sort((a, b) => a.minPrice - b.minPrice)[0];
  const quickestAccess = [...withPrice].sort(
    (a, b) => b.centralScore - a.centralScore || a.minPrice - b.minPrice
  )[0];

  const bestValue = [...withPrice]
    .map((entry) => {
      let score = entry.centralScore * 2 + (entry.tier === 'Mid-range' ? 3 : 1);
      if (preferences.includes('lowest-cost')) {
        score += entry.minPrice < 3000 ? 6 : 0;
      }
      if (preferences.includes('shortest-time') || preferences.includes('fewer-transfers')) {
        score += entry.centralScore * 3;
      }
      if (preferences.includes('more-comfortable')) {
        score += entry.comfortScore * 3;
      }
      if (preferences.includes('family-friendly')) {
        score += entry.familyScore * 4;
      }
      return { entry, score };
    })
    .sort((a, b) => b.score - a.score)[0].entry;

  return [
    {
      badge: 'Cheapest Option',
      title: cheapest.opt.name,
      highlightValue: `${cheapest.opt.estimatedPricePerNightInr}`,
      reason: `Lowest estimated nightly rate in ${cheapest.opt.area} (${cheapest.tier}).`,
      targetActionLabel: 'Select Stay',
      targetValue: cheapest.opt.name,
    },
    {
      badge: 'Fastest Sightseeing Access',
      title: quickestAccess.opt.name,
      highlightValue: `${quickestAccess.opt.area}`,
      reason:
        quickestAccess.opt.distanceFromAttractions ||
        `Central location reduces daily cab and auto transfer time.`,
      targetActionLabel: 'Select Stay',
      targetValue: quickestAccess.opt.name,
    },
    {
      badge: 'Best Overall Value',
      title: bestValue.opt.name,
      highlightValue: `${bestValue.opt.estimatedPricePerNightInr}`,
      reason:
        preferences.length > 0
          ? `Best fit for your selected preferences (${bestValue.tier} in ${bestValue.opt.area}).`
          : `Strong balance of nightly tariff, central proximity, and comfort (${bestValue.tier}).`,
      targetActionLabel: 'Select Stay',
      targetValue: bestValue.opt.name,
    },
  ];
}

export function sortStayByPreferences(
  items: StayOption[],
  preferences: PreferenceFocus[]
): StayOption[] {
  if (preferences.length === 0) return items;
  return [...items].sort((a, b) => {
    let scoreA = 0;
    let scoreB = 0;
    const textA = `${a.area} ${a.distanceFromAttractions ?? ''} ${a.safetyAndSuitability ?? ''} ${a.pros.join(' ')}`.toLowerCase();
    const textB = `${b.area} ${b.distanceFromAttractions ?? ''} ${b.safetyAndSuitability ?? ''} ${b.pros.join(' ')}`.toLowerCase();

    if (preferences.includes('lowest-cost')) {
      scoreA += extractMinInr(a.estimatedPricePerNightInr) <= extractMinInr(b.estimatedPricePerNightInr) ? 3 : 0;
      scoreB += extractMinInr(b.estimatedPricePerNightInr) < extractMinInr(a.estimatedPricePerNightInr) ? 3 : 0;
    }
    if (preferences.includes('family-friendly')) {
      if (textA.includes('family') || textA.includes('quiet') || textA.includes('safe')) scoreA += 3;
      if (textB.includes('family') || textB.includes('quiet') || textB.includes('safe')) scoreB += 3;
    }
    if (preferences.includes('shortest-time') || preferences.includes('fewer-transfers')) {
      if (textA.includes('walk') || textA.includes('central') || textA.includes('main')) scoreA += 2;
      if (textB.includes('walk') || textB.includes('central') || textB.includes('main')) scoreB += 2;
    }
    if (preferences.includes('more-comfortable')) {
      if (textA.includes('spa') || textA.includes('heated') || textA.includes('suite') || textA.includes('view')) scoreA += 2;
      if (textB.includes('spa') || textB.includes('heated') || textB.includes('suite') || textB.includes('view')) scoreB += 2;
    }
    return scoreB - scoreA;
  });
}

/* ---------------- FOOD RECOMMENDATIONS ---------------- */
export function getFoodRecommendations(
  data: FoodAgentData | null,
  preferences: PreferenceFocus[]
): SmartRecommendationCard[] {
  if (!data) return [];
  const allSpots: Array<{ item: RestaurantItem; group: string }> = [
    ...(data.restaurants ?? []).map((item) => ({ item, group: 'Budget / Regional' })),
    ...(data.streetFood ?? []).map((item) => ({ item, group: 'Street Food' })),
    ...(data.cafes ?? []).map((item) => ({ item, group: 'Cafe' })),
    ...(data.familyFriendly ?? []).map((item) => ({ item, group: 'Family Dining' })),
    ...(data.vegetarianOptions ?? []).map((item) => ({ item, group: 'Vegetarian' })),
  ];
  if (allSpots.length === 0) return [];

  const cheapest = [...allSpots].sort(
    (a, b) =>
      extractMinInr(a.item.estimatedPricePerPersonInr) -
      extractMinInr(b.item.estimatedPricePerPersonInr)
  )[0];

  const fastest =
    allSpots.find((s) => s.group === 'Street Food' || s.group === 'Cafe') ??
    allSpots[Math.min(1, allSpots.length - 1)];

  const bestOverall =
    (preferences.includes('family-friendly') && data.familyFriendly?.[0]
      ? { item: data.familyFriendly[0], group: 'Family Dining' }
      : preferences.includes('lowest-cost')
      ? cheapest
      : allSpots[0]) ?? cheapest;

  return [
    {
      badge: 'Cheapest Option',
      title: cheapest.item.name,
      highlightValue: cheapest.item.estimatedPricePerPersonInr,
      reason: `Most affordable estimated per-person meal (${cheapest.group} in ${cheapest.item.area}).`,
    },
    {
      badge: 'Fastest Meal Stop',
      title: fastest.item.name,
      highlightValue: `${fastest.item.area}`,
      reason: `Ideal for a quick break (${fastest.item.whatToOrder}) between sightseeing stops.`,
    },
    {
      badge: 'Best Overall Value',
      title: bestOverall.item.name,
      highlightValue: bestOverall.item.estimatedPricePerPersonInr,
      reason: preferences.includes('family-friendly')
        ? `Matches your family-friendly preference with comfortable seating in ${bestOverall.item.area}.`
        : `Signature ${bestOverall.item.whatToOrder} offering strong local flavor and fair value.`,
    },
  ];
}

/* ---------------- ATTRACTIONS RECOMMENDATIONS ---------------- */
export function getPlacesRecommendations(
  data: PlacesAgentData | null,
  preferences: PreferenceFocus[]
): SmartRecommendationCard[] {
  if (!data) return [];
  const all: PlaceItem[] = [...(data.majorAttractions ?? []), ...(data.hiddenGems ?? [])];
  if (all.length === 0) return [];

  const freeOrCheapest = [...all].sort((a, b) => {
    const aFree = a.entryFeeInr.toLowerCase().includes('free') ? 0 : extractMinInr(a.entryFeeInr);
    const bFree = b.entryFeeInr.toLowerCase().includes('free') ? 0 : extractMinInr(b.entryFeeInr);
    return aFree - bFree;
  })[0];

  const quickest = [...all].sort(
    (a, b) => extractHoursDuration(a.timeNeeded) - extractHoursDuration(b.timeNeeded)
  )[0];

  const bestOverall =
    all.find((p) => {
      if (preferences.includes('family-friendly')) {
        return p.categoryTags?.includes('Family-friendly') || p.description.toLowerCase().includes('garden');
      }
      if (preferences.includes('lowest-cost')) {
        return p.entryFeeInr.toLowerCase().includes('free');
      }
      return false;
    }) ?? data.majorAttractions?.[0] ?? all[0];

  return [
    {
      badge: 'Cheapest Option',
      title: freeOrCheapest.name,
      highlightValue: freeOrCheapest.entryFeeInr,
      reason: `Lowest entry cost while delivering a memorable destination highlight.`,
    },
    {
      badge: 'Fastest Visit',
      title: quickest.name,
      highlightValue: quickest.timeNeeded,
      reason: `Easy to fit into a tight half-day window (${quickest.bestTimeToVisit}).`,
    },
    {
      badge: 'Best Overall Value',
      title: bestOverall.name,
      highlightValue: `${bestOverall.entryFeeInr} · ${bestOverall.timeNeeded}`,
      reason: `Top-priority highlight matched to your trip schedule (${bestOverall.bestTimeToVisit}).`,
    },
  ];
}

/* ---------------- BUDGET RECOMMENDATIONS ---------------- */
export function getBudgetRecommendations(
  data: BudgetAgentData | null,
  preferences: PreferenceFocus[],
  trip: TripPlan
): SmartRecommendationCard[] {
  if (!data || data.tiers.length === 0) return [];
  const sortedByPrice = [...data.tiers].sort(
    (a, b) => (a.estimatedMidpointInr || 0) - (b.estimatedMidpointInr || 0)
  );
  const lowest = sortedByPrice[0];
  const comfort =
    data.tiers.find((t) => t.tierName === 'Comfortable') ??
    sortedByPrice[Math.min(1, sortedByPrice.length - 1)];
  const premium = data.tiers[data.tiers.length - 1];

  const preferredTier = preferences.includes('lowest-cost')
    ? lowest
    : preferences.includes('more-comfortable')
    ? premium
    : data.tiers.find((t) => t.tierName === data.recommendedTier) ?? comfort;

  return [
    {
      badge: 'Cheapest Option',
      title: `${lowest.tierName} Plan`,
      highlightValue: lowest.estimatedTotalRangeInr,
      reason: `Keeps total trip cost around ${lowest.perTravelerRangeInr} using economical transit and stays.`,
    },
    {
      badge: 'Fastest & Smoothest Pacing',
      title: `${premium.tierName} Plan`,
      highlightValue: premium.estimatedTotalRangeInr,
      reason: `Prioritizes direct flights, private cabs, and central stays to minimize transit delays.`,
    },
    {
      badge: 'Best Overall Value',
      title: `${preferredTier.tierName} Plan`,
      highlightValue: preferredTier.estimatedTotalRangeInr,
      reason:
        preferences.length > 0
          ? `Tailored to your active preferences for ${trip.travelers} ${trip.travelers === 1 ? 'traveller' : 'travellers'}.`
          : `Balances comfort, central location, and a 10–15% safety buffer (${preferredTier.dailyAverageRangeInr}).`,
    },
  ];
}
