import { useCallback, useEffect, useRef, useState } from 'react';
import { AppShell, type AppRoute } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { KASHMIR_TRIP } from './data/presets';
import { extractApiErrorMessage, fetchApi } from './lib/apiConfig';
import {
  deleteUserTrip,
  listUserTrips,
  saveTripToSupabase,
  seedSampleTripsForUser,
  signOutUser,
  subscribeToAuthChanges,
  type AuthUser,
} from './lib/supabase';
import { DiscoverDestinationsPage } from './pages/DiscoverDestinationsPage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { MyTripsPage } from './pages/MyTripsPage';
import { ResultsPage } from './pages/ResultsPage';
import { TripFormPage } from './pages/TripFormPage';
import {
  resolveImageKey,
  type AgentTabId,
  type AgentsStateMap,
  type BudgetAgentData,
  type BudgetTier,
  type CoordinatorAgentData,
  type DietPreference,
  type FoodAgentData,
  type ItineraryAgentData,
  type ItineraryDay,
  type PlacesAgentData,
  type PreferenceFocus,
  type StayAgentData,
  type TransportAgentData,
  type TripParams,
  type TripPlan,
} from './types/trip';

const DEFAULT_PARAMS: TripParams = {
  origin: 'Bengaluru',
  destination: 'Kashmir',
  month: 'May',
  days: 5,
  travelers: 2,
  travelerType: 'Couple',
  budgetTier: 'Mid-range',
  diet: 'Veg',
  interests: ['Nature', 'Culture', 'Food'],
};

const ALL_AGENTS: AgentTabId[] = [
  'coordinator',
  'transport',
  'stay',
  'food',
  'places',
  'itinerary',
  'budget',
];

function createAgentsState(status: 'idle' | 'loading' | 'success'): AgentsStateMap {
  return {
    coordinator: { status },
    transport: { status },
    stay: { status },
    food: { status },
    places: { status },
    itinerary: { status },
    budget: { status },
  };
}

async function parseAgentApiResponse(
  res: Response,
  label: string
): Promise<{ error?: unknown; data?: unknown; cached?: boolean }> {
  const contentType = res.headers.get('content-type') || '';
  const rawText = await res.text();
  const trimmed = rawText.trim();

  if (!trimmed) {
    if (!res.ok) {
      throw new Error(`The ${label} request failed (HTTP ${res.status}).`);
    }
    throw new Error(`The ${label} returned an empty response.`);
  }

  const looksLikeHtml =
    trimmed.startsWith('<') ||
    trimmed.toLowerCase().startsWith('<!doctype') ||
    contentType.toLowerCase().includes('text/html');

  if (looksLikeHtml) {
    throw new Error(
      `The ${label} endpoint returned an HTML page instead of JSON (HTTP ${res.status}). Please verify the backend server is running and retry.`
    );
  }

  try {
    return JSON.parse(trimmed) as { error?: unknown; data?: unknown; cached?: boolean };
  } catch {
    throw new Error(
      `The ${label} returned an invalid JSON response (HTTP ${res.status}). Please retry.`
    );
  }
}

