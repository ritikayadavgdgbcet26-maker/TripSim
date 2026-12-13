import { useEffect, useRef, useState } from 'react';
import { extractApiErrorMessage, fetchApi, parseApiJson } from '../../lib/apiConfig';
import type { TripPlan, VerifiedHiddenGemLink } from '../../types/trip';

interface HiddenGemsPanelProps {
  trip: TripPlan;
}

export function HiddenGemsPanel({ trip }: HiddenGemsPanelProps) {
  const [verifiedGems, setVerifiedGems] = useState<VerifiedHiddenGemLink[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastDestRef = useRef<string | null>(null);

  async function loadVerifiedGems(force = false) {
    if (!force && lastDestRef.current === trip.destination) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchApi(
        `/api/intel/hidden-gems?destination=${encodeURIComponent(trip.destination)}`,
        { headers: { Accept: 'application/json' }, credentials: 'same-origin' },
        'Hidden Gems'
      );
      const payload = await parseApiJson<{
        items?: VerifiedHiddenGemLink[];
        error?: unknown;
      }>(res, 'Hidden Gems');
      if (!res.ok) {
        throw new Error(
          extractApiErrorMessage(payload.error, 'Could not load verified local landmarks.')
        );
      }
      lastDestRef.current = trip.destination;
      setVerifiedGems(Array.isArray(payload.items) ? payload.items : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch hidden gem sources.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadVerifiedGems(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip.destination]);

  const simulatedGems = trip.simulationData.places?.hiddenGems ?? [];

  return (
    <div className="flex flex-col gap-6">
      <section className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-light-on-surface">
              Hidden Gems &amp; Verified Local Discoveries
            </h2>
            <p className="text-xs text-light-on-surface-variant mt-0.5">
              Combines lesser-known landmarks from real Wikipedia Geosearch source links with your simulated hidden gems, clearly showing verification status for every place.
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadVerifiedGems(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low whitespace-nowrap shrink-0"
          >
            <span className="material-symbols-outlined text-base" aria-hidden="true">
              explore
            </span>
            <span>{loading ? 'Searching Sources...' : 'Refresh Verified Gems'}</span>
          </button>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="bg-light-error-container text-light-on-error-container rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs font-medium"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadVerifiedGems(true)}
            className="font-semibold underline whitespace-nowrap"
          >
            Retry Source Lookup
          </button>
        </div>
      )}

      {/* Section 1: Verified External Source Gems */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-base font-semibold text-light-on-surface">
            Source-Verified Local Landmarks &amp; Experiences
          </h3>
          <span className="text-xs text-light-primary font-semibold">
            External source links verified via Wikipedia
          </span>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4" aria-busy="true">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 h-36 animate-pulse"
              />
            ))}
          </div>
        ) : verifiedGems.length === 0 ? (
          <div className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-6 text-xs text-light-on-surface-variant">
            No nearby Wikipedia articles returned for this exact query. Explore the simulated hidden gems below and verify timings locally.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {verifiedGems.map((gem) => (
              <article
                key={gem.title}
                className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col justify-between gap-3"
              >
                <div className="flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-light-primary">
                      <span className="material-symbols-outlined text-sm" aria-hidden="true">
                        verified
                      </span>
                      <span>{gem.verificationStatus}</span>
                    </span>
                    {typeof gem.distanceMeters === 'number' && (
                      <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                        {(gem.distanceMeters / 1000).toFixed(1)} km from center
                      </span>
                    )}
                  </div>

                  <h4 className="text-base font-semibold text-light-on-surface">{gem.title}</h4>
                  <p className="text-xs text-light-on-surface-variant leading-relaxed">
                    {gem.summary}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-outline-variant/40 text-xs">
                  <span className="text-light-on-surface-variant">Source: {gem.sourceName}</span>
                  <div className="flex items-center gap-3">
                    {typeof gem.lat === 'number' && typeof gem.lng === 'number' && (
                      <a
                        href={`https://www.openstreetmap.org/?mlat=${gem.lat}&mlon=${gem.lng}#map=15/${gem.lat}/${gem.lng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-light-on-surface hover:underline"
                      >
                        Map Pin →
                      </a>
                    )}
                    <a
                      href={gem.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-light-primary hover:underline"
                    >
                      Read Source →
                    </a>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Section 2: Curated / AI Simulation Hidden Gems */}
      {simulatedGems.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-base font-semibold text-light-on-surface">
              Trip Plan Hidden Gems (From Attractions Agent)
            </h3>
            <span className="text-xs text-light-secondary font-semibold">
              Confirm seasonal opening locally before visiting
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {simulatedGems.map((place, idx) => (
              <article
                key={`${place.name}-${idx}`}
                className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col justify-between gap-2.5"
              >
                <div className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-light-secondary">
                    {place.verificationStatus || 'AI Estimate (Unverified live)'}
                  </span>
                  <h4 className="text-sm font-semibold text-light-on-surface">{place.name}</h4>
                  <p className="text-xs text-light-on-surface-variant leading-relaxed">
                    {place.description}
                  </p>
                </div>
                <div className="pt-2 border-t border-light-outline-variant/40 text-xs text-light-on-surface-variant flex items-center justify-between gap-2">
                  <span>{place.bestTimeToVisit}</span>
                  <span className="font-mono font-semibold text-light-on-surface">
                    {place.entryFeeInr}
                  </span>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
