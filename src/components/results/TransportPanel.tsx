import { useState } from 'react';
import {
  buildCostTransparency,
  buildEffectiveComparisonRows,
  getTransportRecommendations,
} from '../../lib/tripRecommendations';
import type {
  AgentTabState,
  PreferenceFocus,
  TransportAgentData,
  TripPlan,
} from '../../types/trip';
import {
  AlternativesFallbackPanel,
  CostTransparencyMeta,
  ExpandableDetails,
  SmartRecommendationsGrid,
  TabErrorOrEmpty,
  TabSkeleton,
  VerificationLabel,
} from './SharedResultsUI';

type TransportSubTab = 'comparison' | 'flight' | 'train' | 'bus' | 'road' | 'local';

interface TransportPanelProps {
  trip: TripPlan;
  state: AgentTabState;
  preferences: PreferenceFocus[];
  selectedTransportMode: string | null;
  onSelectTransportMode: (mode: string) => void;
  onRetryAll: () => void;
  onRetryMode: (mode: 'flight' | 'train' | 'bus' | 'road' | 'local') => void;
}

const SUB_TABS: { id: TransportSubTab; label: string; icon: string }[] = [
  { id: 'comparison', label: 'Comparison', icon: 'compare_arrows' },
  { id: 'flight', label: 'Flights', icon: 'flight' },
  { id: 'train', label: 'Trains', icon: 'train' },
  { id: 'bus', label: 'Buses', icon: 'directions_bus' },
  { id: 'road', label: 'Road & Self-Drive', icon: 'directions_car' },
  { id: 'local', label: 'Local Transit', icon: 'commute' },
];

