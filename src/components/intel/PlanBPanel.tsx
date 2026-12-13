import { useMemo, useState } from 'react';
import { extractApiErrorMessage, fetchApi, parseApiJson } from '../../lib/apiConfig';
import { buildLocalPlanBFallbacks } from '../../lib/tripIntelligence';
import type {
  PlanBResponseData,
  PlanBTriggerType,
  TripPlan,
} from '../../types/trip';

interface PlanBPanelProps {
  trip: TripPlan;
  selectedTransportMode: string | null;
  selectedStayName: string | null;
}

const SCENARIO_FILTERS: Array<{ id: PlanBTriggerType | 'all'; label: string }> = [
  { id: 'all', label: 'All Contingency Triggers' },
  { id: 'transport-unavailable', label: 'Transport Unavailable' },
  { id: 'stay-over-budget', label: 'Hotel Over Budget' },
  { id: 'attraction-closed', label: 'Attraction Closed' },
  { id: 'itinerary-impractical', label: 'Itinerary Impractical' },
];

export function PlanBPanel({
  trip,
  selectedTransportMode,
  selectedStayName,
}: PlanBPanelProps) {
  const [scenarioFocus, setScenarioFocus] = useState<PlanBTriggerType | 'all'>('all');
  const [aiResult, setAiResult] = useState<PlanBResponseData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const localFallbacks = useMemo(
    () => buildLocalPlanBFallbacks(trip, selectedTransportMode, selectedStayName),
    [trip, selectedTransportMode, selectedStayName]
  );

  async function runAiPlanB(forceRefresh = false) {
    setLoading(true);
    setError(null);

    const sim = trip.simulationData;
    const summaryParts = [
      `Transport options: ${(sim.transport?.intercity ?? []).map((t) => `${t.mode} (${t.estimatedFareRangeInr})`).join(', ')}`,
      `Stays: ${(sim.stay?.midRange ?? []).slice(0, 2).map((s) => `${s.name} (${s.estimatedPricePerNightInr})`).join(', ')}; Budget: ${(sim.stay?.budget ?? []).slice(0, 1).map((s) => `${s.name} (${s.estimatedPricePerNightInr})`).join(', ')}`,
      `Attractions: ${(sim.places?.majorAttractions ?? []).slice(0, 4).map((p) => p.name).join(', ')}`,
      `Hidden gems: ${(sim.places?.hiddenGems ?? []).slice(0, 2).map((p) => p.name).join(', ')}`,
    ].join('\n');

    try {
      const res = await fetchApi(
        '/api/intel/plan-b',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            origin: trip.origin,
            destination: trip.destination,
            month: trip.month,
            days: trip.days,
            travelers: trip.travelers,
            budgetTier: trip.budgetTier,
            diet: trip.diet,
            interests: trip.interests,
            totalBudgetInr: trip.totalBudgetInr,
            scenarioFocus,
            selectedTransport: selectedTransportMode || undefined,
            selectedStay: selectedStayName || undefined,
            simulationSummary: summaryParts,
            forceRefresh,
          }),
        },
        'Plan B Agent'
      );
      const payload = await parseApiJson<{ data?: PlanBResponseData; error?: unknown }>(
        res,
        'Plan B Agent'
      );
      if (!res.ok || !payload.data) {
        throw new Error(
          extractApiErrorMessage(payload.error, 'Plan B Agent could not generate alternatives.')
        );
      }
      setAiResult(payload.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach Plan B Agent.');
    } finally {
      setLoading(false);
    }
  }

  const activeItems = useMemo(() => {
    const base = aiResult?.items?.length ? aiResult.items : localFallbacks;
    if (scenarioFocus === 'all') return base;
    return base.filter((item) => item.triggerType === scenarioFocus);
  }, [aiResult, localFallbacks, scenarioFocus]);

  return (
    <div className="flex flex-col gap-6">
      <section className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-light-on-surface">
              Plan B Contingency Agent
            </h2>
            <p className="text-xs text-light-on-surface-variant mt-0.5">
              Compare your original choice, a realistic fallback, and the INR cost difference when transport sells out, stays exceed budget, sights close, or pacing breaks down.
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => runAiPlanB(Boolean(aiResult))}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-light-primary text-light-on-primary text-xs font-semibold hover:bg-light-primary-container disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <span className="material-symbols-outlined text-base" aria-hidden="true">
              {loading ? 'hourglass_top' : 'alt_route'}
            </span>
            <span>
              {loading
                ? 'Analyzing Disruptions...'
                : aiResult
                ? 'Refresh AI Plan B Analysis'
                : 'Generate Custom AI Plan B'}
            </span>
          </button>
        </div>

        {/* Trigger Selector */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-light-outline-variant/40">
          {SCENARIO_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setScenarioFocus(f.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                scenarioFocus === f.id
                  ? 'bg-primary-95 text-light-primary border border-light-primary/40'
                  : 'bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {aiResult?.summary && (
          <p className="text-xs text-light-on-surface bg-light-surface-container-low rounded-lg px-4 py-3 leading-relaxed">
            <strong className="text-light-primary">Agent Summary:</strong> {aiResult.summary}
          </p>
        )}
      </section>

      {error && (
        <div
          role="alert"
          className="bg-light-error-container text-light-on-error-container rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs font-medium"
        >
          <span>{error} Showing instant alternatives derived from your existing trip simulation below.</span>
          <button
            type="button"
            onClick={() => runAiPlanB(true)}
            className="font-semibold underline whitespace-nowrap"
          >
            Retry AI Agent
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6" aria-busy="true">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col gap-3 animate-pulse"
            >
              <div className="h-4 w-1/2 bg-light-surface-container rounded" />
              <div className="h-14 w-full bg-light-surface-container-low rounded" />
              <div className="h-14 w-full bg-light-surface-container-low rounded" />
              <div className="h-4 w-1/3 bg-light-surface-container rounded" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {activeItems.map((item) => {
            const savesMoney = (item.costDifferenceInr ?? 0) < 0;
            const addsMoney = (item.costDifferenceInr ?? 0) > 0;
            return (
              <article
                key={item.id}
                className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col justify-between gap-4"
              >
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-light-secondary">
                      {item.triggerLabel}
                    </span>
                    <span
                      className={`font-mono text-xs font-bold tabular-nums ${
                        savesMoney
                          ? 'text-light-primary'
                          : addsMoney
                          ? 'text-light-secondary'
                          : 'text-light-on-surface'
                      }`}
                    >
                      {item.costDifferenceLabel}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-lg bg-light-surface-container-low flex flex-col gap-1">
                      <span className="text-[11px] font-semibold text-light-on-surface-variant">
                        Original Plan
                      </span>
                      <p className="text-xs font-semibold text-light-on-surface leading-snug">
                        {item.originalRecommendation}
                      </p>
                      <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                        {item.originalCostLabel}
                      </span>
                    </div>

                    <div className="p-3.5 rounded-lg bg-primary-95/35 border border-light-primary/25 flex flex-col gap-1">
                      <span className="text-[11px] font-semibold text-light-primary">
                        Plan B Alternative
                      </span>
                      <p className="text-xs font-semibold text-light-on-surface leading-snug">
                        {item.alternativeRecommendation}
                      </p>
                      <span className="font-mono text-xs font-semibold text-light-primary tabular-nums">
                        {item.alternativeCostLabel}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-light-on-surface-variant leading-relaxed">
                    {item.rationale}
                  </p>
                </div>

                <div className="pt-2 border-t border-light-outline-variant/40 text-[11px] text-light-on-surface-variant">
                  {item.verificationStatus}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
