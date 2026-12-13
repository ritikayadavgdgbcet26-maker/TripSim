import { useMemo, useState } from 'react';
import { DestinationImage } from '../components/DestinationImage';
import { CURATED_SAVED_TRIPS } from '../data/presets';
import type { AuthUser } from '../lib/supabase';
import { formatInr, type BudgetTier, type TripPlan } from '../types/trip';

interface MyTripsPageProps {
  user: AuthUser | null;
  trips: TripPlan[];
  loading: boolean;
  errorMessage?: string | null;
  onOpenTrip: (trip: TripPlan) => void;
  onDeleteTrip: (tripId: string) => void;
  onSeedCuratedTrips: () => void;
  seeding: boolean;
  onNewSimulation: () => void;
  onGoToSignIn: () => void;
}

export function MyTripsPage({
  user,
  trips,
  loading,
  errorMessage,
  onOpenTrip,
  onDeleteTrip,
  onSeedCuratedTrips,
  seeding,
  onNewSimulation,
  onGoToSignIn,
}: MyTripsPageProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [tierFilter, setTierFilter] = useState<'All' | BudgetTier>('All');

  const displayTrips = user ? trips : CURATED_SAVED_TRIPS;

  const filteredTrips = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return displayTrips.filter((t) => {
      const matchesTier = tierFilter === 'All' || t.budgetTier === tierFilter;
      const matchesQuery =
        !q ||
        t.title.toLowerCase().includes(q) ||
        t.destination.toLowerCase().includes(q) ||
        t.origin.toLowerCase().includes(q);
      return matchesTier && matchesQuery;
    });
  }, [displayTrips, searchTerm, tierFilter]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-light-on-surface tracking-tight">My Trips</h1>
          <p className="text-sm text-light-on-surface-variant mt-0.5">
            {user
              ? `${trips.length} saved trip ${trips.length === 1 ? 'simulation' : 'simulations'} ready to revisit or refine.`
              : 'Explore 4 curated trip simulations below, or sign in to save your own.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onNewSimulation}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-md bg-light-secondary text-light-on-secondary text-sm font-semibold hover:bg-light-secondary-container hover:text-light-on-secondary-container transition-colors duration-150 self-start sm:self-auto whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary"
        >
          <span className="material-symbols-outlined text-lg" aria-hidden="true">
            add
          </span>
          <span>New Simulation</span>
        </button>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl bg-light-error-container text-light-on-error-container px-4 py-3 text-xs sm:text-sm font-medium"
        >
          {errorMessage}
        </div>
      )}

      {!user && (
        <div className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-lg bg-primary-95 text-light-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-xl" aria-hidden="true">
                cloud_sync
              </span>
            </span>
            <p className="text-sm text-light-on-surface-variant">
              Sign in or create an account to save custom AI simulations and sync your trips with Supabase.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToSignIn}
            className="px-4 py-2 rounded-md bg-light-primary text-light-on-primary text-xs font-semibold hover:bg-light-primary-container transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            Sign In
          </button>
        </div>
      )}

      {/* Search & Budget Filter Toolbar */}
      {displayTrips.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <span
              className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant text-lg"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter saved trips by city..."
              aria-label="Filter saved trips"
              className="w-full pl-9 pr-3 py-2 rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-sm text-light-on-surface placeholder:text-light-on-surface-variant focus:border-light-primary focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-light-surface-container-low border border-light-outline-variant/60 rounded-lg self-start sm:self-auto">
            {(['All', 'Budget', 'Mid-range', 'Luxury'] as const).map((tier) => {
              const active = tierFilter === tier;
              return (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setTierFilter(tier)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {tier}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Loading State */}
      {user && loading && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {[0, 1].map((idx) => (
            <div
              key={idx}
              className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl overflow-hidden shadow-sm animate-pulse"
            >
              <div className="w-full h-44 bg-light-surface-container" />
              <div className="p-6 flex flex-col gap-3">
                <div className="h-4 w-1/3 bg-light-surface-container rounded" />
                <div className="h-5 w-2/3 bg-light-surface-container rounded" />
                <div className="h-4 w-full bg-light-surface-container rounded" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Empty State (Signed in with 0 trips) */}
      {user && !loading && trips.length === 0 && (
        <div className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-8 lg:p-12 text-center flex flex-col items-center gap-4">
          <span className="w-14 h-14 rounded-xl bg-primary-95 text-light-primary flex items-center justify-center">
            <span className="material-symbols-outlined text-3xl" aria-hidden="true">
              luggage
            </span>
          </span>
          <div className="max-w-md flex flex-col gap-1">
            <h2 className="text-xl font-semibold text-light-on-surface">No saved trips yet</h2>
            <p className="text-sm text-light-on-surface-variant">
              Run your first AI trip simulation or load our 4 curated Indian itineraries to compare
              routes and budgets.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onNewSimulation}
              className="px-5 py-2.5 rounded-md bg-light-secondary text-light-on-secondary text-sm font-semibold hover:bg-light-secondary-container transition-colors whitespace-nowrap"
            >
              Plan New Trip
            </button>
            <button
              type="button"
              disabled={seeding}
              onClick={onSeedCuratedTrips}
              className="px-5 py-2.5 rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface text-sm font-semibold hover:bg-light-surface-container-low transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              {seeding ? 'Loading Sample Trips...' : 'Load 4 Curated Trips'}
            </button>
          </div>
        </div>
      )}

      {/* Trips Grid */}
      {(!user || (!loading && trips.length > 0)) && (
        <>
          {filteredTrips.length === 0 ? (
            <div className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-8 text-center">
              <p className="text-sm text-light-on-surface-variant">
                No trips match your current filter. Try clearing the search or budget filter.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
              {filteredTrips.map((trip) => (
                <article
                  key={trip.id ?? trip.title}
                  className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl overflow-hidden shadow-sm flex flex-col h-full"
                >
                  <DestinationImage
                    imageKey={trip.imageKey}
                    alt={`${trip.destination} cover view`}
                    className="w-full h-44 object-cover"
                  />
                  <div className="p-6 flex flex-col gap-4 flex-1 justify-between">
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                        <span
                          className={
                            trip.budgetTier === 'Budget'
                              ? 'text-light-secondary'
                              : 'text-light-primary'
                          }
                        >
                          {trip.month} 2026
                        </span>
                        <span className="text-light-on-surface-variant">
                          {trip.budgetTier} · {trip.diet}
                        </span>
                      </div>
                      <h2 className="text-lg font-semibold text-light-on-surface text-balance">
                        {trip.title}
                      </h2>
                      <p className="text-sm text-light-on-surface-variant">
                        {trip.days} {trip.days === 1 ? 'Day' : 'Days'} · {trip.travelers}{' '}
                        {trip.travelers === 1 ? 'Traveler' : 'Travelers'} · {trip.summaryText}
                      </p>
                    </div>

                    <footer className="pt-3 border-t border-light-outline-variant/50 flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-semibold text-light-primary tabular-nums">
                        {trip.estimatedTotalLabel || formatInr(trip.estimatedTotalInr)}
                      </span>
                      <div className="flex items-center gap-2">
                        {user && trip.id && !trip.isCurated && (
                          <button
                            type="button"
                            onClick={() => onDeleteTrip(trip.id!)}
                            aria-label={`Delete ${trip.title}`}
                            className="p-2 rounded-md text-light-on-surface-variant hover:text-light-error hover:bg-light-error-container/40 transition-colors"
                          >
                            <span className="material-symbols-outlined text-lg" aria-hidden="true">
                              delete
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenTrip(trip)}
                          className="px-4 py-2 rounded-md bg-light-primary text-light-on-primary text-xs font-semibold hover:bg-light-primary-container transition-colors duration-150 whitespace-nowrap shrink-0"
                        >
                          Open Plan
                        </button>
                      </div>
                    </footer>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
