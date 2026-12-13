import { useCallback, useEffect, useState } from 'react';
import {
  fetchBookingReadiness,
  loadBookingStatuses,
  saveBookingStatuses,
} from '../../../lib/travelIntelApi';
import type {
  BookingItemStatus,
  BookingReadinessResult,
  TripPlan,
} from '../../../types/trip';
import { ExpandableDetails, TabErrorOrEmpty, TabSkeleton } from '../../results/SharedResultsUI';

interface BookingChecklistTabProps {
  trip: TripPlan;
  selectedTransportMode: string | null;
  selectedStayName: string | null;
}

const STATUS_OPTIONS: BookingItemStatus[] = [
  'Not started',
  'Needs verification',
  'Ready to book',
  'Booked',
];

export function BookingChecklistTab({
  trip,
  selectedTransportMode,
  selectedStayName,
}: BookingChecklistTabProps) {
  const [data, setData] = useState<BookingReadinessResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statuses, setStatuses] = useState<Record<string, BookingItemStatus>>(() =>
    loadBookingStatuses(trip)
  );
  const [categoryFilter, setCategoryFilter] = useState<'All' | 'Transport' | 'Accommodation' | 'Attractions'>('All');

  const loadChecklist = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchBookingReadiness(
        trip,
        selectedTransportMode,
        selectedStayName
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to build booking checklist.');
    } finally {
      setLoading(false);
    }
  }, [trip, selectedTransportMode, selectedStayName]);

  useEffect(() => {
    setStatuses(loadBookingStatuses(trip));
    void loadChecklist();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip.destination, trip.origin, selectedTransportMode, selectedStayName]);

  if (loading && !data) {
    return <TabSkeleton label="Preparing verified official booking checklist..." columns={2} />;
  }

  if (error && !data) {
    return (
      <TabErrorOrEmpty
        title="Booking Checklist Unavailable"
        message={error}
        onRetry={() => void loadChecklist()}
      />
    );
  }

  if (!data) return null;

  function getItemStatus(id: string, fallback: BookingItemStatus): BookingItemStatus {
    return statuses[id] ?? fallback;
  }

  function handleStatusChange(id: string, next: BookingItemStatus) {
    setStatuses((prev) => {
      const updated = { ...prev, [id]: next };
      saveBookingStatuses(trip, updated);
      return updated;
    });
  }

  const counts: Record<BookingItemStatus, number> = {
    'Not started': 0,
    'Needs verification': 0,
    'Ready to book': 0,
    Booked: 0,
  };
  for (const item of data.items) {
    const st = getItemStatus(item.id, item.defaultStatus);
    counts[st] += 1;
  }

  const visibleItems =
    categoryFilter === 'All'
      ? data.items
      : data.items.filter((i) => i.category === categoryFilter);

  return (
    <div className="flex flex-col gap-5">
      {/* Header & Disclaimer */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1 max-w-2xl">
            <h3 className="text-base font-semibold text-light-on-surface">
              Reservation Readiness & Official Portals
            </h3>
            <p className="text-xs text-light-on-surface-variant leading-relaxed">
              {data.disclaimer}
            </p>
          </div>
          <span className="font-mono text-xs font-semibold text-light-primary tabular-nums">
            {counts.Booked} / {data.items.length} marked Booked
          </span>
        </div>

        {/* Status Tally Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-light-outline-variant/40 text-xs">
          {STATUS_OPTIONS.map((st) => (
            <div key={st} className="flex flex-col gap-0.5">
              <span className="text-light-on-surface-variant">{st}</span>
              <span className="font-mono text-base font-semibold text-light-on-surface tabular-nums">
                {counts[st]}
              </span>
            </div>
          ))}
        </div>

        {/* Category Filter */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-light-outline-variant/40">
          {(['All', 'Transport', 'Accommodation', 'Attractions'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                categoryFilter === cat
                  ? 'bg-primary-95 border-light-primary text-light-primary'
                  : 'bg-light-surface-container-low border-transparent text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </section>

      {/* Checklist Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {visibleItems.map((item) => {
          const currentStatus = getItemStatus(item.id, item.defaultStatus);
          const statusTone =
            currentStatus === 'Booked'
              ? 'text-light-primary'
              : currentStatus === 'Ready to book'
              ? 'text-light-primary'
              : currentStatus === 'Needs verification'
              ? 'text-light-secondary'
              : 'text-light-on-surface-variant';

          return (
            <article
              key={item.id}
              className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col justify-between gap-4"
            >
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="text-xs font-semibold text-light-primary">
                      {item.category} · {item.timingPriority}
                    </span>
                    <h4 className="text-base font-semibold text-light-on-surface mt-0.5">
                      {item.title}
                    </h4>
                  </div>
                  <span className={`text-xs font-semibold whitespace-nowrap ${statusTone}`}>
                    {currentStatus}
                  </span>
                </div>

                <p className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                  {item.costEstimateLabel}
                </p>

                {/* Manual Status Controls */}
                <div className="flex flex-col gap-1.5 pt-2 border-t border-light-outline-variant/40">
                  <label
                    htmlFor={`booking-status-${item.id}`}
                    className="text-xs font-semibold text-light-on-surface"
                  >
                    Update Booking Status (Manual)
                  </label>
                  <select
                    id={`booking-status-${item.id}`}
                    value={currentStatus}
                    onChange={(e) =>
                      handleStatusChange(item.id, e.target.value as BookingItemStatus)
                    }
                    className="px-3 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-xs font-medium text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                  >
                    {STATUS_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Official Links */}
                <div className="flex flex-wrap gap-2">
                  {item.officialLinks.map((link) => (
                    <a
                      key={link.url + link.label}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-light-outline-variant text-xs font-semibold text-light-primary hover:bg-light-surface-container-low whitespace-nowrap shrink-0"
                    >
                      <span>{link.label}</span>
                      <span className="material-symbols-outlined text-sm" aria-hidden="true">
                        open_in_new
                      </span>
                    </a>
                  ))}
                </div>
              </div>

              <ExpandableDetails summary="View Verification Guidance & Portal Notes">
                <p>{item.verificationGuidance}</p>
                {item.officialLinks.map((link) => (
                  <p key={link.label}>
                    <strong className="text-light-on-surface">{link.label}</strong> ({link.portalType}
                    ): {link.note}
                  </p>
                ))}
              </ExpandableDetails>
            </article>
          );
        })}
      </div>
    </div>
  );
}
