import { useMemo, useState } from 'react';
import {
  buildCostTransparency,
  getBudgetRecommendations,
  getPlacesRecommendations,
} from '../../lib/tripRecommendations';
import type {
  AgentTabState,
  AttractionFilterTag,
  BudgetAgentData,
  BudgetTierPlan,
  ItineraryAgentData,
  PlaceItem,
  PlacesAgentData,
  PreferenceFocus,
  TripPlan,
} from '../../types/trip';
import {
  AlternativesFallbackPanel,
  CostTransparencyMeta,
  ExpandableDetails,
  SmartRecommendationsGrid,
  TabErrorOrEmpty,
  TabSkeleton,
  VerificationLabel,
} from './SharedResultsUI';

/* ---------------- ATTRACTIONS PANEL ---------------- */
const ATTRACTION_FILTERS: Array<'All' | AttractionFilterTag> = [
  'All',
  'Free',
  'Paid',
  'Nature',
  'History',
  'Culture',
  'Adventure',
  'Family-friendly',
  'Less crowded',
];

function inferTags(place: PlaceItem, isHiddenGem: boolean): AttractionFilterTag[] {
  if (place.categoryTags && place.categoryTags.length > 0) return place.categoryTags;
  const tags: AttractionFilterTag[] = [];
  const feeLower = place.entryFeeInr.toLowerCase();
  if (feeLower.includes('free')) tags.push('Free');
  else tags.push('Paid');
  const txt = `${place.name} ${place.description}`.toLowerCase();
  if (txt.includes('garden') || txt.includes('lake') || txt.includes('valley') || txt.includes('park')) {
    tags.push('Nature');
  }
  if (txt.includes('fort') || txt.includes('palace') || txt.includes('ruins') || txt.includes('mughal')) {
    tags.push('History');
  }
  if (txt.includes('temple') || txt.includes('bazaar') || txt.includes('museum') || txt.includes('heritage')) {
    tags.push('Culture');
  }
  if (isHiddenGem) tags.push('Less crowded');
  return tags;
}

