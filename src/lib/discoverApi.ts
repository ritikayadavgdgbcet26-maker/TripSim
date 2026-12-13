import { apiUrl, extractApiErrorMessage } from './apiConfig';
import {
  resolveImageKey,
  type AlternativeDestinationsResult,
  type BudgetTier,
  type DestinationComparisonResult,
  type DestinationDiscoveryResult,
  type DiscoveredDestinationCard,
  type DiscoveryScope,
  type SeasonalTravelResult,
  type TravelPersonalityProfile,
  type TravelPersonalityTrait,
  type TripParams,
  type TripPlan,
} from '../types/trip';

export const TRAVEL_PERSONALITY_OPTIONS: Array<{
  trait: TravelPersonalityTrait;
  icon: string;
}> = [
  { trait: 'Nature and mountains', icon: 'landscape' },
  { trait: 'Beaches', icon: 'beach_access' },
  { trait: 'Adventure', icon: 'hiking' },
  { trait: 'History and heritage', icon: 'account_balance' },
  { trait: 'Culture and spirituality', icon: 'temple_hindu' },
  { trait: 'Shopping and city exploration', icon: 'local_mall' },
  { trait: 'Relaxation', icon: 'spa' },
  { trait: 'Food and local experiences', icon: 'restaurant' },
];

