import { useMemo, useState } from 'react';
import {
  buildTripExportMarkdown,
  generateSmartPackingChecklist,
  loadSavedExpenses,
  loadSavedPackingState,
} from '../../lib/tripIntelligence';
import { formatInr, type TripPlan, type WeatherIntelResponse } from '../../types/trip';

interface TripExportPanelProps {
  trip: TripPlan;
  selectedTransportMode: string | null;
  selectedStayName: string | null;
  weather: WeatherIntelResponse | null;
}

export function TripExportPanel({
  trip,
  selectedTransportMode,
  selectedStayName,
  weather,
}: TripExportPanelProps) {
  const [includeSections, setIncludeSections] = useState({
    summary: true,
    budget: true,
    itinerary: true,
    packing: true,
    expenses: true,
  });
  const [copiedNotice, setCopiedNotice] = useState(false);

  const packingItems = useMemo(() => {
    const saved = loadSavedPackingState(trip);
    const base = generateSmartPackingChecklist(trip, weather, selectedStayName);
    return [...base, ...saved.customItems].map((i) => ({
      ...i,
      checked: Boolean(saved.checkedIds[i.id]),
    }));
  }, [trip, weather, selectedStayName]);

  const expenses = useMemo(() => loadSavedExpenses(trip), [trip]);

  const markdownPreview = useMemo(
    () =>
      buildTripExportMarkdown({
        trip,
        selectedTransportMode,
        selectedStayName,
        packingItems,
        expenses,
        includeSections,
      }),
    [trip, selectedTransportMode, selectedStayName, packingItems, expenses, includeSections]
  );

  function downloadFile(content: string, filename: string, mimeType: string) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  async function copySummary() {
    try {
      await navigator.clipboard.writeText(markdownPreview);
      setCopiedNotice(true);
      window.setTimeout(() => setCopiedNotice(false), 2500);
    } catch {
      // Fallback ignored
    }
  }

  const slug = trip.destination.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const chosenStay =
    selectedStayName ||
    trip.simulationData.stay?.midRange?.[0]?.name ||
    trip.simulationData.stay?.budget?.[0]?.name ||
    'Pending selection';
  const chosenTransport =
    selectedTransportMode ||
    trip.simulationData.transport?.intercity?.[0]?.mode ||
    'Compare options';

  return (
    <div className="flex flex-col gap-6">
      {/* Export Controls */}
      <section className="no-print bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-light-on-surface">
              Trip Export &amp; Print Agent
            </h2>
            <p className="text-xs text-light-on-surface-variant mt-0.5">
              Print a clean PDF-ready travel dossier or download your itinerary, budget, accommodation details, packing list, and expenses.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-light-primary text-light-on-primary text-xs font-semibold hover:bg-light-primary-container whitespace-nowrap shrink-0"
            >
              <span className="material-symbols-outlined text-base" aria-hidden="true">
                print
              </span>
              <span>Print / Save as PDF</span>
            </button>

            <button
              type="button"
              onClick={() => downloadFile(markdownPreview, `tripsim-${slug}.md`, 'text/markdown')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low whitespace-nowrap shrink-0"
            >
              <span className="material-symbols-outlined text-base" aria-hidden="true">
                download
              </span>
              <span>Download Markdown</span>
            </button>

            <button
              type="button"
              onClick={() =>
                downloadFile(
                  JSON.stringify({ trip, chosenTransport, chosenStay, packingItems, expenses }, null, 2),
                  `tripsim-${slug}.json`,
                  'application/json'
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low whitespace-nowrap shrink-0"
            >
              <span>Download JSON</span>
            </button>

            <button
              type="button"
              onClick={() => void copySummary()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-light-outline-variant text-xs font-semibold text-light-primary hover:bg-light-surface-container-low whitespace-nowrap shrink-0"
            >
              <span>{copiedNotice ? 'Copied!' : 'Copy Text'}</span>
            </button>
          </div>
        </div>

        {/* Toggle Sections */}
        <div className="flex flex-wrap items-center gap-4 pt-3 border-t border-light-outline-variant/40 text-xs">
          <span className="font-semibold text-light-on-surface-variant">Include in Dossier:</span>
          {(
            [
              ['summary', 'Transport & Stay'],
              ['budget', 'Estimated Budget'],
              ['itinerary', 'Day-by-Day Itinerary'],
              ['packing', 'Packing Checklist'],
              ['expenses', 'Recorded Expenses'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeSections[key]}
                onChange={() =>
                  setIncludeSections((prev) => ({ ...prev, [key]: !prev[key] }))
                }
                className="accent-light-primary"
              />
              <span className="font-medium text-light-on-surface">{label}</span>
            </label>
          ))}
        </div>
      </section>

      {/* Printable Preview Dossier */}
      <article className="print-container bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-8 shadow-sm flex flex-col gap-6">
        <header className="border-b border-light-outline-variant pb-4 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-light-primary uppercase tracking-wider">
              TripSim Travel Dossier
            </p>
            <h1 className="text-2xl font-bold text-light-on-surface mt-1">{trip.title}</h1>
            <p className="text-xs text-light-on-surface-variant mt-1">
              {trip.days} Days · {trip.travelers} Travellers ·{' '}
              {trip.startDate && trip.endDate
                ? `${trip.startDate} to ${trip.endDate}`
                : `${trip.month} 2026`}{' '}
              · {trip.budgetTier} · {trip.diet}
            </p>
          </div>
          <div className="text-right">
            <span className="text-xs text-light-on-surface-variant block">
              Estimated Total (INR)
            </span>
            <span className="font-mono text-lg font-bold text-light-primary tabular-nums">
              {trip.estimatedTotalLabel || formatInr(trip.estimatedTotalInr)}
            </span>
          </div>
        </header>

        {includeSections.summary && (
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-light-surface-container-low">
              <span className="text-light-on-surface-variant block">Selected Transport</span>
              <strong className="text-sm text-light-on-surface">{chosenTransport}</strong>
            </div>
            <div className="p-4 rounded-xl bg-light-surface-container-low">
              <span className="text-light-on-surface-variant block">Selected Accommodation</span>
              <strong className="text-sm text-light-on-surface">{chosenStay}</strong>
            </div>
          </section>
        )}

        {includeSections.budget && (trip.simulationData.budget?.tiers?.length ?? 0) > 0 && (
          <section className="flex flex-col gap-2">
            <h2 className="text-sm font-bold text-light-on-surface border-b border-light-outline-variant/50 pb-1">
              Budget Tier Summary
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              {trip.simulationData.budget?.tiers.map((t) => (
                <div key={t.tierName} className="p-3 rounded-lg bg-light-surface-container-low">
                  <span className="font-semibold text-light-primary block">{t.tierName}</span>
                  <span className="font-mono font-bold text-light-on-surface tabular-nums">
                    {t.estimatedTotalRangeInr}
                  </span>
                  <span className="block text-[11px] text-light-on-surface-variant mt-0.5">
                    {t.bufferNote}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {includeSections.itinerary && (trip.simulationData.itinerary?.days?.length ?? 0) > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="text-sm font-bold text-light-on-surface border-b border-light-outline-variant/50 pb-1">
              Day-by-Day Itinerary
            </h2>
            <div className="flex flex-col gap-3">
              {trip.simulationData.itinerary?.days.map((day) => (
                <div key={day.dayNumber} className="text-xs flex flex-col gap-1 pb-2 border-b border-light-outline-variant/30 last:border-none">
                  <strong className="text-light-on-surface">
                    Day {day.dayNumber}: {day.dayTitle}
                  </strong>
                  <p className="text-light-on-surface-variant">
                    <strong>Morning:</strong> {day.morning}
                  </p>
                  <p className="text-light-on-surface-variant">
                    <strong>Afternoon:</strong> {day.afternoon}
                  </p>
                  <p className="text-light-on-surface-variant">
                    <strong>Evening:</strong> {day.evening}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {includeSections.packing && packingItems.length > 0 && (
          <section className="flex flex-col gap-2">
            <h2 className="text-sm font-bold text-light-on-surface border-b border-light-outline-variant/50 pb-1">
              Smart Packing Checklist ({packingItems.filter((i) => i.checked).length}/
              {packingItems.length} packed)
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
              {packingItems.map((item) => (
                <div key={item.id} className="flex items-start gap-2">
                  <span className="font-mono">{item.checked ? '[x]' : '[ ]'}</span>
                  <span>
                    <strong className="text-light-on-surface">{item.label}</strong>{' '}
                    <span className="text-light-on-surface-variant">({item.category})</span>
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {includeSections.expenses && expenses.length > 0 && (
          <section className="flex flex-col gap-2">
            <h2 className="text-sm font-bold text-light-on-surface border-b border-light-outline-variant/50 pb-1">
              Recorded Expenses ({formatInr(expenses.reduce((s, e) => s + e.amountInr, 0))})
            </h2>
            <ul className="text-xs space-y-1">
              {expenses.map((e) => (
                <li key={e.id} className="flex justify-between gap-2">
                  <span>
                    Day {e.dayNumber} · {e.category}: {e.title}
                  </span>
                  <span className="font-mono font-semibold tabular-nums">
                    {formatInr(e.amountInr)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </article>
    </div>
  );
}
