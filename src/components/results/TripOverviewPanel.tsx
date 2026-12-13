import {
  buildCostTransparency,
  getTransportRecommendations,
} from '../../lib/tripRecommendations';
import type {
  AgentTabId,
  AgentsStateMap,
  BudgetTier,
  DietPreference,
  PreferenceFocus,
  ResultsViewTabId,
  TripPlan,
} from '../../types/trip';
import {
  CostTransparencyMeta,
  ExpandableDetails,
  SmartRecommendationsGrid,
  TabSkeleton,
  VerificationLabel,
} from './SharedResultsUI';

interface TripOverviewPanelProps {
  trip: TripPlan;
  agentsState: AgentsStateMap;
  preferences: PreferenceFocus[];
  selectedTransportMode: string | null;
  selectedStayName: string | null;
  onSelectTransportMode: (mode: string) => void;
  onSelectStayName: (name: string) => void;
  onUpdateStayTier: (tier: BudgetTier) => void;
  onUpdateDietPreference: (diet: DietPreference) => void;
  onRetryAgent: (agent: AgentTabId) => void;
  onSelectTab: (tab: ResultsViewTabId) => void;
}

const DOMAIN_CARDS: {
  id: Exclude<AgentTabId, 'coordinator'>;
  label: string;
  icon: string;
  description: string;
}[] = [
  {
    id: 'transport',
    label: 'Transportation',
    icon: 'flight',
    description: 'Flights, trains, buses, road & local transit comparison',
  },
  {
    id: 'stay',
    label: 'Accommodation',
    icon: 'hotel',
    description: 'Budget, mid-range, premium, hostels & homestays',
  },
  {
    id: 'food',
    label: 'Food',
    icon: 'restaurant',
    description: 'Regional dishes, street food, cafes & budget eats',
  },
  {
    id: 'places',
    label: 'Attractions',
    icon: 'photo_camera',
    description: 'Landmarks, hidden gems, hours & destination map',
  },
  {
    id: 'itinerary',
    label: 'Itinerary',
    icon: 'event_note',
    description: 'Route-optimized daily schedule with day regeneration',
  },
  {
    id: 'budget',
    label: 'Budget',
    icon: 'payments',
    description: 'Min / expected / higher INR estimates & savings',
  },
];

