import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { CURATED_SAVED_TRIPS } from '../data/presets';
import { clampString, type TripPlan, type TripSimulationData } from '../types/trip';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  createdAtMs: number;
}

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    !supabaseUrl.includes('YOUR_SUPABASE') &&
    !supabaseAnonKey.includes('YOUR_SUPABASE')
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    })
  : null;

const SESSION_TOKEN_STORAGE_KEY = 'tripsim_supabase_session_token';
const authListeners = new Set<(user: AuthUser | null) => void>();

function readStoredToken(): string | null {
  try {
    const val = window.localStorage.getItem(SESSION_TOKEN_STORAGE_KEY)?.trim();
    return val || null;
  } catch {
    return null;
  }
}

function writeStoredToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted browsing modes
  }
}

function notifyAuthListeners(user: AuthUser | null): void {
  for (const listener of authListeners) {
    listener(user);
  }
}

function cleanUsernameInput(username: string): string {
  const normalized = username.trim().toLowerCase().replace(/\s+/g, '');
  if (!normalized) {
    throw new Error('Please enter a username.');
  }
  if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(normalized)) {
    throw new Error(
      'Username must be 3–32 characters (letters, numbers, ".", "_", or "-") and start with a letter or number.'
    );
  }
  return normalized;
}

function parseRpcUser(raw: unknown): AuthUser | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || typeof obj.username !== 'string') return null;
  return {
    id: obj.id,
    username: obj.username,
    displayName:
      typeof obj.displayName === 'string' && obj.displayName.trim()
        ? obj.displayName.trim()
        : obj.username,
    email: null,
    createdAtMs: typeof obj.createdAtMs === 'number' ? obj.createdAtMs : Date.now(),
  };
}

function formatSupabaseRpcError(
  error: { code?: string; message?: string; details?: string } | null,
  fallback = 'Supabase request failed.'
): Error {
  if (!error) return new Error(fallback);
  const raw = (error.message || '').trim();
  const lower = raw.toLowerCase();

  if (
    error.code === 'PGRST202' ||
    error.code === '42883' ||
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    lower.includes('could not find the function') ||
    lower.includes('does not exist')
  ) {
    return new Error(
      'Supabase database functions are not installed yet. Paste and run the updated SQL script (supabase/schema.sql) in your Supabase Dashboard → SQL Editor.'
    );
  }

  if (raw.startsWith('USERNAME_TAKEN:')) {
    return new Error(raw.replace('USERNAME_TAKEN:', '').trim());
  }
  if (raw.startsWith('INVALID_CREDENTIALS:')) {
    return new Error(raw.replace('INVALID_CREDENTIALS:', '').trim());
  }
  if (raw.startsWith('INVALID_USERNAME:')) {
    return new Error(raw.replace('INVALID_USERNAME:', '').trim());
  }
  if (raw.startsWith('WEAK_PASSWORD:')) {
    return new Error(raw.replace('WEAK_PASSWORD:', '').trim());
  }
  if (raw.startsWith('UNAUTHORIZED:')) {
    writeStoredToken(null);
    notifyAuthListeners(null);
    return new Error(raw.replace('UNAUTHORIZED:', '').trim());
  }

  return new Error(raw || fallback);
}

export function subscribeToAuthChanges(callback: (user: AuthUser | null) => void): () => void {
  authListeners.add(callback);

  if (!supabase) {
    callback(null);
    return () => {
      authListeners.delete(callback);
    };
  }

  let active = true;
  const token = readStoredToken();
  if (!token) {
    callback(null);
  } else {
    void supabase
      .rpc('tripsim_me', { p_token: token })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          callback(null);
          return;
        }
        const restored = parseRpcUser(data);
        if (!restored) {
          writeStoredToken(null);
        }
        callback(restored);
      });
  }

  return () => {
    active = false;
    authListeners.delete(callback);
  };
}

