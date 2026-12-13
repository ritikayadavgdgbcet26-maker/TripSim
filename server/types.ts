export type BudgetTier = 'Budget' | 'Mid-range' | 'Luxury';
export type DietPreference = 'Veg' | 'Non-veg';
export type TravelerGroupType = 'Solo' | 'Couple' | 'Family' | 'Group';

export type AgentDomainId =
  | 'coordinator'
  | 'transport'
  | 'stay'
  | 'food'
  | 'places'
  | 'itinerary'
  | 'budget';

export type TransportSubAgentId = 'bus' | 'train' | 'flight' | 'road' | 'local' | 'compare';

export interface SimulateRequestBody {
  origin: string;
  destination: string;
  month: string;
  days: number;
  travelers: number;
  budgetTier: BudgetTier;
  diet: DietPreference;
  interests: string[];
  startDate?: string;
  endDate?: string;
  travelerType?: TravelerGroupType;
  totalBudgetInr?: number;
}

export const SHARED_TRUST_RULES = [
  'STRICT RELIABILITY & PRICING RULES (NON-NEGOTIABLE):',
  '1. Always express every cost in Indian Rupees (INR / ₹) as realistic RANGES labeled "(estimated)" (e.g., "₹4,500 – ₹7,200 (estimated)").',
  '2. Distinguish clearly between: (a) Verified live information (only if actually retrieved from a live feed — we have NO live booking/schedule/weather API connected here, so NEVER claim "Verified live"), (b) Reliable reference not confirmed live ("Reliable reference — unconfirmed live"), (c) AI-generated estimate ("AI Estimate"), and (d) Unavailable ("Unavailable / Unverified").',
  '3. NEVER invent live transport schedules, train/flight numbers, hotel room availability, star ratings/review counts, ticket availability, opening-hour guarantees, or booking URLs.',
  '4. Whenever an exact operator name, property name, restaurant name, opening hour, or entry fee is uncertain, explicitly write "unverified" (e.g., "Boutique Stay in Old Town (unverified)").',
  '5. Always set sourceName to an honest attribution (e.g., "AI travel simulation estimate (no live API feed)") and lastChecked to "Not checked live".',
  '6. Return only clean, valid JSON strictly matching the schema.',
].join('\n');

export function deriveTravelerGroupType(travelers: number, requested?: unknown): TravelerGroupType {
  if (
    requested === 'Solo' ||
    requested === 'Couple' ||
    requested === 'Family' ||
    requested === 'Group'
  ) {
    return requested;
  }
  if (travelers === 1) return 'Solo';
  if (travelers === 2) return 'Couple';
  if (travelers <= 5) return 'Family';
  return 'Group';
}

export function sanitizeSimulationRequest(body: Record<string, unknown>): SimulateRequestBody | string {
  const origin = typeof body.origin === 'string' ? body.origin.trim().slice(0, 100) : '';
  const destination =
    typeof body.destination === 'string' ? body.destination.trim().slice(0, 100) : '';
  const month = typeof body.month === 'string' ? body.month.trim().slice(0, 30) : 'May';
  const daysRaw = Number(body.days);
  const travelersRaw = Number(body.travelers);
  const budgetTier = body.budgetTier;
  const diet = body.diet;
  const interestsRaw = Array.isArray(body.interests) ? body.interests : [];
  const startDate =
    typeof body.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.startDate.trim())
      ? body.startDate.trim()
      : undefined;
  const endDate =
    typeof body.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.endDate.trim())
      ? body.endDate.trim()
      : undefined;
  const totalBudgetRaw = Number(body.totalBudgetInr);
  const totalBudgetInr =
    Number.isFinite(totalBudgetRaw) && totalBudgetRaw > 0
      ? Math.min(100000000, Math.round(totalBudgetRaw))
      : undefined;

  if (!origin) return 'Please provide an origin city.';
  if (!destination) return 'Please provide a destination.';
  if (!Number.isInteger(daysRaw) || daysRaw < 1 || daysRaw > 30) {
    return 'Number of days must be between 1 and 30.';
  }
  if (!Number.isInteger(travelersRaw) || travelersRaw < 1 || travelersRaw > 20) {
    return 'Number of travelers must be between 1 and 20.';
  }
  if (budgetTier !== 'Budget' && budgetTier !== 'Mid-range' && budgetTier !== 'Luxury') {
    return 'Invalid budget tier.';
  }
  if (diet !== 'Veg' && diet !== 'Non-veg') {
    return 'Invalid diet preference.';
  }

  const interests = interestsRaw
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim().slice(0, 40))
    .slice(0, 10);

  return {
    origin,
    destination,
    month: month || 'May',
    days: daysRaw,
    travelers: travelersRaw,
    budgetTier,
    diet,
    interests,
    ...(startDate ? { startDate } : {}),
    ...(endDate ? { endDate } : {}),
    travelerType: deriveTravelerGroupType(travelersRaw, body.travelerType),
    ...(totalBudgetInr ? { totalBudgetInr } : {}),
  };
}
