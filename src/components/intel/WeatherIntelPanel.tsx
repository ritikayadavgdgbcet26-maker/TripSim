import { useEffect, useMemo, useRef, useState } from 'react';
import { extractApiErrorMessage, fetchApi, parseApiJson } from '../../lib/apiConfig';
import type { TripPlan, WeatherIntelResponse } from '../../types/trip';

interface WeatherIntelPanelProps {
  trip: TripPlan;
  onWeatherLoaded?: (weather: WeatherIntelResponse | null) => void;
}

export function WeatherIntelPanel({ trip, onWeatherLoaded }: WeatherIntelPanelProps) {
  const [weather, setWeather] = useState<WeatherIntelResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onWeatherLoadedRef = useRef(onWeatherLoaded);
  onWeatherLoadedRef.current = onWeatherLoaded;

  const queryKey = `${trip.destination}|${trip.startDate || ''}|${trip.days}`;
  const lastFetchedRef = useRef<string | null>(null);

  async function fetchWeather(force = false) {
    if (!force && lastFetchedRef.current === queryKey) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        destination: trip.destination,
        days: String(trip.days),
      });
      if (trip.startDate) params.set('startDate', trip.startDate);

      const res = await fetchApi(
        `/api/intel/weather?${params.toString()}`,
        { headers: { Accept: 'application/json' }, credentials: 'same-origin' },
        'Weather Intelligence'
      );
      const payload = await parseApiJson<WeatherIntelResponse & { error?: unknown }>(
        res,
        'Weather Intelligence'
      );
      if (!res.ok) {
        throw new Error(
          extractApiErrorMessage(payload.error, 'Could not retrieve weather forecast.')
        );
      }
      lastFetchedRef.current = queryKey;
      setWeather(payload);
      onWeatherLoadedRef.current?.(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Weather lookup failed.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchWeather(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey]);

  const outdoorVsIndoor = useMemo(() => {
    const allPlaces = [
      ...(trip.simulationData.places?.majorAttractions ?? []),
      ...(trip.simulationData.places?.hiddenGems ?? []),
    ];
    const indoorKeywords = ['museum', 'palace', 'temple', 'market', 'bazaar', 'cafe', 'gallery', 'fort', 'hall', 'monastery'];
    const outdoor: string[] = [];
    const indoor: string[] = [];

    for (const p of allPlaces) {
      const hay = `${p.name} ${p.description} ${(p.categoryTags ?? []).join(' ')}`.toLowerCase();
      if (indoorKeywords.some((k) => hay.includes(k))) {
        indoor.push(p.name);
      } else {
        outdoor.push(p.name);
      }
    }
    return {
      outdoor: outdoor.slice(0, 5),
      indoor: indoor.slice(0, 5),
    };
  }, [trip.simulationData.places]);

  return (
    <div className="flex flex-col gap-6">
      <section className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-light-on-surface">
              Weather Intelligence Agent
            </h2>
            <p className="text-xs text-light-on-surface-variant mt-0.5">
              Real meteorological forecasts from Open-Meteo when your travel window is within 16 days. Weather figures are never invented beyond the live meteorological horizon.
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void fetchWeather(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low whitespace-nowrap shrink-0"
          >
            <span className="material-symbols-outlined text-base" aria-hidden="true">
              refresh
            </span>
            <span>{loading ? 'Checking Forecast...' : 'Refresh Forecast'}</span>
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
            onClick={() => void fetchWeather(true)}
            className="font-semibold underline whitespace-nowrap"
          >
            Retry Weather Check
          </button>
        </div>
      )}

      {loading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" aria-busy="true">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm h-32 animate-pulse"
            />
          ))}
        </div>
      )}

      {!loading && weather && (
        <>
          {/* Source, Uncertainty & Disruption Alerts */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`text-xs font-semibold ${
                    weather.liveForecastAvailable ? 'text-light-primary' : 'text-light-secondary'
                  }`}
                >
                  {weather.liveForecastAvailable
                    ? 'Verified Live Meteorological Feed'
                    : 'Live Date-Aligned Forecast Unavailable'}
                </span>
                <span className="text-xs text-light-on-surface-variant font-mono tabular-nums">
                  {weather.resolvedLocationName || weather.destination}
                  {weather.lat !== null && weather.lng !== null
                    ? ` (${weather.lat.toFixed(2)}, ${weather.lng.toFixed(2)})`
                    : ''}
                </span>
              </div>

              {weather.reasonIfUnavailable && (
                <p className="text-xs text-light-on-surface bg-secondary-95/70 rounded-lg p-3 leading-relaxed">
                  {weather.reasonIfUnavailable}
                </p>
              )}

              <div className="flex flex-col gap-1.5">
                <h3 className="text-sm font-semibold text-light-on-surface">
                  Forecast Uncertainty &amp; Horizon Explanation
                </h3>
                <p className="text-xs text-light-on-surface-variant leading-relaxed">
                  {weather.forecastUncertaintyNote}
                </p>
                <p className="text-[11px] text-light-on-surface-variant">
                  Source: {weather.sourceName} · Checked {weather.lastChecked}
                </p>
              </div>
            </div>

            <div className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col gap-3">
              <h3 className="text-sm font-semibold text-light-on-surface">
                Travel Disruption Watch &amp; Activity Split
              </h3>
              <ul className="list-disc pl-5 flex flex-col gap-1 text-xs text-light-on-surface-variant leading-relaxed">
                {weather.disruptionAlerts.map((alert, idx) => (
                  <li key={idx}>{alert}</li>
                ))}
              </ul>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-light-outline-variant/40 text-xs">
                <div className="p-3 rounded-lg bg-light-surface-container-low">
                  <span className="font-semibold text-light-primary block mb-1">
                    Best for Clear / Outdoor Windows
                  </span>
                  {outdoorVsIndoor.outdoor.length > 0 ? (
                    <ul className="list-disc pl-4 text-light-on-surface-variant space-y-0.5">
                      {outdoorVsIndoor.outdoor.map((name) => (
                        <li key={name}>{name}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-light-on-surface-variant">
                      Open scenic walks &amp; viewpoints during morning dry slots.
                    </p>
                  )}
                </div>

                <div className="p-3 rounded-lg bg-light-surface-container-low">
                  <span className="font-semibold text-light-secondary block mb-1">
                    Indoor / Covered Alternatives
                  </span>
                  {outdoorVsIndoor.indoor.length > 0 ? (
                    <ul className="list-disc pl-4 text-light-on-surface-variant space-y-0.5">
                      {outdoorVsIndoor.indoor.map((name) => (
                        <li key={name}>{name}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-light-on-surface-variant">
                      Local museums, covered markets, craft workshops &amp; regional dining rooms.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Daily Meteorological Cards (when available) */}
          {weather.dailyForecast.length > 0 && (
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {weather.dailyForecast.map((day) => (
                <article
                  key={day.date}
                  className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col justify-between gap-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-light-on-surface tabular-nums">
                      {day.date}
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        day.disruptionRisk === 'High'
                          ? 'text-light-error'
                          : day.disruptionRisk === 'Moderate'
                          ? 'text-light-secondary'
                          : 'text-light-primary'
                      }`}
                    >
                      {day.disruptionRisk} Risk
                    </span>
                  </div>

                  <div>
                    <p className="text-sm font-bold text-light-on-surface">{day.conditionLabel}</p>
                    <p className="font-mono text-base font-semibold text-light-primary tabular-nums mt-0.5">
                      {day.tempMinC}°C – {day.tempMaxC}°C
                    </p>
                  </div>

                  <div className="flex items-center justify-between text-xs text-light-on-surface-variant font-mono tabular-nums pt-2 border-t border-light-outline-variant/40">
                    <span>
                      Rain: {day.precipProbabilityPct !== null ? `${day.precipProbabilityPct}%` : 'N/A'}
                    </span>
                    <span>Wind: {day.windMaxKmh !== null ? `${day.windMaxKmh} km/h` : 'N/A'}</span>
                  </div>
                  <p className="text-[11px] text-light-on-surface-variant leading-relaxed">
                    {day.disruptionNote}
                  </p>
                </article>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  );
}
