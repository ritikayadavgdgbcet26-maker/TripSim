import { useCallback, useEffect, useState } from 'react';
import { fetchCrowdInsights } from '../../../lib/travelIntelApi';
import type { CrowdInsightsResult, TripPlan } from '../../../types/trip';
import { ExpandableDetails, TabErrorOrEmpty, TabSkeleton } from '../../results/SharedResultsUI';

interface CrowdInsightsTabProps {
  trip: TripPlan;
}

export function CrowdInsightsTab({ trip }: CrowdInsightsTabProps) {
  const [data, setData] = useState<CrowdInsightsResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const placeCount =
    (trip.simulationData.places?.majorAttractions?.length ?? 0) +
    (trip.simulationData.places?.hiddenGems?.length ?? 0);

  const loadCrowd = useCallback(
    async (useAi = false) => {
      if (placeCount === 0) return;
      if (useAi) setAiLoading(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await fetchCrowdInsights(trip, useAi);
        setData(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load crowd insights.');
      } finally {
        setLoading(false);
        setAiLoading(false);
      }
    },
    [trip, placeCount]
  );

  useEffect(() => {
    void loadCrowd(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip.destination, trip.month, trip.startDate, placeCount]);

  if (placeCount === 0) {
    return (
      <TabErrorOrEmpty
        title="Attractions Data Needed"
        message="Crowd Insights analyses visiting windows once your Attractions tab finishes preparing landmarks."
        onRetry={() => void loadCrowd(false)}
        retryLabel="Check Again"
      />
    );
  }

  if (loading && !data) {
    return <TabSkeleton label="Analyzing historical seasonal & time-of-day visitor patterns..." columns={2} />;
  }

  if (error && !data) {
    return (
      <TabErrorOrEmpty
        title="Crowd Insights Unavailable"
        message={error}
        onRetry={() => void loadCrowd(false)}
      />
    );
  }

  if (!data) return null;

  return (
    <div className="flex flex-col gap-5">
      {/* Strict Historical vs Live Separation Banner */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="text-light-primary">{data.seasonClassification}</span>
              <span className="text-light-outline-variant" aria-hidden="true">·</span>
              <span className="text-light-on-surface-variant">{data.travelWindowLabel}</span>
            </div>
            <h3 className="text-base font-semibold text-light-on-surface">
              Historical Crowd Patterns vs Live Status
            </h3>
            <p className="text-xs text-light-on-surface-variant leading-relaxed">
              {data.liveVsHistoricalNotice}
            </p>
          </div>

          <button
            type="button"
            disabled={aiLoading}
            onClick={() => void loadCrowd(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <span className="material-symbols-outlined text-sm" aria-hidden="true">
              auto_awesome
            </span>
            <span>{aiLoading ? 'Analyzing...' : 'AI Seasonal Context'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-light-outline-variant/40 text-xs">
          <div className="flex flex-col gap-1">
            <span className="font-semibold text-light-primary">
              Historical / Seasonal Predictions (Estimated)
            </span>
            <p className="text-light-on-surface-variant">
              Derived from seasonal tourist flow ({trip.month}), weekday vs weekend queues, and
              site entry bottlenecks. All time windows are estimates.
            </p>
          </div>
          <div className="flex flex-col gap-1">
            <span className="font-semibold text-light-secondary">
              Live Real-Time Crowd Sensor Data
            </span>
            <p className="text-light-on-surface-variant">
              Unavailable (no live footfall API connected). TripSim never fabricates current
              crowd percentages or live queue wait counts.
            </p>
          </div>
        </div>

        {error && (
          <div className="rounded-lg bg-light-error-container text-light-on-error-container px-3 py-2 text-xs">
            {error}
          </div>
        )}

        {data.aiPatternNote && (
          <div className="pt-3 border-t border-light-outline-variant/40 text-xs text-light-on-surface-variant leading-relaxed">
            <strong className="text-light-on-surface">Seasonal Advisory (Estimate):</strong>{' '}
            {data.aiPatternNote}
          </div>
        )}
      </section>

      {/* Per-Attraction Crowd Windows */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {data.items.map((item) => (
          <article
            key={item.id}
            className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col gap-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <span className="text-xs font-semibold text-light-primary">
                  {item.historicalPatternLabel} · {item.categoryLabel}
                </span>
                <h4 className="text-base font-semibold text-light-on-surface mt-0.5">
                  {item.attractionName}
                </h4>
              </div>
              <span className="text-[11px] font-semibold text-light-secondary whitespace-nowrap">
                Live: Unavailable
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 pt-2 border-t border-light-outline-variant/40 text-xs">
              <div>
                <span className="font-semibold text-light-secondary">
                  Likely Busy Periods (Estimated):
                </span>
                <ul className="list-disc pl-4 text-light-on-surface-variant mt-0.5 space-y-0.5">
                  {item.peakBusyWindows.map((win, i) => (
                    <li key={i}>{win}</li>
                  ))}
                </ul>
              </div>
              <div>
                <span className="font-semibold text-light-primary">
                  Recommended Quieter Times (Estimated):
                </span>
                <ul className="list-disc pl-4 text-light-on-surface-variant mt-0.5 space-y-0.5">
                  {item.recommendedQuietWindows.map((win, i) => (
                    <li key={i}>{win}</li>
                  ))}
                </ul>
              </div>
            </div>

            <ExpandableDetails summary="View Pattern Reasoning & Alternative Strategy">
              <p>
                <strong className="text-light-on-surface">Pattern Basis:</strong> {item.busyReason}
              </p>
              <p>
                <strong className="text-light-on-surface">Alternative Suggestion:</strong>{' '}
                {item.alternativeSuggestion}
              </p>
              <p>
                <strong className="text-light-on-surface">Live Feed Status:</strong>{' '}
                {item.liveCrowdStatus}
              </p>
            </ExpandableDetails>
          </article>
        ))}
      </div>
    </div>
  );
}