function hasAgentContent(agent: AgentTabId, data: unknown): boolean {
  if (!data || typeof data !== 'object') return false;
  const record = data as Record<string, unknown>;
  if (agent === 'coordinator') {
    const c = record as Partial<CoordinatorAgentData>;
    return Boolean(c.tripBrief && c.tripBrief.trim().length > 0);
  }
  if (agent === 'transport') {
    const t = record as Partial<TransportAgentData>;
    return (
      (Array.isArray(t.intercity) && t.intercity.length > 0) ||
      (Array.isArray(t.local) && t.local.length > 0) ||
      Boolean(t.flight || t.train || t.bus || t.road || t.localModes)
    );
  }
  if (agent === 'stay') {
    const s = record as Partial<StayAgentData>;
    return (
      (Array.isArray(s.budget) && s.budget.length > 0) ||
      (Array.isArray(s.midRange) && s.midRange.length > 0) ||
      (Array.isArray(s.luxury) && s.luxury.length > 0) ||
      (Array.isArray(s.hostels) && s.hostels.length > 0) ||
      (Array.isArray(s.homestays) && s.homestays.length > 0)
    );
  }
  if (agent === 'food') {
    const f = record as Partial<FoodAgentData>;
    return (
      (Array.isArray(f.famousDishes) && f.famousDishes.length > 0) ||
      (Array.isArray(f.restaurants) && f.restaurants.length > 0)
    );
  }
  if (agent === 'places') {
    const p = record as Partial<PlacesAgentData>;
    return (
      (Array.isArray(p.majorAttractions) && p.majorAttractions.length > 0) ||
      (Array.isArray(p.hiddenGems) && p.hiddenGems.length > 0)
    );
  }
  if (agent === 'itinerary') {
    const i = record as Partial<ItineraryAgentData>;
    return Array.isArray(i.days) && i.days.length > 0;
  }
  if (agent === 'budget') {
    const b = record as Partial<BudgetAgentData>;
    return Array.isArray(b.tiers) && b.tiers.length > 0;
  }
  return false;
}

function extractTripParams(trip: TripPlan): TripParams {
  return {
    origin: trip.origin,
    destination: trip.destination,
    month: trip.month,
    days: trip.days,
    travelers: trip.travelers,
    travelerType: trip.travelerType,
    budgetTier: trip.budgetTier,
    diet: trip.diet,
    interests: trip.interests,
    startDate: trip.startDate,
    endDate: trip.endDate,
    totalBudgetInr: trip.totalBudgetInr,
  };
}

