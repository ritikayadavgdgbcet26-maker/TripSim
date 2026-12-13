import { extractApiErrorMessage } from './apiConfig';
import { getTripStorageKey } from './tripIntelligence';
import type {
  BookingItemStatus,
  BookingReadinessResult,
  CrowdInsightsResult,
  HotelIntelligenceResult,
  ScheduleOptimiserResult,
  SmartSavingsResult,
  TripPlan,
} from '../types/trip';

async function postTravelIntel<T>(
  endpoint: string,
  body: Record<string, unknown>,
  label: string
): Promise<T> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 35000);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      credentials: 'same-origin',
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const rawText = await res.text();
    const trimmed = rawText.trim();

    if (!trimmed) {
      throw new Error(`${label} returned an empty response (HTTP ${res.status}).`);
    }
    if (trimmed.startsWith('<') || trimmed.toLowerCase().startsWith('<!doctype')) {
      throw new Error(
        `${label} returned HTML instead of JSON. Please verify the TripSim server is running.`
      );
    }

    let parsed: { data?: T; error?: unknown };
    try {
      parsed = JSON.parse(trimmed) as { data?: T; error?: unknown };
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

export async function fetchScheduleOptimiser(
  trip: TripPlan,
  useAi = false
): Promise<ScheduleOptimiserResult> {
  const places = [
    ...(trip.simulationData.places?.majorAttractions ?? []),
    ...(trip.simulationData.places?.hiddenGems ?? []),
  ];
  const days = trip.simulationData.itinerary?.days ?? [];

  const data = await postTravelIntel<ScheduleOptimiserResult>(
    '/api/intel/schedule-optimise',
    {
      destination: trip.destination,
      days,
      places,
      useAi,
    },
    'Schedule Optimiser'
  );

  if (!Array.isArray(data.originalDays) || !Array.isArray(data.optimisedDays)) {
    throw new Error('Schedule Optimiser returned incomplete day data.');
  }
  return data;
}

export async function fetchHotelIntelligence(
  trip: TripPlan
): Promise<HotelIntelligenceResult> {
  const stay = trip.simulationData.stay;
  const stays = [
    ...(stay?.budget ?? []).map((s) => ({ ...s, category: 'Budget' as const })),
    ...(stay?.midRange ?? []).map((s) => ({ ...s, category: 'Mid-range' as const })),
    ...(stay?.luxury ?? []).map((s) => ({ ...s, category: 'Premium' as const })),
    ...(stay?.homestays ?? []).map((s) => ({ ...s, category: 'Homestay' as const })),
    ...(stay?.hostels ?? []).map((s) => ({ ...s, category: 'Hostel' as const })),
  ];

  const attractions = (trip.simulationData.places?.majorAttractions ?? [])
    .slice(0, 4)
    .map((p) => p.name);

  const data = await postTravelIntel<HotelIntelligenceResult>(
    '/api/intel/hotel-intelligence',
    {
      destination: trip.destination,
      stays,
      attractions,
      nearestAirportHint: trip.simulationData.transport?.flight?.nearestAirports,
    },
    'Hotel Location Intelligence'
  );

  if (!Array.isArray(data.properties)) {
    throw new Error('Hotel Location Intelligence returned an invalid property list.');
  }
  return data;
}

export async function fetchCrowdInsights(
  trip: TripPlan,
  useAi = false
): Promise<CrowdInsightsResult> {
  const places = trip.simulationData.places?.majorAttractions ?? [];
  const hiddenGems = trip.simulationData.places?.hiddenGems ?? [];

  const data = await postTravelIntel<CrowdInsightsResult>(
    '/api/intel/crowd-insights',
    {
      destination: trip.destination,
      month: trip.month,
      startDate: trip.startDate,
      places,
      hiddenGems,
      useAi,
    },
    'Crowd Intelligence'
  );

  if (!Array.isArray(data.items) || data.liveCrowdFeedConnected !== false) {
    throw new Error('Crowd Intelligence returned an invalid response structure.');
  }
  return data;
}

export async function fetchSmartSavings(
  trip: TripPlan,
  selectedTransportMode: string | null,
  selectedStayName: string | null,
  useAi = false
): Promise<SmartSavingsResult> {
  const data = await postTravelIntel<SmartSavingsResult>(
    '/api/intel/smart-savings',
    {
      destination: trip.destination,
      days: trip.days,
      travelers: trip.travelers,
      budgetTier: trip.budgetTier,
      diet: trip.diet,
      travelerType: trip.travelerType,
      totalBudgetInr: trip.totalBudgetInr,
      estimatedTotalInr: trip.estimatedTotalInr,
      transportOptions: trip.simulationData.transport?.intercity ?? [],
      selectedTransportMode,
      stayData: trip.simulationData.stay ?? null,
      selectedStayName,
      foodData: trip.simulationData.food ?? null,
      useAi,
    },
    'Smart Savings'
  );

  if (!Array.isArray(data.opportunities)) {
    throw new Error('Smart Savings returned invalid savings opportunities.');
  }
  return data;
}

export async function fetchBookingReadiness(
  trip: TripPlan,
  selectedTransportMode: string | null,
  selectedStayName: string | null
): Promise<BookingReadinessResult> {
  const transportModes = (trip.simulationData.transport?.intercity ?? []).map((t) => t.mode);
  const stayExampleName =
    trip.simulationData.stay?.midRange?.[0]?.name ||
    trip.simulationData.stay?.budget?.[0]?.name ||
    trip.simulationData.stay?.luxury?.[0]?.name;
  const places = [
    ...(trip.simulationData.places?.majorAttractions ?? []),
    ...(trip.simulationData.places?.hiddenGems ?? []),
  ];

  const data = await postTravelIntel<BookingReadinessResult>(
    '/api/intel/booking-readiness',
    {
      origin: trip.origin,
      destination: trip.destination,
      days: trip.days,
      travelers: trip.travelers,
      budgetTier: trip.budgetTier,
      selectedTransportMode,
      selectedStayName,
      transportModes,
      stayExampleName,
      places,
    },
    'Booking Readiness'
  );

  if (!Array.isArray(data.items)) {
    throw new Error('Booking Readiness returned invalid checklist data.');
  }
  return data;
}

export function loadBookingStatuses(trip: TripPlan): Record<string, BookingItemStatus> {
  try {
    const raw = window.localStorage.getItem(`tripsim:bookings:${getTripStorageKey(trip)}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, BookingItemStatus>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveBookingStatuses(
  trip: TripPlan,
  statuses: Record<string, BookingItemStatus>
): void {
  try {
    window.localStorage.setItem(
      `tripsim:bookings:${getTripStorageKey(trip)}`,
      JSON.stringify(statuses)
    );
  } catch {
    // Ignore storage quota errors
  }
}

export type ScheduleDecisionStatus = 'pending' | 'accepted' | 'rejected';

export function loadScheduleDecision(trip: TripPlan): ScheduleDecisionStatus {
  try {
    const raw = window.localStorage.getItem(`tripsim:schedule-decision:${getTripStorageKey(trip)}`);
    if (raw === 'accepted' || raw === 'rejected') return raw;
    return 'pending';
  } catch {
    return 'pending';
  }
}

export function saveScheduleDecision(trip: TripPlan, status: ScheduleDecisionStatus): void {
  try {
    window.localStorage.setItem(`tripsim:schedule-decision:${getTripStorageKey(trip)}`, status);
  } catch {
    // Ignore storage quota errors
  }
}
