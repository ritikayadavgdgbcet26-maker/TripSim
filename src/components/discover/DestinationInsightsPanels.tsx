import { DestinationImage } from '../DestinationImage';
import type {
  AlternativeDestinationsResult,
  SeasonalTravelResult,
} from '../../types/trip';
import { TabErrorOrEmpty, TabSkeleton } from '../results/SharedResultsUI';

interface AlternativesSectionProps {
  result: AlternativeDestinationsResult | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onClose: () => void;
  onSelectForCompare: (destName: string) => void;
  onSimulateAlternative: (destName: string) => void;
}

export function AlternativesSection({
  result,
  loading,
  error,
  onRetry,
  onClose,
  onSelectForCompare,
  onSimulateAlternative,
}: AlternativesSectionProps) {
  if (loading) {
    return (
      <TabSkeleton
        label="Running Alternative Destination Agent for comparable options..."
        columns={3}
      />
    );
  }

  if (error) {
    return (
      <TabErrorOrEmpty
        title="Alternative Destinations Unavailable"
        message={error}
        onRetry={onRetry}
      />
    );
  }

  if (!result) return null;

  return (
    <section
      aria-labelledby="alternatives-heading"
      className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col gap-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-light-outline-variant/40">
        <div>
          <span className="text-xs font-semibold text-light-primary">
            Alternative Destination Agent · {result.sourceAttribution}
          </span>
          <h3 id="alternatives-heading" className="text-lg font-bold text-light-on-surface mt-0.5">
            Comparable Alternatives to {result.baseDestination}
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="px-3 py-1.5 rounded-md border border-light-outline-variant text-xs font-semibold text-light-on-surface-variant hover:text-light-on-surface whitespace-nowrap shrink-0"
        >
          Close
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {result.alternatives.map((alt) => (
          <article
            key={alt.id}
            className="border border-light-outline-variant/60 rounded-xl overflow-hidden flex flex-col justify-between bg-light-surface-container-lowest"
          >
            <div>
              <DestinationImage
                imageKey={alt.imageKey}
                alt={`${alt.name} alternative destination`}
                className="w-full h-36 object-cover"
              />
              <div className="p-4 flex flex-col gap-2.5 text-xs">
                <div>
                  <span className="text-[11px] font-semibold text-light-primary">
                    {alt.regionOrCountry} · {alt.distanceVerificationLabel}
                  </span>
                  <h4 className="text-base font-bold text-light-on-surface mt-0.5">
                    {alt.name}
                  </h4>
                </div>

                <div className="font-mono font-semibold text-light-secondary tabular-nums">
                  {alt.estimatedTotalCostInr} · {alt.costDifferenceLabel}
                </div>

                <p className="text-light-on-surface-variant leading-relaxed">
                  <strong className="text-light-on-surface">Why Similar:</strong> {alt.whySimilar}
                </p>
                <p className="text-light-on-surface-variant leading-relaxed">
                  <strong className="text-light-on-surface">Travel Convenience:</strong>{' '}
                  {alt.travelConvenience}
                </p>
                <p className="text-light-on-surface-variant leading-relaxed">
                  <strong className="text-light-on-surface">Experience Difference:</strong>{' '}
                  {alt.experienceDifferences}
                </p>
              </div>
            </div>

            <div className="p-4 pt-3 border-t border-light-outline-variant/40 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onSelectForCompare(alt.name)}
                className="flex-1 py-2 px-3 rounded-md border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low whitespace-nowrap"
              >
                + Compare
              </button>
              <button
                type="button"
                onClick={() => onSimulateAlternative(alt.name)}
                className="flex-1 py-2 px-3 rounded-md bg-light-primary text-light-on-primary text-xs font-semibold hover:bg-light-primary-container whitespace-nowrap"
              >
                Simulate
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

interface SeasonalSectionProps {
  result: SeasonalTravelResult | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onClose: () => void;
}

export function SeasonalSection({
  result,
  loading,
  error,
  onRetry,
  onClose,
}: SeasonalSectionProps) {
  if (loading) {
    return (
      <TabSkeleton
        label="Checking Open-Meteo telemetry & running Seasonal Travel Agent..."
        columns={2}
      />
    );
  }

  if (error) {
    return (
      <TabErrorOrEmpty
        title="Seasonal Travel Analysis Unavailable"
        message={error}
        onRetry={onRetry}
      />
    );
  }

  if (!result) return null;

  return (
    <section
      aria-labelledby="seasonal-intel-heading"
      className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-light-outline-variant/40">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="text-light-primary">{result.seasonClassification}</span>
            <span className="text-light-outline-variant" aria-hidden="true">·</span>
            <span className="text-light-secondary">{result.historicalPatternLabel}</span>
          </div>
          <h3 id="seasonal-intel-heading" className="text-lg font-bold text-light-on-surface mt-0.5">
            Seasonal Outlook: {result.destination} in {result.travelMonth}
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="px-3 py-1.5 rounded-md border border-light-outline-variant text-xs font-semibold text-light-on-surface-variant hover:text-light-on-surface whitespace-nowrap shrink-0"
        >
          Close
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
        <div className="flex flex-col gap-2">
          <span className="font-semibold text-light-on-surface">
            Historical Weather & Monsoon Conditions ({result.travelMonth})
          </span>
          <p className="text-light-on-surface-variant leading-relaxed">
            {result.historicalWeatherSummary}
          </p>
          <p className="text-light-on-surface-variant leading-relaxed">
            <strong className="text-light-secondary">Monsoon / Weather Cautions:</strong>{' '}
            {result.monsoonAndWeatherRisks}
          </p>
          <p className="text-light-on-surface-variant leading-relaxed">
            <strong className="text-light-on-surface">Peak vs Off-Season Impact:</strong>{' '}
            {result.peakVsOffSeasonNote}
          </p>
        </div>

        <div className="flex flex-col gap-3">
          <div>
            <span className="font-semibold text-light-primary">
              Recommended Seasonal Activities
            </span>
            <ul className="list-disc pl-4 text-light-on-surface-variant mt-1 space-y-1">
              {result.seasonalActivities.map((act, idx) => (
                <li key={idx}>{act}</li>
              ))}
            </ul>
          </div>

          <div>
            <span className="font-semibold text-light-secondary">
              Travel Advisories & Verification
            </span>
            <ul className="list-disc pl-4 text-light-on-surface-variant mt-1 space-y-1">
              {result.travelAdvisories.map((adv, idx) => (
                <li key={idx}>{adv}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <div className="pt-3 border-t border-light-outline-variant/40 flex flex-col gap-1 text-xs">
        <span className="font-semibold text-light-primary">
          {result.liveWeatherAvailable ? result.liveWeatherWindowLabel : 'Live Forecast Status'}
        </span>
        <p className="text-light-on-surface-variant leading-relaxed">{result.liveWeatherSummary}</p>
        <p className="text-[11px] text-light-on-surface-variant mt-1">
          Source: {result.sourceAttribution}
        </p>
      </div>
    </section>
  );
}
