import { useState, type KeyboardEvent } from 'react';
import {
  formatInr,
  type AgentTabId,
  type AgentsStateMap,
  type BudgetTier,
  type DietPreference,
  type IntelToolTabId,
  type ItineraryDay,
  type PreferenceFocus,
  type ResultsViewTabId,
  type TripPlan,
  type WeatherIntelResponse,
} from '../types/trip';
import {
  AgentPreparationStatus,
  PersonalisationBar,
} from '../components/results/SharedResultsUI';
import { TripOverviewPanel } from '../components/results/TripOverviewPanel';
import { TransportPanel } from '../components/results/TransportPanel';
import { FoodPanel, StayPanel } from '../components/results/StayFoodPanels';
import {
  BudgetPanel,
  ItineraryPanel,
  PlacesPanel,
} from '../components/results/PlacesItineraryBudgetPanels';
import { WhatIfSimulatorPanel } from '../components/intel/WhatIfSimulatorPanel';
import { PlanBPanel } from '../components/intel/PlanBPanel';
import { WeatherIntelPanel } from '../components/intel/WeatherIntelPanel';
import { GroupCoordinatorPanel } from '../components/intel/GroupCoordinatorPanel';
import { SmartPackingPanel } from '../components/intel/SmartPackingPanel';
import { ExpenseTrackerPanel } from '../components/intel/ExpenseTrackerPanel';
import { HiddenGemsPanel } from '../components/intel/HiddenGemsPanel';
import { TravelSafetyPanel } from '../components/intel/TravelSafetyPanel';
import { TripExportPanel } from '../components/intel/TripExportPanel';
import { TravelIntelligenceSection } from '../components/intel/travel/TravelIntelligenceSection';

interface ResultsPageProps {
  trip: TripPlan;
  agentsState: AgentsStateMap;
  preferences: PreferenceFocus[];
  onTogglePreference: (pref: PreferenceFocus) => void;
  onClearPreferences: () => void;
  selectedTransportMode: string | null;
  selectedStayName: string | null;
  onSelectTransportMode: (mode: string) => void;
  onSelectStayName: (name: string) => void;
  onChangeStayTier: (tier: BudgetTier) => void;
  onChangeDietPreference: (diet: DietPreference) => void;
  onRetryAgent: (agent: AgentTabId, forceRefresh?: boolean) => void;
  onRetryTransportMode: (mode: 'flight' | 'train' | 'bus' | 'road' | 'local') => void;
  onRegenerateDay: (dayNumber: number) => void;
  regeneratingDay: number | null;
  dayRegenError: string | null;
  onRecalculateBudget: () => void;
  onApplyWhatIfScenario: (scenario: {
    startDate: string;
    days: number;
    travelers: number;
    totalBudgetInr: number;
    transportMode: string;
    stayTier: BudgetTier;
    updatedTotalInr: number;
  }) => void;
  onRerunScenario: (scenario: {
    startDate: string;
    days: number;
    travelers: number;
    totalBudgetInr: number;
    transportMode: string;
    stayTier: BudgetTier;
  }) => void;
  onApplyGroupRecommendation: (rec: { budgetTier: BudgetTier; diet: DietPreference }) => void;
  onAcceptOptimisedItinerary: (optimisedDays: ItineraryDay[]) => void;
  isSaved: boolean;
  isSaving: boolean;
  saveError: string | null;
  onSaveTrip: (trip: TripPlan) => void;
  onEditTrip: (trip: TripPlan) => void;
  onGoToMyTrips: () => void;
}

const CORE_TABS: { id: AgentTabId; label: string; icon: string }[] = [
  { id: 'coordinator', label: 'Trip Overview', icon: 'dashboard' },
  { id: 'transport', label: 'Transportation', icon: 'flight' },
  { id: 'stay', label: 'Accommodation', icon: 'hotel' },
  { id: 'food', label: 'Food', icon: 'restaurant' },
  { id: 'places', label: 'Attractions', icon: 'photo_camera' },
  { id: 'itinerary', label: 'Itinerary', icon: 'event_note' },
  { id: 'budget', label: 'Budget', icon: 'payments' },
];

const INTEL_TABS: { id: IntelToolTabId; label: string; icon: string }[] = [
  { id: 'what-if', label: 'What-If Simulator', icon: 'sliders' },
  { id: 'weather', label: 'Weather Intel', icon: 'partly_cloudy_day' },
  { id: 'plan-b', label: 'Plan B Agent', icon: 'alt_route' },
  { id: 'group', label: 'Group Sync', icon: 'groups' },
  { id: 'packing', label: 'Smart Packing', icon: 'backpack' },
  { id: 'expenses', label: 'Expense Tracker', icon: 'receipt_long' },
  { id: 'hidden-gems', label: 'Hidden Gems', icon: 'explore' },
  { id: 'safety', label: 'Travel Safety', icon: 'health_and_safety' },
  { id: 'export', label: 'Export & Print', icon: 'print' },
];