export async function registerWithUsernamePassword(
  username: string,
  password: string,
  displayName?: string
): Promise<AuthUser> {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in environment variables / Settings > Secrets.'
    );
  }
  if (!password || password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  const cleanUsername = cleanUsernameInput(username);
  const finalDisplayName = displayName?.trim() || cleanUsername;

  const { data, error } = await supabase.rpc('tripsim_register', {
    p_username: cleanUsername,
    p_password: password,
    p_display_name: finalDisplayName,
  });

  if (error) {
    throw formatSupabaseRpcError(error, 'Could not create account.');
  }

  const payload = (data ?? {}) as { user?: unknown; sessionToken?: unknown };
  const user = parseRpcUser(payload.user);
  const sessionToken =
    typeof payload.sessionToken === 'string' && payload.sessionToken ? payload.sessionToken : null;

  if (!user || !sessionToken) {
    throw new Error('Could not create user session in Supabase. Please try again.');
  }

  writeStoredToken(sessionToken);
  notifyAuthListeners(user);
  return user;
}

export async function loginWithUsernamePassword(
  username: string,
  password: string
): Promise<AuthUser> {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in environment variables / Settings > Secrets.'
    );
  }
  if (!password) {
    throw new Error('Please enter your password.');
  }

  const cleanUsername = cleanUsernameInput(username);
  const { data, error } = await supabase.rpc('tripsim_login', {
    p_username: cleanUsername,
    p_password: password,
  });

  if (error) {
    throw formatSupabaseRpcError(error, 'Sign in failed.');
  }

  const payload = (data ?? {}) as { user?: unknown; sessionToken?: unknown };
  const user = parseRpcUser(payload.user);
  const sessionToken =
    typeof payload.sessionToken === 'string' && payload.sessionToken ? payload.sessionToken : null;

  if (!user || !sessionToken) {
    throw new Error('Incorrect username or password.');
  }

  writeStoredToken(sessionToken);
  notifyAuthListeners(user);
  return user;
}

export async function signOutUser(): Promise<void> {
  const token = readStoredToken();
  writeStoredToken(null);
  notifyAuthListeners(null);
  if (!supabase || !token) return;
  try {
    await supabase.rpc('tripsim_logout', { p_token: token });
  } catch {
    // Ignore logout RPC failure after clearing local token
  }
}

