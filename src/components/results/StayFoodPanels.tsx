import { useState } from 'react';
import {
  buildCostTransparency,
  getFoodRecommendations,
  getStayRecommendations,
  sortStayByPreferences,
} from '../../lib/tripRecommendations';
import type {
  AgentTabState,
  BudgetTier,
  DietPreference,
  FoodAgentData,
  PreferenceFocus,
  RestaurantItem,
  StayAgentData,
  StayOption,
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

/* ---------------- ACCOMMODATION PANEL ---------------- */
type StaySubTab = 'all' | 'budget' | 'midRange' | 'luxury' | 'hostels' | 'homestays';

const STAY_TABS: { id: StaySubTab; label: string }[] = [
  { id: 'all', label: 'All Stays' },
  { id: 'budget', label: 'Budget' },
  { id: 'midRange', label: 'Mid-range' },
  { id: 'luxury', label: 'Premium' },
  { id: 'hostels', label: 'Hostels & Shared' },
  { id: 'homestays', label: 'Homestays' },
];

function StayCard({
  option,
  tierLabel,
  isSelected,
  onSelect,
}: {
  option: StayOption;
  tierLabel: string;
  isSelected: boolean;
  onSelect: (name: string) => void;
}) {
  const costSpec = buildCostTransparency('stay', {
    verificationStatus: option.verificationStatus,
  });

  return (
    <article
      className={`rounded-xl p-5 shadow-sm flex flex-col justify-between gap-3 transition-colors ${
        isSelected
          ? 'bg-primary-95/25 border-2 border-light-primary'
          : 'bg-light-surface-container-lowest border border-light-outline-variant/60'
      }`}
    >
      <div className="flex flex-col gap-2">
        <header className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-light-on-surface text-balance">
              {option.name}
            </h3>
            <p className="text-xs text-light-on-surface-variant mt-0.5">
              {option.area}
              {option.distanceFromAttractions ? ` · ${option.distanceFromAttractions}` : ''}
            </p>
          </div>
          <span className="text-xs font-semibold text-light-primary whitespace-nowrap shrink-0">
            {tierLabel}
          </span>
        </header>

        <div className="font-mono text-sm font-semibold text-light-on-surface tabular-nums">
          {option.estimatedPricePerNightInr}
        </div>

        <CostTransparencyMeta spec={costSpec} compact />

        <div className="flex items-center justify-between gap-2 pt-1">
          <VerificationLabel
            status={option.verificationStatus || 'AI Estimate'}
            sourceName={option.sourceName}
            lastChecked={option.lastChecked}
          />
          <button
            type="button"
            onClick={() => onSelect(option.name)}
            className={`text-xs font-semibold whitespace-nowrap shrink-0 ${
              isSelected
                ? 'text-light-primary'
                : 'text-light-on-surface hover:text-light-primary hover:underline'
            }`}
          >
            {isSelected ? 'Selected' : 'Select Stay'}
          </button>
        </div>

        <ExpandableDetails summary="View More Details">
          <CostTransparencyMeta spec={costSpec} />
          {option.amenities && option.amenities.length > 0 && (
            <p>
              <strong className="text-light-on-surface">Amenities: </strong>
              {option.amenities.join(' · ')}
            </p>
          )}
          {option.safetyAndSuitability && (
            <p>
              <strong className="text-light-on-surface">Safety &amp; Suitability: </strong>
              {option.safetyAndSuitability}
            </p>
          )}
          {option.pros.length > 0 && (
            <p>
              <strong className="text-light-primary">Pros: </strong>
              {option.pros.join(' · ')}
            </p>
          )}
          {option.cons.length > 0 && (
            <p>
              <strong className="text-light-secondary">Cons: </strong>
              {option.cons.join(' · ')}
            </p>
          )}
        </ExpandableDetails>
      </div>
    </article>
  );
}

export function StayPanel({
  trip,
  state,
  preferences,
  selectedStayName,
  onSelectStayName,
  onChangeStayTier,
  onRetry,
}: {
  trip: TripPlan;
  state: AgentTabState;
  preferences: PreferenceFocus[];
  selectedStayName: string | null;
  onSelectStayName: (name: string) => void;
  onChangeStayTier: (tier: BudgetTier) => void;
  onRetry: () => void;
}) {
  const [subTab, setSubTab] = useState<StaySubTab>('all');
  const data: StayAgentData | null = trip.simulationData.stay;

  if (state.status === 'loading') {
    return (
      <TabSkeleton label="Preparing Accommodation options across Budget, Mid-range, Premium, Hostels & Homestays..." />
    );
  }

  if (state.status === 'error') {
    return (
      <TabErrorOrEmpty
        title="Accommodation recommendations unavailable"
        message={
          state.error || 'We could not load accommodation options. You can retry just this section.'
        }
        onRetry={onRetry}
      />
    );
  }

  if (
    !data ||
    (data.budget.length === 0 &&
      data.midRange.length === 0 &&
      data.luxury.length === 0 &&
      !(data.hostels?.length) &&
      !(data.homestays?.length))
  ) {
    return (
      <TabErrorOrEmpty
        title="No stays returned"
        message="The accommodation planner returned an empty result. Try running just this section again."
        onRetry={onRetry}
      />
    );
  }

  const groups: Array<{
    id: Exclude<StaySubTab, 'all'>;
    label: string;
    typicalArea: string;
    bestFor: string;
    items: StayOption[];
  }> = [
    {
      id: 'budget',
      label: 'Budget Stays',
      typicalArea: data.budget?.[0]?.area || 'Transit hubs / Market side',
      bestFor: 'Value-focused travellers',
      items: sortStayByPreferences(data.budget ?? [], preferences),
    },
    {
      id: 'midRange',
      label: 'Mid-range Stays',
      typicalArea: data.midRange?.[0]?.area || 'Central sightseeing areas',
      bestFor: 'Couples & families seeking comfort',
      items: sortStayByPreferences(data.midRange ?? [], preferences),
    },
    {
      id: 'luxury',
      label: 'Premium Stays',
      typicalArea: data.luxury?.[0]?.area || 'Scenic estates & resorts',
      bestFor: 'Full-service resorts & leisure',
      items: sortStayByPreferences(data.luxury ?? [], preferences),
    },
    {
      id: 'hostels',
      label: 'Hostels & Shared',
      typicalArea: data.hostels?.[0]?.area || 'Social neighborhoods',
      bestFor: 'Solo & backpacker groups',
      items: sortStayByPreferences(data.hostels ?? [], preferences),
    },
    {
      id: 'homestays',
      label: 'Homestays',
      typicalArea: data.homestays?.[0]?.area || 'Residential & heritage quarters',
      bestFor: 'Local hospitality & families',
      items: sortStayByPreferences(data.homestays ?? [], preferences),
    },
  ];

  const nonEmptyGroups = groups.filter((g) => g.items.length > 0);
  const recCards = getStayRecommendations(data, preferences);
  const activeStay =
    selectedStayName ||
    data.midRange?.[0]?.name ||
    data.budget?.[0]?.name ||
    nonEmptyGroups[0]?.items[0]?.name ||
    null;

  const visibleGroups =
    subTab === 'all' ? nonEmptyGroups : groups.filter((g) => g.id === subTab);

  return (
    <div className="flex flex-col gap-6">
      {/* Edit Accommodation Style Without Restarting */}
      <div className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-light-on-surface">
            Edit Stay Comfort Level (updates Accommodation only):
          </span>
          {(['Budget', 'Mid-range', 'Luxury'] as BudgetTier[]).map((tier) => (
            <button
              key={tier}
              type="button"
              onClick={() => {
                if (trip.budgetTier !== tier) onChangeStayTier(tier);
              }}
              className={`px-3 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap ${
                trip.budgetTier === tier
                  ? 'bg-primary-95 text-light-primary border border-light-primary/40'
                  : 'bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              {tier}
            </button>
          ))}
        </div>
        <span className="text-xs text-light-on-surface-variant">
          Rates shown are per room, per night (estimated INR)
        </span>
      </div>

      {/* 1. QUICK ACCOMMODATION COMPARISON MATRIX */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-light-on-surface">
            Quick Accommodation Comparison
          </h2>
          <span className="text-xs text-light-on-surface-variant">
            Click a row to filter stays · excludes taxes &amp; extra meals
          </span>
        </div>

        <div className="w-full overflow-x-auto bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl shadow-sm">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant">
                  Stay Type
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant">
                  Sample Area
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant">
                  Best For
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant text-right">
                  Est. Price / Night
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/50">
              {nonEmptyGroups.map((g) => (
                <tr
                  key={g.id}
                  onClick={() => setSubTab(g.id)}
                  className="hover:bg-light-surface-container-low/60 cursor-pointer transition-colors"
                >
                  <td className="px-4 py-3 text-sm font-semibold text-light-primary whitespace-nowrap">
                    {g.label} ({g.items.length})
                  </td>
                  <td className="px-4 py-3 text-xs text-light-on-surface-variant">
                    {g.typicalArea}
                  </td>
                  <td className="px-4 py-3 text-xs text-light-on-surface-variant">{g.bestFor}</td>
                  <td className="px-4 py-3 font-mono text-xs font-medium text-light-on-surface text-right tabular-nums whitespace-nowrap">
                    {g.items[0]?.estimatedPricePerNightInr}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. SMART RECOMMENDATIONS */}
      {recCards.length > 0 && (
        <SmartRecommendationsGrid
          heading="Smart Stay Recommendations"
          cards={recCards}
          selectedValue={activeStay}
          onSelectValue={onSelectStayName}
        />
      )}

      {/* Sub-tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {STAY_TABS.map((t) => {
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-primary-95 text-light-primary border border-light-primary/40'
                  : 'bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Category Cards or Smart Alternatives */}
      {visibleGroups.length === 0 || visibleGroups.every((g) => g.items.length === 0) ? (
        <AlternativesFallbackPanel
          title="No Stays Listed Under This Specific Category"
          explanation="This stay format was not returned for this trip plan. Instead of an empty list, explore these available options right away:"
          suggestions={nonEmptyGroups.slice(0, 3).map((g) => ({
            label: `${g.label} (${g.items[0]?.estimatedPricePerNightInr})`,
            detail: `${g.bestFor} · Sample area: ${g.typicalArea}`,
            actionLabel: `View ${g.label}`,
            onAction: () => setSubTab(g.id),
          }))}
          onRetry={onRetry}
          retryLabel="Refresh Stay Options"
        />
      ) : (
        <div className="flex flex-col gap-8">
          {visibleGroups.map(
            (group) =>
              group.items.length > 0 && (
                <section key={group.id} className="flex flex-col gap-3">
                  <h2 className="text-lg font-semibold text-light-on-surface">{group.label}</h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {group.items.map((opt, idx) => (
                      <StayCard
                        key={`${group.id}-${opt.name}-${idx}`}
                        option={opt}
                        tierLabel={group.label.replace(' Stays', '')}
                        isSelected={activeStay?.toLowerCase() === opt.name.toLowerCase()}
                        onSelect={onSelectStayName}
                      />
                    ))}
                  </div>
                </section>
              )
          )}
        </div>
      )}

      {(data.priceComparisonSummary || data.locationConnectivitySummary || data.safetyAdvisory) && (
        <ExpandableDetails summary="View More Details (location connectivity & safety advisories)">
          {data.priceComparisonSummary && (
            <p>
              <strong className="text-light-on-surface">Price Comparison: </strong>
              {data.priceComparisonSummary}
            </p>
          )}
          {data.locationConnectivitySummary && (
            <p>
              <strong className="text-light-on-surface">Location &amp; Connectivity: </strong>
              {data.locationConnectivitySummary}
            </p>
          )}
          {data.safetyAdvisory && (
            <p>
              <strong className="text-light-on-surface">Safety &amp; Suitability: </strong>
              {data.safetyAdvisory}
            </p>
          )}
        </ExpandableDetails>
      )}
    </div>
  );
}

/* ---------------- FOOD PANEL ---------------- */
type FoodSubTab = 'all' | 'dishes' | 'budget' | 'street' | 'cafes' | 'family' | 'veg';

const FOOD_TABS: { id: FoodSubTab; label: string }[] = [
  { id: 'all', label: 'All Dining' },
  { id: 'dishes', label: 'Local Must-Try Dishes' },
  { id: 'budget', label: 'Budget-Friendly' },
  { id: 'street', label: 'Street Food' },
  { id: 'cafes', label: 'Cafes' },
  { id: 'family', label: 'Family Dining' },
  { id: 'veg', label: 'Vegetarian' },
];

function RestaurantCard({ rest }: { rest: RestaurantItem }) {
  const costSpec = buildCostTransparency('food', {
    verificationStatus: rest.verificationStatus,
  });

  return (
    <article className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col justify-between gap-2.5">
      <div className="flex flex-col gap-1.5">
        <header className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-light-on-surface">{rest.name}</h3>
            <p className="text-xs text-light-on-surface-variant">
              {rest.area}
              {rest.distanceFromCenter ? ` · ${rest.distanceFromCenter}` : ''}
            </p>
          </div>
          {rest.dietSuitability && (
            <span className="text-xs font-semibold text-light-primary whitespace-nowrap shrink-0">
              {rest.dietSuitability}
            </span>
          )}
        </header>

        <p className="text-xs text-light-on-surface">
          <strong>What to order: </strong>
          {rest.whatToOrder}
        </p>

        <div className="font-mono text-sm font-semibold text-light-on-surface tabular-nums">
          {rest.estimatedPricePerPersonInr}
        </div>

        <CostTransparencyMeta spec={costSpec} compact />

        <ExpandableDetails summary="View More Details">
          {rest.notes && <p>{rest.notes}</p>}
          <CostTransparencyMeta spec={costSpec} />
          <VerificationLabel
            status={rest.verificationStatus || 'AI Estimate'}
            sourceName={rest.sourceName}
            lastChecked={rest.lastChecked}
          />
        </ExpandableDetails>
      </div>
    </article>
  );
}

export function FoodPanel({
  trip,
  state,
  preferences,
  onChangeDietPreference,
  onRetry,
}: {
  trip: TripPlan;
  state: AgentTabState;
  preferences: PreferenceFocus[];
  onChangeDietPreference: (diet: DietPreference) => void;
  onRetry: () => void;
}) {
  const [subTab, setSubTab] = useState<FoodSubTab>('all');
  const data: FoodAgentData | null = trip.simulationData.food;

  if (state.status === 'loading') {
    return (
      <TabSkeleton
        label={`Preparing ${trip.diet} dishes, street food, cafes, family dining & food budget estimates...`}
      />
    );
  }

  if (state.status === 'error') {
    return (
      <TabErrorOrEmpty
        title="Food recommendations unavailable"
        message={
          state.error || 'We could not load food & restaurant plans. You can retry just this section.'
        }
        onRetry={onRetry}
      />
    );
  }

  if (!data || (data.famousDishes.length === 0 && data.restaurants.length === 0)) {
    return (
      <TabErrorOrEmpty
        title="No dining recommendations returned"
        message="The food planner returned an empty result. Try running just this section again."
        onRetry={onRetry}
      />
    );
  }

  const restaurantGroups: Array<{
    id: Exclude<FoodSubTab, 'all' | 'dishes'>;
    label: string;
    roleNote: string;
    items: RestaurantItem[];
  }> = [
    {
      id: 'budget',
      label: 'Budget-Friendly Restaurants & Local Kitchens',
      roleNote: 'Everyday sit-down meals',
      items: data.restaurants ?? [],
    },
    {
      id: 'street',
      label: 'Street Food',
      roleNote: 'Quick snacks & local stalls',
      items: data.streetFood ?? [],
    },
    {
      id: 'cafes',
      label: 'Cafes & Tea Rooms',
      roleNote: 'Midday coffee, tea & bakes',
      items: data.cafes ?? [],
    },
    {
      id: 'family',
      label: 'Family-Friendly Dining',
      roleNote: 'Spacious seating & calmer pace',
      items: data.familyFriendly ?? [],
    },
    {
      id: 'veg',
      label: 'Vegetarian Options',
      roleNote: 'Pure veg & plant-friendly kitchens',
      items: data.vegetarianOptions ?? [],
    },
  ];

  const nonEmptyRestGroups = restaurantGroups.filter((g) => g.items.length > 0);
  const recCards = getFoodRecommendations(data, preferences);

  return (
    <div className="flex flex-col gap-6">
      {/* Inline Food Preference Editor (Updates Food Only) */}
      <div className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-light-on-surface">
            Edit Diet Preference (updates Food section only):
          </span>
          <div
            className="inline-flex p-0.5 rounded-md bg-light-surface-container-low border border-light-outline-variant/60"
            role="group"
            aria-label="Diet preference switcher"
          >
            {(['Veg', 'Non-veg'] as DietPreference[]).map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => {
                  if (trip.diet !== opt) onChangeDietPreference(opt);
                }}
                className={`px-3 py-1 rounded-sm text-xs font-semibold transition-colors whitespace-nowrap ${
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
        {data.dailyFoodBudgetEstimateInr && (
          <div className="text-xs">
            <span className="text-light-on-surface-variant">Est. Daily Food Budget: </span>
            <span className="font-mono font-semibold text-light-primary tabular-nums">
              {data.dailyFoodBudgetEstimateInr}
            </span>
          </div>
        )}
      </div>

      {/* 1. QUICK FOOD COMPARISON */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-light-on-surface">
            Quick Dining Format Comparison ({trip.diet})
          </h2>
          <span className="text-xs text-light-on-surface-variant">
            Prices are per person, per meal (estimated INR)
          </span>
        </div>

        <div className="w-full overflow-x-auto bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl shadow-sm">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant">
                  Dining Category
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant">
                  Best Used For
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant">
                  Top Area
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-light-on-surface-variant text-right">
                  Typical Cost / Person
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/50">
              {data.famousDishes.length > 0 && (
                <tr
                  onClick={() => setSubTab('dishes')}
                  className="hover:bg-light-surface-container-low/60 cursor-pointer transition-colors"
                >
                  <td className="px-4 py-3 text-sm font-semibold text-light-primary whitespace-nowrap">
                    Local Must-Try Dishes ({data.famousDishes.length})
                  </td>
                  <td className="px-4 py-3 text-xs text-light-on-surface-variant">
                    Iconic regional flavors
                  </td>
                  <td className="px-4 py-3 text-xs text-light-on-surface-variant">Destination-wide</td>
                  <td className="px-4 py-3 font-mono text-xs font-medium text-light-on-surface text-right tabular-nums whitespace-nowrap">
                    {data.famousDishes[0]?.estimatedPriceRangeInr}
                  </td>
                </tr>
              )}
              {nonEmptyRestGroups.map((g) => (
                <tr
                  key={g.id}
                  onClick={() => setSubTab(g.id)}
                  className="hover:bg-light-surface-container-low/60 cursor-pointer transition-colors"
                >
                  <td className="px-4 py-3 text-sm font-semibold text-light-primary whitespace-nowrap">
                    {g.label} ({g.items.length})
                  </td>
                  <td className="px-4 py-3 text-xs text-light-on-surface-variant">{g.roleNote}</td>
                  <td className="px-4 py-3 text-xs text-light-on-surface-variant">
                    {g.items[0]?.area}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs font-medium text-light-on-surface text-right tabular-nums whitespace-nowrap">
                    {g.items[0]?.estimatedPricePerPersonInr}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. SMART FOOD RECOMMENDATIONS */}
      {recCards.length > 0 && (
        <SmartRecommendationsGrid heading="Smart Dining Recommendations" cards={recCards} />
      )}

      {/* Sub-navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {FOOD_TABS.map((t) => {
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-primary-95 text-light-primary border border-light-primary/40'
                  : 'bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Famous Local Dishes */}
      {(subTab === 'all' || subTab === 'dishes') && data.famousDishes.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold text-light-on-surface">
            Local Must-Try Dishes ({trip.diet})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.famousDishes.map((dish, idx) => {
              const costSpec = buildCostTransparency('food', {
                verificationStatus: dish.verificationStatus,
                extraExcluded: 'Beverages & table service charges',
              });
              return (
                <article
                  key={`${dish.name}-${idx}`}
                  className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col justify-between gap-2"
                >
                  <div className="flex flex-col gap-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-base font-semibold text-light-on-surface">{dish.name}</h3>
                      <span className="text-xs font-semibold text-light-primary whitespace-nowrap shrink-0">
                        {dish.dietTag}
                      </span>
                    </div>
                    <p className="text-sm text-light-on-surface-variant leading-relaxed">
                      {dish.description}
                    </p>
                  </div>
                  <div className="pt-2 border-t border-light-outline-variant/40 flex flex-col gap-1">
                    <span className="font-mono text-sm font-semibold text-light-on-surface tabular-nums">
                      {dish.estimatedPriceRangeInr}
                    </span>
                    <CostTransparencyMeta spec={costSpec} compact />
                    <ExpandableDetails summary="View More Details">
                      <CostTransparencyMeta spec={costSpec} />
                      <VerificationLabel status={dish.verificationStatus || 'AI Estimate'} />
                    </ExpandableDetails>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Restaurant Sections or Alternatives */}
      {subTab !== 'dishes' &&
        restaurantGroups
          .filter((g) => (subTab === 'all' ? g.items.length > 0 : g.id === subTab))
          .map((group) =>
            group.items.length > 0 ? (
              <section key={group.id} className="flex flex-col gap-3">
                <h2 className="text-lg font-semibold text-light-on-surface">{group.label}</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {group.items.map((rest, idx) => (
                    <RestaurantCard key={`${group.id}-${rest.name}-${idx}`} rest={rest} />
                  ))}
                </div>
              </section>
            ) : (
              subTab !== 'all' && (
                <AlternativesFallbackPanel
                  key={group.id}
                  title={`No Entries Listed in ${group.label}`}
                  explanation="This dining sub-category did not have dedicated entries in the current summary. Try these available dining options:"
                  suggestions={nonEmptyRestGroups.slice(0, 3).map((alt) => ({
                    label: `${alt.label} (${alt.items.length} options)`,
                    detail: `${alt.roleNote} · Sample area: ${alt.items[0]?.area}`,
                    actionLabel: `Open ${alt.label.split(' ')[0]}`,
                    onAction: () => setSubTab(alt.id),
                  }))}
                  onRetry={onRetry}
                  retryLabel="Refresh Food Plan"
                />
              )
            )
          )}
    </div>
  );
}
