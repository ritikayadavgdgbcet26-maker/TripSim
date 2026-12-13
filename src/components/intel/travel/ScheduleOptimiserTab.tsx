import { useCallback, useEffect, useState } from 'react';
import {
  fetchScheduleOptimiser,
  loadScheduleDecision,
  saveScheduleDecision,
  type ScheduleDecisionStatus,
} from '../../../lib/travelIntelApi';
import type { ItineraryDay, ScheduleOptimiserResult, TripPlan } from '../../../types/trip';
import { ExpandableDetails, TabErrorOrEmpty, TabSkeleton } from '../../results/SharedResultsUI';

interface ScheduleOptimiserTabProps {
  trip: TripPlan;
  onAcceptOptimisedItinerary: (optimisedDays: ItineraryDay[]) => void;
}

export function ScheduleOptimiserTab({
  trip,
  onAcceptOptimisedItinerary,
}: ScheduleOptimiserTabProps) {
  const [result, setResult] = useState<ScheduleOptimiserResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [decision, setDecision] = useState<ScheduleDecisionStatus>(() =>
    loadScheduleDecision(trip)
  );
  const [viewMode, setViewMode] = useState<'side-by-side' | 'stops'>('side-by-side');

  const hasItinerary = (trip.simulationData.itinerary?.days?.length ?? 0) > 0;

  const runAnalysis = useCallback(
    async (useAi = false) => {
      if (!hasItinerary) return;
      if (useAi) setAiLoading(true);
      else setLoading(true);
      setError(null);
      try {
        const data = await fetchScheduleOptimiser(trip, useAi);
        setResult(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not run schedule optimiser.');
      } finally {
        setLoading(false);
        setAiLoading(false);
      }
    },
    [trip, hasItinerary]
  );

  useEffect(() => {
    setDecision(loadScheduleDecision(trip));
    void runAnalysis(false);
    // Re-run only when destination/day count or itinerary length changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip.destination, trip.days, trip.simulationData.itinerary?.days?.length]);

  if (!hasItinerary) {
    return (
      <TabErrorOrEmpty
        title="Itinerary Needed First"
        message="Schedule Optimiser compares your daily itinerary stops against verified geographic coordinates. Wait for the Itinerary tab to finish loading, then return here."
        onRetry={() => void runAnalysis(false)}
        retryLabel="Check Again"
      />
    );
  }

  if (loading && !result) {
    return <TabSkeleton label="Geocoding attractions and detecting route backtracking..." columns={2} />;
  }

  if (error && !result) {
    return (
      <TabErrorOrEmpty
        title="Schedule Optimiser Unavailable"
        message={error}
        onRetry={() => void runAnalysis(false)}
      />
    );
  }

  if (!result) return null;

  function handleAccept() {
    if (!result) return;
    setDecision('accepted');
    saveScheduleDecision(trip, 'accepted');
    onAcceptOptimisedItinerary(result.optimisedDays);
  }

  function handleReject() {
    if (!result) return;
    setDecision('rejected');
    saveScheduleDecision(trip, 'rejected');
    onAcceptOptimisedItinerary(result.originalDays);
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Metrics Summary */}
      <div className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1 max-w-2xl">
            <h3 className="text-base font-semibold text-light-on-surface">
              Route Backtracking & Timing Analysis
            </h3>
            <p className="text-xs text-light-on-surface-variant leading-relaxed">
              {result.optimizationSummary}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={aiLoading}
              onClick={() => void runAnalysis(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <span className="material-symbols-outlined text-sm" aria-hidden="true">
                auto_awesome
              </span>
              <span>{aiLoading ? 'Reviewing...' : 'AI Timing Check'}</span>
            </button>
            <button
              type="button"
              onClick={handleReject}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                decision === 'rejected'
                  ? 'bg-light-surface-container border-light-on-surface text-light-on-surface'
                  : 'border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              <span className="material-symbols-outlined text-sm" aria-hidden="true">
                close
              </span>
              <span>{decision === 'rejected' ? 'Original Kept' : 'Reject Changes'}</span>
            </button>
            <button
              type="button"
              onClick={handleAccept}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                decision === 'accepted'
                  ? 'bg-light-secondary text-light-on-secondary'
                  : 'bg-light-primary text-light-on-primary hover:bg-light-primary-container'
              }`}
            >
              <span className="material-symbols-outlined text-sm" aria-hidden="true">
                check
              </span>
              <span>
                {decision === 'accepted' ? 'Applied to Itinerary' : 'Accept Optimised Schedule'}
              </span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-light-outline-variant/40">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-light-on-surface-variant">Original Tracked Hop Distance</span>
            <span className="font-mono text-base font-semibold text-light-on-surface tabular-nums">
              {result.totalOriginalDistanceKm !== null ? `${result.totalOriginalDistanceKm} km` : 'Unverified'}
            </span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-light-on-surface-variant">Optimised Hop Distance</span>
            <span className="font-mono text-base font-semibold text-light-primary tabular-nums">
              {result.totalOptimisedDistanceKm !== null ? `${result.totalOptimisedDistanceKm} km` : 'Unverified'}
            </span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-light-on-surface-variant">Estimated Distance Saved</span>
            <span className="font-mono text-base font-semibold text-light-secondary tabular-nums">
              {result.distanceSavedKm !== null ? `${result.distanceSavedKm} km` : '0 km'}
            </span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-light-on-surface-variant">Verified Coordinates</span>
            <span className="font-mono text-base font-semibold text-light-on-surface tabular-nums">
              {result.verifiedLocationsCount} / {result.totalTrackedLocations} stops
            </span>
          </div>
        </div>

        {error && (
          <div className="rounded-lg bg-light-error-container text-light-on-error-container px-3 py-2 text-xs">
            {error}
          </div>
        )}

        {result.aiReviewNote && (
          <div className="pt-3 border-t border-light-outline-variant/40 text-xs text-light-on-surface-variant leading-relaxed">
            <strong className="text-light-on-surface">AI Schedule Note:</strong> {result.aiReviewNote}
          </div>
        )}

        <ExpandableDetails summary="View Distance & Opening Hours Methodology">
          <p>{result.methodologyNote}</p>
          {result.unverifiedLocations.length > 0 && (
            <p>
              <strong className="text-light-on-surface">Excluded unverified stops:</strong>{' '}
              {result.unverifiedLocations.join(', ')} (excluded from km calculations rather than
              inventing coordinates).
            </p>
          )}
        </ExpandableDetails>
      </div>

      {/* Backtracking Findings */}
      {result.backtrackingAlerts.length > 0 && (
        <section className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col gap-3">
          <h4 className="text-sm font-semibold text-light-on-surface">
            Detected Backtracking & Timing Conflicts ({result.backtrackingAlerts.length})
          </h4>
          <div className="flex flex-col divide-y divide-light-outline-variant/40">
            {result.backtrackingAlerts.map((alert) => (
              <div key={alert.id} className="py-3 first:pt-0 last:pb-0 flex flex-col gap-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-light-secondary">
                    {alert.dayContext} · {alert.severity} Priority
                  </span>
                  {alert.estimatedKmSaved !== null && (
                    <span className="font-mono font-semibold text-light-primary tabular-nums">
                      ~{alert.estimatedKmSaved} km saved (est.)
                    </span>
                  )}
                </div>
                <p className="text-xs text-light-on-surface">{alert.issueSummary}</p>
                <p className="text-xs text-light-on-surface-variant">
                  <strong className="text-light-on-surface">Suggested Adjustment:</strong>{' '}
                  {alert.suggestedFix}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* View Toggle: Side-by-side vs Stop Details */}
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold text-light-on-surface-variant">
          Compare Original vs Optimised Daily Plan
        </span>
        <div className="inline-flex rounded-lg border border-light-outline-variant overflow-hidden">
          <button
            type="button"
            onClick={() => setViewMode('side-by-side')}
            className={`px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
              viewMode === 'side-by-side'
                ? 'bg-light-primary text-light-on-primary'
                : 'bg-light-surface-container-lowest text-light-on-surface-variant'
            }`}
          >
            Original vs Optimised
          </button>
          <button
            type="button"
            onClick={() => setViewMode('stops')}
            className={`px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
              viewMode === 'stops'
                ? 'bg-light-primary text-light-on-primary'
                : 'bg-light-surface-container-lowest text-light-on-surface-variant'
            }`}
          >
            Stop Coordinates & Hours
          </button>
        </div>
      </div>

      {viewMode === 'side-by-side' ? (
        <div className="flex flex-col gap-4">
          {result.originalDays.map((origDay, idx) => {
            const optDay = result.optimisedDays[idx] || origDay;
            const changed =
              origDay.morning !== optDay.morning ||
              origDay.afternoon !== optDay.afternoon ||
              origDay.evening !== optDay.evening;

            return (
              <article
                key={origDay.dayNumber}
                className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col gap-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-light-outline-variant/40">
                  <h4 className="text-sm font-semibold text-light-on-surface">
                    Day {origDay.dayNumber}: {origDay.dayTitle}
                  </h4>
                  <span
                    className={`text-xs font-semibold ${
                      changed ? 'text-light-primary' : 'text-light-on-surface-variant'
                    }`}
                  >
                    {changed ? 'Reordered to reduce backtracking' : 'Already logical sequence'}
                  </span>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  <div className="flex flex-col gap-2">
                    <span className="text-xs font-semibold text-light-on-surface-variant uppercase tracking-wide">
                      Original Schedule
                    </span>
                    <div className="text-xs text-light-on-surface-variant flex flex-col gap-1.5 leading-relaxed">
                      <p>
                        <strong className="text-light-on-surface">Morning:</strong> {origDay.morning}
                      </p>
                      <p>
                        <strong className="text-light-on-surface">Afternoon:</strong>{' '}
                        {origDay.afternoon}
                      </p>
                      <p>
                        <strong className="text-light-on-surface">Evening:</strong> {origDay.evening}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 lg:border-l lg:border-light-outline-variant/40 lg:pl-5">
                    <span className="text-xs font-semibold text-light-primary uppercase tracking-wide">
                      Optimised Schedule
                    </span>
                    <div className="text-xs text-light-on-surface-variant flex flex-col gap-1.5 leading-relaxed">
                      <p>
                        <strong className="text-light-on-surface">Morning:</strong> {optDay.morning}
                      </p>
                      <p>
                        <strong className="text-light-on-surface">Afternoon:</strong>{' '}
                        {optDay.afternoon}
                      </p>
                      <p>
                        <strong className="text-light-on-surface">Evening:</strong> {optDay.evening}
                      </p>
                    </div>
                    {optDay.routeOptimizationNote && (
                      <p className="text-xs text-light-primary font-medium pt-1">
                        {optDay.routeOptimizationNote}
                      </p>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {result.dayStopsBreakdown.map((dayInfo) => (
            <article
              key={dayInfo.dayNumber}
              className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col gap-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-light-on-surface">
                  Day {dayInfo.dayNumber} Tracked Stops
                </h4>
                <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                  {dayInfo.originalRouteKm !== null ? `Orig: ${dayInfo.originalRouteKm} km` : 'Orig: Unverified'}{' '}
                  ·{' '}
                  {dayInfo.optimisedRouteKm !== null ? `Opt: ${dayInfo.optimisedRouteKm} km` : 'Opt: Unverified'}
                </span>
              </div>

              {dayInfo.stops.length === 0 ? (
                <p className="text-xs text-light-on-surface-variant">
                  No geocoded attraction anchors matched for this transit/rest day.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-light-outline-variant/50 text-light-on-surface-variant">
                        <th className="py-2 pr-3 font-semibold">Stop</th>
                        <th className="py-2 pr-3 font-semibold">Slot</th>
                        <th className="py-2 pr-3 font-semibold">Visit Duration</th>
                        <th className="py-2 pr-3 font-semibold">Opening Hours</th>
                        <th className="py-2 text-right font-semibold">Hop Distance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant/30">
                      {dayInfo.stops.map((st, sIdx) => (
                        <tr key={`${dayInfo.dayNumber}-${sIdx}`}>
                          <td className="py-2 pr-3 font-medium text-light-on-surface">{st.name}</td>
                          <td className="py-2 pr-3 text-light-on-surface-variant">{st.slot}</td>
                          <td className="py-2 pr-3 text-light-on-surface-variant">
                            {st.visitDuration}
                          </td>
                          <td className="py-2 pr-3 text-light-on-surface-variant">
                            {st.openingHoursStatus}
                          </td>
                          <td className="py-2 text-right font-mono tabular-nums text-light-on-surface">
                            {st.legFromPreviousKm !== null
                              ? `${st.legFromPreviousKm} km`
                              : st.coordsVerified
                              ? 'Anchor'
                              : 'Unverified'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