function sanitizeSimulationData(sim: TripSimulationData): TripSimulationData {
  const coordinator = sim.coordinator
    ? {
        tripBrief: clampString(sim.coordinator.tripBrief, 480, 'Trip brief'),
        normalizedGroupSummary: clampString(
          sim.coordinator.normalizedGroupSummary ?? '',
          200,
          'Travelers summary'
        ),
        missingInformation: (sim.coordinator.missingInformation ?? [])
          .slice(0, 10)
          .map((m) => clampString(m, 220)),
        inconsistencies: (sim.coordinator.inconsistencies ?? [])
          .slice(0, 10)
          .map((m) => clampString(m, 220)),
        weatherAdvisory: sim.coordinator.weatherAdvisory ?? {
          available: false,
          summary: 'Live weather forecast data is unavailable.',
          verificationStatus: 'Unavailable',
        },
        taskDistribution: (sim.coordinator.taskDistribution ?? []).slice(0, 8),
        consistencyNotes: (sim.coordinator.consistencyNotes ?? [])
          .slice(0, 8)
          .map((n) => clampString(n, 220)),
        reliabilityNotice: clampString(
          sim.coordinator.reliabilityNotice ?? '',
          300,
          'Estimates only; no live booking or schedule feeds connected.'
        ),
      }
    : null;

  const transport = sim.transport
    ? {
        intercity: (sim.transport.intercity ?? []).slice(0, 12).map((item) => ({
          mode: clampString(item.mode, 40, 'Transit'),
          routeTitle: clampString(item.routeTitle, 140, 'Route'),
          estimatedFareRangeInr: clampString(item.estimatedFareRangeInr, 80, 'unverified'),
          duration: clampString(item.duration, 60, 'unverified'),
          tips: clampString(item.tips, 300, ''),
          ...(item.verificationStatus ? { verificationStatus: clampString(item.verificationStatus, 50) } : {}),
        })),
        local: (sim.transport.local ?? []).slice(0, 12).map((item) => ({
          name: clampString(item.name, 100, 'Local Transit'),
          estimatedPriceRangeInr: clampString(item.estimatedPriceRangeInr, 80, 'unverified'),
          notes: clampString(item.notes, 240, ''),
          ...(item.verificationStatus ? { verificationStatus: clampString(item.verificationStatus, 50) } : {}),
        })),
        ...(sim.transport.bus ? { bus: sim.transport.bus } : {}),
        ...(sim.transport.train ? { train: sim.transport.train } : {}),
        ...(sim.transport.flight ? { flight: sim.transport.flight } : {}),
        ...(sim.transport.road ? { road: sim.transport.road } : {}),
        ...(sim.transport.localModes ? { localModes: sim.transport.localModes } : {}),
        ...(sim.transport.comparison ? { comparison: sim.transport.comparison } : {}),
        ...(sim.transport.partialFailures ? { partialFailures: sim.transport.partialFailures.slice(0, 6) } : {}),
      }
    : null;

  const mapStayList = (list: NonNullable<TripSimulationData['stay']>['budget'] | undefined) =>
    (Array.isArray(list) ? list : []).slice(0, 8).map((item) => ({
      name: clampString(item.name, 120, 'Stay option (unverified)'),
      area: clampString(item.area, 100, 'Central Area'),
      estimatedPricePerNightInr: clampString(item.estimatedPricePerNightInr, 80, 'unverified'),
      pros: (item.pros ?? []).slice(0, 5).map((p) => clampString(p, 140)),
      cons: (item.cons ?? []).slice(0, 5).map((c) => clampString(c, 140)),
      ...(item.category ? { category: item.category } : {}),
      ...(item.distanceFromAttractions
        ? { distanceFromAttractions: clampString(item.distanceFromAttractions, 120) }
        : {}),
      ...(item.amenities ? { amenities: item.amenities.slice(0, 8).map((a) => clampString(a, 50)) } : {}),
      ...(item.safetyAndSuitability
        ? { safetyAndSuitability: clampString(item.safetyAndSuitability, 180) }
        : {}),
      ...(item.verificationStatus ? { verificationStatus: clampString(item.verificationStatus, 60) } : {}),
    }));

  const stay = sim.stay
    ? {
        budget: mapStayList(sim.stay.budget),
        midRange: mapStayList(sim.stay.midRange),
        luxury: mapStayList(sim.stay.luxury),
        ...(sim.stay.hostels ? { hostels: mapStayList(sim.stay.hostels) } : {}),
        ...(sim.stay.homestays ? { homestays: mapStayList(sim.stay.homestays) } : {}),
        ...(sim.stay.priceComparisonSummary
          ? { priceComparisonSummary: clampString(sim.stay.priceComparisonSummary, 280) }
          : {}),
        ...(sim.stay.locationConnectivitySummary
          ? { locationConnectivitySummary: clampString(sim.stay.locationConnectivitySummary, 280) }
          : {}),
        ...(sim.stay.safetyAdvisory ? { safetyAdvisory: clampString(sim.stay.safetyAdvisory, 280) } : {}),
      }
    : null;

  const mapRestaurantList = (list: NonNullable<TripSimulationData['food']>['restaurants'] | undefined) =>
    (Array.isArray(list) ? list : []).slice(0, 12).map((r) => ({
      name: clampString(r.name, 120, 'Local Eatery (unverified)'),
      area: clampString(r.area, 100, 'Main Market'),
      estimatedPricePerPersonInr: clampString(r.estimatedPricePerPersonInr, 80, 'unverified'),
      whatToOrder: clampString(r.whatToOrder, 180, 'Local specialty'),
      notes: clampString(r.notes, 240, ''),
      ...(r.category ? { category: r.category } : {}),
      ...(r.distanceFromCenter ? { distanceFromCenter: clampString(r.distanceFromCenter, 80) } : {}),
      ...(r.dietSuitability ? { dietSuitability: clampString(r.dietSuitability, 60) } : {}),
      ...(r.verificationStatus ? { verificationStatus: clampString(r.verificationStatus, 60) } : {}),
    }));

  const food = sim.food
    ? {
        famousDishes: (sim.food.famousDishes ?? []).slice(0, 15).map((d) => ({
          name: clampString(d.name, 100, 'Local Dish'),
          dietTag: clampString(d.dietTag, 40, 'Veg'),
          estimatedPriceRangeInr: clampString(d.estimatedPriceRangeInr, 80, 'unverified'),
          description: clampString(d.description, 240, ''),
          ...(d.verificationStatus ? { verificationStatus: clampString(d.verificationStatus, 60) } : {}),
        })),
        restaurants: mapRestaurantList(sim.food.restaurants),
        ...(sim.food.streetFood ? { streetFood: mapRestaurantList(sim.food.streetFood) } : {}),
        ...(sim.food.cafes ? { cafes: mapRestaurantList(sim.food.cafes) } : {}),
        ...(sim.food.familyFriendly ? { familyFriendly: mapRestaurantList(sim.food.familyFriendly) } : {}),
        ...(sim.food.vegetarianOptions ? { vegetarianOptions: mapRestaurantList(sim.food.vegetarianOptions) } : {}),
        ...(sim.food.dailyFoodBudgetEstimateInr
          ? { dailyFoodBudgetEstimateInr: clampString(sim.food.dailyFoodBudgetEstimateInr, 120) }
          : {}),
        ...(sim.food.regionalSpecialtiesSummary
          ? { regionalSpecialtiesSummary: clampString(sim.food.regionalSpecialtiesSummary, 280) }
          : {}),
      }
    : null;

  const mapPlacesList = (list: NonNullable<TripSimulationData['places']>['majorAttractions']) =>
    (Array.isArray(list) ? list : []).slice(0, 15).map((p) => ({
      name: clampString(p.name, 120, 'Attraction'),
      entryFeeInr: clampString(p.entryFeeInr, 80, 'unverified'),
      bestTimeToVisit: clampString(p.bestTimeToVisit, 80, 'Morning'),
      timeNeeded: clampString(p.timeNeeded, 60, '1–2 hours'),
      description: clampString(p.description, 260, ''),
      ...(p.categoryTags ? { categoryTags: p.categoryTags.slice(0, 6) } : {}),
      ...(p.subAgentCategory ? { subAgentCategory: clampString(p.subAgentCategory, 60) } : {}),
      ...(p.openingHours ? { openingHours: clampString(p.openingHours, 100) } : {}),
      ...(p.openingHoursStatus ? { openingHoursStatus: clampString(p.openingHoursStatus, 60) } : {}),
      ...(p.distanceAndAccessibility
        ? { distanceAndAccessibility: clampString(p.distanceAndAccessibility, 140) }
        : {}),
      ...(p.crowdLevel ? { crowdLevel: clampString(p.crowdLevel, 60) } : {}),
      ...(p.verificationStatus ? { verificationStatus: clampString(p.verificationStatus, 60) } : {}),
      ...(p.approxMapCoords ? { approxMapCoords: p.approxMapCoords } : {}),
    }));

  const places = sim.places
    ? {
        majorAttractions: mapPlacesList(sim.places.majorAttractions),
        hiddenGems: mapPlacesList(sim.places.hiddenGems),
        ...(sim.places.openingHoursAdvisory
          ? { openingHoursAdvisory: clampString(sim.places.openingHoursAdvisory, 240) }
          : {}),
        ...(sim.places.accessibilityOverview
          ? { accessibilityOverview: clampString(sim.places.accessibilityOverview, 240) }
          : {}),
      }
    : null;

  const itinerary = sim.itinerary
    ? {
        days: (sim.itinerary.days ?? []).slice(0, 30).map((d, idx) => ({
          dayNumber: Number.isInteger(d.dayNumber) ? Math.min(30, Math.max(1, d.dayNumber)) : idx + 1,
          dayTitle: clampString(d.dayTitle, 120, `Day ${idx + 1}`),
          morning: clampString(d.morning, 300, 'Morning exploration'),
          afternoon: clampString(d.afternoon, 300, 'Afternoon sightseeing'),
          evening: clampString(d.evening, 300, 'Evening dining & leisure'),
          ...(d.routeOptimizationNote ? { routeOptimizationNote: clampString(d.routeOptimizationNote, 200) } : {}),
          ...(d.weatherNote ? { weatherNote: clampString(d.weatherNote, 180) } : {}),
          ...(d.conflictCheckNote ? { conflictCheckNote: clampString(d.conflictCheckNote, 180) } : {}),
          ...(d.estimatedDayCostInr ? { estimatedDayCostInr: clampString(d.estimatedDayCostInr, 80) } : {}),
          ...(Array.isArray(d.stops) ? { stops: d.stops.slice(0, 8) } : {}),
        })),
        ...(sim.itinerary.routeOptimizationSummary
          ? { routeOptimizationSummary: clampString(sim.itinerary.routeOptimizationSummary, 240) }
          : {}),
        ...(sim.itinerary.conflictDetectionSummary
          ? { conflictDetectionSummary: clampString(sim.itinerary.conflictDetectionSummary, 240) }
          : {}),
        ...(sim.itinerary.weatherPlanningNote
          ? { weatherPlanningNote: clampString(sim.itinerary.weatherPlanningNote, 240) }
          : {}),
      }
    : null;

  const budget = sim.budget
    ? {
        recommendedTier: sim.budget.recommendedTier ?? 'Comfortable',
        tiers: (sim.budget.tiers ?? []).slice(0, 5).map((t) => ({
          tierName: t.tierName ?? 'Comfortable',
          estimatedTotalRangeInr: clampString(t.estimatedTotalRangeInr, 100, 'unverified'),
          estimatedMidpointInr: Math.max(0, Math.round(Number(t.estimatedMidpointInr) || 0)),
          perTravelerRangeInr: clampString(t.perTravelerRangeInr, 80, 'unverified'),
          dailyAverageRangeInr: clampString(t.dailyAverageRangeInr, 80, 'unverified'),
          bufferNote: clampString(t.bufferNote, 120, 'Includes 10–15% buffer'),
          breakdown: (t.breakdown ?? []).slice(0, 10).map((b) => ({
            category: clampString(b.category, 60, 'Expense'),
            details: clampString(b.details, 180, ''),
            estimatedCostRangeInr: clampString(b.estimatedCostRangeInr, 80, 'unverified'),
          })),
        })),
        ...(sim.budget.travelerGroupType ? { travelerGroupType: sim.budget.travelerGroupType } : {}),
        ...(typeof sim.budget.userTargetBudgetInr === 'number'
          ? { userTargetBudgetInr: Math.max(0, Math.round(sim.budget.userTargetBudgetInr)) }
          : {}),
        ...(sim.budget.minimumEstimateInr ? { minimumEstimateInr: clampString(sim.budget.minimumEstimateInr, 80) } : {}),
        ...(sim.budget.expectedEstimateInr ? { expectedEstimateInr: clampString(sim.budget.expectedEstimateInr, 80) } : {}),
        ...(sim.budget.higherCostEstimateInr
          ? { higherCostEstimateInr: clampString(sim.budget.higherCostEstimateInr, 80) }
          : {}),
        ...(sim.budget.budgetRemainingLabel
          ? { budgetRemainingLabel: clampString(sim.budget.budgetRemainingLabel, 140) }
          : {}),
        ...(Array.isArray(sim.budget.assumptions)
          ? { assumptions: sim.budget.assumptions.slice(0, 8).map((a) => clampString(a, 180)) }
          : {}),
        ...(Array.isArray(sim.budget.suggestedSavings)
          ? { suggestedSavings: sim.budget.suggestedSavings.slice(0, 6) }
          : {}),
      }
    : null;

  return {
    ...(coordinator ? { coordinator } : {}),
    transport,
    stay,
    food,
    places,
    itinerary,
    budget,
  };
}