function TripSimApp() {
  const [route, setRoute] = useState<AppRoute>('explore');
  const [user, setUser] = useState<AuthUser | null>(null);

  const [formParams, setFormParams] = useState<TripParams>(DEFAULT_PARAMS);
  const [activeTrip, setActiveTrip] = useState<TripPlan>(KASHMIR_TRIP);
  const [agentsState, setAgentsState] = useState<AgentsStateMap>(() => createAgentsState('success'));
  const [preferences, setPreferences] = useState<PreferenceFocus[]>([]);
  const [selectedTransportMode, setSelectedTransportMode] = useState<string | null>(null);
  const [selectedStayName, setSelectedStayName] = useState<string | null>(null);
  const simulationRunIdRef = useRef(0);
  const [regeneratingDay, setRegeneratingDay] = useState<number | null>(null);
  const [dayRegenError, setDayRegenError] = useState<string | null>(null);

  const [savedTrips, setSavedTrips] = useState<TripPlan[]>([]);
  const [loadingTrips, setLoadingTrips] = useState(false);
  const [tripsError, setTripsError] = useState<string | null>(null);

  const [isSavingTrip, setIsSavingTrip] = useState(false);
  const [savedTripIds, setSavedTripIds] = useState<Set<string>>(new Set());
  const [saveError, setSaveError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [pendingSaveTrip, setPendingSaveTrip] = useState<TripPlan | null>(null);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    const unsubscribe = subscribeToAuthChanges((fbUser) => {
      setUser(fbUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const refreshUserTrips = useCallback(async (uid: string) => {
    setLoadingTrips(true);
    setTripsError(null);
    try {
      const list = await listUserTrips(uid);
      setSavedTrips(list);
    } catch (err) {
      setSavedTrips([]);
      setTripsError(err instanceof Error ? err.message : 'Unable to load saved trips.');
    } finally {
      setLoadingTrips(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady || !user) {
      setSavedTrips([]);
      return;
    }
    void refreshUserTrips(user.id);
  }, [authReady, user, refreshUserTrips]);

  const runSingleAgent = useCallback(
    async (
      agent: AgentTabId,
      params: TripParams,
      runId: number,
      options?: { forceRefresh?: boolean; contextNote?: string }
    ) => {
      setAgentsState((prev) => ({
        ...prev,
        [agent]: { status: 'loading' },
      }));

      const controller = new AbortController();
      const timeoutMs = agent === 'transport' || agent === 'itinerary' ? 95000 : 75000;
      const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

      try {
        const res = await fetchApi(
          `/api/simulate/${agent}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            credentials: 'same-origin',
            body: JSON.stringify({
              ...params,
              ...(options?.forceRefresh ? { forceRefresh: true } : {}),
              ...(options?.contextNote ? { contextNote: options.contextNote } : {}),
            }),
            signal: controller.signal,
          },
          `${agent} agent`
        );
        const payload = await parseAgentApiResponse(res, `${agent} agent`);

        if (simulationRunIdRef.current !== runId) return;

        if (!res.ok || !payload.data) {
          throw new Error(
            extractApiErrorMessage(payload.error, `The ${agent} agent could not complete.`)
          );
        }

        const data = payload.data;
        if (!hasAgentContent(agent, data)) {
          setAgentsState((prev) => ({
            ...prev,
            [agent]: { status: 'empty' },
          }));
          return;
        }

        let partialWarning: string | undefined;

        setActiveTrip((prev) => {
          const nextSim = { ...prev.simulationData };
          let nextTotalInr = prev.estimatedTotalInr;
          let nextTotalLabel = prev.estimatedTotalLabel;

          if (agent === 'coordinator') {
            nextSim.coordinator = data as CoordinatorAgentData;
          } else if (agent === 'transport') {
            const transportData = data as TransportAgentData;
            nextSim.transport = transportData;
            if (transportData.partialFailures && transportData.partialFailures.length > 0) {
              partialWarning = `Some transit sub-agents had issues: ${transportData.partialFailures.join('; ')}`;
            }
          } else if (agent === 'stay') {
            nextSim.stay = data as StayAgentData;
          } else if (agent === 'food') {
            nextSim.food = data as FoodAgentData;
          } else if (agent === 'places') {
            nextSim.places = data as PlacesAgentData;
          } else if (agent === 'itinerary') {
            nextSim.itinerary = data as ItineraryAgentData;
          } else if (agent === 'budget') {
            const budgetData = data as BudgetAgentData;
            nextSim.budget = budgetData;
            const preferredTier =
              budgetData.tiers.find((t) => t.tierName === budgetData.recommendedTier) ??
              budgetData.tiers[0];
            if (preferredTier) {
              nextTotalInr = preferredTier.estimatedMidpointInr || 0;
              nextTotalLabel = preferredTier.estimatedTotalRangeInr;
            }
          }

          return {
            ...prev,
            estimatedTotalInr: nextTotalInr,
            estimatedTotalLabel: nextTotalLabel,
            simulationData: nextSim,
          };
        });

        setAgentsState((prev) => ({
          ...prev,
          [agent]: {
            status: 'success',
            ...(partialWarning ? { partialWarning } : {}),
            cached: Boolean(payload.cached),
          },
        }));
      } catch (err) {
        if (simulationRunIdRef.current !== runId) return;
        const message =
          err instanceof DOMException && err.name === 'AbortError'
            ? `The ${agent} agent timed out. Please retry.`
            : err instanceof Error
            ? err.message
            : `Failed to run ${agent} agent.`;
        setAgentsState((prev) => ({
          ...prev,
          [agent]: { status: 'error', error: message },
        }));
      } finally {
        window.clearTimeout(timeoutId);
      }
    },
    []
  );

  function handleStartSimulation(params: TripParams) {
    const runId = simulationRunIdRef.current + 1;
    simulationRunIdRef.current = runId;

    setSaveError(null);
    setDayRegenError(null);
    setSelectedTransportMode(null);
    setSelectedStayName(null);
    setFormParams(params);
    setActiveTrip({
      title: `${params.origin} → ${params.destination}`,
      origin: params.origin,
      destination: params.destination,
      month: params.month,
      startDate: params.startDate,
      endDate: params.endDate,
      days: params.days,
      travelers: params.travelers,
      travelerType: params.travelerType,
      budgetTier: params.budgetTier,
      totalBudgetInr: params.totalBudgetInr,
      diet: params.diet,
      interests: params.interests,
      estimatedTotalInr: 0,
      estimatedTotalLabel: 'Calculating (estimated)...',
      summaryText: `${params.days} days exploring ${params.destination}.`,
      imageKey: resolveImageKey(params.destination),
      simulationData: {
        coordinator: null,
        transport: null,
        stay: null,
        food: null,
        places: null,
        itinerary: null,
        budget: null,
      },
      isCurated: false,
    });
    setAgentsState(createAgentsState('loading'));
    setRoute('results');

    for (const agent of ALL_AGENTS) {
      void runSingleAgent(agent, params, runId);
    }
  }

  function handleRetryAgent(agent: AgentTabId, forceRefresh = true) {
    const params = extractTripParams(activeTrip);
    void runSingleAgent(agent, params, simulationRunIdRef.current, { forceRefresh });
  }

  function handleTogglePreference(pref: PreferenceFocus) {
    setPreferences((prev) =>
      prev.includes(pref) ? prev.filter((p) => p !== pref) : [...prev, pref]
    );
  }

  function handleChangeStayTier(nextTier: BudgetTier) {
    const updatedParams: TripParams = { ...extractTripParams(activeTrip), budgetTier: nextTier };
    setSelectedStayName(null);
    setFormParams((prev) => ({ ...prev, budgetTier: nextTier }));
    setActiveTrip((prev) => ({ ...prev, budgetTier: nextTier }));
    void runSingleAgent('stay', updatedParams, simulationRunIdRef.current, {
      forceRefresh: true,
    });
  }

  function handleChangeDietPreference(nextDiet: DietPreference) {
    const updatedParams: TripParams = { ...extractTripParams(activeTrip), diet: nextDiet };
    setFormParams((prev) => ({ ...prev, diet: nextDiet }));
    setActiveTrip((prev) => ({ ...prev, diet: nextDiet }));
    void runSingleAgent('food', updatedParams, simulationRunIdRef.current, {
      forceRefresh: true,
    });
  }

  function handleRecalculateBudget() {
    const params = extractTripParams(activeTrip);
    const sim = activeTrip.simulationData;
    const contextParts: string[] = [];

    if (sim.transport?.intercity?.length) {
      contextParts.push(
        `Transport options: ${sim.transport.intercity
          .map((t) => `${t.mode} (${t.estimatedFareRangeInr})`)
          .join('; ')}`
      );
    }
    if (sim.stay?.midRange?.[0]) {
      contextParts.push(
        `Stay nightly ranges: Budget ~${sim.stay.budget?.[0]?.estimatedPricePerNightInr ?? 'N/A'}, Mid-range ~${sim.stay.midRange[0].estimatedPricePerNightInr}, Luxury ~${sim.stay.luxury?.[0]?.estimatedPricePerNightInr ?? 'N/A'}`
      );
    }
    if (sim.food?.dailyFoodBudgetEstimateInr) {
      contextParts.push(`Daily food estimate: ${sim.food.dailyFoodBudgetEstimateInr}`);
    }

    void runSingleAgent('budget', params, simulationRunIdRef.current, {
      forceRefresh: true,
      contextNote: contextParts.join(' | '),
    });
  }

  async function handleRetryTransportSubAgent(
    subagent: 'flight' | 'train' | 'bus' | 'road' | 'local'
  ) {
    const params = extractTripParams(activeTrip);
    const runId = simulationRunIdRef.current;

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 45000);

    try {
      const res = await fetchApi(
        `/api/simulate/transport/${subagent}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          credentials: 'same-origin',
          body: JSON.stringify({ ...params, forceRefresh: true }),
          signal: controller.signal,
        },
        `${subagent} transport agent`
      );
      const payload = await parseAgentApiResponse(res, `${subagent} transport agent`);
      if (simulationRunIdRef.current !== runId) return;
      if (!res.ok || !payload.data) {
        throw new Error(
          extractApiErrorMessage(payload.error, `Failed to refresh ${subagent} intelligence.`)
        );
      }

      setActiveTrip((prev) => {
        const currentTransport = prev.simulationData.transport ?? { intercity: [], local: [] };
        const updatedTransport: TransportAgentData = { ...currentTransport };
        if (subagent === 'flight') updatedTransport.flight = payload.data as TransportAgentData['flight'];
        if (subagent === 'train') updatedTransport.train = payload.data as TransportAgentData['train'];
        if (subagent === 'bus') updatedTransport.bus = payload.data as TransportAgentData['bus'];
        if (subagent === 'road') updatedTransport.road = payload.data as TransportAgentData['road'];
        if (subagent === 'local') {
          updatedTransport.localModes = payload.data as TransportAgentData['localModes'];
        }
        return {
          ...prev,
          simulationData: {
            ...prev.simulationData,
            transport: updatedTransport,
          },
        };
      });
    } catch (err) {
      if (simulationRunIdRef.current !== runId) return;
      setAgentsState((prev) => ({
        ...prev,
        transport: {
          ...prev.transport,
          partialWarning:
            err instanceof Error ? err.message : `Could not refresh ${subagent} option.`,
        },
      }));
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  async function handleRegenerateDay(dayNumber: number) {
    const params = extractTripParams(activeTrip);
    const runId = simulationRunIdRef.current;
    setDayRegenError(null);
    setRegeneratingDay(dayNumber);

    const existingDaysSummary = (activeTrip.simulationData.itinerary?.days ?? [])
      .filter((d) => d.dayNumber !== dayNumber)
      .map((d) => `Day ${d.dayNumber}: ${d.dayTitle} (${d.morning})`)
      .join('\n');

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 50000);

    try {
      const res = await fetchApi(
        '/api/simulate/itinerary/day',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          credentials: 'same-origin',
          body: JSON.stringify({
            ...params,
            dayNumber,
            existingDaysSummary,
          }),
          signal: controller.signal,
        },
        `Day ${dayNumber} regenerator`
      );
      const payload = await parseAgentApiResponse(res, `Day ${dayNumber} regenerator`);
      if (simulationRunIdRef.current !== runId) return;
      if (!res.ok || !payload.data) {
        throw new Error(
          extractApiErrorMessage(payload.error, `Could not regenerate Day ${dayNumber}.`)
        );
      }

      const freshDay = payload.data as ItineraryDay;
      setActiveTrip((prev) => {
        const currentDays = prev.simulationData.itinerary?.days ?? [];
        const nextDays = currentDays.map((d) =>
          d.dayNumber === dayNumber ? { ...freshDay, dayNumber } : d
        );
        return {
          ...prev,
          simulationData: {
            ...prev.simulationData,
            itinerary: {
              ...prev.simulationData.itinerary,
              days: nextDays,
            },
          },
        };
      });
    } catch (err) {
      if (simulationRunIdRef.current !== runId) return;
      setDayRegenError(
        err instanceof DOMException && err.name === 'AbortError'
          ? `Day ${dayNumber} regeneration timed out. Please retry.`
          : err instanceof Error
          ? err.message
          : `Failed to regenerate Day ${dayNumber}.`
      );
    } finally {
      window.clearTimeout(timeoutId);
      setRegeneratingDay(null);
    }
  }

  async function handleSaveTrip(trip: TripPlan) {
    setSaveError(null);
    if (!user) {
      setPendingSaveTrip(trip);
      setRoute('login');
      return;
    }

    setIsSavingTrip(true);
    try {
      const tripId = await saveTripToSupabase(user.id, trip);
      const savedCopy: TripPlan = { ...trip, id: tripId, isCurated: false };
      setActiveTrip(savedCopy);
      setSavedTripIds((prev) => new Set(prev).add(tripId));
      await refreshUserTrips(user.id);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save trip.');
    } finally {
      setIsSavingTrip(false);
    }
  }

  async function handleSaveDiscoveredTrip(trip: TripPlan) {
    setSaveError(null);
    if (!user) {
      setPendingSaveTrip(trip);
      setRoute('login');
      return;
    }

    const tripId = await saveTripToSupabase(user.id, trip);
    setSavedTripIds((prev) => new Set(prev).add(tripId));
    await refreshUserTrips(user.id);
  }

  async function handleLoginSuccess(loggedInUser: AuthUser) {
    setUser(loggedInUser);
    if (pendingSaveTrip) {
      setIsSavingTrip(true);
      try {
        const isDiscoveredStub =
          !pendingSaveTrip.simulationData.transport &&
          !pendingSaveTrip.simulationData.stay &&
          !pendingSaveTrip.simulationData.itinerary;
        const tripId = await saveTripToSupabase(loggedInUser.id, pendingSaveTrip);
        const saved: TripPlan = { ...pendingSaveTrip, id: tripId, isCurated: false };
        setSavedTripIds((prev) => new Set(prev).add(tripId));
        setPendingSaveTrip(null);
        await refreshUserTrips(loggedInUser.id);
        if (isDiscoveredStub) {
          setRoute('my-trips');
          return;
        }
        setActiveTrip(saved);
        setRoute('results');
        return;
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : 'Unable to save trip.');
        setPendingSaveTrip(null);
      } finally {
        setIsSavingTrip(false);
      }
    }
    setRoute('my-trips');
  }

  async function handleDeleteTrip(tripId: string) {
    if (!user) return;
    setTripsError(null);
    try {
      await deleteUserTrip(tripId, user.id);
      setSavedTrips((prev) => prev.filter((t) => t.id !== tripId));
      setSavedTripIds((prev) => {
        const next = new Set(prev);
        next.delete(tripId);
        return next;
      });
    } catch (err) {
      setTripsError(err instanceof Error ? err.message : 'Unable to delete trip.');
    }
  }

  async function handleSeedCuratedTrips() {
    if (!user) return;
    setSeeding(true);
    setTripsError(null);
    try {
      await seedSampleTripsForUser(user.id);
      await refreshUserTrips(user.id);
    } catch (err) {
      setTripsError(err instanceof Error ? err.message : 'Unable to load sample trips.');
    } finally {
      setSeeding(false);
    }
  }

  async function handleSignOut() {
    await signOutUser();
    setUser(null);
    setSavedTrips([]);
    setSavedTripIds(new Set());
    if (route === 'my-trips') {
      setRoute('explore');
    }
  }

  if (route === 'login') {
    return (
      <LoginPage
        onBackToExplore={() => setRoute('explore')}
        onLoginSuccess={(loggedInUser) => void handleLoginSuccess(loggedInUser)}
      />
    );
  }

  const isActiveTripSaved = Boolean(
    user &&
      activeTrip.id &&
      !activeTrip.isCurated &&
      (savedTripIds.has(activeTrip.id) || savedTrips.some((t) => t.id === activeTrip.id))
  );

  return (
    <AppShell
      activeRoute={route}
      onNavigate={(next) => {
        setSaveError(null);
        setRoute(next);
      }}
      user={user}
      onSignOut={handleSignOut}
    >
      {route === 'explore' && (
        <LandingPage
          onStartPlanWithDestination={(dest) => {
            setFormParams((prev) => ({
              ...prev,
              destination: dest || prev.destination,
            }));
            setRoute('plan');
          }}
          onOpenDestinationTrip={(trip) => {
            simulationRunIdRef.current += 1;
            setSaveError(null);
            setDayRegenError(null);
            setSelectedTransportMode(null);
            setSelectedStayName(null);
            setActiveTrip(trip);
            setAgentsState(createAgentsState('success'));
            setRoute('results');
          }}
          onOpenCustomPlan={() => setRoute('plan')}
          onOpenDiscover={() => setRoute('discover')}
        />
      )}

      {route === 'discover' && (
        <DiscoverDestinationsPage
          initialParams={formParams}
          onSimulateTrip={handleStartSimulation}
          onSaveDiscoveredTrip={handleSaveDiscoveredTrip}
          savedTripTitles={new Set(savedTrips.map((t) => t.title))}
        />
      )}

      {route === 'plan' && (
        <TripFormPage
          initialParams={formParams}
          onStartSimulation={handleStartSimulation}
        />
      )}

      {route === 'results' && (
        <ResultsPage
          trip={activeTrip}
          agentsState={agentsState}
          preferences={preferences}
          onTogglePreference={handleTogglePreference}
          onClearPreferences={() => setPreferences([])}
          selectedTransportMode={selectedTransportMode}
          selectedStayName={selectedStayName}
          onSelectTransportMode={setSelectedTransportMode}
          onSelectStayName={setSelectedStayName}
          onChangeStayTier={handleChangeStayTier}
          onChangeDietPreference={handleChangeDietPreference}
          onRetryAgent={handleRetryAgent}
          onRetryTransportMode={handleRetryTransportSubAgent}
          onRegenerateDay={handleRegenerateDay}
          regeneratingDay={regeneratingDay}
          dayRegenError={dayRegenError}
          onRecalculateBudget={handleRecalculateBudget}
          onApplyWhatIfScenario={(scenario) => {
            setSelectedTransportMode(scenario.transportMode);
            setActiveTrip((prev) => ({
              ...prev,
              days: scenario.days,
              travelers: scenario.travelers,
              budgetTier: scenario.stayTier,
              totalBudgetInr: scenario.totalBudgetInr,
              startDate: scenario.startDate || prev.startDate,
              estimatedTotalInr: scenario.updatedTotalInr,
              estimatedTotalLabel: `₹${scenario.updatedTotalInr.toLocaleString('en-IN')} (What-If estimated)`,
            }));
          }}
          onRerunScenario={(scenario) => {
            const nextParams: TripParams = {
              ...extractTripParams(activeTrip),
              days: scenario.days,
              travelers: scenario.travelers,
              budgetTier: scenario.stayTier,
              totalBudgetInr: scenario.totalBudgetInr,
              ...(scenario.startDate ? { startDate: scenario.startDate } : {}),
            };
            handleStartSimulation(nextParams);
          }}
          onApplyGroupRecommendation={(rec) => {
            if (rec.budgetTier !== activeTrip.budgetTier) {
              handleChangeStayTier(rec.budgetTier);
            }
            if (rec.diet !== activeTrip.diet) {
              handleChangeDietPreference(rec.diet);
            }
          }}
          onAcceptOptimisedItinerary={(optimisedDays) => {
            setActiveTrip((prev) => ({
              ...prev,
              simulationData: {
                ...prev.simulationData,
                itinerary: {
                  ...prev.simulationData.itinerary,
                  days: optimisedDays,
                  routeOptimizationSummary:
                    'Updated using Smart Schedule Optimiser to minimise route backtracking.',
                },
              },
            }));
          }}
          isSaved={isActiveTripSaved}
          isSaving={isSavingTrip}
          saveError={saveError}
          onSaveTrip={handleSaveTrip}
          onEditTrip={(trip) => {
            setFormParams(extractTripParams(trip));
            setRoute('plan');
          }}
          onGoToMyTrips={() => setRoute('my-trips')}
        />
      )}

      {route === 'my-trips' && (
        <MyTripsPage
          user={user}
          trips={savedTrips}
          loading={loadingTrips}
          errorMessage={tripsError}
          onOpenTrip={(trip) => {
            simulationRunIdRef.current += 1;
            setSaveError(null);
            setDayRegenError(null);
            setSelectedTransportMode(null);
            setSelectedStayName(null);
            setActiveTrip(trip);
            const nextStates = createAgentsState('success');
            if (!trip.isCurated) {
              for (const agent of ALL_AGENTS) {
                const content = trip.simulationData[agent];
                if (!hasAgentContent(agent, content)) {
                  nextStates[agent] = { status: 'empty' };
                }
              }
            }
            setAgentsState(nextStates);
            setRoute('results');
          }}
          onDeleteTrip={handleDeleteTrip}
          onSeedCuratedTrips={handleSeedCuratedTrips}
          seeding={seeding}
          onNewSimulation={() => setRoute('plan')}
          onGoToSignIn={() => setRoute('login')}
        />
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <TripSimApp />
    </ErrorBoundary>
  );
}
