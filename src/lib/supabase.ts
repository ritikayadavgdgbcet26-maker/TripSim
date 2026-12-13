import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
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
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  : null;

const USERNAME_DOMAIN = '@users.tripsim.app';

function toInternalAuthEmail(usernameOrEmail: string): {
  email: string;
  cleanUsername: string;
  isRawEmail: boolean;
} {
  const raw = usernameOrEmail.trim();
  if (!raw) {
    throw new Error('Please enter a username.');
  }

  if (raw.includes('@')) {
    const email = raw.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('Please enter a valid username or email address.');
    }
    return {
      email,
      cleanUsername: email.split('@')[0],
      isRawEmail: true,
    };
  }

  const normalized = raw.toLowerCase().replace(/\s+/g, '');
  if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(normalized)) {
    throw new Error(
      'Username must be 3–32 characters (letters, numbers, ".", "_", or "-") and start with a letter or number.'
    );
  }

  return {
    email: `${normalized}${USERNAME_DOMAIN}`,
    cleanUsername: normalized,
    isRawEmail: false,
  };
}

export function toAuthUser(user: User): AuthUser {
  const rawEmail = user.email ?? null;
  const isSynthetic = Boolean(rawEmail && rawEmail.endsWith(USERNAME_DOMAIN));
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const metaUsername =
    typeof meta.username === 'string' && meta.username.trim() ? meta.username.trim() : null;
  const metaDisplayName =
    typeof meta.display_name === 'string' && meta.display_name.trim()
      ? meta.display_name.trim()
      : null;

  const fallbackUsername =
    metaUsername || (rawEmail ? rawEmail.split('@')[0] : user.id.slice(0, 8));

  return {
    id: user.id,
    username: fallbackUsername,
    displayName: metaDisplayName || fallbackUsername,
    email: isSynthetic ? null : rawEmail,
    createdAtMs: user.created_at ? Date.parse(user.created_at) || Date.now() : Date.now(),
  };
}

function formatSupabaseDbError(error: { code?: string; message?: string; details?: string } | null): Error {
  if (!error) return new Error('Supabase database operation failed.');
  const msg = (error.message || '').toLowerCase();
  if (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('relation "public.trips" does not exist')
  ) {
    return new Error(
      'Supabase "trips" table is not created yet. Run the SQL script (supabase/schema.sql) in your Supabase Dashboard → SQL Editor first.'
    );
  }
  if (error.code === '42501' || msg.includes('row-level security')) {
    return new Error(
      'Permission denied by Supabase Row Level Security. Sign in again and verify the RLS policies from supabase/schema.sql are applied.'
    );
  }
  return new Error(error.message || 'Supabase database operation failed.');
}

export function subscribeToAuthChanges(callback: (user: AuthUser | null) => void): () => void {
  if (!supabase) {
    callback(null);
    return () => {};
  }

  let active = true;

  void supabase.auth.getSession().then(({ data }) => {
    if (!active) return;
    callback(data.session?.user ? toAuthUser(data.session.user) : null);
  });

  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange((_event, session) => {
    if (!active) return;
    callback(session?.user ? toAuthUser(session.user) : null);
  });

  return () => {
    active = false;
    subscription.unsubscribe();
  };
}

export async function registerWithUsernamePassword(
  usernameOrEmail: string,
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

  const { email, cleanUsername, isRawEmail } = toInternalAuthEmail(usernameOrEmail);
  const finalDisplayName = displayName?.trim() || cleanUsername;

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        username: cleanUsername,
        display_name: finalDisplayName,
      },
    },
  });

  if (error) {
    throw error;
  }

  if (!data.user) {
    throw new Error('Could not create user account in Supabase. Please try again.');
  }

  if (!data.session) {
    throw new Error(
      isRawEmail
        ? 'Account created! Please confirm your email address (or disable "Confirm email" under Supabase Dashboard → Authentication → Providers → Email) and then sign in.'
        : 'Account created, but Supabase Email Confirmation is turned ON. Open Supabase Dashboard → Authentication → Providers → Email → turn OFF "Confirm email" and Save, then sign in with your username.'
    );
  }

  return {
    ...toAuthUser(data.user),
    username: cleanUsername,
    displayName: finalDisplayName,
  };
}

export async function loginWithUsernamePassword(
  usernameOrEmail: string,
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

  const { email } = toInternalAuthEmail(usernameOrEmail);
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    throw error;
  }
  if (!data.user) {
    throw new Error('Unable to sign in. Please verify your username and password.');
  }

  return toAuthUser(data.user);
}

