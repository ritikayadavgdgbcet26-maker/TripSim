import { useCallback, useEffect, useState } from 'react';
import { fetchHotelIntelligence } from '../../../lib/travelIntelApi';
import type { HotelIntelligenceResult, TripPlan } from '../../../types/trip';
import { ExpandableDetails, TabErrorOrEmpty, TabSkeleton } from '../../results/SharedResultsUI';

interface HotelIntelligenceTabProps {
  trip: TripPlan;
  selectedStayName: string | null;
  onSelectStayName: (name: string) => void;
}

export function HotelIntelligenceTab({
  trip,
  selectedStayName,
  onSelectStayName,
}: HotelIntelligenceTabProps) {
  const [data, setData] = useState<HotelIntelligenceResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [limitHint, setLimitHint] = useState<string | null>(null);

  const stayCount =
    (trip.simulationData.stay?.budget?.length ?? 0) +
    (trip.simulationData.stay?.midRange?.length ?? 0) +
    (trip.simulationData.stay?.luxury?.length ?? 0);

  const loadIntel = useCallback(async () => {
    if (stayCount === 0) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchHotelIntelligence(trip);
      setData(res);
      // Pre-select up to 3 properties across tiers
      const defaults: string[] = [];
      const firstBudget = res.properties.find((p) => p.category === 'Budget');
      const firstMid = res.properties.find((p) => p.category === 'Mid-range');
      const firstLux = res.properties.find((p) => p.category === 'Premium');
      if (firstBudget) defaults.push(firstBudget.id);
      if (firstMid) defaults.push(firstMid.id);
      if (firstLux) defaults.push(firstLux.id);
      for (const p of res.properties) {
        if (defaults.length >= 3) break;
        if (!defaults.includes(p.id)) defaults.push(p.id);
      }
      setSelectedIds(defaults.slice(0, 3));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load hotel intelligence.');
    } finally {
      setLoading(false);
    }
  }, [trip, stayCount]);

  useEffect(() => {
    void loadIntel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip.destination, stayCount]);

  if (stayCount === 0) {
    return (
      <TabErrorOrEmpty
        title="Accommodation Options Needed"
        message="Hotel Location Intelligence calculates real geographic distances once your Accommodation tab finishes preparing shortlisted stays."
        onRetry={() => void loadIntel()}
        retryLabel="Check Again"
      />
    );
  }

  if (loading && !data) {
    return (
      <TabSkeleton
        label="Geocoding hotels, attractions, transit hubs, and verified OpenStreetMap facilities..."
        columns={3}
      />
    );
  }

  if (error && !data) {
    return (
      <TabErrorOrEmpty
        title="Hotel Intelligence Unavailable"
        message={error}
        onRetry={() => void loadIntel()}
      />
    );
  }

  if (!data) return null;

  function toggleCompare(id: string) {
    setLimitHint(null);
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== id);
      }
      if (prev.length >= 3) {
        setLimitHint('You can compare up to 3 properties side-by-side. Uncheck one property first.');
        return prev;
      }
      return [...prev, id];
    });
  }

  const comparedProperties = data.properties.filter((p) => selectedIds.includes(p.id));

  return (
    <div className="flex flex-col gap-5">
      {/* Property Picker (up to 3 properties) */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-light-on-surface">
              Select Up to 3 Properties to Compare
            </h3>
            <p className="text-xs text-light-on-surface-variant">
              {data.comparisonNote}
            </p>
          </div>
          <span className="font-mono text-xs font-semibold text-light-primary tabular-nums">
            {comparedProperties.length} / 3 selected
          </span>
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          {data.properties.map((prop) => {
            const active = selectedIds.includes(prop.id);
            return (
              <button
                key={prop.id}
                type="button"
                aria-pressed={active}
                onClick={() => toggleCompare(prop.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-primary-95 border-light-primary text-light-primary'
                    : 'bg-light-surface-container-low border-transparent text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-sm" aria-hidden="true">
                  {active ? 'check_box' : 'check_box_outline_blank'}
                </span>
                <span>{prop.name}</span>
                <span className="text-[11px] opacity-80">({prop.category})</span>
              </button>
            );
          })}
        </div>

        {limitHint && (
          <p className="text-xs font-medium text-light-secondary">{limitHint}</p>
        )}
      </section>

      {/* Side-by-side Comparison Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {comparedProperties.map((prop) => {
          const isChosen =
            selectedStayName &&
            selectedStayName.toLowerCase() === prop.name.toLowerCase();

          return (
            <article
              key={prop.id}
              className={`rounded-xl p-5 flex flex-col justify-between gap-4 border shadow-sm ${
                isChosen
                  ? 'bg-primary-95/30 border-2 border-light-primary'
                  : 'bg-light-surface-container-lowest border-light-outline-variant/60'
              }`}
            >
              <div className="flex flex-col gap-3">
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold text-light-primary mb-1">
                    <span>{prop.category} · {prop.area}</span>
                    <span>{prop.coordsVerified ? 'Coords Verified' : 'Unverified Coords'}</span>
                  </div>
                  <h4 className="text-base font-semibold text-light-on-surface text-balance">
                    {prop.name}
                  </h4>
                  <p className="font-mono text-sm font-semibold text-light-on-surface tabular-nums mt-1">
                    {prop.estimatedPricePerNightInr}
                  </p>
                  <span className="text-[11px] text-light-on-surface-variant">
                    {prop.priceStatusLabel} · {prop.coordSourceLabel}
                  </span>
                </div>

                {/* Connectivity & Real Distance Table */}
                <div className="pt-3 border-t border-light-outline-variant/40 flex flex-col gap-1.5 text-xs">
                  <span className="font-semibold text-light-on-surface">
                    Calculated Distances (Straight-Line)
                  </span>
                  <div className="flex justify-between gap-2 text-light-on-surface-variant">
                    <span>Avg to Key Attractions</span>
                    <span className="font-mono font-semibold text-light-on-surface tabular-nums">
                      {prop.avgAttractionDistanceKm !== null
                        ? `${prop.avgAttractionDistanceKm} km`
                        : 'Unverified'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 text-light-on-surface-variant">
                    <span>{prop.stationName || 'Nearest Rail Hub'}</span>
                    <span className="font-mono font-semibold text-light-on-surface tabular-nums">
                      {prop.distanceToStationKm !== null
                        ? `${prop.distanceToStationKm} km`
                        : 'Unverified'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 text-light-on-surface-variant">
                    <span>{prop.airportName || 'Nearest Airport'}</span>
                    <span className="font-mono font-semibold text-light-on-surface tabular-nums">
                      {prop.distanceToAirportKm !== null
                        ? `${prop.distanceToAirportKm} km`
                        : 'Unverified'}
                    </span>
                  </div>
                </div>

                {/* Nearby Verified Facilities */}
                <div className="pt-3 border-t border-light-outline-variant/40 flex flex-col gap-1.5 text-xs">
                  <span className="font-semibold text-light-on-surface">
                    Verified Nearby Facilities (1.5 km)
                  </span>
                  {prop.nearbyFacilitiesAvailable && prop.nearbyFacilities.length > 0 ? (
                    <ul className="flex flex-col gap-1 text-light-on-surface-variant">
                      {prop.nearbyFacilities.slice(0, 4).map((fac, idx) => (
                        <li key={idx} className="flex justify-between gap-2">
                          <span className="truncate">
                            {fac.name} ({fac.category})
                          </span>
                          <span className="font-mono tabular-nums shrink-0 text-light-on-surface">
                            {fac.distanceMeters} m
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-light-on-surface-variant">{prop.nearbyFacilitiesNote}</p>
                  )}
                </div>

                {/* Pros & Cons */}
                <div className="pt-3 border-t border-light-outline-variant/40 grid grid-cols-1 gap-2 text-xs">
                  <div>
                    <span className="font-semibold text-light-primary">Advantages:</span>
                    <ul className="list-disc pl-4 text-light-on-surface-variant mt-0.5 space-y-0.5">
                      {prop.pros.slice(0, 3).map((p, i) => (
                        <li key={i}>{p}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <span className="font-semibold text-light-secondary">Disadvantages:</span>
                    <ul className="list-disc pl-4 text-light-on-surface-variant mt-0.5 space-y-0.5">
                      {prop.cons.slice(0, 3).map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <ExpandableDetails summary="View Attraction-by-Attraction Distances">
                  <p className="font-medium text-light-on-surface">{prop.connectivityAssessment}</p>
                  {prop.distancesToAttractions.map((att, idx) => (
                    <div key={idx} className="flex justify-between gap-2">
                      <span>{att.attractionName}</span>
                      <span className="font-mono tabular-nums shrink-0">
                        {att.distanceKm !== null ? `${att.distanceKm} km` : 'Unverified'}
                      </span>
                    </div>
                  ))}
                </ExpandableDetails>
              </div>

              <div className="pt-3 border-t border-light-outline-variant/40">
                <button
                  type="button"
                  onClick={() => onSelectStayName(prop.name)}
                  className={`w-full py-2 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    isChosen
                      ? 'bg-light-primary text-light-on-primary'
                      : 'border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low'
                  }`}
                >
                  {isChosen ? 'Selected for Trip Summary' : 'Select This Property'}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