export function PlacesPanel({
  trip,
  state,
  preferences,
  onRetry,
}: {
  trip: TripPlan;
  state: AgentTabState;
  preferences: PreferenceFocus[];
  onRetry: () => void;
}) {
  const [activeFilter, setActiveFilter] = useState<'All' | AttractionFilterTag>('All');
  const [selectedMapPlace, setSelectedMapPlace] = useState<string | null>(null);
  const data: PlacesAgentData | null = trip.simulationData.places;

  const allPlacesWithMeta = useMemo(() => {
    if (!data) return [];
    const majors = (data.majorAttractions ?? []).map((p, i) => ({
      place: p,
      isHidden: false,
      tags: inferTags(p, false),
      coords: p.approxMapCoords ?? {
        x: 22 + ((i * 19) % 58),
        y: 25 + ((i * 23) % 50),
        zone: 'Central Circuit',
      },
    }));
    const gems = (data.hiddenGems ?? []).map((p, i) => ({
      place: p,
      isHidden: true,
      tags: inferTags(p, true),
      coords: p.approxMapCoords ?? {
        x: 18 + (((i + 2) * 21) % 64),
        y: 22 + (((i + 1) * 29) % 55),
        zone: 'Outskirts',
      },
    }));
    return [...majors, ...gems];
  }, [data]);

  const filtered = useMemo(() => {
    const base =
      activeFilter === 'All'
        ? allPlacesWithMeta
        : allPlacesWithMeta.filter((item) => item.tags.includes(activeFilter));

    if (preferences.length === 0) return base;
    return [...base].sort((a, b) => {
      let scoreA = 0;
      let scoreB = 0;
      if (preferences.includes('lowest-cost')) {
        if (a.place.entryFeeInr.toLowerCase().includes('free')) scoreA += 3;
        if (b.place.entryFeeInr.toLowerCase().includes('free')) scoreB += 3;
      }
      if (preferences.includes('family-friendly')) {
        if (a.tags.includes('Family-friendly')) scoreA += 3;
        if (b.tags.includes('Family-friendly')) scoreB += 3;
      }
      return scoreB - scoreA;
    });
  }, [allPlacesWithMeta, activeFilter, preferences]);

  if (state.status === 'loading') {
    return (
      <TabSkeleton label="Preparing Attractions: historical sites, nature spots, cultural gems & entry fees..." />
    );
  }

  if (state.status === 'error') {
    return (
      <TabErrorOrEmpty
        title="Attractions unavailable"
        message={
          state.error || 'We could not load sightseeing recommendations. You can retry just this section.'
        }
        onRetry={onRetry}
      />
    );
  }

  if (!data || allPlacesWithMeta.length === 0) {
    return (
      <TabErrorOrEmpty
        title="No attractions returned"
        message="The attractions planner returned an empty list. Try running just this section again."
        onRetry={onRetry}
      />
    );
  }

  const majorsFiltered = filtered.filter((item) => !item.isHidden);
  const gemsFiltered = filtered.filter((item) => item.isHidden);
  const freeCount = allPlacesWithMeta.filter((x) =>
    x.place.entryFeeInr.toLowerCase().includes('free')
  ).length;
  const paidCount = allPlacesWithMeta.length - freeCount;
  const recCards = getPlacesRecommendations(data, preferences);

  const availableAlternativeTags = ATTRACTION_FILTERS.filter(
    (tag): tag is AttractionFilterTag =>
      tag !== 'All' &&
      tag !== activeFilter &&
      allPlacesWithMeta.some((item) => item.tags.includes(tag))
  ).slice(0, 3);

  return (
    <div className="flex flex-col gap-6">
      {/* 1. QUICK ATTRACTIONS COMPARISON AT TOP */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-light-on-surface">
            Quick Sightseeing Overview ({allPlacesWithMeta.length} Places)
          </h2>
          <span className="text-xs text-light-on-surface-variant">
            Entry fees are per person estimates (excludes optional guides &amp; camera tickets)
          </span>
        </div>

        <div className="w-full overflow-x-auto bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl shadow-sm">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant">
                  Attraction Group
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant">
                  Count
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant">
                  Best Time Window
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant text-right">
                  Fee Mix
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/50">
              <tr className="hover:bg-light-surface-container-low/50">
                <td className="px-4 py-3 text-sm font-semibold text-light-on-surface">
                  Major Attractions
                </td>
                <td className="px-4 py-3 font-mono text-xs text-light-on-surface tabular-nums">
                  {data.majorAttractions.length} spots
                </td>
                <td className="px-4 py-3 text-xs text-light-on-surface-variant">
                  {data.majorAttractions[0]?.bestTimeToVisit || 'Morning hours'}
                </td>
                <td className="px-4 py-3 text-xs text-light-on-surface-variant text-right">
                  {paidCount} paid · {freeCount} free total
                </td>
              </tr>
              <tr className="hover:bg-light-surface-container-low/50">
                <td className="px-4 py-3 text-sm font-semibold text-light-on-surface">
                  Hidden Gems &amp; Quiet Spots
                </td>
                <td className="px-4 py-3 font-mono text-xs text-light-on-surface tabular-nums">
                  {data.hiddenGems.length} spots
                </td>
                <td className="px-4 py-3 text-xs text-light-on-surface-variant">
                  {data.hiddenGems[0]?.bestTimeToVisit || 'Early morning / Sunset'}
                </td>
                <td className="px-4 py-3 text-xs text-light-on-surface-variant text-right">
                  Lower crowd density
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. SMART ATTRACTIONS RECOMMENDATIONS */}
      {recCards.length > 0 && (
        <SmartRecommendationsGrid heading="Smart Sightseeing Picks" cards={recCards} />
      )}

      {/* Interactive Spatial Zone Map */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-light-on-surface">
              {trip.destination} Attractions Zone Map
            </h2>
            <p className="text-xs text-light-on-surface-variant">
              Relative layout (click a pin to highlight). Teal = major highlight, Saffron = hidden gem.
            </p>
          </div>
          {selectedMapPlace && (
            <button
              type="button"
              onClick={() => setSelectedMapPlace(null)}
              className="text-xs font-semibold text-light-primary hover:underline"
            >
              Clear selection
            </button>
          )}
        </div>

        <svg
          viewBox="0 0 600 220"
          role="img"
          aria-label={`Schematic map of attractions in ${trip.destination}`}
          className="w-full h-52 rounded-lg bg-light-surface-container-low border border-light-outline-variant/40"
        >
          <line x1="300" y1="15" x2="300" y2="205" stroke="#BDC9C6" strokeDasharray="4 4" />
          <line x1="20" y1="110" x2="580" y2="110" stroke="#BDC9C6" strokeDasharray="4 4" />
          <text x="300" y="24" textAnchor="middle" fontSize="10" fill="#6E7977">
            North
          </text>
          <text x="300" y="208" textAnchor="middle" fontSize="10" fill="#6E7977">
            South
          </text>
          <text x="24" y="106" fontSize="10" fill="#6E7977">
            West
          </text>
          <text x="576" y="106" textAnchor="end" fontSize="10" fill="#6E7977">
            East
          </text>

          {filtered.map((item) => {
            const cx = Math.round((item.coords.x / 100) * 520 + 40);
            const cy = Math.round((item.coords.y / 100) * 165 + 28);
            const isSelected = selectedMapPlace === item.place.name;
            return (
              <g
                key={item.place.name}
                className="cursor-pointer"
                onClick={() => setSelectedMapPlace(item.place.name)}
              >
                <circle
                  cx={cx}
                  cy={cy}
                  r={isSelected ? 10 : 7}
                  fill={item.isHidden ? '#A73A00' : '#005C55'}
                  stroke="#FFFFFF"
                  strokeWidth="2"
                />
                <text
                  x={cx}
                  y={cy - 11}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight={isSelected ? '700' : '500'}
                  fill="#181C1C"
                >
                  {item.place.name.slice(0, 22)}
                </text>
              </g>
            );
          })}
        </svg>
      </section>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Attraction filters">
        {ATTRACTION_FILTERS.map((f) => {
          const active = activeFilter === f;
          return (
            <button
              key={f}
              type="button"
              aria-pressed={active}
              onClick={() => setActiveFilter(f)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                active
                  ? 'bg-primary-95 text-light-primary border border-light-primary/40'
                  : 'bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              {f}
            </button>
          );
        })}
      </div>

      {/* Filtered Cards or Smart Alternatives */}
      {filtered.length === 0 ? (
        <AlternativesFallbackPanel
          title={`No Attractions Match "${activeFilter}"`}
          explanation="None of the current sights match this specific filter. Choose one of the matching interest filters below or show all attractions:"
          suggestions={availableAlternativeTags.map((tag) => ({
            label: `${tag} Places`,
            detail: `Explore ${allPlacesWithMeta.filter((i) => i.tags.includes(tag)).length} matching places in ${trip.destination}.`,
            actionLabel: `Show ${tag}`,
            onAction: () => setActiveFilter(tag),
          }))}
          onRetry={() => setActiveFilter('All')}
          retryLabel="Show All Attractions"
        />
      ) : (
        <div className="flex flex-col gap-8">
          {[
            { label: 'Major Attractions', items: majorsFiltered },
            { label: 'Hidden Gems & Quiet Spots', items: gemsFiltered },
          ].map(
            (section) =>
              section.items.length > 0 && (
                <section key={section.label} className="flex flex-col gap-3">
                  <h2 className="text-lg font-semibold text-light-on-surface">{section.label}</h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {section.items.map(({ place, tags, coords }, idx) => {
                      const highlighted = selectedMapPlace === place.name;
                      const costSpec = buildCostTransparency('attraction', {
                        verificationStatus: place.verificationStatus,
                      });
                      return (
                        <article
                          key={`${place.name}-${idx}`}
                          className={`bg-light-surface-container-lowest rounded-xl p-5 shadow-sm flex flex-col justify-between gap-3 transition-colors ${
                            highlighted
                              ? 'border-2 border-light-primary'
                              : 'border border-light-outline-variant/60'
                          }`}
                        >
                          <div className="flex flex-col gap-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="text-base font-semibold text-light-on-surface text-balance">
                                {place.name}
                              </h3>
                              <span className="text-xs font-semibold text-light-primary whitespace-nowrap shrink-0">
                                {place.timeNeeded}
                              </span>
                            </div>
                            <p className="text-xs text-light-on-surface-variant">
                              {place.subAgentCategory || coords.zone} · {tags.join(' · ')}
                            </p>
                            <p className="text-sm text-light-on-surface-variant leading-relaxed">
                              {place.description}
                            </p>
                          </div>

                          <div className="pt-2 border-t border-light-outline-variant/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="text-light-on-surface-variant">
                              Best: <strong className="text-light-on-surface">{place.bestTimeToVisit}</strong>
                            </span>
                            <span className="font-mono font-semibold text-light-on-surface tabular-nums">
                              Entry: {place.entryFeeInr}
                            </span>
                          </div>

                          <CostTransparencyMeta spec={costSpec} compact />

                          <ExpandableDetails summary="View More Details">
                            <CostTransparencyMeta spec={costSpec} />
                            {place.openingHours && (
                              <p>
                                <strong>Hours:</strong> {place.openingHours} (
                                {place.openingHoursStatus || 'unverified'})
                              </p>
                            )}
                            {place.distanceAndAccessibility && (
                              <p>
                                <strong>Distance &amp; Access:</strong>{' '}
                                {place.distanceAndAccessibility}
                              </p>
                            )}
                            {place.crowdLevel && (
                              <p>
                                <strong>Crowd Level:</strong> {place.crowdLevel}
                              </p>
                            )}
                            <VerificationLabel
                              status={place.verificationStatus || 'AI Estimate'}
                              sourceName={place.sourceName}
                              lastChecked={place.lastChecked}
                            />
                          </ExpandableDetails>
                        </article>
                      );
                    })}
                  </div>
                </section>
              )
          )}
        </div>
      )}

      {(data.openingHoursAdvisory || data.accessibilityOverview) && (
        <ExpandableDetails summary="View More Details (destination hours & accessibility notes)">
          {data.openingHoursAdvisory && (
            <p>
              <strong className="text-light-on-surface">Opening Hours Advisory: </strong>
              {data.openingHoursAdvisory}
            </p>
          )}
          {data.accessibilityOverview && (
            <p>
              <strong className="text-light-on-surface">Distance &amp; Accessibility: </strong>
              {data.accessibilityOverview}
            </p>
          )}
        </ExpandableDetails>
      )}
    </div>
  );
}

/* ---------------- ITINERARY PANEL ---------------- */
export function ItineraryPanel({
  trip,
  state,
  onRetry,
  onRegenerateDay,
  regeneratingDay,
  dayRegenError,
}: {
  trip: TripPlan;
  state: AgentTabState;
  onRetry: () => void;
  onRegenerateDay: (dayNumber: number) => void;
  regeneratingDay: number | null;
  dayRegenError: string | null;
}) {
  const [viewMode, setViewMode] = useState<'timeline' | 'summary'>('timeline');
  const data: ItineraryAgentData | null = trip.simulationData.itinerary;

  if (state.status === 'loading') {
    return (
      <TabSkeleton
        label={`Preparing route-optimized ${trip.days}-day schedule with conflict checks & backups...`}
        columns={2}
      />
    );
  }

  if (state.status === 'error') {
    return (
      <TabErrorOrEmpty
        title="Itinerary unavailable"
        message={
          state.error || 'We could not build the day-by-day itinerary. You can retry just this section.'
        }
        onRetry={onRetry}
      />
    );
  }

  if (!data || data.days.length === 0) {
    return (
      <TabErrorOrEmpty
        title="No itinerary days returned"
        message="The itinerary planner returned an empty schedule. Try running just this section again."
        onRetry={onRetry}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* 1. QUICK DAY-BY-DAY COMPARISON STRIP */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-light-on-surface">
            Quick Day-by-Day Comparison
          </h2>
          <span className="text-xs text-light-on-surface-variant">
            Click a day row to jump directly · edit any individual day without regenerating the whole trip
          </span>
        </div>

        <div className="w-full overflow-x-auto bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl shadow-sm">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant">
                  Day
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant">
                  Focus
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant">
                  Planned Stops
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant text-right">
                  Est. Day Activity Cost
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/50">
              {data.days.map((d) => (
                <tr
                  key={d.dayNumber}
                  onClick={() => {
                    document
                      .getElementById(`itinerary-day-${d.dayNumber}`)
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="hover:bg-light-surface-container-low/60 cursor-pointer transition-colors"
                >
                  <td className="px-4 py-3 text-sm font-semibold text-light-primary whitespace-nowrap">
                    Day {d.dayNumber}
                  </td>
                  <td className="px-4 py-3 text-xs text-light-on-surface">{d.dayTitle}</td>
                  <td className="px-4 py-3 font-mono text-xs text-light-on-surface-variant tabular-nums whitespace-nowrap">
                    {d.stops?.length ? `${d.stops.length} stops` : '3 blocks'}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs font-medium text-light-on-surface text-right tabular-nums whitespace-nowrap">
                    {d.estimatedDayCostInr || 'Included in trip budget'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {dayRegenError && (
        <div
          role="alert"
          className="rounded-xl bg-light-error-container text-light-on-error-container px-4 py-3 text-xs font-medium"
        >
          {dayRegenError}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-lg bg-light-surface-container-low border border-light-outline-variant/60">
          <button
            type="button"
            onClick={() => setViewMode('timeline')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              viewMode === 'timeline'
                ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                : 'text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            Detailed Stops
          </button>
          <button
            type="button"
            onClick={() => setViewMode('summary')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              viewMode === 'summary'
                ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                : 'text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            Morning / Afternoon / Evening
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-5">
        {data.days.map((day) => {
          const isRegeneratingThis = regeneratingDay === day.dayNumber;
          const hasStops = Array.isArray(day.stops) && day.stops.length > 0;

          return (
            <article
              key={day.dayNumber}
              id={`itinerary-day-${day.dayNumber}`}
              className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col gap-4"
            >
              <header className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-light-outline-variant/40">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-light-secondary">
                    <span>Day {day.dayNumber}</span>
                    {day.estimatedDayCostInr && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-light-on-surface tabular-nums">
                          Est. {day.estimatedDayCostInr} (activities &amp; local transit · per day)
                        </span>
                      </>
                    )}
                  </div>
                  <h3 className="text-lg font-semibold text-light-on-surface mt-0.5">
                    {day.dayTitle}
                  </h3>
                </div>

                <button
                  type="button"
                  disabled={regeneratingDay !== null}
                  onClick={() => onRegenerateDay(day.dayNumber)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-60 whitespace-nowrap"
                >
                  <span
                    className={`material-symbols-outlined text-sm ${
                      isRegeneratingThis ? 'animate-spin' : ''
                    }`}
                    aria-hidden="true"
                  >
                    refresh
                  </span>
                  <span>
                    {isRegeneratingThis
                      ? `Regenerating Day ${day.dayNumber}...`
                      : `Regenerate Day ${day.dayNumber}`}
                  </span>
                </button>
              </header>

              {viewMode === 'timeline' && hasStops ? (
                <div className="flex flex-col gap-3">
                  {day.stops!.map((stop, sIdx) => (
                    <div
                      key={`${day.dayNumber}-stop-${sIdx}`}
                      className="rounded-lg bg-light-surface-container-low/70 p-4 flex flex-col gap-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-light-primary tabular-nums">
                            {stop.timeOfVisit}
                          </span>
                          <span className="text-sm font-semibold text-light-on-surface">
                            {stop.attraction}
                          </span>
                        </div>
                        <span className="font-mono text-xs font-medium text-light-on-surface tabular-nums">
                          {stop.estimatedActivityCostInr} (Estimated · excludes meals)
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-light-on-surface-variant">
                        <span>Duration: {stop.estimatedTimeRequired}</span>
                        <span>Next transfer: {stop.distanceToNext}</span>
                        <span>Transport: {stop.suggestedTransport}</span>
                      </div>

                      <ExpandableDetails summary="View More Details (meal break & backup)">
                        <p>
                          <strong>Meal Break:</strong> {stop.mealBreak}
                        </p>
                        <p>
                          <strong>Alternative Activity:</strong> {stop.alternativeActivity}
                        </p>
                        <VerificationLabel status={stop.verificationStatus} />
                      </ExpandableDetails>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm text-light-on-surface-variant leading-relaxed">
                  <div>
                    <strong className="block text-light-on-surface mb-1">Morning</strong>
                    {day.morning}
                  </div>
                  <div>
                    <strong className="block text-light-on-surface mb-1">Afternoon</strong>
                    {day.afternoon}
                  </div>
                  <div>
                    <strong className="block text-light-on-surface mb-1">Evening</strong>
                    {day.evening}
                  </div>
                </div>
              )}

              {(day.routeOptimizationNote || day.conflictCheckNote || day.weatherNote) && (
                <ExpandableDetails summary="View More Details (route clustering, conflicts & weather)">
                  {day.routeOptimizationNote && (
                    <p>
                      <strong>Route Clustering:</strong> {day.routeOptimizationNote}
                    </p>
                  )}
                  {day.conflictCheckNote && (
                    <p>
                      <strong>Conflict Check:</strong> {day.conflictCheckNote}
                    </p>
                  )}
                  {day.weatherNote && (
                    <p>
                      <strong>Weather:</strong> {day.weatherNote}
                    </p>
                  )}
                </ExpandableDetails>
              )}
            </article>
          );
        })}
      </div>

      {(data.routeOptimizationSummary ||
        data.conflictDetectionSummary ||
        data.weatherPlanningNote) && (
        <ExpandableDetails summary="View More Details (trip-wide route, conflict & weather checks)">
          {data.routeOptimizationSummary && (
            <p>
              <strong className="text-light-on-surface">Route Optimization: </strong>
              {data.routeOptimizationSummary}
            </p>
          )}
          {data.conflictDetectionSummary && (
            <p>
              <strong className="text-light-on-surface">Schedule Conflict Check: </strong>
              {data.conflictDetectionSummary}
            </p>
          )}
          {data.weatherPlanningNote && (
            <p>
              <strong className="text-light-on-surface">Weather Note: </strong>
              {data.weatherPlanningNote}
            </p>
          )}
        </ExpandableDetails>
      )}
    </div>
  );
}

/* ---------------- BUDGET PANEL ---------------- */
type BudgetSubTab = 'overview' | 'matrix' | 'savings';

export function BudgetPanel({
  trip,
  state,
  preferences,
  onRetry,
  onRecalculateBudget,
}: {
  trip: TripPlan;
  state: AgentTabState;
  preferences: PreferenceFocus[];
  onRetry: () => void;
  onRecalculateBudget: () => void;
}) {
  const [subTab, setSubTab] = useState<BudgetSubTab>('overview');
  const [selectedTierName, setSelectedTierName] = useState<'Budget' | 'Comfortable' | 'Premium'>(
    trip.budgetTier === 'Budget'
      ? 'Budget'
      : trip.budgetTier === 'Luxury'
      ? 'Premium'
      : 'Comfortable'
  );

  const data: BudgetAgentData | null = trip.simulationData.budget;

  if (state.status === 'loading') {
    return (
      <TabSkeleton label="Calculating Budget breakdown: transport, stay, food, sights, shopping & 10–15% buffer..." />
    );
  }

  if (state.status === 'error') {
    return (
      <TabErrorOrEmpty
        title="Budget breakdown unavailable"
        message={
          state.error || 'We could not calculate the trip budget. You can retry just this section.'
        }
        onRetry={onRetry}
      />
    );
  }

  if (!data || data.tiers.length === 0) {
    return (
      <TabErrorOrEmpty
        title="No budget tiers returned"
        message="The budget calculator returned an empty breakdown. Try running just this section again."
        onRetry={onRetry}
      />
    );
  }

  const activeTier: BudgetTierPlan =
    data.tiers.find((t) => t.tierName === selectedTierName) ?? data.tiers[0];

  const targetBudget = data.userTargetBudgetInr ?? trip.totalBudgetInr;
  const computedDelta =
    targetBudget && activeTier.estimatedMidpointInr
      ? targetBudget - activeTier.estimatedMidpointInr
      : null;

  const recCards = getBudgetRecommendations(data, preferences, trip);
  const overallCostSpec = buildCostTransparency('budget', {
    travelers: trip.travelers,
    days: trip.days,
    verificationStatus: 'Estimated (AI estimate)',
  });

  return (
    <div className="flex flex-col gap-6">
      {/* 1. QUICK TIER COMPARISON TABLE AT TOP */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-light-on-surface">
            Quick Budget Tier Comparison
          </h2>
          <span className="text-xs text-light-on-surface-variant">
            Click any tier row to inspect its category breakdown
          </span>
        </div>

        <div className="w-full overflow-x-auto bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl shadow-sm">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant">
                  Tier
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant">
                  Total ({trip.travelers} {trip.travelers === 1 ? 'person' : 'people'})
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant">
                  Per Person
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant">
                  Per Day
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant">
                  Buffer Included
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/50">
              {data.tiers.map((tier) => {
                const isSelected = activeTier.tierName === tier.tierName;
                return (
                  <tr
                    key={tier.tierName}
                    onClick={() => setSelectedTierName(tier.tierName)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-primary-95/35' : 'hover:bg-light-surface-container-low/50'
                    }`}
                  >
                    <td className="px-4 py-3 text-sm font-semibold text-light-primary whitespace-nowrap">
                      {tier.tierName} {isSelected ? '(Active)' : ''}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-light-on-surface tabular-nums whitespace-nowrap">
                      {tier.estimatedTotalRangeInr}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-light-on-surface-variant tabular-nums whitespace-nowrap">
                      {tier.perTravelerRangeInr}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-light-on-surface-variant tabular-nums whitespace-nowrap">
                      {tier.dailyAverageRangeInr}
                    </td>
                    <td className="px-4 py-3 text-xs text-light-on-surface-variant">
                      {tier.bufferNote}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. SMART RECOMMENDATIONS */}
      {recCards.length > 0 && (
        <SmartRecommendationsGrid
          heading="Smart Budget Recommendations"
          cards={recCards}
          selectedValue={`${activeTier.tierName} Plan`}
          onSelectValue={(val) => {
            if (val.startsWith('Budget')) setSelectedTierName('Budget');
            else if (val.startsWith('Premium')) setSelectedTierName('Premium');
            else setSelectedTierName('Comfortable');
          }}
        />
      )}

      {/* Sub-tabs & Budget Sync Action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-lg bg-light-surface-container-low border border-light-outline-variant/60">
          {(
            [
              { id: 'overview', label: 'Selected Tier Breakdown' },
              { id: 'matrix', label: 'Min / Expected / Higher Matrix' },
              { id: 'savings', label: 'Savings & Assumptions' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                subTab === t.id
                  ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onRecalculateBudget}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low whitespace-nowrap"
        >
          <span className="material-symbols-outlined text-sm" aria-hidden="true">
            sync
          </span>
          <span>Recalculate Budget Only</span>
        </button>
      </div>

      {/* Cost Transparency Summary */}
      <div className="bg-light-surface-container-low border border-light-outline-variant/50 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <CostTransparencyMeta spec={overallCostSpec} />
        <div className="text-right">
          <span className="text-xs text-light-on-surface-variant block">
            Target Budget Status
          </span>
          <span className="font-mono text-xs font-semibold text-light-on-surface tabular-nums">
            {computedDelta !== null
              ? computedDelta >= 0
                ? `~₹${computedDelta.toLocaleString('en-IN')} under cap (est.)`
                : `~₹${Math.abs(computedDelta).toLocaleString('en-IN')} over cap (est.)`
              : data.budgetRemainingLabel || 'Optional target cap not set'}
          </span>
        </div>
      </div>

      {(subTab === 'overview' || subTab === 'matrix') && (
        <div className="w-full overflow-x-auto bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl shadow-sm">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                <th className="px-5 py-3 text-xs font-semibold text-light-on-surface-variant">
                  Category
                </th>
                <th className="px-5 py-3 text-xs font-semibold text-light-on-surface-variant">
                  What Is Included (Scope: Total for party · Estimated)
                </th>
                {subTab === 'matrix' && (
                  <>
                    <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant text-right">
                      Minimum
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant text-right">
                      Higher
                    </th>
                  </>
                )}
                <th className="px-5 py-3 text-xs font-semibold text-light-on-surface-variant text-right">
                  Expected Range (INR)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/50">
              {activeTier.breakdown.map((row, idx) => (
                <tr key={`${row.category}-${idx}`} className="hover:bg-light-surface-container-low/50">
                  <td className="px-5 py-3.5 text-sm font-semibold text-light-on-surface whitespace-nowrap">
                    {row.category}
                  </td>
                  <td className="px-5 py-3.5 text-sm text-light-on-surface-variant">{row.details}</td>
                  {subTab === 'matrix' && (
                    <>
                      <td className="px-4 py-3.5 font-mono text-xs text-light-on-surface-variant text-right tabular-nums whitespace-nowrap">
                        {row.minimumInr || '—'}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-light-on-surface-variant text-right tabular-nums whitespace-nowrap">
                        {row.higherInr || '—'}
                      </td>
                    </>
                  )}
                  <td className="px-5 py-3.5 font-mono text-xs sm:text-sm font-medium text-light-on-surface text-right tabular-nums whitespace-nowrap">
                    {row.estimatedCostRangeInr}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-primary-95/50 border-t border-light-outline-variant">
                <td
                  colSpan={subTab === 'matrix' ? 4 : 2}
                  className="px-5 py-3.5 text-sm font-semibold text-light-primary"
                >
                  {activeTier.tierName} Total ({activeTier.perTravelerRangeInr} ·{' '}
                  {activeTier.dailyAverageRangeInr})
                </td>
                <td className="px-5 py-3.5 font-mono text-sm sm:text-base font-semibold text-light-primary text-right tabular-nums whitespace-nowrap">
                  {activeTier.estimatedTotalRangeInr}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {subTab === 'savings' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <section className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col gap-3">
            <h2 className="text-base font-semibold text-light-on-surface">
              Suggested Ways to Save
            </h2>
            {data.suggestedSavings && data.suggestedSavings.length > 0 ? (
              <div className="flex flex-col gap-3">
                {data.suggestedSavings.map((s, idx) => (
                  <div key={idx} className="p-3.5 rounded-lg bg-light-surface-container-low flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-light-on-surface">{s.area}</span>
                      <span className="font-mono text-xs font-semibold text-light-primary tabular-nums">
                        {s.potentialSavingInr}
                      </span>
                    </div>
                    <p className="text-xs text-light-on-surface-variant">{s.tip}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-light-on-surface-variant">
                Book intercity transit 3–4 weeks prior, compare homestays vs hotels, and combine nearby sights per day to reduce local cab transfers.
              </p>
            )}
          </section>

          <section className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col gap-3">
            <h2 className="text-base font-semibold text-light-on-surface">
              Budget Assumptions &amp; Exclusions
            </h2>
            <p className="text-xs text-light-on-surface-variant">
              Calculated for {trip.travelers} {trip.travelerType || 'Traveler(s)'} over {trip.days}{' '}
              days. All figures are AI-estimated INR ranges (not live quotes) and exclude personal shopping or last-minute upgrades.
            </p>
            {data.assumptions && data.assumptions.length > 0 && (
              <ul className="list-disc pl-5 text-xs text-light-on-surface-variant flex flex-col gap-1.5">
                {data.assumptions.map((a, idx) => (
                  <li key={idx}>{a}</li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