function buildValidatedTripPayload(plan: TripPlan) {
  const safeDays = Math.min(30, Math.max(1, Math.round(plan.days || 1)));
  const safeTravelers = Math.min(20, Math.max(1, Math.round(plan.travelers || 1)));
  const safeTotal = Math.min(100000000, Math.max(0, Math.round(plan.estimatedTotalInr || 0)));

  return {
    title: clampString(plan.title, 160, `${plan.origin} → ${plan.destination}`),
    origin: clampString(plan.origin, 100, 'Origin'),
    destination: clampString(plan.destination, 100, 'Destination'),
    month: clampString(plan.month, 30, 'May'),
    startDate: plan.startDate ? clampString(plan.startDate, 20) : null,
    endDate: plan.endDate ? clampString(plan.endDate, 20) : null,
    days: safeDays,
    travelers: safeTravelers,
    travelerType: plan.travelerType || null,
    budgetTier: plan.budgetTier,
    totalBudgetInr:
      typeof plan.totalBudgetInr === 'number' && plan.totalBudgetInr > 0
        ? Math.min(100000000, Math.round(plan.totalBudgetInr))
        : null,
    diet: plan.diet,
    interests: (plan.interests ?? [])
      .filter((i) => typeof i === 'string' && i.trim().length > 0)
      .map((i) => clampString(i, 40))
      .slice(0, 10),
    estimatedTotalInr: safeTotal,
    estimatedTotalLabel: clampString(plan.estimatedTotalLabel, 100, 'Estimated budget'),
    summaryText: clampString(plan.summaryText, 300, `${safeDays} days in ${plan.destination}`),
    imageKey: plan.imageKey || 'default',
    simulationData: sanitizeSimulationData(plan.simulationData),
  };
}