async function postDiscoverApi<T>(
  endpoint: string,
  body: Record<string, unknown>,
  label: string
): Promise<T> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 55000);

  try {
    const res = await fetch(apiUrl(endpoint), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      credentials: 'same-origin',
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const text = (await res.text()).trim();
    if (!text) {
      throw new Error(`${label} returned an empty response (HTTP ${res.status}).`);
    }
    if (text.startsWith('<') || text.toLowerCase().startsWith('<!doctype')) {
      throw new Error(`${label} returned HTML instead of JSON. Verify the backend server is running.`);
    }

    let parsed: { data?: T; error?: unknown };
    try {
      parsed = JSON.parse(text) as { data?: T; error?: unknown };
    } catch {
      throw new Error(`${label} returned invalid JSON (HTTP ${res.status}).`);
    }

    if (!res.ok || !parsed.data || typeof parsed.data !== 'object') {
      throw new Error(
        extractApiErrorMessage(parsed.error, `${label} failed (HTTP ${res.status}).`)
      );
    }

    return parsed.data;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(`${label} request timed out. Please retry.`);
    }
    throw err instanceof Error ? err : new Error(`${label} failed.`);
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export async function fetchTravelPersonality(params: {
  selectedTraits: TravelPersonalityTrait[];
  searchQuery?: string;
  days: number;
  travelers: number;
  scope: DiscoveryScope;
  forceRefresh?: boolean;
}): Promise<TravelPersonalityProfile> {
  const data = await postDiscoverApi<TravelPersonalityProfile>(
    '/api/discover/personality',
    params,
    'Travel Personality Agent'
  );
  if (!data.personaTitle || !data.profileSummary) {
    throw new Error('Travel Personality Agent returned an incomplete profile.');
  }
  return data;
}

export async function fetchDestinationRecommendations(params: {
  origin: string;
  budgetInr: number;
  days: number;
  month: string;
  travelers: number;
  scope: DiscoveryScope;
  selectedTraits: TravelPersonalityTrait[];
  searchQuery?: string;
  rankingPriorities?: string[];
  useReferenceCatalog?: boolean;
  forceRefresh?: boolean;
}): Promise<DestinationDiscoveryResult> {
  const data = await postDiscoverApi<DestinationDiscoveryResult>(
    '/api/discover/recommendations',
    params,
    'Destination Discovery Agent'
  );
  if (!Array.isArray(data.destinations)) {
    throw new Error('Destination Discovery Agent returned an invalid destination list.');
  }
  return data;
}

export async function fetchAlternativeDestinations(params: {
  destination: string;
  origin: string;
  budgetInr: number;
  days: number;
  month: string;
  travelers: number;
  scope: DiscoveryScope;
  forceRefresh?: boolean;
}): Promise<AlternativeDestinationsResult> {
  const data = await postDiscoverApi<AlternativeDestinationsResult>(
    '/api/discover/alternatives',
    params,
    'Alternative Destination Agent'
  );
  if (!Array.isArray(data.alternatives)) {
    throw new Error('Alternative Destination Agent returned invalid alternatives.');
  }
  return data;
}

export async function fetchDestinationComparison(params: {
  destinations: string[];
  origin: string;
  days: number;
  month: string;
  travelers: number;
  budgetInr: number;
  forceRefresh?: boolean;
}): Promise<DestinationComparisonResult> {
  const data = await postDiscoverApi<DestinationComparisonResult>(
    '/api/discover/compare',
    params,
    'Destination Comparison Agent'
  );
  if (!Array.isArray(data.entries)) {
    throw new Error('Destination Comparison Agent returned invalid comparison data.');
  }
  return data;
}

export async function fetchSeasonalTravel(params: {
  destination: string;
  month: string;
  origin?: string;
  forceRefresh?: boolean;
}): Promise<SeasonalTravelResult> {
  const data = await postDiscoverApi<SeasonalTravelResult>(
    '/api/discover/seasonal',
    params,
    'Seasonal Travel Agent'
  );
  if (!data.historicalWeatherSummary) {
    throw new Error('Seasonal Travel Agent returned incomplete seasonal data.');
  }
  return data;
}

export function buildTripPlanFromDiscoveredDestination(
  card: DiscoveredDestinationCard,
  context: {
    origin: string;
    days: number;
    month: string;
    travelers: number;
    budgetInr: number;
    selectedTraits: TravelPersonalityTrait[];
  }
): TripPlan {
  const perPersonBudget = Math.round(context.budgetInr / Math.max(1, context.travelers));
  const budgetTier: BudgetTier =
    perPersonBudget < 16000 ? 'Budget' : perPersonBudget > 52000 ? 'Luxury' : 'Mid-range';

  const mappedInterests = (card.matchedThemes?.length
    ? card.matchedThemes
    : context.selectedTraits
  ).slice(0, 5);

  return {
    title: `${context.origin} → ${card.name}`,
    origin: context.origin,
    destination: card.name,
    month: context.month,
    days: context.days,
    travelers: context.travelers,
    travelerType:
      context.travelers === 1 ? 'Solo' : context.travelers === 2 ? 'Couple' : context.travelers <= 5 ? 'Family' : 'Group',
    budgetTier,
    totalBudgetInr: context.budgetInr,
    diet: 'Veg',
    interests: mappedInterests.length > 0 ? mappedInterests : ['Nature', 'Food'],
    estimatedTotalInr: card.estimatedBudgetMidpointInr || context.budgetInr,
    estimatedTotalLabel: card.estimatedBudgetRangeInr,
    summaryText: card.shortDescription,
    imageKey: card.imageKey || resolveImageKey(card.name, mappedInterests.join(' ')),
    isCurated: false,
    simulationData: {
      transport: null,
      stay: null,
      food: null,
      places:
        card.highlights.length > 0
          ? {
              majorAttractions: card.highlights.map((h) => ({
                name: h,
                entryFeeInr: 'Unverified — run full simulation for pricing',
                bestTimeToVisit: card.bestTravelMonths,
                timeNeeded: '2–3 hours (estimated)',
                description: `Discovered highlight in ${card.name}.`,
              })),
              hiddenGems: [],
            }
          : null,
      itinerary: null,
      budget: null,
    },
  };
}

export function buildTripParamsFromDiscoveredDestination(
  card: DiscoveredDestinationCard,
  context: {
    origin: string;
    days: number;
    month: string;
    travelers: number;
    budgetInr: number;
    selectedTraits: TravelPersonalityTrait[];
  }
): TripParams {
  const perPersonBudget = Math.round(context.budgetInr / Math.max(1, context.travelers));
  const budgetTier: BudgetTier =
    perPersonBudget < 16000 ? 'Budget' : perPersonBudget > 52000 ? 'Luxury' : 'Mid-range';

  return {
    origin: context.origin,
    destination: card.name,
    month: context.month,
    days: context.days,
    travelers: context.travelers,
    travelerType:
      context.travelers === 1 ? 'Solo' : context.travelers === 2 ? 'Couple' : context.travelers <= 5 ? 'Family' : 'Group',
    budgetTier,
    totalBudgetInr: context.budgetInr,
    diet: 'Veg',
    interests: (card.matchedThemes.length > 0 ? card.matchedThemes : context.selectedTraits).slice(0, 5),
  };
}