export function TransportPanel({
  trip,
  state,
  preferences,
  selectedTransportMode,
  onSelectTransportMode,
  onRetryAll,
  onRetryMode,
}: TransportPanelProps) {
  const [subTab, setSubTab] = useState<TransportSubTab>('comparison');
  const [refreshingMode, setRefreshingMode] = useState<string | null>(null);
  const data: TransportAgentData | null = trip.simulationData.transport;

  if (state.status === 'loading') {
    return (
      <TabSkeleton label="Preparing Transportation Intelligence: Bus, Train, Flight, Road, Local & Comparison..." />
    );
  }

  if (state.status === 'error') {
    return (
      <TabErrorOrEmpty
        title="Transportation options unavailable"
        message={
          state.error || 'We could not load transportation estimates. You can retry just this section.'
        }
        onRetry={onRetryAll}
      />
    );
  }

  if (!data || (data.intercity.length === 0 && data.local.length === 0 && !data.comparison)) {
    return (
      <TabErrorOrEmpty
        title="No transport routes returned"
        message="No transit options came back for this route. Try running just this section again."
        onRetry={onRetryAll}
      />
    );
  }

  const comparisonRows = buildEffectiveComparisonRows(data);
  const { cards: recCards, insufficientWarning } = getTransportRecommendations(data, preferences);
  const activeMode = selectedTransportMode || data.intercity?.[0]?.mode || null;

  async function handleRefreshSub(mode: 'flight' | 'train' | 'bus' | 'road' | 'local') {
    setRefreshingMode(mode);
    try {
      await onRetryMode(mode);
    } finally {
      setRefreshingMode(null);
    }
  }

  function buildAlternativeModeSuggestions(excludedMode: TransportSubTab) {
    const others = (data?.intercity ?? []).filter(
      (item) => !item.mode.toLowerCase().includes(excludedMode)
    );
    return others.slice(0, 3).map((item) => {
      const m = item.mode.toLowerCase();
      const targetTab: TransportSubTab = m.includes('flight')
        ? 'flight'
        : m.includes('train')
        ? 'train'
        : m.includes('bus')
        ? 'bus'
        : m.includes('road')
        ? 'road'
        : 'comparison';
      return {
        label: `${item.mode}: ${item.routeTitle}`,
        detail: `${item.estimatedFareRangeInr} · ${item.duration}. ${item.tips}`,
        actionLabel: `View ${item.mode} Details`,
        onAction: () => setSubTab(targetTab),
      };
    });
  }

  return (
    <div className="flex flex-col gap-6">
      {state.partialWarning && (
        <div
          role="status"
          className="rounded-xl bg-secondary-95 border border-light-secondary/30 px-4 py-3 text-xs text-light-on-surface flex items-center justify-between gap-3"
        >
          <span>{state.partialWarning}</span>
          <button
            type="button"
            onClick={onRetryAll}
            className="font-semibold text-light-secondary hover:underline whitespace-nowrap shrink-0"
          >
            Retry All Modes
          </button>
        </div>
      )}

      {/* 1. QUICK COMPARISON AT TOP */}
      {comparisonRows.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold text-light-on-surface">
              Quick Transport Comparison ({trip.origin} → {trip.destination})
            </h2>
            <span className="text-xs text-light-on-surface-variant">
              All fares are estimated INR totals for {trip.travelers}{' '}
              {trip.travelers === 1 ? 'traveller' : 'travellers'} (excludes last-mile taxis)
            </span>
          </div>

          <div className="w-full overflow-x-auto bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl shadow-sm">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant">
                    Mode
                  </th>
                  <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant">
                    Est. Cost (Group)
                  </th>
                  <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant">
                    Duration
                  </th>
                  <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant">
                    Transfers
                  </th>
                  <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant">
                    Reliability
                  </th>
                  <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant text-right">
                    Trip Choice
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/50">
                {comparisonRows.map((row, idx) => {
                  const isPicked =
                    activeMode && activeMode.toLowerCase() === row.mode.toLowerCase();
                  return (
                    <tr
                      key={`${row.mode}-${idx}`}
                      className={
                        isPicked
                          ? 'bg-primary-95/30'
                          : 'hover:bg-light-surface-container-low/50'
                      }
                    >
                      <td className="px-4 py-3 text-sm font-semibold text-light-on-surface whitespace-nowrap">
                        {row.mode}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-light-on-surface tabular-nums whitespace-nowrap">
                        {row.estimatedTotalCostInr}
                      </td>
                      <td className="px-4 py-3 text-xs text-light-on-surface-variant whitespace-nowrap">
                        {row.duration}
                      </td>
                      <td className="px-4 py-3 text-xs text-light-on-surface-variant">
                        {row.transfers}
                      </td>
                      <td className="px-4 py-3 text-xs text-light-on-surface-variant">
                        {row.informationReliability}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onSelectTransportMode(row.mode)}
                          className={`text-xs font-semibold whitespace-nowrap ${
                            isPicked
                              ? 'text-light-primary'
                              : 'text-light-on-surface hover:text-light-primary hover:underline'
                          }`}
                        >
                          {isPicked ? 'Selected' : 'Select'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 2. SMART RECOMMENDATIONS */}
      {recCards.length > 0 ? (
        <SmartRecommendationsGrid
          heading="Smart Transport Recommendations"
          cards={recCards}
          selectedValue={activeMode}
          onSelectValue={onSelectTransportMode}
        />
      ) : (
        insufficientWarning && (
          <div className="bg-light-surface-container-low border border-light-outline-variant/60 rounded-xl px-4 py-3 text-xs text-light-on-surface-variant">
            {insufficientWarning}
          </div>
        )
      )}

      {/* Sub-navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {SUB_TABS.map((tab) => {
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-primary-95 text-light-primary border border-light-primary/40'
                  : 'bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface'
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

      {/* 1. COMPARISON / ALL INTERCITY CARDS */}
      {subTab === 'comparison' && (
        <section className="flex flex-col gap-3">
          {data.comparison && !data.comparison.winnerDeclared && (
            <div className="bg-light-surface-container-low border border-light-outline-variant/60 rounded-xl px-4 py-3 text-xs text-light-on-surface-variant">
              <strong className="text-light-on-surface">Reliability Note: </strong>
              {data.comparison.comparisonNote}
            </div>
          )}

          <h3 className="text-base font-semibold text-light-on-surface">
            Intercity Options Overview
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.intercity.map((item, idx) => {
              const isSelected = activeMode?.toLowerCase() === item.mode.toLowerCase();
              const costSpec = buildCostTransparency('transport', {
                travelers: trip.travelers,
                verificationStatus: item.verificationStatus,
              });
              return (
                <article
                  key={`${item.mode}-${idx}`}
                  className={`rounded-xl p-5 shadow-sm flex flex-col justify-between gap-3 ${
                    isSelected
                      ? 'bg-primary-95/25 border-2 border-light-primary'
                      : 'bg-light-surface-container-lowest border border-light-outline-variant/60'
                  }`}
                >
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-base font-semibold text-light-on-surface">
                        {item.routeTitle}
                      </h4>
                      <span className="text-xs font-semibold text-light-primary whitespace-nowrap shrink-0">
                        {item.mode}
                      </span>
                    </div>
                    <p className="text-xs text-light-on-surface-variant">
                      Duration: {item.duration}
                    </p>
                    <p className="font-mono text-sm font-semibold text-light-on-surface tabular-nums">
                      {item.estimatedFareRangeInr}
                    </p>
                  </div>

                  <CostTransparencyMeta spec={costSpec} compact />

                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectTransportMode(item.mode)}
                      className={`text-xs font-semibold whitespace-nowrap ${
                        isSelected
                          ? 'text-light-primary'
                          : 'text-light-on-surface hover:text-light-primary hover:underline'
                      }`}
                    >
                      {isSelected ? 'Selected for Trip' : `Choose ${item.mode}`}
                    </button>
                  </div>

                  <ExpandableDetails summary="View More Details">
                    <p>{item.tips}</p>
                    <CostTransparencyMeta spec={costSpec} />
                    <VerificationLabel status={item.verificationStatus || 'AI Estimate'} />
                  </ExpandableDetails>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* 2. FLIGHTS */}
      {subTab === 'flight' && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-light-on-surface">Flight Options</h2>
              {data.flight?.nearestAirports && (
                <p className="text-xs text-light-on-surface-variant mt-0.5">
                  Airports: {data.flight.nearestAirports}
                </p>
              )}
            </div>
            <button
              type="button"
              disabled={refreshingMode === 'flight'}
              onClick={() => void handleRefreshSub('flight')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-sm" aria-hidden="true">
                refresh
              </span>
              <span>{refreshingMode === 'flight' ? 'Refreshing...' : 'Refresh Flights'}</span>
            </button>
          </div>

          {!data.flight || !data.flight.available || data.flight.routes.length === 0 ? (
            <AlternativesFallbackPanel
              title="Direct Flight Data Not Available"
              explanation={
                data.flight?.statusNote ||
                'Direct air service was not found or flight details are not yet loaded. Consider these practical alternatives:'
              }
              suggestions={buildAlternativeModeSuggestions('flight')}
              onRetry={() => void handleRefreshSub('flight')}
              retryLabel="Check Flight Options"
            />
          ) : (
            <>
              <p className="text-sm text-light-on-surface-variant">{data.flight.statusNote}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.flight.routes.map((r, i) => {
                  const costSpec = buildCostTransparency('transport', {
                    travelers: trip.travelers,
                    verificationStatus: r.verificationStatus,
                    extraExcluded: 'Airport transfers, seat selection & extra check-in baggage',
                  });
                  return (
                    <article
                      key={i}
                      className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col gap-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-semibold text-light-on-surface">
                          {r.airportRoute}
                        </h3>
                        <span className="text-xs font-semibold text-light-primary whitespace-nowrap">
                          {r.connectionType}
                        </span>
                      </div>
                      <p className="text-xs text-light-on-surface-variant">
                        {r.airlineCategory} · {r.duration}
                      </p>
                      <p className="font-mono text-sm font-semibold text-light-on-surface tabular-nums">
                        {r.estimatedFareRangeInr}
                      </p>
                      <CostTransparencyMeta spec={costSpec} compact />
                      <ExpandableDetails summary="View More Details">
                        <p>{r.notes}</p>
                        <CostTransparencyMeta spec={costSpec} />
                        <VerificationLabel
                          status={r.verificationStatus}
                          sourceName={r.sourceName}
                          lastChecked={r.lastChecked}
                        />
                      </ExpandableDetails>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* 3. TRAINS */}
      {subTab === 'train' && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-light-on-surface">Train Options</h2>
            <button
              type="button"
              disabled={refreshingMode === 'train'}
              onClick={() => void handleRefreshSub('train')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-sm" aria-hidden="true">
                refresh
              </span>
              <span>{refreshingMode === 'train' ? 'Refreshing...' : 'Refresh Trains'}</span>
            </button>
          </div>

          {!data.train || !data.train.available || data.train.routes.length === 0 ? (
            <AlternativesFallbackPanel
              title="Direct Rail Service Unavailable"
              explanation={
                data.train?.statusNote ||
                'Direct rail connectivity was not available for this corridor. Consider these alternatives:'
              }
              suggestions={buildAlternativeModeSuggestions('train')}
              onRetry={() => void handleRefreshSub('train')}
              retryLabel="Check Rail Options"
            />
          ) : (
            <>
              <p className="text-sm text-light-on-surface-variant">{data.train.statusNote}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.train.routes.map((r, i) => {
                  const costSpec = buildCostTransparency('transport', {
                    travelers: trip.travelers,
                    verificationStatus: r.verificationStatus,
                    extraExcluded: 'Last-mile station taxi, onboard meals & dynamic tatkal charges',
                  });
                  return (
                    <article
                      key={i}
                      className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col gap-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-semibold text-light-on-surface">
                          {r.routeSummary}
                        </h3>
                        <span className="text-xs font-semibold text-light-primary whitespace-nowrap">
                          {r.duration}
                        </span>
                      </div>
                      <p className="text-xs text-light-on-surface-variant">
                        {r.trainServiceType} · Classes: {r.classesAvailable}
                      </p>
                      <p className="font-mono text-sm font-semibold text-light-on-surface tabular-nums">
                        {r.estimatedFareRangeInr}
                      </p>
                      <CostTransparencyMeta spec={costSpec} compact />
                      <ExpandableDetails summary="View More Details">
                        <p>
                          <strong>Station Connectivity:</strong> {r.stationConnectivity}
                        </p>
                        <p>
                          <strong>Schedule Note:</strong> {r.scheduleNote}
                        </p>
                        <CostTransparencyMeta spec={costSpec} />
                        <VerificationLabel
                          status={r.verificationStatus}
                          sourceName={r.sourceName}
                          lastChecked={r.lastChecked}
                        />
                      </ExpandableDetails>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* 4. BUSES */}
      {subTab === 'bus' && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-light-on-surface">Bus Options</h2>
            <button
              type="button"
              disabled={refreshingMode === 'bus'}
              onClick={() => void handleRefreshSub('bus')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-sm" aria-hidden="true">
                refresh
              </span>
              <span>{refreshingMode === 'bus' ? 'Refreshing...' : 'Refresh Buses'}</span>
            </button>
          </div>

          {!data.bus || !data.bus.available || data.bus.routes.length === 0 ? (
            <AlternativesFallbackPanel
              title="No Practical Direct Bus Route"
              explanation={
                data.bus?.statusNote ||
                'Direct bus coverage is limited or unavailable on this corridor. Review these alternatives:'
              }
              suggestions={buildAlternativeModeSuggestions('bus')}
              onRetry={() => void handleRefreshSub('bus')}
              retryLabel="Check Bus Options"
            />
          ) : (
            <>
              <p className="text-sm text-light-on-surface-variant">{data.bus.statusNote}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.bus.routes.map((r, i) => {
                  const costSpec = buildCostTransparency('transport', {
                    travelers: trip.travelers,
                    verificationStatus: r.verificationStatus,
                    extraExcluded: 'Boarding point cab, highway food stops & extra luggage',
                  });
                  return (
                    <article
                      key={i}
                      className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col gap-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-semibold text-light-on-surface">
                          {r.routeSummary}
                        </h3>
                        <span className="text-xs font-semibold text-light-primary whitespace-nowrap">
                          {r.duration}
                        </span>
                      </div>
                      <p className="text-xs text-light-on-surface-variant">{r.operatorType}</p>
                      <p className="font-mono text-sm font-semibold text-light-on-surface tabular-nums">
                        {r.estimatedFareRangeInr}
                      </p>
                      <CostTransparencyMeta spec={costSpec} compact />
                      <ExpandableDetails summary="View More Details">
                        <p>
                          <strong>Boarding:</strong> {r.boardingPoints}
                        </p>
                        <p>
                          <strong>Dropping:</strong> {r.droppingPoints}
                        </p>
                        <p>{r.notes}</p>
                        <CostTransparencyMeta spec={costSpec} />
                        <VerificationLabel
                          status={r.verificationStatus}
                          sourceName={r.sourceName}
                          lastChecked={r.lastChecked}
                        />
                      </ExpandableDetails>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* 5. ROAD & SELF-DRIVE */}
      {subTab === 'road' && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-light-on-surface">
              Road &amp; Self-Drive Plan
            </h2>
            <button
              type="button"
              disabled={refreshingMode === 'road'}
              onClick={() => void handleRefreshSub('road')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-sm" aria-hidden="true">
                refresh
              </span>
              <span>{refreshingMode === 'road' ? 'Refreshing...' : 'Refresh Road Plan'}</span>
            </button>
          </div>

          {!data.road || !data.road.available ? (
            <AlternativesFallbackPanel
              title="Direct Road Trip Not Recommended"
              explanation={
                data.road?.notes ||
                'Road travel details are unavailable or unsuitable for this route. Try these alternatives:'
              }
              suggestions={buildAlternativeModeSuggestions('road')}
              onRetry={() => void handleRefreshSub('road')}
              retryLabel="Check Road Plan"
            />
          ) : (
            <article className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col gap-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-light-on-surface">
                    {data.road.primaryHighway}
                  </h3>
                  <p className="text-xs text-light-on-surface-variant mt-0.5">
                    Distance: {data.road.distanceKm} · Estimated Drive: {data.road.estimatedDuration}
                  </p>
                </div>
                <VerificationLabel
                  status={data.road.verificationStatus}
                  sourceName={data.road.sourceName}
                  lastChecked={data.road.lastChecked}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-lg bg-light-surface-container-low">
                  <span className="text-xs text-light-on-surface-variant">
                    Estimated Fuel Cost (Total vehicle)
                  </span>
                  <p className="font-mono text-sm font-semibold text-light-on-surface tabular-nums mt-0.5">
                    {data.road.estimatedFuelCostInr}
                  </p>
                </div>
                <div className="p-4 rounded-lg bg-light-surface-container-low">
                  <span className="text-xs text-light-on-surface-variant">
                    Estimated Highway Tolls (FASTag)
                  </span>
                  <p className="font-mono text-sm font-semibold text-light-on-surface tabular-nums mt-0.5">
                    {data.road.estimatedTollInr}
                  </p>
                </div>
              </div>

              <CostTransparencyMeta
                spec={buildCostTransparency('transport', {
                  travelers: trip.travelers,
                  verificationStatus: data.road.verificationStatus,
                  extraExcluded: 'Driver night allowance, state border permits & parking',
                })}
              />

              <ExpandableDetails summary="View More Details">
                <p>
                  <strong>Taxi vs Self-Drive: </strong>
                  {data.road.taxiVsSelfDrive}
                </p>
                {data.road.notes && <p>{data.road.notes}</p>}
              </ExpandableDetails>
            </article>
          )}
        </div>
      )}

      {/* 6. LOCAL TRANSIT */}
      {subTab === 'local' && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-light-on-surface">
              Local Transport in {trip.destination}
            </h2>
            <button
              type="button"
              disabled={refreshingMode === 'local'}
              onClick={() => void handleRefreshSub('local')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-sm" aria-hidden="true">
                refresh
              </span>
              <span>{refreshingMode === 'local' ? 'Refreshing...' : 'Refresh Local'}</span>
            </button>
          </div>

          {data.localModes ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {(
                [
                  {
                    title: 'Metro & Local Rail',
                    item: data.localModes.metroOrLocalTrain,
                    altHint: 'Use auto-rickshaws, local buses, or app cabs instead.',
                  },
                  {
                    title: 'Local Buses',
                    item: data.localModes.localBus,
                    altHint: 'Use shared cabs or auto-rickshaws for town-center hops.',
                  },
                  {
                    title: 'Auto-Rickshaws',
                    item: data.localModes.autoRickshaw,
                    altHint: 'Book point-to-point taxis or rent a local cab by the day.',
                  },
                  {
                    title: 'Taxis & App Cabs',
                    item: data.localModes.taxiAndCab,
                    altHint: 'Ask your hotel to arrange vetted local union cabs.',
                  },
                ] as const
              ).map((entry) => (
                <article
                  key={entry.title}
                  className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col justify-between gap-3"
                >
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-base font-semibold text-light-on-surface">{entry.title}</h3>
                      <span
                        className={`text-xs font-semibold whitespace-nowrap ${
                          entry.item.available ? 'text-light-primary' : 'text-light-secondary'
                        }`}
                      >
                        {entry.item.available ? 'Available' : 'Unavailable'}
                      </span>
                    </div>
                    <p className="font-mono text-xs font-semibold text-light-on-surface tabular-nums">
                      {entry.item.estimatedPriceRangeInr}
                    </p>
                    <p className="text-sm text-light-on-surface-variant leading-relaxed">
                      {entry.item.available
                        ? entry.item.notes
                        : `${entry.item.notes} Alternative: ${entry.altHint}`}
                    </p>
                  </div>

                  <ExpandableDetails summary="View More Details">
                    <CostTransparencyMeta
                      spec={{
                        scopeLabel: 'Per ride / day (varies)',
                        cadenceLabel: 'Local trip',
                        reliabilityLabel: entry.item.verificationStatus,
                        included: 'Point-to-point intra-city fare estimate',
                        excluded: 'Night surcharges, waiting time & parking fees',
                      }}
                    />
                    <VerificationLabel status={entry.item.verificationStatus} />
                  </ExpandableDetails>
                </article>
              ))}

              <article className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col justify-between gap-3">
                <div className="flex flex-col gap-1.5">
                  <h3 className="text-base font-semibold text-light-on-surface">
                    Last-Mile Connectivity
                  </h3>
                  <p className="font-mono text-xs font-semibold text-light-on-surface tabular-nums">
                    {data.localModes.lastMileConnectivity.estimatedPriceRangeInr}
                  </p>
                  <p className="text-sm text-light-on-surface-variant leading-relaxed">
                    {data.localModes.lastMileConnectivity.summary}
                  </p>
                </div>
                <ExpandableDetails summary="View More Details">
                  <VerificationLabel
                    status={data.localModes.lastMileConnectivity.verificationStatus}
                  />
                </ExpandableDetails>
              </article>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {data.local.map((item, idx) => (
                <article
                  key={`${item.name}-${idx}`}
                  className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col justify-between gap-3"
                >
                  <div className="flex flex-col gap-1.5">
                    <h3 className="text-base font-semibold text-light-on-surface">{item.name}</h3>
                    <span className="font-mono text-xs font-semibold text-light-on-surface tabular-nums">
                      {item.estimatedPriceRangeInr}
                    </span>
                    <p className="text-sm text-light-on-surface-variant leading-relaxed">
                      {item.notes}
                    </p>
                  </div>
                  <ExpandableDetails summary="View More Details">
                    <VerificationLabel status={item.verificationStatus || 'AI Estimate'} />
                  </ExpandableDetails>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