export async function signOutUser(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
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

function buildValidatedTripRow(uid: string, plan: TripPlan) {
  const safeDays = Math.min(30, Math.max(1, Math.round(plan.days || 1)));
  const safeTravelers = Math.min(20, Math.max(1, Math.round(plan.travelers || 1)));
  const safeTotal = Math.min(100000000, Math.max(0, Math.round(plan.estimatedTotalInr || 0)));

  return {
    owner_id: uid,
    title: clampString(plan.title, 160, `${plan.origin} → ${plan.destination}`),
    origin: clampString(plan.origin, 100, 'Origin'),
    destination: clampString(plan.destination, 100, 'Destination'),
    month: clampString(plan.month, 30, 'May'),
    start_date: plan.startDate ? clampString(plan.startDate, 20) : null,
    end_date: plan.endDate ? clampString(plan.endDate, 20) : null,
    days: safeDays,
    travelers: safeTravelers,
    traveler_type: plan.travelerType || null,
    budget_tier: plan.budgetTier,
    total_budget_inr:
      typeof plan.totalBudgetInr === 'number' && plan.totalBudgetInr > 0
        ? Math.min(100000000, Math.round(plan.totalBudgetInr))
        : null,
    diet: plan.diet,
    interests: (plan.interests ?? [])
      .filter((i) => typeof i === 'string' && i.trim().length > 0)
      .map((i) => clampString(i, 40))
      .slice(0, 10),
    estimated_total_inr: safeTotal,
    estimated_total_label: clampString(plan.estimatedTotalLabel, 100, 'Estimated budget'),
    summary_text: clampString(plan.summaryText, 300, `${safeDays} days in ${plan.destination}`),
    image_key: plan.imageKey || 'default',
    simulation_data: sanitizeSimulationData(plan.simulationData),
  };
}

function mapSupabaseRowToTripPlan(row: Record<string, unknown>): TripPlan {
  const createdMs =
    typeof row.created_at === 'string' ? Date.parse(row.created_at) || Date.now() : Date.now();
  const updatedMs =
    typeof row.updated_at === 'string' ? Date.parse(row.updated_at) || createdMs : createdMs;

  return {
    id: String(row.id ?? ''),
    title: String(row.title ?? ''),
    origin: String(row.origin ?? ''),
    destination: String(row.destination ?? ''),
    month: String(row.month ?? 'May'),
    ...(typeof row.start_date === 'string' && row.start_date ? { startDate: row.start_date } : {}),
    ...(typeof row.end_date === 'string' && row.end_date ? { endDate: row.end_date } : {}),
    days: Number(row.days ?? 1),
    travelers: Number(row.travelers ?? 1),
    ...(typeof row.traveler_type === 'string' && row.traveler_type
      ? { travelerType: row.traveler_type as TripPlan['travelerType'] }
      : {}),
    budgetTier: (row.budget_tier as TripPlan['budgetTier']) ?? 'Mid-range',
    ...(typeof row.total_budget_inr === 'number' ? { totalBudgetInr: row.total_budget_inr } : {}),
    diet: (row.diet as TripPlan['diet']) ?? 'Veg',
    interests: Array.isArray(row.interests) ? (row.interests as string[]) : [],
    estimatedTotalInr: Number(row.estimated_total_inr ?? 0),
    estimatedTotalLabel: String(row.estimated_total_label ?? ''),
    summaryText: String(row.summary_text ?? ''),
    imageKey: (row.image_key as TripPlan['imageKey']) ?? 'default',
    simulationData: ((row.simulation_data as TripSimulationData) ?? {
      transport: null,
      stay: null,
      food: null,
      places: null,
      itinerary: null,
      budget: null,
    }),
    isCurated: false,
    createdAtMs: createdMs,
    updatedAtMs: updatedMs,
  };
}

export async function listUserTrips(uid: string): Promise<TripPlan[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('trips')
    .select('*')
    .eq('owner_id', uid)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    throw formatSupabaseDbError(error);
  }
  return (data ?? []).map((row) => mapSupabaseRowToTripPlan(row as Record<string, unknown>));
}

export async function saveTripToSupabase(uid: string, plan: TripPlan): Promise<string> {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Settings > Secrets / Vercel Environment Variables.'
    );
  }

  const row = buildValidatedTripRow(uid, plan);
  const { data, error } = await supabase
    .from('trips')
    .insert(row)
    .select('id')
    .single();

  if (error || !data?.id) {
    throw formatSupabaseDbError(error);
  }
  return String(data.id);
}

export async function deleteUserTrip(tripId: string, uid?: string): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  let q = supabase.from('trips').delete().eq('id', tripId);
  if (uid) {
    q = q.eq('owner_id', uid);
  }
  const { error } = await q;
  if (error) {
    throw formatSupabaseDbError(error);
  }
}

export async function seedSampleTripsForUser(uid: string): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  const rows = CURATED_SAVED_TRIPS.map((sample) => buildValidatedTripRow(uid, sample));
  const { error } = await supabase.from('trips').insert(rows);
  if (error) {
    throw formatSupabaseDbError(error);
  }
}
