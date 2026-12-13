import { useEffect, useRef, useState } from 'react';
import { extractApiErrorMessage, fetchApi, parseApiJson } from '../../lib/apiConfig';
import type { TravelSafetyResponse, TripPlan } from '../../types/trip';

interface TravelSafetyPanelProps {
  trip: TripPlan;
}

export function TravelSafetyPanel({ trip }: TravelSafetyPanelProps) {
  const [safety, setSafety] = useState<TravelSafetyResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastDestRef = useRef<string | null>(null);

  async function fetchSafety(force = false) {
    if (!force && lastDestRef.current === trip.destination) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchApi(
        `/api/intel/safety?destination=${encodeURIComponent(trip.destination)}`,
        { headers: { Accept: 'application/json' }, credentials: 'same-origin' },
        'Travel Safety'
      );
      const payload = await parseApiJson<TravelSafetyResponse & { error?: unknown }>(
        res,
        'Travel Safety'
      );
      if (!res.ok) {
        throw new Error(
          extractApiErrorMessage(payload.error, 'Could not retrieve safety information.')
        );
      }
      lastDestRef.current = trip.destination;
      setSafety(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load travel safety details.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchSafety(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip.destination]);

  const encodedDest = encodeURIComponent(trip.destination);

  return (
    <div className="flex flex-col gap-6">
      <section className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-light-on-surface">
              Travel Safety &amp; Verified Emergency Info
            </h2>
            <p className="text-xs text-light-on-surface-variant mt-0.5">
              Provides verified national emergency numbers, official government travel advisory links, and quick local emergency service lookups. Unverified emergency numbers are never fabricated.
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void fetchSafety(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low whitespace-nowrap shrink-0"
          >
            <span className="material-symbols-outlined text-base" aria-hidden="true">
              verified_user
            </span>
            <span>{loading ? 'Checking...' : 'Refresh Safety Info'}</span>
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
            onClick={() => void fetchSafety(true)}
            className="font-semibold underline whitespace-nowrap"
          >
            Retry Safety Check
          </button>
        </div>
      )}

      {loading && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6" aria-busy="true">
          <div className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-6 h-48 animate-pulse" />
          <div className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-6 h-48 animate-pulse" />
        </div>
      )}

      {!loading && safety && (
        <>
          {/* Verified Emergency Contacts */}
          <section className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-light-on-surface">
                Verified Emergency Numbers{' '}
                {safety.countryName ? `(${safety.countryName})` : ''}
              </h3>
              <span
                className={`text-xs font-semibold ${
                  safety.emergencyNumbersVerified ? 'text-light-primary' : 'text-light-secondary'
                }`}
              >
                {safety.emergencyNumbersVerified
                  ? 'Verified Official Public Helpline Directory'
                  : 'Local Emergency Number Unverified'}
              </span>
            </div>

            {safety.unverifiedWarning ? (
              <div className="p-4 rounded-xl bg-secondary-95/75 text-xs text-light-on-surface leading-relaxed">
                {safety.unverifiedWarning}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {safety.emergencyContacts.map((item) => (
                  <div
                    key={`${item.service}-${item.number}`}
                    className="p-4 rounded-xl bg-light-surface-container-low flex flex-col justify-between gap-2"
                  >
                    <div className="flex flex-col gap-1">
                      <span className="text-xs font-semibold text-light-on-surface">
                        {item.service}
                      </span>
                      <p className="font-mono text-xl font-bold text-light-primary tabular-nums">
                        {item.number}
                      </p>
                      <p className="text-xs text-light-on-surface-variant leading-relaxed">
                        {item.notes}
                      </p>
                    </div>
                    <span className="text-[11px] text-light-on-surface-variant pt-2 border-t border-light-outline-variant/40">
                      Source: {item.officialSource}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Official Travel Advisories & Local Services */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-light-on-surface">
                  Official Travel Advisories
                </h3>
                <span className="text-xs text-light-on-surface-variant">
                  Checked {safety.lastChecked}
                </span>
              </div>

              {safety.liveAdvisoryAvailable && safety.liveAdvisoryMessage ? (
                <div className="p-3.5 rounded-lg bg-primary-95/40 border border-light-primary/25 text-xs flex flex-col gap-1">
                  <span className="font-semibold text-light-primary">
                    Live Advisory Index: {safety.liveAdvisoryScore?.toFixed(1)} / 5.0
                  </span>
                  <p className="text-light-on-surface">{safety.liveAdvisoryMessage}</p>
                  <span className="text-[11px] text-light-on-surface-variant">
                    Source: {safety.liveAdvisorySource}
                  </span>
                </div>
              ) : (
                <p className="text-xs text-light-on-surface-variant">
                  Consult official government portals below for real-time regional notices and entry rules:
                </p>
              )}

              <div className="flex flex-col gap-2">
                {safety.officialAdvisoryLinks.map((link) => (
                  <a
                    key={link.url}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-3 p-3 rounded-lg bg-light-surface-container-low hover:bg-light-surface-container transition-colors text-xs"
                  >
                    <div>
                      <span className="font-semibold text-light-primary block">{link.label}</span>
                      <span className="text-[11px] text-light-on-surface-variant">{link.issuer}</span>
                    </div>
                    <span className="material-symbols-outlined text-base text-light-primary">
                      open_in_new
                    </span>
                  </a>
                ))}
              </div>
            </section>

            <section className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col gap-4">
              <h3 className="text-base font-semibold text-light-on-surface">
                Nearest Essential Local Services &amp; Guidance
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {[
                  {
                    label: 'Nearest Hospitals & Clinics',
                    icon: 'local_hospital',
                    q: `hospitals near ${encodedDest}`,
                  },
                  {
                    label: '24-Hour Pharmacies',
                    icon: 'medication',
                    q: `pharmacy near ${encodedDest}`,
                  },
                  {
                    label: 'Nearest Police Stations',
                    icon: 'local_police',
                    q: `police station near ${encodedDest}`,
                  },
                  {
                    label: 'Official Tourist Help Centers',
                    icon: 'info',
                    q: `tourist information center near ${encodedDest}`,
                  },
                ].map((svc) => (
                  <a
                    key={svc.label}
                    href={`https://www.openstreetmap.org/search?query=${encodeURIComponent(svc.q)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2.5 p-3 rounded-lg bg-light-surface-container-low hover:bg-light-surface-container transition-colors"
                  >
                    <span className="material-symbols-outlined text-lg text-light-primary">
                      {svc.icon}
                    </span>
                    <span className="font-semibold text-light-on-surface">{svc.label} →</span>
                  </a>
                ))}
              </div>

              <ul className="list-disc pl-5 flex flex-col gap-1.5 text-xs text-light-on-surface-variant leading-relaxed pt-2 border-t border-light-outline-variant/40">
                {safety.localSafetyGuidance.map((tip, idx) => (
                  <li key={idx}>{tip}</li>
                ))}
              </ul>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
