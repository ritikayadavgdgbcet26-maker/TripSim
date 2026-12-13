import { useCallback, useEffect, useState } from 'react';
import { fetchSmartSavings } from '../../../lib/travelIntelApi';
import { formatInr, type SmartSavingsResult, type TripPlan } from '../../../types/trip';
import { ExpandableDetails, TabErrorOrEmpty, TabSkeleton } from '../../results/SharedResultsUI';

interface SmartSavingsTabProps {
  trip: TripPlan;
  selectedTransportMode: string | null;
  selectedStayName: string | null;
}

export function SmartSavingsTab({
  trip,
  selectedTransportMode,
  selectedStayName,
}: SmartSavingsTabProps) {
  const [data, setData] = useState<SmartSavingsResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSavings = useCallback(
    async (useAi = false) => {
      if (useAi) setAiLoading(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await fetchSmartSavings(
          trip,
          selectedTransportMode,
          selectedStayName,
          useAi
        );
        setData(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to analyse savings.');
      } finally {
        setLoading(false);
        setAiLoading(false);
      }
    },
    [trip, selectedTransportMode, selectedStayName]
  );

  useEffect(() => {
    void loadSavings(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    trip.destination,
    trip.budgetTier,
    trip.diet,
    trip.days,
    trip.travelers,
    selectedTransportMode,
    selectedStayName,
  ]);

  if (loading && !data) {
    return <TabSkeleton label="Comparing transport, stay, and diet-safe dining alternatives..." columns={3} />;
  }

  if (error && !data) {
    return (
      <TabErrorOrEmpty
        title="Smart Savings Unavailable"
        message={error}
        onRetry={() => void loadSavings(false)}
      />
    );
  }

  if (!data) return null;

  return (
    <div className="flex flex-col gap-5">
      {/* Savings Overview */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1 max-w-2xl">
            <h3 className="text-base font-semibold text-light-on-surface">
              Budget Savings Analysis (INR Estimates)
            </h3>
            <p className="text-xs text-light-on-surface-variant leading-relaxed">
              {data.methodologyNote}
            </p>
          </div>

          <button
            type="button"
            disabled={aiLoading}
            onClick={() => void loadSavings(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <span className="material-symbols-outlined text-sm" aria-hidden="true">
              auto_awesome
            </span>
            <span>{aiLoading ? 'Checking...' : 'AI Savings Tip'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-light-outline-variant/40">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-light-on-surface-variant">Current Estimated Total</span>
            <span className="font-mono text-lg font-semibold text-light-on-surface tabular-nums">
              {formatInr(data.originalEstimatedTotalInr)}
            </span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-light-on-surface-variant">Potential Savings Found</span>
            <span className="font-mono text-lg font-semibold text-light-secondary tabular-nums">
              -{formatInr(data.totalPotentialSavingsInr)} ({data.savingsPercent}%)
            </span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-light-on-surface-variant">Projected Lower-Cost Total</span>
            <span className="font-mono text-lg font-semibold text-light-primary tabular-nums">
              {formatInr(data.optimisedEstimatedTotalInr)}
            </span>
          </div>
        </div>

        <div className="pt-3 border-t border-light-outline-variant/40 flex flex-col gap-1 text-xs text-light-on-surface-variant">
          <span className="font-semibold text-light-on-surface">
            Active User Constraints Enforced:
          </span>
          <p>{data.activeConstraints.join(' · ')}</p>
        </div>

        {error && (
          <div className="rounded-lg bg-light-error-container text-light-on-error-container px-3 py-2 text-xs">
            {error}
          </div>
        )}

        {data.aiSavingsNote && (
          <div className="pt-3 border-t border-light-outline-variant/40 text-xs text-light-on-surface-variant leading-relaxed">
            <strong className="text-light-on-surface">AI Budget Note:</strong> {data.aiSavingsNote}
          </div>
        )}
      </section>

      {data.noSafeSavingsNote && (
        <div className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 text-xs text-light-on-surface-variant">
          {data.noSafeSavingsNote}
        </div>
      )}

      {/* Savings Opportunities Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {data.opportunities.map((opp) => (
          <article
            key={opp.id}
            className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col justify-between gap-4"
          >
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                <span className="text-light-primary">{opp.category}</span>
                <span className="font-mono text-light-secondary tabular-nums">
                  Save ~{formatInr(opp.estimatedSavingsInr)}
                </span>
              </div>

              <div className="flex flex-col gap-2 text-xs">
                <div className="flex flex-col gap-0.5">
                  <span className="text-light-on-surface-variant">Current Plan Option</span>
                  <span className="font-semibold text-light-on-surface">{opp.currentOptionLabel}</span>
                  <span className="font-mono text-light-on-surface-variant tabular-nums">
                    ~{formatInr(opp.currentEstimatedCostInr)} (estimated)
                  </span>
                </div>

                <div className="pt-2 border-t border-light-outline-variant/40 flex flex-col gap-0.5">
                  <span className="text-light-primary font-semibold">Cheaper Alternative</span>
                  <span className="font-semibold text-light-on-surface">
                    {opp.cheaperAlternativeLabel}
                  </span>
                  <span className="font-mono text-light-primary font-semibold tabular-nums">
                    ~{formatInr(opp.alternativeEstimatedCostInr)} (estimated)
                  </span>
                </div>
              </div>

              <div className="pt-2 border-t border-light-outline-variant/40 text-xs">
                <span className="font-semibold text-light-secondary">Comfort / Time Compromise:</span>
                <p className="text-light-on-surface-variant mt-0.5 leading-relaxed">
                  {opp.comfortTradeoff}
                </p>
              </div>
            </div>

            <ExpandableDetails summary="View Calculation & Constraints">
              <p>
                <strong className="text-light-on-surface">Math Basis:</strong>{' '}
                {opp.calculationBasis}
              </p>
              <p>
                <strong className="text-light-on-surface">Constraints Checked:</strong>{' '}
                {opp.constraintsRespected.join(', ')}
              </p>
              <p>{opp.verificationStatus}</p>
            </ExpandableDetails>
          </article>
        ))}
      </div>
    </div>
  );
}
