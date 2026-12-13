import { CURATED_SAVED_TRIPS } from '../data/presets';
import type { TripPlan } from '../types/trip';

const SAVED_TRIPS_KEY = 'tripsim:saved-trips:v1';
const SEEDED_FLAG_KEY = 'tripsim:curated-seeded:v1';

function readStoredTrips(): TripPlan[] | null {
  try {
    const raw = window.localStorage.getItem(SAVED_TRIPS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TripPlan[]) : [];
  } catch {
    return [];
  }
}

function writeStoredTrips(trips: TripPlan[]): void {
  try {
    window.localStorage.setItem(SAVED_TRIPS_KEY, JSON.stringify(trips));
  } catch {
    // Ignore browser storage quota errors
  }
}

function buildCuratedLocalCopies(): TripPlan[] {
  const now = Date.now();
  return CURATED_SAVED_TRIPS.map((trip, index) => ({
    ...trip,
    id: trip.id || `curated-${index + 1}`,
    isCurated: true,
    createdAtMs: trip.createdAtMs ?? now - index * 1000,
    updatedAtMs: trip.updatedAtMs ?? now - index * 1000,
  }));
}

export function listLocalTrips(): TripPlan[] {
  const existing = readStoredTrips();
  if (existing === null) {
    const alreadySeeded = window.localStorage.getItem(SEEDED_FLAG_KEY) === 'true';
    if (!alreadySeeded) {
      const seeded = buildCuratedLocalCopies();
      writeStoredTrips(seeded);
      try {
        window.localStorage.setItem(SEEDED_FLAG_KEY, 'true');
      } catch {
        // Ignore storage errors
      }
      return seeded;
    }
    return [];
  }
  return existing;
}

export function saveTripLocally(trip: TripPlan): { savedTrip: TripPlan; allTrips: TripPlan[] } {
  const current = listLocalTrips();
  const now = Date.now();
  const existingIndex =
    trip.id && !trip.isCurated ? current.findIndex((t) => t.id === trip.id) : -1;

  const id =
    existingIndex >= 0 && trip.id
      ? trip.id
      : `trip-${now}-${Math.random().toString(36).slice(2, 7)}`;

  const savedTrip: TripPlan = {
    ...trip,
    id,
    isCurated: false,
    createdAtMs: existingIndex >= 0 ? current[existingIndex].createdAtMs ?? now : now,
    updatedAtMs: now,
  };

  const nextTrips =
    existingIndex >= 0
      ? current.map((t, i) => (i === existingIndex ? savedTrip : t))
      : [savedTrip, ...current];

  writeStoredTrips(nextTrips);
  return { savedTrip, allTrips: nextTrips };
}

export function deleteLocalTrip(tripId: string): TripPlan[] {
  const current = listLocalTrips();
  const next = current.filter((t) => t.id !== tripId);
  writeStoredTrips(next);
  return next;
}

export function seedCuratedTripsLocally(): TripPlan[] {
  const current = listLocalTrips();
  const existingTitles = new Set(current.map((t) => t.title));
  const additions = buildCuratedLocalCopies().filter((t) => !existingTitles.has(t.title));
  const next = [...current, ...additions];
  writeStoredTrips(next);
  try {
    window.localStorage.setItem(SEEDED_FLAG_KEY, 'true');
  } catch {
    // Ignore storage errors
  }
  return next;
}
