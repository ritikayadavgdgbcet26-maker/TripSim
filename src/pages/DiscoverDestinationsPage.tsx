import { useState, type FormEvent } from 'react';
import { DestinationImage } from '../components/DestinationImage';
import {
  buildTripParamsFromDiscoveredDestination,
  buildTripPlanFromDiscoveredDestination,
  fetchAlternativeDestinations,
  fetchDestinationComparison,
  fetchDestinationRecommendations,
  fetchSeasonalTravel,
  fetchTravelPersonality,
  TRAVEL_PERSONALITY_OPTIONS,
} from '../lib/discoverApi';
import {
  formatInr,
  type AlternativeDestinationsResult,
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
import { ExpandableDetails, TabErrorOrEmpty, TabSkeleton } from '../components/results/SharedResultsUI';
import { DestinationComparisonPanel } from '../components/discover/DestinationComparisonPanel';
import {
  AlternativesSection,
  SeasonalSection,
} from '../components/discover/DestinationInsightsPanels';

interface DiscoverDestinationsPageProps {
  initialParams: TripParams;
  onSimulateTrip: (params: TripParams) => void;
  onSaveDiscoveredTrip: (trip: TripPlan) => Promise<void> | void;
  savedTripTitles: Set<string>;
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const BUDGET_PRESETS = [
  { label: '₹20,000', value: 20000 },
  { label: '₹40,000', value: 40000 },
  { label: '₹75,000', value: 75000 },
  { label: '₹1,50,000', value: 150000 },
];

const DURATION_PRESETS = [
  { label: '3 Days', value: 3 },
  { label: '5 Days', value: 5 },
  { label: '7 Days', value: 7 },
  { label: '10 Days', value: 10 },
];

export function DiscoverDestinationsPage({
  initialParams,
  onSimulateTrip,
  onSaveDiscoveredTrip,
  savedTripTitles,
}: DiscoverDestinationsPageProps) {
  const [origin, setOrigin] = useState(initialParams.origin || 'Bengaluru');
  const [searchQuery, setSearchQuery] = useState('');
  const [budgetInr, setBudgetInr] = useState(initialParams.totalBudgetInr || 45000);
  const [days, setDays] = useState(initialParams.days || 5);
  const [month, setMonth] = useState(initialParams.month || 'May');
  const [travelers, setTravelers] = useState(initialParams.travelers || 2);
  const [scope, setScope] = useState<DiscoveryScope>('Either');
  const [selectedTraits, setSelectedTraits] = useState<TravelPersonalityTrait[]>([
    'Nature and mountains',
    'Food and local experiences',
  ]);

  const [personalityProfile, setPersonalityProfile] = useState<TravelPersonalityProfile | null>(null);
  const [discoveryResult, setDiscoveryResult] = useState<DestinationDiscoveryResult | null>(null);
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);

  // Destination Comparison state (up to 4)
  const [compareSelection, setCompareSelection] = useState<string[]>([]);
  const [compareResult, setCompareResult] = useState<DestinationComparisonResult | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [compareHint, setCompareHint] = useState<string | null>(null);

  // Alternative Destination state
  const [altTarget, setAltTarget] = useState<string | null>(null);
  const [altResult, setAltResult] = useState<AlternativeDestinationsResult | null>(null);
  const [altLoading, setAltLoading] = useState(false);
  const [altError, setAltError] = useState<string | null>(null);

  // Seasonal Travel state
  const [seasonalTarget, setSeasonalTarget] = useState<string | null>(null);
  const [seasonalResult, setSeasonalResult] = useState<SeasonalTravelResult | null>(null);
  const [seasonalLoading, setSeasonalLoading] = useState(false);
  const [seasonalError, setSeasonalError] = useState<string | null>(null);

  // Saving status feedback
  const [savingId, setSavingId] = useState<string | null>(null);
  const [saveCardError, setSaveCardError] = useState<string | null>(null);
  const [savedLocalIds, setSavedLocalIds] = useState<Set<string>>(new Set());

  function toggleTrait(trait: TravelPersonalityTrait) {
    setSelectedTraits((prev) =>
      prev.includes(trait) ? prev.filter((t) => t !== trait) : [...prev, trait]
    );
  }

  async function runDiscoveryPipeline(options?: {
    useReferenceCatalog?: boolean;
    forceRefresh?: boolean;
  }) {
    setDiscoverLoading(true);
    setDiscoverError(null);
    setCompareHint(null);

    try {
      const commonRecParams = {
        origin: origin.trim() || 'Bengaluru',
        budgetInr: Math.max(5000, budgetInr),
        days,
        month,
        travelers,
        scope,
        selectedTraits,
        searchQuery: searchQuery.trim() || undefined,
        useReferenceCatalog: Boolean(options?.useReferenceCatalog),
        forceRefresh: options?.forceRefresh,
      };

      if (options?.useReferenceCatalog) {
        setPersonalityProfile(null);
        const recs = await fetchDestinationRecommendations(commonRecParams);
        setDiscoveryResult(recs);
        return;
      }

      const [personalityOutcome, recsOutcome] = await Promise.allSettled([
        fetchTravelPersonality({
          selectedTraits,
          searchQuery: searchQuery.trim() || undefined,
          days,
          travelers,
          scope,
          forceRefresh: options?.forceRefresh,
        }),
        fetchDestinationRecommendations(commonRecParams),
      ]);

      if (personalityOutcome.status === 'fulfilled') {
        setPersonalityProfile(personalityOutcome.value);
      } else {
        setPersonalityProfile(null);
      }

      if (recsOutcome.status === 'fulfilled') {
        setDiscoveryResult(recsOutcome.value);
      } else {
        const reason = recsOutcome.reason;
        throw reason instanceof Error
          ? reason
          : new Error('Unable to discover matching destinations.');
      }
    } catch (err) {
      setDiscoverError(
        err instanceof Error ? err.message : 'Unable to discover matching destinations.'
      );
    } finally {
      setDiscoverLoading(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void runDiscoveryPipeline({ forceRefresh: false });
  }

  function toggleCompareDestination(name: string) {
    setCompareHint(null);
    setCompareSelection((prev) => {
      if (prev.includes(name)) return prev.filter((d) => d !== name);
      if (prev.length >= 4) {
        setCompareHint('You can compare up to 4 destinations at once. Deselect one first.');
        return prev;
      }
      return [...prev, name];
    });
  }

  async function handleRunComparison() {
    if (compareSelection.length < 2) {
      setCompareHint('Select at least 2 destinations (up to 4) to compare.');
      return;
    }
    setCompareLoading(true);
    setCompareError(null);
    try {
      const res = await fetchDestinationComparison({
        destinations: compareSelection,
        origin: origin.trim() || 'Bengaluru',
        days,
        month,
        travelers,
        budgetInr,
      });
      setCompareResult(res);
    } catch (err) {
      setCompareError(
        err instanceof Error ? err.message : 'Destination comparison failed.'
      );
    } finally {
      setCompareLoading(false);
    }
  }

  async function handleInspectAlternatives(destinationName: string) {
    setAltTarget(destinationName);
    setAltLoading(true);
    setAltError(null);
    try {
      const res = await fetchAlternativeDestinations({
        destination: destinationName,
        origin: origin.trim() || 'Bengaluru',
        budgetInr,
        days,
        month,
        travelers,
        scope,
      });
      setAltResult(res);
    } catch (err) {
      setAltError(err instanceof Error ? err.message : 'Could not fetch alternatives.');
    } finally {
      setAltLoading(false);
    }
  }

  async function handleInspectSeasonal(destinationName: string) {
    setSeasonalTarget(destinationName);
    setSeasonalLoading(true);
    setSeasonalError(null);
    try {
      const res = await fetchSeasonalTravel({
        destination: destinationName,
        month,
        origin: origin.trim() || 'Bengaluru',
      });
      setSeasonalResult(res);
    } catch (err) {
      setSeasonalError(err instanceof Error ? err.message : 'Could not load seasonal outlook.');
    } finally {
      setSeasonalLoading(false);
    }
  }

  async function handleSaveCard(card: DiscoveredDestinationCard) {
    setSavingId(card.id);
    setSaveCardError(null);
    try {
      const trip = buildTripPlanFromDiscoveredDestination(card, {
        origin: origin.trim() || 'Bengaluru',
        days,
        month,
        travelers,
        budgetInr,
        selectedTraits,
      });
      await onSaveDiscoveredTrip(trip);
      setSavedLocalIds((prev) => new Set(prev).add(card.id));
    } catch (err) {
      setSaveCardError(err instanceof Error ? err.message : 'Unable to save destination.');
    } finally {
      setSavingId(null);
    }
  }

  function handleSimulateName(destName: string, card?: DiscoveredDestinationCard) {
    if (card) {
      onSimulateTrip(
        buildTripParamsFromDiscoveredDestination(card, {
          origin: origin.trim() || 'Bengaluru',
          days,
          month,
          travelers,
          budgetInr,
          selectedTraits,
        })
      );
      return;
    }
    const perPerson = Math.round(budgetInr / Math.max(1, travelers));
    onSimulateTrip({
      origin: origin.trim() || 'Bengaluru',
      destination: destName,
      month,
      days,
      travelers,
      budgetTier: perPerson < 16000 ? 'Budget' : perPerson > 52000 ? 'Luxury' : 'Mid-range',
      totalBudgetInr: budgetInr,
      diet: initialParams.diet || 'Veg',
      interests: selectedTraits.slice(0, 5),
    });
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <section aria-labelledby="discover-section-heading" className="flex flex-col gap-1">
        <h1
          id="discover-section-heading"
          className="text-2xl lg:text-3xl font-bold text-light-on-surface tracking-tight text-balance"
        >
          Discover Destinations
        </h1>
        <p className="text-sm text-light-on-surface-variant max-w-2xl">
          Match your travel personality, budget in INR, duration, and travel month with AI
          recommendations, comparable alternatives, seasonal checks, and up-to-4 destination
          comparisons.
        </p>
      </section>

      {/* Search & Preferences Form */}
      <form
        onSubmit={handleFormSubmit}
        className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col gap-6"
      >
        {/* Row 1: Search Area & Core Inputs */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="disc-origin" className="text-xs font-semibold text-light-on-surface">
              Starting Location
            </label>
            <input
              id="disc-origin"
              type="text"
              required
              value={origin}
              onChange={(e) => setOrigin(e.target.value)}
              placeholder="e.g., Bengaluru, Delhi, Mumbai"
              className="px-3.5 py-2.5 rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-sm text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            />
          </div>

          <div className="flex flex-col gap-1.5 md:col-span-2 lg:col-span-2">
            <label htmlFor="disc-search" className="text-xs font-semibold text-light-on-surface">
              Destination Vibe or Search Focus (Optional)
            </label>
            <div className="relative flex items-center">
              <span
                className="material-symbols-outlined absolute left-3 text-light-on-surface-variant text-lg"
                aria-hidden="true"
              >
                search
              </span>
              <input
                id="disc-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="e.g., quiet hill towns, coastal heritage, street food, Southeast Asia"
                className="w-full pl-9 pr-3.5 py-2.5 rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-sm text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="disc-month" className="text-xs font-semibold text-light-on-surface">
              Preferred Travel Month
            </label>
            <select
              id="disc-month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="px-3.5 py-2.5 rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-sm text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              {MONTHS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Row 2: Budget Selector, Duration Selector, Travellers, Scope */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 pt-4 border-t border-light-outline-variant/40">
          {/* Budget Selector */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="disc-budget" className="text-xs font-semibold text-light-on-surface">
                Available Total Budget (INR)
              </label>
              <span className="font-mono text-xs font-semibold text-light-primary tabular-nums">
                {formatInr(budgetInr)}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {BUDGET_PRESETS.map((b) => (
                <button
                  key={b.value}
                  type="button"
                  onClick={() => setBudgetInr(b.value)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap ${
                    budgetInr === b.value
                      ? 'bg-primary-95 border-light-primary text-light-primary'
                      : 'bg-light-surface-container-low border-transparent text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
            <input
              id="disc-budget"
              type="number"
              min={5000}
              max={5000000}
              step={1000}
              value={budgetInr}
              onChange={(e) => setBudgetInr(Math.max(5000, Number(e.target.value) || 5000))}
              className="px-3 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest font-mono text-xs text-light-on-surface tabular-nums"
            />
          </div>

          {/* Travel Duration Selector */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="disc-days" className="text-xs font-semibold text-light-on-surface">
                Travel Duration
              </label>
              <span className="font-mono text-xs font-semibold text-light-primary tabular-nums">
                {days} {days === 1 ? 'day' : 'days'}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DURATION_PRESETS.map((d) => (
                <button
                  key={d.value}
                  type="button"
                  onClick={() => setDays(d.value)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap ${
                    days === d.value
                      ? 'bg-primary-95 border-light-primary text-light-primary'
                      : 'bg-light-surface-container-low border-transparent text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
            <input
              id="disc-days"
              type="number"
              min={1}
              max={30}
              value={days}
              onChange={(e) => setDays(Math.min(30, Math.max(1, Number(e.target.value) || 1)))}
              className="px-3 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest font-mono text-xs text-light-on-surface tabular-nums"
            />
          </div>

          {/* Travellers & Domestic/International */}
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-light-on-surface">
              Region Scope & Travellers
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(['Either', 'Domestic', 'International'] as const).map((sc) => (
                <button
                  key={sc}
                  type="button"
                  onClick={() => setScope(sc)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap ${
                    scope === sc
                      ? 'bg-primary-95 border-light-primary text-light-primary'
                      : 'bg-light-surface-container-low border-transparent text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {sc === 'Either' ? 'Domestic & Global' : sc}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="disc-travelers" className="text-xs text-light-on-surface-variant">
                Travellers:
              </label>
              <input
                id="disc-travelers"
                type="number"
                min={1}
                max={20}
                value={travelers}
                onChange={(e) =>
                  setTravelers(Math.min(20, Math.max(1, Number(e.target.value) || 1)))
                }
                className="w-24 px-3 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest font-mono text-xs text-light-on-surface tabular-nums"
              />
            </div>
          </div>
        </div>

        {/* Row 3: Travel Personality Selections */}
        <div className="flex flex-col gap-2.5 pt-4 border-t border-light-outline-variant/40">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-xs font-semibold text-light-on-surface">
              Travel Personality Preferences (select any that match your trip mood)
            </span>
            <span className="text-xs text-light-on-surface-variant">
              Used by Travel Personality Agent to rank destinations
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            {TRAVEL_PERSONALITY_OPTIONS.map((opt) => {
              const active = selectedTraits.includes(opt.trait);
              return (
                <button
                  key={opt.trait}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleTrait(opt.trait)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                    active
                      ? 'bg-primary-95 border-light-primary text-light-primary'
                      : 'bg-light-surface-container-low border-transparent text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  <span className="material-symbols-outlined text-base" aria-hidden="true">
                    {opt.icon}
                  </span>
                  <span>{opt.trait}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Submit Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <span className="text-xs text-light-on-surface-variant">
            Prices are labeled estimated in INR · Distances calculated from verified coordinates
          </span>
          <div className="flex flex-wrap items-center gap-2.5">
            {discoveryResult && (
              <button
                type="button"
                disabled={discoverLoading}
                onClick={() => void runDiscoveryPipeline({ forceRefresh: true })}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-md border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <span className="material-symbols-outlined text-base" aria-hidden="true">
                  refresh
                </span>
                <span>Regenerate</span>
              </button>
            )}
            <button
              type="button"
              disabled={discoverLoading}
              onClick={() => void runDiscoveryPipeline({ useReferenceCatalog: true })}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-md border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <span className="material-symbols-outlined text-base" aria-hidden="true">
                menu_book
              </span>
              <span>Reference Atlas (Non-AI)</span>
            </button>
            <button
              type="submit"
              disabled={discoverLoading}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-light-primary text-light-on-primary text-sm font-semibold hover:bg-light-primary-container transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <span className="material-symbols-outlined text-lg" aria-hidden="true">
                travel_explore
              </span>
              <span>
                {discoverLoading ? 'Finding Destinations...' : 'Discover Destinations'}
              </span>
            </button>
          </div>
        </div>
      </form>

      {/* Loading Skeleton */}
      {discoverLoading && (
        <TabSkeleton
          label="Running Travel Personality & Destination Discovery agents..."
          columns={3}
        />
      )}

      {/* Honest Error Recovery (with opt-in Offline Reference Explorer) */}
      {discoverError && !discoverLoading && (
        <TabErrorOrEmpty
          title="AI Destination Discovery Could Not Complete"
          message={discoverError}
          onRetry={() => void runDiscoveryPipeline({ forceRefresh: true })}
          retryLabel="Retry AI Discovery"
          alternatives={[
            {
              label: 'Browse Reference Destination Atlas (Non-AI)',
              onClick: () => void runDiscoveryPipeline({ useReferenceCatalog: true }),
            },
          ]}
        />
      )}

      {/* Travel Personality Profile Card */}
      {personalityProfile && !discoverLoading && (
        <section
          aria-labelledby="personality-profile-heading"
          className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-5 shadow-sm flex flex-col gap-3"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <span className="text-xs font-semibold text-light-secondary">
                {personalityProfile.sourceLabel} · {personalityProfile.idealTripPacing}
              </span>
              <h2
                id="personality-profile-heading"
                className="text-lg font-bold text-light-on-surface mt-0.5"
              >
                {personalityProfile.personaTitle}
              </h2>
            </div>
            <span className="text-xs text-light-on-surface-variant">
              Themes: {personalityProfile.dominantThemes.join(' · ')}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-light-on-surface-variant leading-relaxed">
            {personalityProfile.profileSummary}
          </p>
          <ExpandableDetails summary="View Ranking Criteria & Avoidances">
            <p>
              <strong className="text-light-on-surface">Ranking Priorities:</strong>{' '}
              {personalityProfile.rankingPriorities.join(' · ')}
            </p>
            <p>
              <strong className="text-light-on-surface">Mismatches Avoided:</strong>{' '}
              {personalityProfile.whatToAvoid}
            </p>
          </ExpandableDetails>
        </section>
      )}

      {/* Comparison Sticky Selection Toolbar */}
      {compareSelection.length > 0 && (
        <section
          aria-label="Destination comparison selection"
          className="bg-light-surface-container-lowest border border-light-primary/60 rounded-xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-light-on-surface">
              Selected for Comparison ({compareSelection.length} / 4):{' '}
              <span className="text-light-primary">{compareSelection.join(' · ')}</span>
            </span>
            {compareHint && (
              <span className="text-xs font-medium text-light-secondary">{compareHint}</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCompareSelection([]);
                setCompareResult(null);
              }}
              className="px-3 py-1.5 rounded-md border border-light-outline-variant text-xs font-semibold text-light-on-surface-variant hover:text-light-on-surface whitespace-nowrap"
            >
              Clear
            </button>
            <button
              type="button"
              disabled={compareSelection.length < 2 || compareLoading}
              onClick={() => void handleRunComparison()}
              className="px-4 py-1.5 rounded-md bg-light-secondary text-light-on-secondary text-xs font-semibold hover:bg-light-secondary-container hover:text-light-on-secondary-container disabled:opacity-50 whitespace-nowrap"
            >
              {compareLoading
                ? 'Comparing...'
                : `Compare ${compareSelection.length} Destinations`}
            </button>
          </div>
        </section>
      )}

      {/* Destination Comparison Matrix */}
      {(compareLoading || compareError || compareResult) && (
        <DestinationComparisonPanel
          comparison={compareResult}
          loading={compareLoading}
          error={compareError}
          onRetry={() => void handleRunComparison()}
          onClearSelection={() => {
            setCompareResult(null);
            setCompareError(null);
          }}
          onSimulateDestination={(name) => handleSimulateName(name)}
        />
      )}

      {/* Recommended Destination Cards Grid */}
      {discoveryResult && !discoverLoading && (
        <section aria-labelledby="recommended-dests-heading" className="flex flex-col gap-4">
          {saveCardError && (
            <div
              role="alert"
              className="rounded-xl bg-light-error-container text-light-on-error-container px-4 py-3 text-xs sm:text-sm font-medium"
            >
              {saveCardError}
            </div>
          )}
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2
                id="recommended-dests-heading"
                className="text-xl font-bold text-light-on-surface"
              >
                Recommended Destinations ({discoveryResult.destinations.length})
              </h2>
              <p className="text-xs text-light-on-surface-variant mt-0.5">
                {discoveryResult.budgetGuidanceNote} · {discoveryResult.sourceAttribution}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
            {discoveryResult.destinations.map((card) => {
              const isSelectedForCompare = compareSelection.includes(card.name);
              const isSaved =
                savedLocalIds.has(card.id) ||
                savedTripTitles.has(`${origin} → ${card.name}`);

              return (
                <article
                  key={card.id}
                  className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl overflow-hidden shadow-sm flex flex-col justify-between"
                >
                  <div>
                    <div className="relative">
                      <DestinationImage
                        imageKey={card.imageKey}
                        alt={`${card.name} destination`}
                        className="w-full h-44 object-cover"
                      />
                    </div>

                    <div className="p-5 flex flex-col gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-light-primary">
                          <span>{card.regionOrCountry}</span>
                          <span aria-hidden="true">·</span>
                          <span>{card.scope}</span>
                        </div>
                        <h3 className="text-lg font-bold text-light-on-surface mt-0.5 text-balance">
                          {card.name}
                        </h3>
                        <p className="text-xs text-light-on-surface-variant leading-relaxed mt-1">
                          {card.shortDescription}
                        </p>
                      </div>

                      {/* Budget & Duration Transparency */}
                      <div className="pt-3 border-t border-light-outline-variant/40 flex flex-col gap-1.5 text-xs">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-light-on-surface-variant">Est. Trip Budget</span>
                          <span className="font-mono font-semibold text-light-on-surface tabular-nums text-right">
                            {card.estimatedBudgetRangeInr}
                          </span>
                        </div>
                        <span
                          className={`text-[11px] font-semibold ${
                            card.withinStatedBudget
                              ? 'text-light-primary'
                              : 'text-light-secondary'
                          }`}
                        >
                          {card.budgetDifferenceNote}
                        </span>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-light-on-surface-variant">Suitable Duration</span>
                          <span className="font-mono font-semibold text-light-on-surface tabular-nums">
                            {card.suitableDurationLabel}
                          </span>
                        </div>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-light-on-surface-variant">From {origin}</span>
                          <span className="font-mono text-light-on-surface-variant tabular-nums text-right">
                            {card.distanceVerificationLabel}
                          </span>
                        </div>
                      </div>

                      {/* Reasons for Recommendation */}
                      <div className="pt-3 border-t border-light-outline-variant/40 flex flex-col gap-1 text-xs">
                        <span className="font-semibold text-light-on-surface">
                          Why Recommended for You
                        </span>
                        <ul className="list-disc pl-4 text-light-on-surface-variant space-y-0.5">
                          {card.personalityMatchReasons.slice(0, 3).map((reason, rIdx) => (
                            <li key={rIdx}>{reason}</li>
                          ))}
                        </ul>
                      </div>

                      <ExpandableDetails summary="Highlights, Season & Travel Time">
                        <p>
                          <strong className="text-light-on-surface">Highlights:</strong>{' '}
                          {card.highlights.join(' · ')}
                        </p>
                        <p>
                          <strong className="text-light-on-surface">Transit Estimate:</strong>{' '}
                          {card.estimatedTravelTime}
                        </p>
                        <p>
                          <strong className="text-light-on-surface">Seasonal Fit:</strong>{' '}
                          {card.seasonalFitNote} (Best: {card.bestTravelMonths})
                        </p>
                        <p>{card.verificationStatus}</p>
                      </ExpandableDetails>
                    </div>
                  </div>

                  {/* Card Actions */}
                  <div className="p-4 pt-3 border-t border-light-outline-variant/40 flex flex-col gap-2">
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        aria-pressed={isSelectedForCompare}
                        onClick={() => toggleCompareDestination(card.name)}
                        className={`py-1.5 px-2 rounded-md text-[11px] font-semibold border transition-colors whitespace-nowrap ${
                          isSelectedForCompare
                            ? 'bg-primary-95 border-light-primary text-light-primary'
                            : 'border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface'
                        }`}
                      >
                        {isSelectedForCompare ? '✓ Compare' : '+ Compare'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleInspectAlternatives(card.name)}
                        className="py-1.5 px-2 rounded-md border border-light-outline-variant text-[11px] font-semibold text-light-on-surface-variant hover:text-light-on-surface whitespace-nowrap"
                      >
                        Alternatives
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleInspectSeasonal(card.name)}
                        className="py-1.5 px-2 rounded-md border border-light-outline-variant text-[11px] font-semibold text-light-on-surface-variant hover:text-light-on-surface whitespace-nowrap"
                      >
                        Season ({month.slice(0, 3)})
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={savingId === card.id || isSaved}
                        onClick={() => void handleSaveCard(card)}
                        className={`py-2 px-3 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap ${
                          isSaved
                            ? 'bg-light-surface-container border-light-primary text-light-primary'
                            : 'border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low'
                        }`}
                      >
                        {savingId === card.id
                          ? 'Saving...'
                          : isSaved
                          ? 'Saved in My Trips'
                          : 'Save to My Trips'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSimulateName(card.name, card)}
                        className="py-2 px-3 rounded-md bg-light-primary text-light-on-primary text-xs font-semibold hover:bg-light-primary-container transition-colors whitespace-nowrap"
                      >
                        Simulate Trip
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Alternative Destination Agent Results */}
      {(altTarget || altLoading || altError || altResult) && (
        <AlternativesSection
          result={altResult}
          loading={altLoading}
          error={altError}
          onRetry={() => altTarget && void handleInspectAlternatives(altTarget)}
          onClose={() => {
            setAltTarget(null);
            setAltResult(null);
            setAltError(null);
          }}
          onSelectForCompare={(name) => toggleCompareDestination(name)}
          onSimulateAlternative={(name) => handleSimulateName(name)}
        />
      )}

      {/* Seasonal Travel Agent Results */}
      {(seasonalTarget || seasonalLoading || seasonalError || seasonalResult) && (
        <SeasonalSection
          result={seasonalResult}
          loading={seasonalLoading}
          error={seasonalError}
          onRetry={() => seasonalTarget && void handleInspectSeasonal(seasonalTarget)}
          onClose={() => {
            setSeasonalTarget(null);
            setSeasonalResult(null);
            setSeasonalError(null);
          }}
        />
      )}
    </div>
  );
}
