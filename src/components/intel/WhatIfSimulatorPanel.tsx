import { useMemo, useState } from 'react';
import { computeWhatIfComparison, type WhatIfScenarioInputs } from '../../lib/tripIntelligence';
import { formatInr, type BudgetTier, type TripPlan } from '../../types/trip';

interface WhatIfSimulatorPanelProps {
  trip: TripPlan;
  selectedTransportMode: string | null;
  onApplyScenario: (scenario: {
    startDate: string;
    days: number;
    travelers: number;
    totalBudgetInr: number;
    transportMode: string;
    stayTier: BudgetTier;
    updatedTotalInr: number;
  }) => void;
  onRerunAgentsWithScenario: (scenario: {
    startDate: string;
    days: number;
    travelers: number;
    totalBudgetInr: number;
    transportMode: string;
    stayTier: BudgetTier;
  }) => void;
}

export function WhatIfSimulatorPanel({
  trip,
  selectedTransportMode,
  onApplyScenario,
  onRerunAgentsWithScenario,
}: WhatIfSimulatorPanelProps) {
  const availableModes = useMemo(() => {
    const modes = (trip.simulationData.transport?.intercity ?? []).map((t) => t.mode);
    const defaults = ['Flight', 'Train', 'AC Bus', 'Road / Car'];
    return Array.from(new Set([...modes, ...defaults]));
  }, [trip.simulationData.transport]);

  const initialTransport = selectedTransportMode || availableModes[0] || 'Train';

  const [scenario, setScenario] = useState<WhatIfScenarioInputs>({
    startDate: trip.startDate || '',
    days: trip.days,
    travelers: trip.travelers,
    totalBudgetInr: trip.totalBudgetInr || trip.estimatedTotalInr || 35000,
    transportMode: initialTransport,
    stayTier: trip.budgetTier,
  });

  const [appliedNotice, setAppliedNotice] = useState(false);

  const comparison = useMemo(
    () => computeWhatIfComparison(trip, initialTransport, scenario),
    [trip, initialTransport, scenario]
  );

  const hasChanges =
    scenario.days !== trip.days ||
    scenario.travelers !== trip.travelers ||
    scenario.stayTier !== trip.budgetTier ||
    scenario.transportMode !== initialTransport ||
    scenario.startDate !== (trip.startDate || '') ||
    scenario.totalBudgetInr !== (trip.totalBudgetInr || trip.estimatedTotalInr || 35000);

  function resetScenario() {
    setScenario({
      startDate: trip.startDate || '',
      days: trip.days,
      travelers: trip.travelers,
      totalBudgetInr: trip.totalBudgetInr || trip.estimatedTotalInr || 35000,
      transportMode: initialTransport,
      stayTier: trip.budgetTier,
    });
    setAppliedNotice(false);
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-light-on-surface">
              What-If Trip Simulator
            </h2>
            <p className="text-xs text-light-on-surface-variant mt-0.5">
              Test changes to dates, group size, total budget, transport, or stay category. Affected costs and itinerary pacing update instantly without re-running Groq AI until you ask.
            </p>
          </div>
          {hasChanges && (
            <button
              type="button"
              onClick={resetScenario}
              className="text-xs font-semibold text-light-secondary hover:underline whitespace-nowrap shrink-0"
            >
              Reset to Current Trip
            </button>
          )}
        </div>

        {/* Interactive Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <label className="flex flex-col gap-1.5 text-xs font-semibold text-light-on-surface">
            <span>Start Date</span>
            <input
              type="date"
              value={scenario.startDate}
              onChange={(e) => {
                setAppliedNotice(false);
                setScenario((prev) => ({ ...prev, startDate: e.target.value }));
              }}
              className="px-3 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-sm font-medium text-light-on-surface focus:border-light-primary focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-xs font-semibold text-light-on-surface">
            <span className="flex items-center justify-between">
              <span>Trip Duration</span>
              <span className="font-mono text-light-primary tabular-nums">
                {scenario.days} {scenario.days === 1 ? 'Day' : 'Days'}
              </span>
            </span>
            <input
              type="range"
              min={1}
              max={21}
              value={scenario.days}
              onChange={(e) => {
                setAppliedNotice(false);
                setScenario((prev) => ({ ...prev, days: Number(e.target.value) }));
              }}
              className="accent-light-primary h-2 mt-2"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-xs font-semibold text-light-on-surface">
            <span className="flex items-center justify-between">
              <span>Number of Travellers</span>
              <span className="font-mono text-light-primary tabular-nums">
                {scenario.travelers} {scenario.travelers === 1 ? 'Person' : 'People'}
              </span>
            </span>
            <input
              type="range"
              min={1}
              max={16}
              value={scenario.travelers}
              onChange={(e) => {
                setAppliedNotice(false);
                setScenario((prev) => ({ ...prev, travelers: Number(e.target.value) }));
              }}
              className="accent-light-primary h-2 mt-2"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-xs font-semibold text-light-on-surface">
            <span>Target Total Budget (INR)</span>
            <input
              type="number"
              min={3000}
              step={1000}
              value={scenario.totalBudgetInr}
              onChange={(e) => {
                setAppliedNotice(false);
                setScenario((prev) => ({
                  ...prev,
                  totalBudgetInr: Math.max(0, Number(e.target.value) || 0),
                }));
              }}
              className="px-3 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest font-mono text-sm font-medium text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-xs font-semibold text-light-on-surface">
            <span>Transportation Choice</span>
            <select
              value={scenario.transportMode}
              onChange={(e) => {
                setAppliedNotice(false);
                setScenario((prev) => ({ ...prev, transportMode: e.target.value }));
              }}
              className="px-3 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-sm font-medium text-light-on-surface focus:border-light-primary focus:outline-none"
            >
              {availableModes.map((mode) => (
                <option key={mode} value={mode}>
                  {mode}
                </option>
              ))}
            </select>
          </label>

          <div className="flex flex-col gap-1.5 text-xs font-semibold text-light-on-surface">
            <span>Accommodation Category</span>
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-md bg-light-surface-container-low border border-light-outline-variant/60">
              {(['Budget', 'Mid-range', 'Luxury'] as BudgetTier[]).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => {
                    setAppliedNotice(false);
                    setScenario((prev) => ({ ...prev, stayTier: tier }));
                  }}
                  className={`py-1.5 px-2 rounded-sm text-xs font-semibold transition-colors whitespace-nowrap ${
                    scenario.stayTier === tier
                      ? 'bg-light-primary text-light-on-primary'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {tier}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Original vs Updated Summary Strip */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col gap-1">
          <span className="text-xs text-light-on-surface-variant font-medium">
            Original Plan Total (estimated)
          </span>
          <p className="font-mono text-xl font-bold text-light-on-surface tabular-nums">
            {formatInr(comparison.originalTotalInr)}
          </p>
          <span className="text-xs text-light-on-surface-variant">
            {trip.days} days · {trip.travelers} {trip.travelers === 1 ? 'person' : 'people'} ·{' '}
            {trip.budgetTier}
          </span>
        </div>

        <div className="bg-light-surface-container-lowest border border-light-primary/50 rounded-xl p-5 shadow-sm flex flex-col gap-1">
          <span className="text-xs text-light-primary font-semibold">
            Updated What-If Total (estimated)
          </span>
          <p className="font-mono text-xl font-bold text-light-primary tabular-nums">
            {formatInr(comparison.updatedTotalInr)}
          </p>
          <span className="text-xs text-light-on-surface-variant tabular-nums">
            {formatInr(comparison.perPersonUpdatedInr)} per person · Includes 12% buffer
          </span>
        </div>

        <div className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col gap-1">
          <span className="text-xs text-light-on-surface-variant font-medium">
            Cost Difference &amp; Target Fit
          </span>
          <p
            className={`font-mono text-xl font-bold tabular-nums ${
              comparison.totalDeltaInr > 0
                ? 'text-light-secondary'
                : comparison.totalDeltaInr < 0
                ? 'text-light-primary'
                : 'text-light-on-surface'
            }`}
          >
            {comparison.totalDeltaInr === 0
              ? '₹0 (No change)'
              : `${comparison.totalDeltaInr > 0 ? '+' : '-'}${formatInr(
                  Math.abs(comparison.totalDeltaInr)
                )}`}
          </p>
          <span
            className={`text-xs font-semibold tabular-nums ${
              comparison.withinTargetBudget ? 'text-light-primary' : 'text-light-secondary'
            }`}
          >
            {comparison.withinTargetBudget
              ? `Within target budget (${formatInr(Math.abs(comparison.targetDeltaInr))} spare)`
              : `Exceeds target budget by ${formatInr(Math.abs(comparison.targetDeltaInr))}`}
          </span>
        </div>
      </section>

      {/* Detailed Category Comparison Table */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl overflow-hidden shadow-sm">
        <div className="px-6 py-4 border-b border-light-outline-variant/50 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-light-on-surface">
            Line-by-Line Cost Impact (Original vs Updated)
          </h3>
          <span className="text-xs text-light-on-surface-variant">
            All figures in INR (estimated)
          </span>
        </div>
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                <th className="px-5 py-3 text-xs font-semibold text-light-on-surface-variant">
                  Cost Component
                </th>
                <th className="px-5 py-3 text-xs font-semibold text-light-on-surface-variant">
                  Updated Basis
                </th>
                <th className="px-5 py-3 text-xs font-semibold text-light-on-surface-variant text-right">
                  Original
                </th>
                <th className="px-5 py-3 text-xs font-semibold text-light-on-surface-variant text-right">
                  Updated
                </th>
                <th className="px-5 py-3 text-xs font-semibold text-light-on-surface-variant text-right">
                  Difference
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/40 text-xs">
              {comparison.categoryDiffs.map((row) => (
                <tr key={row.category}>
                  <td className="px-5 py-3 font-semibold text-light-on-surface">{row.category}</td>
                  <td className="px-5 py-3 text-light-on-surface-variant">{row.basisNote}</td>
                  <td className="px-5 py-3 font-mono text-right text-light-on-surface-variant tabular-nums whitespace-nowrap">
                    {formatInr(row.originalInr)}
                  </td>
                  <td className="px-5 py-3 font-mono font-semibold text-right text-light-on-surface tabular-nums whitespace-nowrap">
                    {formatInr(row.updatedInr)}
                  </td>
                  <td
                    className={`px-5 py-3 font-mono font-semibold text-right tabular-nums whitespace-nowrap ${
                      row.deltaInr > 0
                        ? 'text-light-secondary'
                        : row.deltaInr < 0
                        ? 'text-light-primary'
                        : 'text-light-on-surface-variant'
                    }`}
                  >
                    {row.deltaInr === 0
                      ? '₹0'
                      : `${row.deltaInr > 0 ? '+' : '-'}${formatInr(Math.abs(row.deltaInr))}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Itinerary Pacing Impact + Apply Actions */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col gap-4">
        <h3 className="text-sm font-semibold text-light-on-surface">
          Itinerary &amp; Logistics Recommendations for This Scenario
        </h3>
        <ul className="list-disc pl-5 flex flex-col gap-1.5 text-xs text-light-on-surface-variant leading-relaxed">
          {comparison.itineraryAdjustments.map((note, idx) => (
            <li key={idx}>{note}</li>
          ))}
        </ul>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-light-outline-variant/40">
          {appliedNotice ? (
            <span className="text-xs font-semibold text-light-primary">
              Updated parameters applied to your active trip summary!
            </span>
          ) : (
            <span className="text-xs text-light-on-surface-variant">
              Satisfied with this scenario? Apply immediately or regenerate AI agent sections.
            </span>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                onApplyScenario({
                  ...scenario,
                  updatedTotalInr: comparison.updatedTotalInr,
                });
                setAppliedNotice(true);
              }}
              className="px-4 py-2 rounded-md border border-light-primary text-light-primary text-xs font-semibold hover:bg-primary-95/40 transition-colors whitespace-nowrap shrink-0"
            >
              Apply Instant Update to Trip
            </button>

            <button
              type="button"
              onClick={() => onRerunAgentsWithScenario(scenario)}
              className="px-4 py-2 rounded-md bg-light-primary text-light-on-primary text-xs font-semibold hover:bg-light-primary-container transition-colors whitespace-nowrap shrink-0"
            >
              Re-simulate Full AI Plan
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