export function TripOverviewPanel({
  trip,
  agentsState,
  preferences,
  selectedTransportMode,
  selectedStayName,
  onSelectTransportMode,
  onSelectStayName,
  onUpdateStayTier,
  onUpdateDietPreference,
  onRetryAgent,
  onSelectTab,
}: TripOverviewPanelProps) {
  const coordState = agentsState.coordinator;
  const sim = trip.simulationData;
  const coord = sim.coordinator;

  const totalAttractions =
    (sim.places?.majorAttractions?.length ?? 0) + (sim.places?.hiddenGems?.length ?? 0);

  const transportOptions = (sim.transport?.intercity ?? []).map((o) => o.mode);
  const effectiveTransport = selectedTransportMode || transportOptions[0] || 'Compare modes';

  const stayOptions = [
    ...(sim.stay?.midRange ?? []),
    ...(sim.stay?.budget ?? []),
    ...(sim.stay?.luxury ?? []),
    ...(sim.stay?.homestays ?? []),
    ...(sim.stay?.hostels ?? []),
  ];
  const defaultStay =
    trip.budgetTier === 'Budget'
      ? sim.stay?.budget?.[0]?.name
      : trip.budgetTier === 'Luxury'
      ? sim.stay?.luxury?.[0]?.name
      : sim.stay?.midRange?.[0]?.name;
  const effectiveStay = selectedStayName || defaultStay || stayOptions[0]?.name || 'Pending stay plan';

  const transportRecs = getTransportRecommendations(sim.transport, preferences);
  const budgetCostSpec = buildCostTransparency('budget', {
    travelers: trip.travelers,
    days: trip.days,
    verificationStatus: 'Estimated (AI estimate)',
  });

  if (coordState.status === 'loading' && !coord && !sim.transport && !sim.budget) {
    return (
      <TabSkeleton
        label="Preparing your Interactive Trip Summary, spot checks, and cross-section recommendations..."
        columns={2}
      />
    );
  }

  const tripBrief =
    coord?.tripBrief ||
    `Planned ${trip.days}-day trip from ${trip.origin} to ${trip.destination} in ${trip.month} for ${trip.travelers} ${
      trip.travelerType || (trip.travelers === 1 ? 'Solo' : 'Travellers')
    } at a ${trip.budgetTier} pace (${trip.diet} diet).`;

  const missingInfo = coord?.missingInformation ?? [];
  const inconsistencies = coord?.inconsistencies ?? [];
  const weather = coord?.weatherAdvisory ?? {
    available: false,
    summary: `Live weather forecasts for ${trip.destination} are not connected. Check official forecasts 5–7 days prior to departure.`,
    verificationStatus: 'Unavailable (no live weather feed)',
  };

  const quickSummaryRows = [
    {
      section: 'Transportation',
      status:
        agentsState.transport.status === 'loading'
          ? 'Preparing...'
          : `${sim.transport?.intercity.length ?? 0} routes compared`,
      highlight:
        transportOptions.length > 0 ? `Selected: ${effectiveTransport}` : 'Pending comparison',
      cost: sim.transport?.intercity?.[0]?.estimatedFareRangeInr || 'Estimated in Transport tab',
      tab: 'transport' as AgentTabId,
    },
    {
      section: 'Accommodation',
      status:
        agentsState.stay.status === 'loading'
          ? 'Preparing...'
          : `${stayOptions.length} stays shortlisted`,
      highlight: `Selected: ${effectiveStay}`,
      cost:
        sim.stay?.midRange?.[0]?.estimatedPricePerNightInr ||
        sim.stay?.budget?.[0]?.estimatedPricePerNightInr ||
        'Per night estimates',
      tab: 'stay' as AgentTabId,
    },
    {
      section: 'Food & Dining',
      status:
        agentsState.food.status === 'loading'
          ? 'Preparing...'
          : `${sim.food?.famousDishes?.length ?? 0} dishes · ${sim.food?.restaurants?.length ?? 0} spots`,
      highlight: `${trip.diet} preference active`,
      cost: sim.food?.dailyFoodBudgetEstimateInr || 'Per meal estimates',
      tab: 'food' as AgentTabId,
    },
    {
      section: 'Attractions',
      status:
        agentsState.places.status === 'loading'
          ? 'Preparing...'
          : `${totalAttractions} planned spots`,
      highlight: `${sim.places?.majorAttractions?.length ?? 0} highlights · ${
        sim.places?.hiddenGems?.length ?? 0
      } hidden gems`,
      cost: 'Free & ticketed entries',
      tab: 'places' as AgentTabId,
    },
    {
      section: 'Itinerary',
      status:
        agentsState.itinerary.status === 'loading'
          ? 'Preparing...'
          : `${sim.itinerary?.days?.length ?? trip.days} day plan`,
      highlight: 'Route-clustered with per-day refresh',
      cost: sim.itinerary?.days?.[0]?.estimatedDayCostInr || 'Daily activity breakdown',
      tab: 'itinerary' as AgentTabId,
    },
    {
      section: 'Total Budget',
      status:
        agentsState.budget.status === 'loading'
          ? 'Calculating...'
          : `${sim.budget?.recommendedTier || trip.budgetTier} tier`,
      highlight: `Includes 10–15% contingency buffer`,
      cost: trip.estimatedTotalLabel || 'Calculating (estimated)',
      tab: 'budget' as AgentTabId,
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      {coordState.status === 'error' && !coord && (
        <div className="bg-secondary-95 border border-light-secondary/30 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="text-light-on-surface">
            {coordState.error ||
              'Trip brief could not load cleanly, but your interactive dashboard and ready sections remain available below.'}
          </span>
          <button
            type="button"
            onClick={() => onRetryAgent('coordinator')}
            className="font-semibold text-light-secondary hover:underline whitespace-nowrap shrink-0"
          >
            Retry Overview Brief
          </button>
        </div>
      )}

      {/* 1. INTERACTIVE TRIP SUMMARY DASHBOARD (Requirement 7 & 8) */}
      <section
        aria-label="Interactive trip summary dashboard"
        className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col gap-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-light-on-surface">
              Interactive Trip Summary
            </h2>
            <p className="text-xs text-light-on-surface-variant mt-0.5">
              Review your whole plan at a glance or swap transport, stay style, and food preferences without restarting.
            </p>
          </div>
          <span className="text-xs font-semibold text-light-primary">
            {trip.travelerType || (trip.travelers === 1 ? 'Solo' : 'Group')} · {trip.budgetTier} Pace
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl bg-light-surface-container-low flex flex-col gap-1">
            <span className="text-xs text-light-on-surface-variant">Destination</span>
            <p className="text-base font-semibold text-light-on-surface">{trip.destination}</p>
            <span className="text-xs text-light-on-surface-variant">From {trip.origin}</span>
          </div>

          <div className="p-4 rounded-xl bg-light-surface-container-low flex flex-col gap-1">
            <span className="text-xs text-light-on-surface-variant">Travel Dates</span>
            <p className="text-base font-semibold text-light-on-surface tabular-nums">
              {trip.startDate && trip.endDate
                ? `${trip.startDate} → ${trip.endDate}`
                : `${trip.month} 2026`}
            </p>
            <span className="text-xs text-light-on-surface-variant">
              {trip.days} {trip.days === 1 ? 'Day' : 'Days'}
            </span>
          </div>

          <div className="p-4 rounded-xl bg-light-surface-container-low flex flex-col gap-1">
            <span className="text-xs text-light-on-surface-variant">Number of Travellers</span>
            <p className="text-base font-semibold text-light-on-surface tabular-nums">
              {trip.travelers} {trip.travelers === 1 ? 'Traveller' : 'Travellers'}
            </p>
            <span className="text-xs text-light-on-surface-variant">
              {trip.travelerType || (trip.travelers === 1 ? 'Solo' : 'Group')} trip
            </span>
          </div>

          <button
            type="button"
            onClick={() => onSelectTab('budget')}
            className="text-left p-4 rounded-xl bg-primary-95/45 border border-light-primary/30 hover:border-light-primary transition-colors flex flex-col gap-1"
          >
            <span className="text-xs font-semibold text-light-primary">
              Estimated Total Budget
            </span>
            <p className="font-mono text-base font-semibold text-light-on-surface tabular-nums">
              {agentsState.budget.status === 'loading'
                ? 'Calculating...'
                : trip.estimatedTotalLabel || 'See Budget'}
            </p>
            <span className="text-xs text-light-on-surface-variant">
              Total for group · Estimated · Tap for breakdown
            </span>
          </button>
        </div>

        {/* Interactive Selectors: Selected Transport, Accommodation, Planned Attractions & Diet */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-light-outline-variant/40">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="summary-transport-select"
                className="text-xs font-semibold text-light-on-surface"
              >
                Selected Transport
              </label>
              <button
                type="button"
                onClick={() => onSelectTab('transport')}
                className="text-xs font-semibold text-light-primary hover:underline"
              >
                Compare modes
              </button>
            </div>
            {transportOptions.length > 0 ? (
              <select
                id="summary-transport-select"
                value={effectiveTransport}
                onChange={(e) => onSelectTransportMode(e.target.value)}
                className="w-full px-3 py-2 rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-sm font-medium text-light-on-surface focus:border-light-primary focus:outline-none"
              >
                {transportOptions.map((mode) => (
                  <option key={mode} value={mode}>
                    {mode}
                  </option>
                ))}
              </select>
            ) : (
              <p className="text-sm font-medium text-light-on-surface-variant">
                {agentsState.transport.status === 'loading'
                  ? 'Comparing options...'
                  : 'Open Transportation to choose'}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="summary-stay-select"
                className="text-xs font-semibold text-light-on-surface"
              >
                Accommodation
              </label>
              <button
                type="button"
                onClick={() => onSelectTab('stay')}
                className="text-xs font-semibold text-light-primary hover:underline"
              >
                Browse stays
              </button>
            </div>
            {stayOptions.length > 0 ? (
              <select
                id="summary-stay-select"
                value={effectiveStay}
                onChange={(e) => onSelectStayName(e.target.value)}
                className="w-full px-3 py-2 rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-sm font-medium text-light-on-surface focus:border-light-primary focus:outline-none"
              >
                {stayOptions.map((s, idx) => (
                  <option key={`${s.name}-${idx}`} value={s.name}>
                    {s.name} ({s.estimatedPricePerNightInr})
                  </option>
                ))}
              </select>
            ) : (
              <p className="text-sm font-medium text-light-on-surface-variant">
                {agentsState.stay.status === 'loading'
                  ? 'Shortlisting stays...'
                  : 'Open Accommodation to choose'}
              </p>
            )}
          </div>

          <div className="flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-light-on-surface">
                Planned Attractions &amp; Diet
              </span>
              <button
                type="button"
                onClick={() => onSelectTab('places')}
                className="text-xs font-semibold text-light-primary hover:underline"
              >
                View {totalAttractions} sights
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-sm font-semibold text-light-on-surface tabular-nums">
                {agentsState.places.status === 'loading'
                  ? 'Finding places...'
                  : `${totalAttractions} attractions`}
              </span>

              <div
                className="inline-flex p-0.5 rounded-md bg-light-surface-container-low border border-light-outline-variant/60"
                role="group"
                aria-label="Quick edit food preference"
              >
                {(['Veg', 'Non-veg'] as DietPreference[]).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      if (trip.diet !== opt) onUpdateDietPreference(opt);
                    }}
                    className={`px-2.5 py-1 rounded-sm text-xs font-semibold transition-colors whitespace-nowrap ${
                      trip.diet === opt
                        ? 'bg-light-primary text-light-on-primary'
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Quick Stay Tier Switcher without restarting */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-light-outline-variant/40 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-light-on-surface-variant font-medium">
              Edit accommodation style (updates stays only):
            </span>
            {(['Budget', 'Mid-range', 'Luxury'] as BudgetTier[]).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => {
                  if (trip.budgetTier !== tier) onUpdateStayTier(tier);
                }}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
                  trip.budgetTier === tier
                    ? 'bg-primary-95 text-light-primary border border-light-primary/40'
                    : 'bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {tier}
              </button>
            ))}
          </div>
          <CostTransparencyMeta spec={budgetCostSpec} compact />
        </div>
      </section>

      {/* 2. QUICK TRIP COMPARISON TABLE (Requirement 1) */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-light-on-surface">
            Quick Section Comparison
          </h2>
          <span className="text-xs text-light-on-surface-variant">
            Click any row to open full options and alternatives
          </span>
        </div>

        <div className="w-full overflow-x-auto bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl shadow-sm">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant">
                  Section
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant">
                  Current Plan Status
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant">
                  Key Highlight
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant text-right">
                  Estimated Cost (INR)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/50">
              {quickSummaryRows.map((row) => (
                <tr
                  key={row.section}
                  onClick={() => onSelectTab(row.tab)}
                  className="hover:bg-light-surface-container-low/60 cursor-pointer transition-colors"
                >
                  <td className="px-4 py-3 text-sm font-semibold text-light-primary whitespace-nowrap">
                    {row.section} →
                  </td>
                  <td className="px-4 py-3 text-xs text-light-on-surface-variant whitespace-nowrap">
                    {row.status}
                  </td>
                  <td className="px-4 py-3 text-xs text-light-on-surface">{row.highlight}</td>
                  <td className="px-4 py-3 font-mono text-xs font-medium text-light-on-surface text-right tabular-nums whitespace-nowrap">
                    {row.cost}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 3. SMART RECOMMENDATIONS FROM AVAILABLE ROUTES (Requirement 2) */}
      {transportRecs.cards.length > 0 && (
        <SmartRecommendationsGrid
          heading="Recommended Travel Ways for This Trip"
          cards={transportRecs.cards}
          selectedValue={effectiveTransport}
          onSelectValue={(val) => onSelectTransportMode(val)}
        />
      )}

      {/* 4. TRIP BRIEF, CORRIDOR VISUAL & DETAILS (Requirement 3 Progressive Disclosure) */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        <div className="lg:col-span-2 bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col justify-between gap-4">
          <div className="flex flex-col gap-2">
            <h2 className="text-base font-semibold text-light-on-surface">
              Trip Brief &amp; Practical Checks
            </h2>
            <p className="text-sm text-light-on-surface-variant leading-relaxed">{tripBrief}</p>
          </div>

          <ExpandableDetails summary="View More Details (gap checks, weather & reliability)">
            {missingInfo.length > 0 && (
              <div>
                <strong className="text-light-on-surface block mb-1">
                  Missing Information Noted:
                </strong>
                <ul className="list-disc pl-5 flex flex-col gap-0.5">
                  {missingInfo.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            )}

            {inconsistencies.length > 0 && (
              <div>
                <strong className="text-light-secondary block mb-1">
                  Practical Checks &amp; Trade-offs:
                </strong>
                <ul className="list-disc pl-5 flex flex-col gap-0.5">
                  {inconsistencies.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            )}

            {coord?.consistencyNotes && coord.consistencyNotes.length > 0 && (
              <p>
                <strong className="text-light-on-surface">Coordination Checks: </strong>
                {coord.consistencyNotes.join(' · ')}
              </p>
            )}

            <p>
              <strong className="text-light-on-surface">Data Standard: </strong>
              {coord?.reliabilityNotice ||
                'All fares, tariffs, and attraction entry fees are AI estimates in INR unless verified directly with an official booking provider.'}
            </p>
          </ExpandableDetails>
        </div>

        {/* Route Corridor Visual */}
        <div className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-light-on-surface">Travel Corridor</h3>
            <span className="text-xs text-light-on-surface-variant">Schematic view</span>
          </div>
          <svg
            viewBox="0 0 320 110"
            role="img"
            aria-label={`Route corridor from ${trip.origin} to ${trip.destination}`}
            className="w-full h-28 rounded-lg bg-light-surface-container-low"
          >
            <path
              d="M 42 74 Q 160 18 278 52"
              fill="none"
              stroke="#005C55"
              strokeWidth="2.5"
              strokeDasharray="5 5"
            />
            <circle cx="42" cy="74" r="7" fill="#005C55" />
            <circle cx="160" cy="40" r="4" fill="#6E7977" />
            <circle cx="278" cy="52" r="8" fill="#A73A00" />
            <text x="42" y="96" textAnchor="middle" fontSize="11" fontWeight="600" fill="#181C1C">
              {trip.origin.slice(0, 14)}
            </text>
            <text x="160" y="28" textAnchor="middle" fontSize="10" fill="#3E4947">
              {trip.days} {trip.days === 1 ? 'Day' : 'Days'}
            </text>
            <text x="278" y="82" textAnchor="middle" fontSize="11" fontWeight="600" fill="#181C1C">
              {trip.destination.slice(0, 14)}
            </text>
          </svg>
          <VerificationLabel
            status={weather.available ? 'Weather Context Ready' : 'Live Weather Check Available'}
            sourceName={weather.summary.slice(0, 85)}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-outline-variant/40 text-xs">
            <button
              type="button"
              onClick={() => onSelectTab('places')}
              className="font-semibold text-light-primary hover:underline whitespace-nowrap"
            >
              Explore Places &amp; Sights →
            </button>
            <button
              type="button"
              onClick={() => onSelectTab('weather')}
              className="font-semibold text-light-secondary hover:underline whitespace-nowrap"
            >
              Check Live Weather →
            </button>
          </div>
        </div>
      </section>

      {/* 5. QUICK SECTION JUMP GRID */}
      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold text-light-on-surface">Explore Detailed Sections</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {DOMAIN_CARDS.map((card) => {
            const st = agentsState[card.id];
            const statusText =
              st.status === 'loading'
                ? 'Preparing...'
                : st.status === 'error'
                ? 'Needs retry'
                : st.status === 'empty'
                ? 'Empty result'
                : 'Ready';

            return (
              <div
                key={card.id}
                className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col justify-between gap-3"
              >
                <div className="flex items-center gap-2.5">
                  <span className="w-9 h-9 rounded-lg bg-primary-95 text-light-primary flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-lg" aria-hidden="true">
                      {card.icon}
                    </span>
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-light-on-surface">{card.label}</h3>
                    <p className="text-xs text-light-on-surface-variant">{statusText}</p>
                  </div>
                </div>

                <p className="text-xs text-light-on-surface-variant leading-relaxed">
                  {card.description}
                </p>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-light-outline-variant/40">
                  <button
                    type="button"
                    onClick={() => onSelectTab(card.id)}
                    className="text-xs font-semibold text-light-primary hover:underline whitespace-nowrap"
                  >
                    Open {card.label} →
                  </button>
                  {(st.status === 'error' || st.status === 'empty') && (
                    <button
                      type="button"
                      onClick={() => onRetryAgent(card.id)}
                      className="text-xs font-semibold text-light-secondary hover:underline whitespace-nowrap"
                    >
                      Retry
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
