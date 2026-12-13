import { useState, type FormEvent } from 'react';
import { DestinationImage } from '../components/DestinationImage';
import { POPULAR_DESTINATIONS } from '../data/presets';
import type { TripPlan } from '../types/trip';

interface LandingPageProps {
  onStartPlanWithDestination: (destination: string) => void;
  onOpenDestinationTrip: (trip: TripPlan) => void;
  onOpenCustomPlan: () => void;
  onOpenDiscover?: () => void;
}

export function LandingPage({
  onStartPlanWithDestination,
  onOpenDestinationTrip,
  onOpenCustomPlan,
  onOpenDiscover,
}: LandingPageProps) {
  const [searchQuery, setSearchQuery] = useState('');

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    onStartPlanWithDestination(searchQuery.trim());
  }

  return (
    <div className="flex flex-col gap-12">
      {/* Hero Section */}
      <section
        aria-labelledby="hero-heading"
        className="relative rounded-2xl overflow-hidden bg-light-primary text-light-on-primary shadow-sm"
      >
        <DestinationImage
          imageKey="hero"
          alt="Sunlit coastal mountain horizon at golden sunrise"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#004640]/90 via-light-primary/80 to-light-primary/65"
          aria-hidden="true"
        />

        <div className="relative z-10 px-6 py-8 lg:px-12 lg:py-16 flex flex-col gap-6 max-w-3xl">
          <div className="inline-flex items-center gap-2 text-sm font-semibold text-primary-95">
            <span className="material-symbols-outlined text-lg" aria-hidden="true">
              auto_awesome
            </span>
            <span>Multi-Agent Trip Planning</span>
          </div>

          <div className="flex flex-col gap-2">
            <h1
              id="hero-heading"
              className="text-3xl lg:text-5xl font-bold leading-tight tracking-tight text-light-on-primary text-balance"
            >
              Pick a place. We simulate the whole trip.
            </h1>
            <p className="text-base text-light-on-primary/95 max-w-prose leading-relaxed">
              Enter any destination and our specialist AI agents plan your transport, stays, food,
              sights, day-by-day itinerary, and full budget in seconds.
            </p>
          </div>

          {/* Big Destination Search Bar */}
          <form
            onSubmit={handleSearchSubmit}
            className="bg-light-surface-container-lowest text-light-on-surface p-2 rounded-xl shadow-md flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
          >
            <label htmlFor="hero-destination" className="sr-only">
              Search travel destination
            </label>
            <div className="relative flex-1 flex items-center">
              <span
                className="material-symbols-outlined absolute left-3.5 text-light-primary text-xl"
                aria-hidden="true"
              >
                search
              </span>
              <input
                id="hero-destination"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Where do you want to go? (e.g., Kashmir, Goa, Jaipur)"
                className="w-full pl-11 pr-4 py-3 rounded-md border-0 bg-transparent text-light-on-surface text-base placeholder:text-light-on-surface-variant focus:ring-0 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-md bg-light-secondary text-light-on-secondary text-sm font-semibold hover:bg-light-secondary-container hover:text-light-on-secondary-container transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary"
            >
              <span className="material-symbols-outlined text-lg" aria-hidden="true">
                bolt
              </span>
              <span>Simulate Trip</span>
            </button>
          </form>
        </div>
      </section>

      {/* Popular Destination Cards */}
      <section aria-labelledby="destinations-heading" className="flex flex-col gap-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 id="destinations-heading" className="text-2xl font-semibold text-light-on-surface">
              Popular Destinations
            </h2>
            <p className="text-sm text-light-on-surface-variant mt-0.5">
              Jump straight into a curated simulation or customize your own.
            </p>
          </div>
          <div className="flex items-center gap-4 shrink-0">
            {onOpenDiscover && (
              <button
                type="button"
                onClick={onOpenDiscover}
                className="text-sm font-semibold text-light-secondary hover:underline whitespace-nowrap shrink-0"
              >
                Discover destinations
              </button>
            )}
            <button
              type="button"
              onClick={onOpenCustomPlan}
              className="text-sm font-semibold text-light-primary hover:underline whitespace-nowrap shrink-0"
            >
              Custom trip
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
          {POPULAR_DESTINATIONS.map((dest) => (
            <button
              key={dest.id}
              type="button"
              onClick={() => onOpenDestinationTrip(dest.trip)}
              className="group text-left bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl overflow-hidden shadow-sm hover:shadow-md hover:border-light-primary transition-all duration-150 flex flex-col h-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              <DestinationImage
                imageKey={dest.imageKey}
                alt={`${dest.name} travel destination`}
                className="w-full h-44 object-cover"
              />
              <div className="p-4 flex flex-col gap-1.5 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-light-on-surface group-hover:text-light-primary">
                    {dest.name}
                  </h3>
                  <span className="text-xs font-semibold text-light-secondary whitespace-nowrap shrink-0">
                    {dest.daysLabel}
                  </span>
                </div>
                <p className="text-sm text-light-on-surface-variant leading-relaxed">
                  {dest.tagline}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 3-Step How It Works */}
      <section
        aria-labelledby="how-heading"
        className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 lg:p-8 flex flex-col gap-6"
      >
        <div>
          <h2 id="how-heading" className="text-2xl font-semibold text-light-on-surface">
            How it works
          </h2>
          <p className="text-sm text-light-on-surface-variant mt-0.5">
            From a single destination idea to an actionable, costed plan in three steps.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="flex flex-col gap-2 p-4 rounded-xl bg-light-surface-container-low">
            <span className="w-10 h-10 rounded-lg bg-primary-95 text-light-primary flex items-center justify-center">
              <span className="material-symbols-outlined text-xl" aria-hidden="true">
                pin_drop
              </span>
            </span>
            <h3 className="text-base font-semibold text-light-on-surface">
              1. Set your parameters
            </h3>
            <p className="text-sm text-light-on-surface-variant leading-relaxed">
              Choose your origin, destination, travel month, group size, budget tier, and food
              preferences.
            </p>
          </div>

          <div className="flex flex-col gap-2 p-4 rounded-xl bg-light-surface-container-low">
            <span className="w-10 h-10 rounded-lg bg-secondary-95 text-light-secondary flex items-center justify-center">
              <span className="material-symbols-outlined text-xl" aria-hidden="true">
                hub
              </span>
            </span>
            <h3 className="text-base font-semibold text-light-on-surface">
              2. Specialist agents simulate
            </h3>
            <p className="text-sm text-light-on-surface-variant leading-relaxed">
              Dedicated AI agents coordinate routes, stays, local dining, and sightseeing without
              clashes.
            </p>
          </div>

          <div className="flex flex-col gap-2 p-4 rounded-xl bg-light-surface-container-low">
            <span className="w-10 h-10 rounded-lg bg-primary-95 text-light-primary flex items-center justify-center">
              <span className="material-symbols-outlined text-xl" aria-hidden="true">
                fact_check
              </span>
            </span>
            <h3 className="text-base font-semibold text-light-on-surface">
              3. Review &amp; save your trip
            </h3>
            <p className="text-sm text-light-on-surface-variant leading-relaxed">
              Explore 6 organized tabs—including a transparent cost table—and save plans to My
              Trips.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
