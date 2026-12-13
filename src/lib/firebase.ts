import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type Firestore,
  type Timestamp,
} from 'firebase/firestore';
import { CURATED_SAVED_TRIPS } from '../data/presets';
import { clampString, type TripPlan, type TripSimulationData } from '../types/trip';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  createdAtMs: number;
}

const firebaseConfig = {
  apiKey: (import.meta.env.VITE_FIREBASE_API_KEY as string | undefined)?.trim() || '',
  authDomain: (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined)?.trim() || '',
  projectId: (import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined)?.trim() || '',
  storageBucket: (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined)?.trim() || '',
  messagingSenderId:
    (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined)?.trim() || '',
  appId: (import.meta.env.VITE_FIREBASE_APP_ID as string | undefined)?.trim() || '',
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId
);

const app: FirebaseApp | null = isFirebaseConfigured ? initializeApp(firebaseConfig) : null;
export const db: Firestore | null = app ? getFirestore(app) : null;
export const auth: Auth | null = app ? getAuth(app) : null;

const USERNAME_DOMAIN = '@users.tripsim.app';

function toInternalAuthEmail(usernameOrEmail: string): { email: string; cleanUsername: string } {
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
  };
}

export function toAuthUser(user: User): AuthUser {
  const rawEmail = user.email ?? null;
  const isSynthetic = Boolean(rawEmail && rawEmail.endsWith(USERNAME_DOMAIN));
  const fallbackUsername = rawEmail ? rawEmail.split('@')[0] : user.uid.slice(0, 8);
  return {
    id: user.uid,
    username: fallbackUsername,
    displayName: user.displayName?.trim() || fallbackUsername,
    email: isSynthetic ? null : rawEmail,
    createdAtMs: user.metadata.creationTime ? Date.parse(user.metadata.creationTime) || Date.now() : Date.now(),
  };
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  if (!db) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export function subscribeToAuthChanges(callback: (user: AuthUser | null) => void): () => void {
  if (!auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, (fbUser) => {
    callback(fbUser ? toAuthUser(fbUser) : null);
  });
}

export async function registerWithUsernamePassword(
  usernameOrEmail: string,
  password: string,
  displayName?: string
): Promise<AuthUser> {
  if (!auth) {
    throw new Error(
      'Firebase is not configured. Add VITE_FIREBASE_* environment variables and rebuild.'
    );
  }
  if (!password || password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }
  const { email, cleanUsername } = toInternalAuthEmail(usernameOrEmail);
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  const finalDisplayName = displayName?.trim() || cleanUsername;
  try {
    await updateProfile(cred.user, { displayName: finalDisplayName });
  } catch {
    // Profile name update failure should not block account creation
  }
  return {
    ...toAuthUser(cred.user),
    username: cleanUsername,
    displayName: finalDisplayName,
  };
}

export async function loginWithUsernamePassword(
  usernameOrEmail: string,
  password: string
): Promise<AuthUser> {
  if (!auth) {
    throw new Error(
      'Firebase is not configured. Add VITE_FIREBASE_* environment variables and rebuild.'
    );
  }
  if (!password) {
    throw new Error('Please enter your password.');
  }
  const { email } = toInternalAuthEmail(usernameOrEmail);
  const cred = await signInWithEmailAndPassword(auth, email, password);
  return toAuthUser(cred.user);
}

export async function signOutUser(): Promise<void> {
  if (!auth) return;
  await signOut(auth);
}

function makeSafeTripId(): string {
  const raw =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `trip_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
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

function buildValidatedTripPayload(uid: string, plan: TripPlan) {
  const safeDays = Math.min(30, Math.max(1, Math.round(plan.days || 1)));
  const safeTravelers = Math.min(20, Math.max(1, Math.round(plan.travelers || 1)));
  const safeTotal = Math.min(100000000, Math.max(0, Math.round(plan.estimatedTotalInr || 0)));

  return {
    ownerId: uid,
    title: clampString(plan.title, 160, `${plan.origin} → ${plan.destination}`),
    origin: clampString(plan.origin, 100, 'Origin'),
    destination: clampString(plan.destination, 100, 'Destination'),
    month: clampString(plan.month, 30, 'May'),
    ...(plan.startDate ? { startDate: clampString(plan.startDate, 20) } : {}),
    ...(plan.endDate ? { endDate: clampString(plan.endDate, 20) } : {}),
    days: safeDays,
    travelers: safeTravelers,
    ...(plan.travelerType ? { travelerType: plan.travelerType } : {}),
    budgetTier: plan.budgetTier,
    ...(typeof plan.totalBudgetInr === 'number' && plan.totalBudgetInr > 0
      ? { totalBudgetInr: Math.min(100000000, Math.round(plan.totalBudgetInr)) }
      : {}),
    diet: plan.diet,
    interests: (plan.interests ?? [])
      .filter((i) => typeof i === 'string' && i.trim().length > 0)
      .map((i) => clampString(i, 40))
      .slice(0, 10),
    estimatedTotalInr: safeTotal,
    estimatedTotalLabel: clampString(plan.estimatedTotalLabel, 100, 'Estimated budget'),
    summaryText: clampString(plan.summaryText, 300, `${safeDays} days in ${plan.destination}`),
    imageKey: plan.imageKey,
    simulationData: sanitizeSimulationData(plan.simulationData),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export async function listUserTrips(uid: string): Promise<TripPlan[]> {
  if (!db) return [];
  const path = 'trips';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    const results = snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const createdTs = data.createdAt as Timestamp | undefined;
      return {
        id: d.id,
        title: String(data.title ?? ''),
        origin: String(data.origin ?? ''),
        destination: String(data.destination ?? ''),
        month: String(data.month ?? 'May'),
        ...(typeof data.startDate === 'string' ? { startDate: data.startDate } : {}),
        ...(typeof data.endDate === 'string' ? { endDate: data.endDate } : {}),
        days: Number(data.days ?? 1),
        travelers: Number(data.travelers ?? 1),
        ...(typeof data.travelerType === 'string'
          ? { travelerType: data.travelerType as TripPlan['travelerType'] }
          : {}),
        budgetTier: (data.budgetTier as TripPlan['budgetTier']) ?? 'Mid-range',
        ...(typeof data.totalBudgetInr === 'number' ? { totalBudgetInr: data.totalBudgetInr } : {}),
        diet: (data.diet as TripPlan['diet']) ?? 'Veg',
        interests: Array.isArray(data.interests) ? (data.interests as string[]) : [],
        estimatedTotalInr: Number(data.estimatedTotalInr ?? 0),
        estimatedTotalLabel: String(data.estimatedTotalLabel ?? ''),
        summaryText: String(data.summaryText ?? ''),
        imageKey: (data.imageKey as TripPlan['imageKey']) ?? 'default',
        simulationData: data.simulationData as TripSimulationData,
        createdAtMs: createdTs?.toMillis?.() ?? Date.now(),
      };
    });
    return results.sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveTripToFirestore(uid: string, plan: TripPlan): Promise<string> {
  if (!db) {
    throw new Error('Firebase Firestore is not configured. Add VITE_FIREBASE_* variables in Settings > Secrets.');
  }
  const tripId = makeSafeTripId();
  const path = `trips/${tripId}`;
  const payload = buildValidatedTripPayload(uid, plan);
  try {
    await setDoc(doc(db, 'trips', tripId), payload);
    return tripId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteUserTrip(tripId: string): Promise<void> {
  if (!db) {
    throw new Error('Firebase Firestore is not configured.');
  }
  const safeId = tripId.replace(/[^a-zA-Z0-9_-]/g, '');
  const path = `trips/${safeId}`;
  try {
    await deleteDoc(doc(db, 'trips', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedSampleTripsForUser(uid: string): Promise<void> {
  if (!db) {
    throw new Error('Firebase Firestore is not configured.');
  }
  const path = 'trips';
  try {
    const batch = writeBatch(db);
    for (const sample of CURATED_SAVED_TRIPS) {
      const tripId = makeSafeTripId();
      const payload = buildValidatedTripPayload(uid, sample);
      batch.set(doc(db, 'trips', tripId), payload);
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