export function ResultsPage({
  trip,
  agentsState,
  preferences,
  onTogglePreference,
  onClearPreferences,
  selectedTransportMode,
  selectedStayName,
  onSelectTransportMode,
  onSelectStayName,
  onChangeStayTier,
  onChangeDietPreference,
  onRetryAgent,
  onRetryTransportMode,
  onRegenerateDay,
  regeneratingDay,
  dayRegenError,
  onRecalculateBudget,
  onApplyWhatIfScenario,
  onRerunScenario,
  onApplyGroupRecommendation,
  onAcceptOptimisedItinerary,
  isSaved,
  isSaving,
  saveError,
  onSaveTrip,
  onEditTrip,
  onGoToMyTrips,
}: ResultsPageProps) {
  const [activeTab, setActiveTab] = useState<ResultsViewTabId>('coordinator');
  const [cachedWeather, setCachedWeather] = useState<WeatherIntelResponse | null>(null);

  const anyLoading = Object.values(agentsState).some((s) => s.status === 'loading');
  const budgetLoading = agentsState.budget.status === 'loading';
  const isCoreTab = CORE_TABS.some((t) => t.id === activeTab);

  function handleCoreTabKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const idx = CORE_TABS.findIndex((t) => t.id === activeTab);
    if (idx < 0) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setActiveTab(CORE_TABS[(idx + 1) % CORE_TABS.length].id);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setActiveTab(CORE_TABS[(idx - 1 + CORE_TABS.length) % CORE_TABS.length].id);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Summary Header */}
      <section
        aria-labelledby="trip-summary-title"
        className="no-print bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4"
      >
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="text-light-secondary">
              {anyLoading ? 'Preparing Trip Sections...' : 'Trip Plan Ready'}
            </span>
            <span className="text-light-outline-variant" aria-hidden="true">
              ·
            </span>
            <span className="text-light-on-surface-variant">
              {trip.startDate && trip.endDate
                ? `${trip.startDate} to ${trip.endDate}`
                : `${trip.month} 2026`}
            </span>
          </div>
          <h1
            id="trip-summary-title"
            className="text-2xl lg:text-3xl font-bold text-light-on-surface tracking-tight text-balance"
          >
            {trip.title}
          </h1>
          <p className="text-sm text-light-on-surface-variant">
            {trip.days} {trip.days === 1 ? 'Day' : 'Days'} · {trip.travelers}{' '}
            {trip.travelers === 1 ? 'Traveller' : 'Travellers'}
            {trip.travelerType ? ` (${trip.travelerType})` : ''} · {trip.budgetTier} · {trip.diet}
            {selectedTransportMode ? ` · ${selectedTransportMode}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="px-4 py-2 rounded-xl bg-light-surface-container-low flex flex-col min-w-[185px]">
            <span className="text-xs font-semibold text-light-on-surface-variant">
              Estimated Total ({trip.travelers} {trip.travelers === 1 ? 'person' : 'people'})
            </span>
            {budgetLoading ? (
              <div className="h-6 w-36 bg-light-surface-container rounded animate-pulse mt-1" />
            ) : (
              <span className="font-mono text-base lg:text-lg font-semibold text-light-primary tabular-nums">
                {trip.estimatedTotalLabel || formatInr(trip.estimatedTotalInr)}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onEditTrip(trip)}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface text-sm font-semibold hover:bg-light-surface-container-low transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
          >
            <span className="material-symbols-outlined text-lg" aria-hidden="true">
              tune
            </span>
            <span>Edit Inputs</span>
          </button>

          {isSaved ? (
            <button
              type="button"
              onClick={onGoToMyTrips}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-md bg-light-primary text-light-on-primary text-sm font-semibold hover:bg-light-primary-container transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              <span className="material-symbols-outlined text-lg" aria-hidden="true">
                bookmark_added
              </span>
              <span>Saved in My Trips</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={isSaving || anyLoading}
              onClick={() => onSaveTrip(trip)}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-md bg-light-secondary text-light-on-secondary text-sm font-semibold hover:bg-light-secondary-container hover:text-light-on-secondary-container transition-colors duration-150 disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary"
            >
              <span className="material-symbols-outlined text-lg" aria-hidden="true">
                bookmark_add
              </span>
              <span>{isSaving ? 'Saving...' : 'Save Trip'}</span>
            </button>
          )}
        </div>
      </section>

      {saveError && (
        <div
          role="alert"
          className="no-print rounded-xl bg-light-error-container text-light-on-error-container px-4 py-3 text-sm font-medium"
        >
          {saveError}
        </div>
      )}

      {/* Multi-Agent Separate Loading Indicators (Zero Fake Percentages) */}
      <div className="no-print flex flex-col gap-4">
        <AgentPreparationStatus
          agentsState={agentsState}
          onSelectTab={(tab) => setActiveTab(tab)}
          onRetryAgent={(agent) => onRetryAgent(agent, true)}
        />

        {/* Interactive Personalisation Preferences */}
        {isCoreTab && (
          <PersonalisationBar
            preferences={preferences}
            onTogglePreference={onTogglePreference}
            onClearPreferences={onClearPreferences}
          />
        )}
      </div>

      {/* Main Navigation: Core Plan Sections + Interactive Travel Intelligence Tools */}
      <div className="flex flex-col gap-6">
        <div className="no-print flex flex-col gap-3">
          {/* Row 1: Core 7 Simulation Sections */}
          <div
            role="tablist"
            aria-label="Trip simulation sections"
            onKeyDown={handleCoreTabKeyDown}
            className="flex items-center gap-1 overflow-x-auto border-b border-light-outline-variant pb-0.5"
          >
            {CORE_TABS.map((tab) => {
              const selected = activeTab === tab.id;
              const status = agentsState[tab.id].status;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  id={`tab-${tab.id}`}
                  aria-selected={selected}
                  aria-controls={`panel-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2.5 border-b-2 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                    selected
                      ? 'border-light-primary text-light-primary'
                      : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  <span className="material-symbols-outlined text-base" aria-hidden="true">
                    {tab.icon}
                  </span>
                  <span>{tab.label}</span>
                  {status === 'loading' && (
                    <span
                      className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin ml-1"
                      aria-label="Preparing"
                    />
                  )}
                </button>
              );
            })}

            <button
              type="button"
              role="tab"
              id="tab-travel-intel"
              aria-selected={activeTab === 'travel-intel'}
              aria-controls="panel-travel-intel"
              onClick={() => setActiveTab('travel-intel')}
              className={`inline-flex items-center gap-1.5 px-4 py-2.5 border-b-2 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                activeTab === 'travel-intel'
                  ? 'border-light-secondary text-light-secondary'
                  : 'border-transparent text-light-secondary/90 hover:text-light-secondary'
              }`}
            >
              <span className="material-symbols-outlined text-base" aria-hidden="true">
                psychology
              </span>
              <span>Travel Intelligence</span>
            </button>
          </div>

          {/* Row 2: 10 Interactive Travel Intelligence Modules */}
          <nav
            aria-label="Interactive travel intelligence modules"
            className="bg-light-surface-container-low border border-light-outline-variant/50 rounded-xl p-2 flex flex-wrap items-center gap-1.5"
          >
            <span className="text-[11px] font-semibold text-light-on-surface-variant uppercase tracking-wide px-2 py-1">
              Intelligence Tools:
            </span>
            {INTEL_TABS.map((tool) => {
              const selected = activeTab === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  id={`tab-${tool.id}`}
                  aria-current={selected ? 'page' : undefined}
                  onClick={() => setActiveTab(tool.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                    selected
                      ? 'bg-light-primary text-light-on-primary shadow-sm'
                      : 'bg-light-surface-container-lowest text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container'
                  }`}
                >
                  <span className="material-symbols-outlined text-sm" aria-hidden="true">
                    {tool.icon}
                  </span>
                  <span>{tool.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Core 7 Panels */}
        {activeTab === 'coordinator' && (
          <div role="tabpanel" id="panel-coordinator" aria-labelledby="tab-coordinator" tabIndex={0}>
            <TripOverviewPanel
              trip={trip}
              agentsState={agentsState}
              preferences={preferences}
              selectedTransportMode={selectedTransportMode}
              selectedStayName={selectedStayName}
              onSelectTransportMode={onSelectTransportMode}
              onSelectStayName={onSelectStayName}
              onUpdateStayTier={onChangeStayTier}
              onUpdateDietPreference={onChangeDietPreference}
              onRetryAgent={(agent) => onRetryAgent(agent, true)}
              onSelectTab={(tab) => setActiveTab(tab)}
            />
          </div>
        )}

        {activeTab === 'transport' && (
          <div role="tabpanel" id="panel-transport" aria-labelledby="tab-transport" tabIndex={0}>
            <TransportPanel
              trip={trip}
              state={agentsState.transport}
              preferences={preferences}
              selectedTransportMode={selectedTransportMode}
              onSelectTransportMode={onSelectTransportMode}
              onRetryAll={() => onRetryAgent('transport', true)}
              onRetryMode={onRetryTransportMode}
            />
          </div>
        )}

        {activeTab === 'stay' && (
          <div role="tabpanel" id="panel-stay" aria-labelledby="tab-stay" tabIndex={0}>
            <StayPanel
              trip={trip}
              state={agentsState.stay}
              preferences={preferences}
              selectedStayName={selectedStayName}
              onSelectStayName={onSelectStayName}
              onChangeStayTier={onChangeStayTier}
              onRetry={() => onRetryAgent('stay', true)}
            />
          </div>
        )}

        {activeTab === 'food' && (
          <div role="tabpanel" id="panel-food" aria-labelledby="tab-food" tabIndex={0}>
            <FoodPanel
              trip={trip}
              state={agentsState.food}
              preferences={preferences}
              onChangeDietPreference={onChangeDietPreference}
              onRetry={() => onRetryAgent('food', true)}
            />
          </div>
        )}

        {activeTab === 'places' && (
          <div role="tabpanel" id="panel-places" aria-labelledby="tab-places" tabIndex={0}>
            <PlacesPanel
              trip={trip}
              state={agentsState.places}
              preferences={preferences}
              onRetry={() => onRetryAgent('places', true)}
            />
          </div>
        )}

        {activeTab === 'itinerary' && (
          <div role="tabpanel" id="panel-itinerary" aria-labelledby="tab-itinerary" tabIndex={0}>
            <ItineraryPanel
              trip={trip}
              state={agentsState.itinerary}
              onRetry={() => onRetryAgent('itinerary', true)}
              onRegenerateDay={onRegenerateDay}
              regeneratingDay={regeneratingDay}
              dayRegenError={dayRegenError}
            />
          </div>
        )}

        {activeTab === 'budget' && (
          <div role="tabpanel" id="panel-budget" aria-labelledby="tab-budget" tabIndex={0}>
            <BudgetPanel
              trip={trip}
              state={agentsState.budget}
              preferences={preferences}
              onRetry={() => onRetryAgent('budget', true)}
              onRecalculateBudget={onRecalculateBudget}
            />
          </div>
        )}

        {/* 10 Interactive Travel Intelligence Panels */}
        {activeTab === 'what-if' && (
          <WhatIfSimulatorPanel
            trip={trip}
            selectedTransportMode={selectedTransportMode}
            onApplyScenario={onApplyWhatIfScenario}
            onRerunAgentsWithScenario={onRerunScenario}
          />
        )}

        {activeTab === 'weather' && (
          <WeatherIntelPanel trip={trip} onWeatherLoaded={setCachedWeather} />
        )}

        {activeTab === 'plan-b' && (
          <PlanBPanel
            trip={trip}
            selectedTransportMode={selectedTransportMode}
            selectedStayName={selectedStayName}
          />
        )}

        {activeTab === 'group' && (
          <GroupCoordinatorPanel
            trip={trip}
            onApplyGroupRecommendation={onApplyGroupRecommendation}
          />
        )}

        {activeTab === 'packing' && (
          <SmartPackingPanel
            trip={trip}
            weather={cachedWeather}
            selectedStayName={selectedStayName}
          />
        )}

        {activeTab === 'expenses' && <ExpenseTrackerPanel trip={trip} />}

        {activeTab === 'hidden-gems' && <HiddenGemsPanel trip={trip} />}

        {activeTab === 'safety' && <TravelSafetyPanel trip={trip} />}

        {activeTab === 'travel-intel' && (
          <div role="tabpanel" id="panel-travel-intel" aria-labelledby="tab-travel-intel" tabIndex={0}>
            <TravelIntelligenceSection
              trip={trip}
              selectedTransportMode={selectedTransportMode}
              selectedStayName={selectedStayName}
              onSelectStayName={onSelectStayName}
              onAcceptOptimisedItinerary={onAcceptOptimisedItinerary}
            />
          </div>
        )}

        {activeTab === 'export' && (
          <TripExportPanel
            trip={trip}
            selectedTransportMode={selectedTransportMode}
            selectedStayName={selectedStayName}
            weather={cachedWeather}
          />
        )}
      </div>
    </div>
  );
}
