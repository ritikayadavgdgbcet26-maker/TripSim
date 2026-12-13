import { DestinationImage } from '../DestinationImage';
import { formatInr, type DestinationComparisonResult } from '../../types/trip';
import { ExpandableDetails, TabErrorOrEmpty, TabSkeleton } from '../results/SharedResultsUI';

interface DestinationComparisonPanelProps {
  comparison: DestinationComparisonResult | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onClearSelection: () => void;
  onSimulateDestination: (destinationName: string) => void;
}

export function DestinationComparisonPanel({
  comparison,
  loading,
  error,
  onRetry,
  onClearSelection,
  onSimulateDestination,
}: DestinationComparisonPanelProps) {
  if (loading) {
    return (
      <TabSkeleton
        label="Running Destination Comparison Agent across selected destinations..."
        columns={3}
      />
    );
  }

  if (error) {
    return (
      <TabErrorOrEmpty
        title="Destination Comparison Failed"
        message={error}
        onRetry={onRetry}
      />
    );
  }

  if (!comparison || comparison.entries.length === 0) {
    return null;
  }

  const colGrid =
    comparison.entries.length === 2
      ? 'grid-cols-1 md:grid-cols-2'
      : comparison.entries.length === 3
      ? 'grid-cols-1 md:grid-cols-3'
      : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4';

  return (
    <section
      aria-labelledby="compare-destinations-heading"
      className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col gap-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-light-outline-variant/40">
        <div className="flex flex-col gap-1 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-light-primary">
            <span>Side-by-Side Comparison ({comparison.entries.length} Destinations)</span>
            <span className="text-light-outline-variant" aria-hidden="true">·</span>
            <span className="text-light-on-surface-variant">
              From {comparison.origin} · {comparison.days} days · {comparison.month} ·{' '}
              {formatInr(comparison.budgetInr)} budget
            </span>
          </div>
          <h3
            id="compare-destinations-heading"
            className="text-lg font-bold text-light-on-surface"
          >
            Destination Comparison Matrix
          </h3>
          <p className="text-xs text-light-on-surface-variant leading-relaxed">
            {comparison.comparisonTakeaway}
          </p>
        </div>

        <button
          type="button"
          onClick={onClearSelection}
          className="px-3.5 py-1.5 rounded-md border border-light-outline-variant text-xs font-semibold text-light-on-surface-variant hover:text-light-on-surface whitespace-nowrap shrink-0"
        >
          Close Comparison
        </button>
      </div>

      <div className={`grid ${colGrid} gap-5 items-stretch`}>
        {comparison.entries.map((entry) => (
          <article
            key={entry.destination}
            className="border border-light-outline-variant/60 rounded-xl overflow-hidden flex flex-col justify-between bg-light-surface-container-lowest"
          >
            <div>
              <DestinationImage
                imageKey={entry.imageKey}
                alt={`${entry.destination} destination view`}
                className="w-full h-36 object-cover"
              />
              <div className="p-4 flex flex-col gap-3">
                <div>
                  <span className="text-[11px] font-semibold text-light-primary">
                    {entry.regionOrCountry}
                  </span>
                  <h4 className="text-base font-bold text-light-on-surface">
                    {entry.destination}
                  </h4>
                </div>

                {/* 8 Required Comparison Fields */}
                <dl className="flex flex-col gap-2.5 text-xs pt-2 border-t border-light-outline-variant/40">
                  <div>
                    <dt className="font-semibold text-light-on-surface-variant">
                      1. Estimated Total Trip Cost
                    </dt>
                    <dd className="font-mono font-semibold text-light-primary tabular-nums mt-0.5">
                      {entry.estimatedTotalTripCostInr}
                    </dd>
                    <dd className="text-[11px] text-light-secondary font-medium">
                      {entry.budgetFitLabel}
                    </dd>
                  </div>

                  <div>
                    <dt className="font-semibold text-light-on-surface-variant">
                      2. Distance from {comparison.origin}
                    </dt>
                    <dd className="font-mono text-light-on-surface tabular-nums mt-0.5">
                      {entry.distanceVerificationLabel}
                    </dd>
                  </div>

                  <div>
                    <dt className="font-semibold text-light-on-surface-variant">
                      3. Estimated Travel Time
                    </dt>
                    <dd className="text-light-on-surface mt-0.5">{entry.estimatedTravelTime}</dd>
                  </div>

                  <div>
                    <dt className="font-semibold text-light-on-surface-variant">
                      4. Accommodation Options
                    </dt>
                    <dd className="text-light-on-surface mt-0.5 leading-relaxed">
                      {entry.accommodationOptions}
                    </dd>
                  </div>

                  <div>
                    <dt className="font-semibold text-light-on-surface-variant">
                      5. Major Attractions
                    </dt>
                    <dd className="text-light-on-surface mt-0.5">
                      {entry.majorAttractions.join(' · ')}
                    </dd>
                  </div>

                  <div>
                    <dt className="font-semibold text-light-on-surface-variant">
                      6. Local Transport
                    </dt>
                    <dd className="text-light-on-surface mt-0.5 leading-relaxed">
                      {entry.localTransport}
                    </dd>
                  </div>

                  <div>
                    <dt className="font-semibold text-light-on-surface-variant">
                      7. Seasonal Suitability ({comparison.month})
                    </dt>
                    <dd className="text-light-on-surface mt-0.5 leading-relaxed">
                      {entry.seasonalSuitability}
                    </dd>
                  </div>

                  <div>
                    <dt className="font-semibold text-light-on-surface-variant">
                      8. Travel Convenience
                    </dt>
                    <dd className="text-light-on-surface mt-0.5 leading-relaxed">
                      {entry.travelConvenience}
                    </dd>
                  </div>
                </dl>

                <ExpandableDetails summary="View Data Attribution">
                  <p>{entry.verificationNote}</p>
                </ExpandableDetails>
              </div>
            </div>

            <div className="p-4 pt-3 border-t border-light-outline-variant/40">
              <button
                type="button"
                onClick={() => onSimulateDestination(entry.destination)}
                className="w-full py-2 px-3 rounded-md bg-light-primary text-light-on-primary text-xs font-semibold hover:bg-light-primary-container transition-colors whitespace-nowrap"
              >
                Simulate {entry.destination}
              </button>
            </div>
          </article>
        ))}
      </div>

      <p className="text-[11px] text-light-on-surface-variant">
        Source: {comparison.sourceAttribution}
      </p>
    </section>
  );
}