function mapRpcRowToTripPlan(row: Record<string, unknown>): TripPlan {
  return {
    id: String(row.id ?? ''),
    title: String(row.title ?? ''),
    origin: String(row.origin ?? ''),
    destination: String(row.destination ?? ''),
    month: String(row.month ?? 'May'),
    ...(typeof row.startDate === 'string' && row.startDate ? { startDate: row.startDate } : {}),
    ...(typeof row.endDate === 'string' && row.endDate ? { endDate: row.endDate } : {}),
    days: Number(row.days ?? 1),
    travelers: Number(row.travelers ?? 1),
    ...(typeof row.travelerType === 'string' && row.travelerType
      ? { travelerType: row.travelerType as TripPlan['travelerType'] }
      : {}),
    budgetTier: (row.budgetTier as TripPlan['budgetTier']) ?? 'Mid-range',
    ...(typeof row.totalBudgetInr === 'number' ? { totalBudgetInr: row.totalBudgetInr } : {}),
    diet: (row.diet as TripPlan['diet']) ?? 'Veg',
    interests: Array.isArray(row.interests) ? (row.interests as string[]) : [],
    estimatedTotalInr: Number(row.estimatedTotalInr ?? 0),
    estimatedTotalLabel: String(row.estimatedTotalLabel ?? ''),
    summaryText: String(row.summaryText ?? ''),
    imageKey: (row.imageKey as TripPlan['imageKey']) ?? 'default',
    simulationData: (row.simulationData as TripSimulationData) ?? {
      transport: null,
      stay: null,
      food: null,
      places: null,
      itinerary: null,
      budget: null,
    },
    isCurated: false,
    createdAtMs: typeof row.createdAtMs === 'number' ? row.createdAtMs : Date.now(),
    updatedAtMs: typeof row.updatedAtMs === 'number' ? row.updatedAtMs : Date.now(),
  };
}

