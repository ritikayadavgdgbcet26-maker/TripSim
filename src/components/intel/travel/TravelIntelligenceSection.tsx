import { useState, type KeyboardEvent } from 'react';
import type { ItineraryDay, TravelIntelSubTabId, TripPlan } from '../../../types/trip';
import { ScheduleOptimiserTab } from './ScheduleOptimiserTab';
import { HotelIntelligenceTab } from './HotelIntelligenceTab';
import { CrowdInsightsTab } from './CrowdInsightsTab';
import { SmartSavingsTab } from './SmartSavingsTab';
import { BookingChecklistTab } from './BookingChecklistTab';

interface TravelIntelligenceSectionProps {
  trip: TripPlan;
  selectedTransportMode: string | null;
  selectedStayName: string | null;
  onSelectStayName: (name: string) => void;
  onAcceptOptimisedItinerary: (optimisedDays: ItineraryDay[]) => void;
  initialSubTab?: TravelIntelSubTabId;
}

const SUB_TABS: { id: TravelIntelSubTabId; label: string; icon: string }[] = [
  { id: 'schedule-optimiser', label: 'Schedule Optimiser', icon: 'route' },
  { id: 'hotel-intelligence', label: 'Hotel Intelligence', icon: 'domain' },
  { id: 'crowd-insights', label: 'Crowd Insights', icon: 'groups_2' },
  { id: 'smart-savings', label: 'Smart Savings', icon: 'savings' },
  { id: 'booking-checklist', label: 'Booking Checklist', icon: 'fact_check' },
];

export function TravelIntelligenceSection({
  trip,
  selectedTransportMode,
  selectedStayName,
  onSelectStayName,
  onAcceptOptimisedItinerary,
  initialSubTab = 'schedule-optimiser',
}: TravelIntelligenceSectionProps) {
  const [activeSubTab, setActiveSubTab] = useState<TravelIntelSubTabId>(initialSubTab);

  function handleSubTabKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const idx = SUB_TABS.findIndex((t) => t.id === activeSubTab);
    if (idx < 0) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setActiveSubTab(SUB_TABS[(idx + 1) % SUB_TABS.length].id);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setActiveSubTab(SUB_TABS[(idx - 1 + SUB_TABS.length) % SUB_TABS.length].id);
    }
  }

  return (
    <section
      aria-labelledby="travel-intelligence-heading"
      className="flex flex-col gap-5"
    >
      {/* Section Header & 5 Sub-Tabs */}
      <div className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-5 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2
              id="travel-intelligence-heading"
              className="text-xl font-bold text-light-on-surface tracking-tight"
            >
              Travel Intelligence
            </h2>
            <p className="text-xs text-light-on-surface-variant mt-0.5">
              Distance-verified schedule optimisation, hotel comparison, crowd timing, diet-safe
              savings, and official booking readiness for {trip.destination}.
            </p>
          </div>
          <span className="text-xs font-semibold text-light-primary">
            Reuses active simulation data · Estimates clearly separated
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Travel Intelligence modules"
          onKeyDown={handleSubTabKeyDown}
          className="flex items-center gap-1 overflow-x-auto border-b border-light-outline-variant/60 pb-0.5"
        >
          {SUB_TABS.map((tab) => {
            const selected = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`subtab-${tab.id}`}
                aria-selected={selected}
                aria-controls={`subpanel-${tab.id}`}
                onClick={() => setActiveSubTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-4 py-2.5 border-b-2 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                  selected
                    ? 'border-light-primary text-light-primary'
                    : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-base" aria-hidden="true">
                  {tab.icon}
                </span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Sub-Tab Panels */}
      {activeSubTab === 'schedule-optimiser' && (
        <div
          role="tabpanel"
          id="subpanel-schedule-optimiser"
          aria-labelledby="subtab-schedule-optimiser"
          tabIndex={0}
        >
          <ScheduleOptimiserTab
            trip={trip}
            onAcceptOptimisedItinerary={onAcceptOptimisedItinerary}
          />
        </div>
      )}

      {activeSubTab === 'hotel-intelligence' && (
        <div
          role="tabpanel"
          id="subpanel-hotel-intelligence"
          aria-labelledby="subtab-hotel-intelligence"
          tabIndex={0}
        >
          <HotelIntelligenceTab
            trip={trip}
            selectedStayName={selectedStayName}
            onSelectStayName={onSelectStayName}
          />
        </div>
      )}

      {activeSubTab === 'crowd-insights' && (
        <div
          role="tabpanel"
          id="subpanel-crowd-insights"
          aria-labelledby="subtab-crowd-insights"
          tabIndex={0}
        >
          <CrowdInsightsTab trip={trip} />
        </div>
      )}

      {activeSubTab === 'smart-savings' && (
        <div
          role="tabpanel"
          id="subpanel-smart-savings"
          aria-labelledby="subtab-smart-savings"
          tabIndex={0}
        >
          <SmartSavingsTab
            trip={trip}
            selectedTransportMode={selectedTransportMode}
            selectedStayName={selectedStayName}
          />
        </div>
      )}

      {activeSubTab === 'booking-checklist' && (
        <div
          role="tabpanel"
          id="subpanel-booking-checklist"
          aria-labelledby="subtab-booking-checklist"
          tabIndex={0}
        >
          <BookingChecklistTab
            trip={trip}
            selectedTransportMode={selectedTransportMode}
            selectedStayName={selectedStayName}
          />
        </div>
      )}
    </section>
  );
}