export async function listUserTrips(_uid: string): Promise<TripPlan[]> {
  if (!supabase) return [];
  const token = readStoredToken();
  if (!token) return [];

  const { data, error } = await supabase.rpc('tripsim_list_trips', { p_token: token });
  if (error) {
    throw formatSupabaseRpcError(error, 'Failed to load saved trips.');
  }
  const rows = Array.isArray(data) ? data : [];
  return rows.map((row) => mapRpcRowToTripPlan(row as Record<string, unknown>));
}

export async function saveTripToSupabase(_uid: string, plan: TripPlan): Promise<string> {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Settings > Secrets / Vercel Environment Variables.'
    );
  }
  const token = readStoredToken();
  if (!token) {
    throw new Error('Please sign in to save trips.');
  }

  const { data, error } = await supabase.rpc('tripsim_save_trip', {
    p_token: token,
    p_trip: buildValidatedTripPayload(plan),
  });

  if (error || !data) {
    throw formatSupabaseRpcError(error, 'Unable to save trip to Supabase.');
  }
  return String(data);
}

export async function deleteUserTrip(tripId: string, _uid?: string): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  const token = readStoredToken();
  if (!token) {
    throw new Error('Please sign in again.');
  }

  const { error } = await supabase.rpc('tripsim_delete_trip', {
    p_token: token,
    p_trip_id: tripId,
  });

  if (error) {
    throw formatSupabaseRpcError(error, 'Unable to delete trip.');
  }
}

export async function seedSampleTripsForUser(_uid: string): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  const token = readStoredToken();
  if (!token) {
    throw new Error('Please sign in again.');
  }

  const { error } = await supabase.rpc('tripsim_seed_trips', {
    p_token: token,
    p_trips: CURATED_SAVED_TRIPS.map((sample) => buildValidatedTripPayload(sample)),
  });

  if (error) {
    throw formatSupabaseRpcError(error, 'Unable to load sample trips.');
  }
}
