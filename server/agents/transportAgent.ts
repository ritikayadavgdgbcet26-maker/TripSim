import {
  buildTripCacheKey,
  executeStructuredAgentCall,
  setCachedAgentResult,
  type GroqClient,
  type Schema,
  Type,
} from '../groqClient.ts';
import {
  SHARED_TRUST_RULES,
  type SimulateRequestBody,
  type TransportSubAgentId,
} from '../types.ts';

/* ---------------- A. BUS INTELLIGENCE ---------------- */
const BUS_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    available: { type: Type.BOOLEAN },
    statusNote: { type: Type.STRING },
    routes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          operatorType: { type: Type.STRING },
          routeSummary: { type: Type.STRING },
          boardingPoints: { type: Type.STRING },
          droppingPoints: { type: Type.STRING },
          duration: { type: Type.STRING },
          estimatedFareRangeInr: { type: Type.STRING },
          notes: { type: Type.STRING },
          verificationStatus: { type: Type.STRING },
          priceLabel: { type: Type.STRING },
          sourceName: { type: Type.STRING },
          lastChecked: { type: Type.STRING },
        },
        required: [
          'operatorType',
          'routeSummary',
          'boardingPoints',
          'droppingPoints',
          'duration',
          'estimatedFareRangeInr',
          'notes',
          'verificationStatus',
          'priceLabel',
          'sourceName',
          'lastChecked',
        ],
      },
    },
  },
  required: ['available', 'statusNote', 'routes'],
};

const BUS_INSTRUCTION = `You are TripSim's Bus Intelligence Suite coordinating:
- Bus Route Discovery Agent
- Bus Operator Comparison Agent (state RTC vs private AC sleeper/Volvo — mark uncertain names "unverified")
- Bus Fare Estimation Agent (INR ranges labeled "estimated")
- Boarding and Dropping Point Agent
- Bus Journey Duration Agent
If there is no practical direct bus between origin and destination, set available=false or explain the required transfer leg honestly. Never invent live bus departure times or seat counts.
${SHARED_TRUST_RULES}`;

/* ---------------- B. TRAIN INTELLIGENCE ---------------- */
const TRAIN_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    available: { type: Type.BOOLEAN },
    statusNote: { type: Type.STRING },
    routes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          trainServiceType: { type: Type.STRING },
          routeSummary: { type: Type.STRING },
          classesAvailable: { type: Type.STRING },
          stationConnectivity: { type: Type.STRING },
          scheduleNote: { type: Type.STRING },
          duration: { type: Type.STRING },
          estimatedFareRangeInr: { type: Type.STRING },
          verificationStatus: { type: Type.STRING },
          priceLabel: { type: Type.STRING },
          sourceName: { type: Type.STRING },
          lastChecked: { type: Type.STRING },
        },
        required: [
          'trainServiceType',
          'routeSummary',
          'classesAvailable',
          'stationConnectivity',
          'scheduleNote',
          'duration',
          'estimatedFareRangeInr',
          'verificationStatus',
          'priceLabel',
          'sourceName',
          'lastChecked',
        ],
      },
    },
  },
  required: ['available', 'statusNote', 'routes'],
};

const TRAIN_INSTRUCTION = `You are TripSim's Train Intelligence Suite coordinating:
- Train Route Discovery Agent
- Train Schedule Verification Agent (NEVER invent live train numbers, PNR availability, or confirmed departure timings; state "Schedule unverified live — check IRCTC/NTES")
- Train Class and Fare Agent (Sleeper, 3AC, 2AC, Chair Car estimated INR ranges)
- Station Connectivity Agent (nearest railhead & last-mile transfer if destination has no railway station)
- Train Journey Comparison Agent
${SHARED_TRUST_RULES}`;

/* ---------------- C. FLIGHT INTELLIGENCE ---------------- */
const FLIGHT_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    available: { type: Type.BOOLEAN },
    statusNote: { type: Type.STRING },
    nearestAirports: { type: Type.STRING },
    routes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          airlineCategory: { type: Type.STRING },
          airportRoute: { type: Type.STRING },
          connectionType: { type: Type.STRING },
          duration: { type: Type.STRING },
          estimatedFareRangeInr: { type: Type.STRING },
          notes: { type: Type.STRING },
          verificationStatus: { type: Type.STRING },
          priceLabel: { type: Type.STRING },
          sourceName: { type: Type.STRING },
          lastChecked: { type: Type.STRING },
        },
        required: [
          'airlineCategory',
          'airportRoute',
          'connectionType',
          'duration',
          'estimatedFareRangeInr',
          'notes',
          'verificationStatus',
          'priceLabel',
          'sourceName',
          'lastChecked',
        ],
      },
    },
  },
  required: ['available', 'statusNote', 'nearestAirports', 'routes'],
};

const FLIGHT_INSTRUCTION = `You are TripSim's Flight Intelligence Suite coordinating:
- Airport Discovery Agent (nearest origin & destination airports + airport transfer note)
- Flight Route Agent
- Airline Comparison Agent (full-service vs low-cost carrier categories; never fabricate flight numbers or live seat fares)
- Connecting Flight Agent (direct vs 1-stop hub options)
- Flight Fare Estimation Agent (INR fare range for all travelers labeled "estimated")
${SHARED_TRUST_RULES}`;

/* ---------------- D. ROAD TRAVEL INTELLIGENCE ---------------- */
const ROAD_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    available: { type: Type.BOOLEAN },
    primaryHighway: { type: Type.STRING },
    distanceKm: { type: Type.STRING },
    estimatedDuration: { type: Type.STRING },
    estimatedFuelCostInr: { type: Type.STRING },
    estimatedTollInr: { type: Type.STRING },
    taxiVsSelfDrive: { type: Type.STRING },
    notes: { type: Type.STRING },
    verificationStatus: { type: Type.STRING },
    priceLabel: { type: Type.STRING },
    sourceName: { type: Type.STRING },
    lastChecked: { type: Type.STRING },
  },
  required: [
    'available',
    'primaryHighway',
    'distanceKm',
    'estimatedDuration',
    'estimatedFuelCostInr',
    'estimatedTollInr',
    'taxiVsSelfDrive',
    'notes',
    'verificationStatus',
    'priceLabel',
    'sourceName',
    'lastChecked',
  ],
};

const ROAD_INSTRUCTION = `You are TripSim's Road Travel Intelligence Suite coordinating:
- Road Route Planning Agent
- Distance and Duration Agent
- Fuel Cost Estimation Agent (INR estimate based on typical fuel mileage)
- Toll Estimation Agent (FASTag highway toll estimate labeled "estimated" or "unverified")
- Taxi and Self-Drive Comparison Agent
${SHARED_TRUST_RULES}`;

/* ---------------- E. LOCAL TRANSPORT INTELLIGENCE ---------------- */
const LOCAL_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    metroOrLocalTrain: {
      type: Type.OBJECT,
      properties: {
        available: { type: Type.BOOLEAN },
        estimatedPriceRangeInr: { type: Type.STRING },
        notes: { type: Type.STRING },
        verificationStatus: { type: Type.STRING },
      },
      required: ['available', 'estimatedPriceRangeInr', 'notes', 'verificationStatus'],
    },
    localBus: {
      type: Type.OBJECT,
      properties: {
        available: { type: Type.BOOLEAN },
        estimatedPriceRangeInr: { type: Type.STRING },
        notes: { type: Type.STRING },
        verificationStatus: { type: Type.STRING },
      },
      required: ['available', 'estimatedPriceRangeInr', 'notes', 'verificationStatus'],
    },
    autoRickshaw: {
      type: Type.OBJECT,
      properties: {
        available: { type: Type.BOOLEAN },
        estimatedPriceRangeInr: { type: Type.STRING },
        notes: { type: Type.STRING },
        verificationStatus: { type: Type.STRING },
      },
      required: ['available', 'estimatedPriceRangeInr', 'notes', 'verificationStatus'],
    },
    taxiAndCab: {
      type: Type.OBJECT,
      properties: {
        available: { type: Type.BOOLEAN },
        estimatedPriceRangeInr: { type: Type.STRING },
        notes: { type: Type.STRING },
        verificationStatus: { type: Type.STRING },
      },
      required: ['available', 'estimatedPriceRangeInr', 'notes', 'verificationStatus'],
    },
    lastMileConnectivity: {
      type: Type.OBJECT,
      properties: {
        summary: { type: Type.STRING },
        estimatedPriceRangeInr: { type: Type.STRING },
        verificationStatus: { type: Type.STRING },
      },
      required: ['summary', 'estimatedPriceRangeInr', 'verificationStatus'],
    },
  },
  required: [
    'metroOrLocalTrain',
    'localBus',
    'autoRickshaw',
    'taxiAndCab',
    'lastMileConnectivity',
  ],
};

const LOCAL_INSTRUCTION = `You are TripSim's Local Transport Intelligence Suite coordinating:
- Metro and Local Train Agent (honestly set available=false if the destination has no metro/suburban rail)
- Local Bus Agent
- Auto-Rickshaw Agent
- Taxi and Cab Agent (app cabs, union taxis, full-day rentals)
- Last-Mile Connectivity Agent (station/airport to hotel/town center)
${SHARED_TRUST_RULES}`;

/* ---------------- F. TRANSPORT COMPARISON AGENT ---------------- */
const COMPARISON_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    rows: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          mode: { type: Type.STRING },
          estimatedTotalCostInr: { type: Type.STRING },
          duration: { type: Type.STRING },
          transfers: { type: Type.STRING },
          convenience: { type: Type.STRING },
          informationReliability: { type: Type.STRING },
          notes: { type: Type.STRING },
        },
        required: [
          'mode',
          'estimatedTotalCostInr',
          'duration',
          'transfers',
          'convenience',
          'informationReliability',
          'notes',
        ],
      },
    },
    mostEconomical: { type: Type.STRING },
    fastest: { type: Type.STRING },
    mostConvenient: { type: Type.STRING },
    winnerDeclared: { type: Type.BOOLEAN },
    comparisonNote: { type: Type.STRING },
  },
  required: [
    'rows',
    'mostEconomical',
    'fastest',
    'mostConvenient',
    'winnerDeclared',
    'comparisonNote',
  ],
};

const COMPARISON_INSTRUCTION = `You are TripSim's Transport Comparison Agent.
Compare all returned transport modes (Flight, Train, Bus, Road) based on:
- Estimated total cost (INR for the full party)
- Journey duration
- Number of transfers
- Convenience
- Reliability of available information

CRITICAL RULES:
1. Display the most economical, fastest, and most convenient options separately.
2. If any key modes failed to return data or cost/duration information is insufficient/unverified, set winnerDeclared=false and explain honestly rather than forcing a winner.
${SHARED_TRUST_RULES}`;

export async function runTransportSubAgent(
  ai: GroqClient,
  subAgent: Exclude<TransportSubAgentId, 'compare'>,
  params: SimulateRequestBody,
  bypassCache = false
) {
  const baseContext = `${params.travelers} traveler(s) (${params.travelerType}) from ${params.origin} to ${params.destination} in ${params.month} for ${params.days} days (Budget tier: ${params.budgetTier}).`;

  if (subAgent === 'bus') {
    const res = await executeStructuredAgentCall({
      ai,
      agentLabel: 'Bus Intelligence Agent',
      systemInstruction: BUS_INSTRUCTION,
      prompt: `Analyze bus travel for: ${baseContext} Include operator comparison, boarding/dropping hubs, duration, and INR fare estimates.`,
      schema: BUS_SCHEMA,
      cacheKey: buildTripCacheKey('transport:bus', params),
      bypassCache,
    });
    return {
      ...res,
      data: {
        ...res.data,
        subAgentsUsed: [
          'Bus Route Discovery Agent',
          'Bus Operator Comparison Agent',
          'Bus Fare Estimation Agent',
          'Boarding and Dropping Point Agent',
          'Bus Journey Duration Agent',
        ],
      },
    };
  }

  if (subAgent === 'train') {
    const res = await executeStructuredAgentCall({
      ai,
      agentLabel: 'Train Intelligence Agent',
      systemInstruction: TRAIN_INSTRUCTION,
      prompt: `Analyze rail connectivity for: ${baseContext} Include train classes, station connectivity, unconfirmed schedule disclaimer, duration, and INR fare estimates.`,
      schema: TRAIN_SCHEMA,
      cacheKey: buildTripCacheKey('transport:train', params),
      bypassCache,
    });
    return {
      ...res,
      data: {
        ...res.data,
        subAgentsUsed: [
          'Train Route Discovery Agent',
          'Train Schedule Verification Agent',
          'Train Class and Fare Agent',
          'Station Connectivity Agent',
          'Train Journey Comparison Agent',
        ],
      },
    };
  }

  if (subAgent === 'flight') {
    const res = await executeStructuredAgentCall({
      ai,
      agentLabel: 'Flight Intelligence Agent',
      systemInstruction: FLIGHT_INSTRUCTION,
      prompt: `Analyze air travel for: ${baseContext} Identify nearest airports, direct vs connecting routes, airline categories, duration, and INR round-trip estimates.`,
      schema: FLIGHT_SCHEMA,
      cacheKey: buildTripCacheKey('transport:flight', params),
      bypassCache,
    });
    return {
      ...res,
      data: {
        ...res.data,
        subAgentsUsed: [
          'Airport Discovery Agent',
          'Flight Route Agent',
          'Airline Comparison Agent',
          'Connecting Flight Agent',
          'Flight Fare Estimation Agent',
        ],
      },
    };
  }

  if (subAgent === 'road') {
    return executeStructuredAgentCall({
      ai,
      agentLabel: 'Road Travel Intelligence Agent',
      systemInstruction: ROAD_INSTRUCTION,
      prompt: `Analyze road travel (self-drive and outstation taxi) for: ${baseContext} Include highway route, distance, duration, estimated fuel cost, estimated tolls, and taxi vs self-drive trade-offs.`,
      schema: ROAD_SCHEMA,
      cacheKey: buildTripCacheKey('transport:road', params),
      bypassCache,
    });
  }

  return executeStructuredAgentCall({
    ai,
    agentLabel: 'Local Transport Intelligence Agent',
    systemInstruction: LOCAL_INSTRUCTION,
    prompt: `Analyze intra-city & last-mile local transport inside ${params.destination} for: ${baseContext}`,
    schema: LOCAL_SCHEMA,
    cacheKey: buildTripCacheKey('transport:local', params),
    bypassCache,
  });
}

const TRANSPORT_SUITE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    bus: BUS_SCHEMA,
    train: TRAIN_SCHEMA,
    flight: FLIGHT_SCHEMA,
    road: ROAD_SCHEMA,
    localModes: LOCAL_SCHEMA,
    comparison: COMPARISON_SCHEMA,
  },
  required: ['bus', 'train', 'flight', 'road', 'localModes', 'comparison'],
};

const TRANSPORT_COORDINATOR_INSTRUCTION = `You are TripSim's Transportation Intelligence Coordinator unifying six specialized transport planners in one structured analysis:
1. BUS INTELLIGENCE (Bus Route Discovery, Operator Comparison, Fare Estimation, Boarding/Dropping Points, Duration)
2. TRAIN INTELLIGENCE (Train Route Discovery, Schedule Verification with "Schedule unverified live — check IRCTC/NTES", Classes & Fares, Station Connectivity, Comparison)
3. FLIGHT INTELLIGENCE (Airport Discovery, Flight Routes, Airline Categories, Connecting Flights, INR Fare Estimation)
4. ROAD TRAVEL INTELLIGENCE (Highway Route, Distance & Duration, Fuel Cost, FASTag Tolls, Taxi vs Self-Drive)
5. LOCAL TRANSPORT INTELLIGENCE (Metro/Local Rail, Local Bus, Auto-Rickshaw, Taxi/Cab, Last-Mile Connectivity)
6. TRANSPORT COMPARISON AGENT (Compare total INR cost, duration, transfers, convenience, and reliability; show mostEconomical, fastest, and mostConvenient separately; set winnerDeclared=false whenever any mode is unavailable, lacks data, or relies purely on rough estimates).

If a mode has no practical service for this origin-destination pair (for example, no direct bus on an island/long-haul corridor, or no metro rail in a hill station), set available=false honestly. Never fabricate flight/train numbers, live departure times, or seat availability.
${SHARED_TRUST_RULES}`;

function buildIntercityAndLocalArrays(
  params: SimulateRequestBody,
  flightRes: Record<string, unknown> | null,
  trainRes: Record<string, unknown> | null,
  busRes: Record<string, unknown> | null,
  roadRes: Record<string, unknown> | null,
  localRes: Record<string, unknown> | null
) {
  const intercity: Array<Record<string, unknown>> = [];

  if (flightRes) {
    const routes = Array.isArray(flightRes.routes)
      ? (flightRes.routes as Array<Record<string, unknown>>)
      : [];
    const first = routes[0];
    intercity.push({
      mode: 'Flight',
      routeTitle: first?.airportRoute
        ? String(first.airportRoute)
        : `${params.origin} → ${params.destination} by Air`,
      estimatedFareRangeInr: first?.estimatedFareRangeInr
        ? String(first.estimatedFareRangeInr)
        : String(flightRes.statusNote ?? 'Unavailable'),
      duration: first?.duration ? String(first.duration) : 'Varies',
      tips: String(flightRes.statusNote ?? first?.notes ?? ''),
      verificationStatus: first?.verificationStatus
        ? String(first.verificationStatus)
        : 'AI Estimate',
    });
  }

  if (trainRes) {
    const routes = Array.isArray(trainRes.routes)
      ? (trainRes.routes as Array<Record<string, unknown>>)
      : [];
    const first = routes[0];
    intercity.push({
      mode: 'Train',
      routeTitle: first?.routeSummary
        ? String(first.routeSummary)
        : `${params.origin} → ${params.destination} Rail`,
      estimatedFareRangeInr: first?.estimatedFareRangeInr
        ? String(first.estimatedFareRangeInr)
        : String(trainRes.statusNote ?? 'Unavailable'),
      duration: first?.duration ? String(first.duration) : 'Varies',
      tips: String(first?.scheduleNote ?? trainRes.statusNote ?? ''),
      verificationStatus: first?.verificationStatus
        ? String(first.verificationStatus)
        : 'AI Estimate',
    });
  }

  if (busRes) {
    const routes = Array.isArray(busRes.routes)
      ? (busRes.routes as Array<Record<string, unknown>>)
      : [];
    const first = routes[0];
    intercity.push({
      mode: 'Bus',
      routeTitle: first?.routeSummary
        ? String(first.routeSummary)
        : `${params.origin} → ${params.destination} Bus`,
      estimatedFareRangeInr: first?.estimatedFareRangeInr
        ? String(first.estimatedFareRangeInr)
        : String(busRes.statusNote ?? 'Unavailable'),
      duration: first?.duration ? String(first.duration) : 'Varies',
      tips: String(busRes.statusNote ?? first?.notes ?? ''),
      verificationStatus: first?.verificationStatus
        ? String(first.verificationStatus)
        : 'AI Estimate',
    });
  }

  if (roadRes) {
    intercity.push({
      mode: 'Road',
      routeTitle: String(roadRes.primaryHighway || `Road route to ${params.destination}`),
      estimatedFareRangeInr: `Fuel ${roadRes.estimatedFuelCostInr ?? 'unverified'} + Toll ${roadRes.estimatedTollInr ?? 'unverified'}`,
      duration: String(roadRes.estimatedDuration || 'Varies'),
      tips: String(roadRes.taxiVsSelfDrive || roadRes.notes || ''),
      verificationStatus: String(roadRes.verificationStatus || 'AI Estimate'),
    });
  }

  const local: Array<Record<string, unknown>> = [];
  if (localRes) {
    const entries: Array<[string, Record<string, unknown> | undefined]> = [
      ['Metro / Local Rail', localRes.metroOrLocalTrain as Record<string, unknown> | undefined],
      ['Local Bus Network', localRes.localBus as Record<string, unknown> | undefined],
      ['Auto-Rickshaw', localRes.autoRickshaw as Record<string, unknown> | undefined],
      ['Taxi & App Cabs', localRes.taxiAndCab as Record<string, unknown> | undefined],
    ];
    for (const [label, obj] of entries) {
      if (obj) {
        local.push({
          name: obj.available ? label : `${label} (Unavailable)`,
          estimatedPriceRangeInr: String(obj.estimatedPriceRangeInr ?? 'Unavailable'),
          notes: String(obj.notes ?? ''),
          verificationStatus: String(obj.verificationStatus ?? 'AI Estimate'),
        });
      }
    }
    const lastMile = localRes.lastMileConnectivity as Record<string, unknown> | undefined;
    if (lastMile) {
      local.push({
        name: 'Last-Mile Transfers',
        estimatedPriceRangeInr: String(lastMile.estimatedPriceRangeInr ?? 'unverified'),
        notes: String(lastMile.summary ?? ''),
        verificationStatus: String(lastMile.verificationStatus ?? 'AI Estimate'),
      });
    }
  }

  return { intercity, local };
}

export async function runTransportCoordinator(
  ai: GroqClient,
  params: SimulateRequestBody,
  bypassCache = false
) {
  const baseContext = `${params.travelers} traveler(s) (${params.travelerType}) from ${params.origin} to ${params.destination} in ${params.month} for ${params.days} days (Budget tier: ${params.budgetTier}${
    params.totalBudgetInr ? `, Target budget: ₹${params.totalBudgetInr}` : ''
  }).`;

  const suiteRes = await executeStructuredAgentCall<Record<string, unknown>>({
    ai,
    agentLabel: 'Transportation Intelligence Coordinator',
    systemInstruction: TRANSPORT_COORDINATOR_INSTRUCTION,
    prompt: `Build the complete Transportation Intelligence report for: ${baseContext} Include realistic INR ranges for the whole party, station/airport hubs, boarding points, highway fuel + tolls, intra-city transit, and a fair comparison.`,
    schema: TRANSPORT_SUITE_SCHEMA,
    cacheKey: buildTripCacheKey('transport:coordinator', params),
    bypassCache,
    timeoutMs: 60000,
  });

  const rawSuite = suiteRes.data;

  const busRes: Record<string, unknown> | null =
    rawSuite.bus && typeof rawSuite.bus === 'object'
      ? {
          ...(rawSuite.bus as Record<string, unknown>),
          subAgentsUsed: [
            'Bus Route Discovery Agent',
            'Bus Operator Comparison Agent',
            'Bus Fare Estimation Agent',
            'Boarding and Dropping Point Agent',
            'Bus Journey Duration Agent',
          ],
        }
      : null;

  const trainRes: Record<string, unknown> | null =
    rawSuite.train && typeof rawSuite.train === 'object'
      ? {
          ...(rawSuite.train as Record<string, unknown>),
          subAgentsUsed: [
            'Train Route Discovery Agent',
            'Train Schedule Verification Agent',
            'Train Class and Fare Agent',
            'Station Connectivity Agent',
            'Train Journey Comparison Agent',
          ],
        }
      : null;

  const flightRes: Record<string, unknown> | null =
    rawSuite.flight && typeof rawSuite.flight === 'object'
      ? {
          ...(rawSuite.flight as Record<string, unknown>),
          subAgentsUsed: [
            'Airport Discovery Agent',
            'Flight Route Agent',
            'Airline Comparison Agent',
            'Connecting Flight Agent',
            'Flight Fare Estimation Agent',
          ],
        }
      : null;

  const roadRes =
    rawSuite.road && typeof rawSuite.road === 'object'
      ? (rawSuite.road as Record<string, unknown>)
      : null;

  const localRes =
    rawSuite.localModes && typeof rawSuite.localModes === 'object'
      ? (rawSuite.localModes as Record<string, unknown>)
      : null;

  let comparison =
    rawSuite.comparison && typeof rawSuite.comparison === 'object'
      ? ({ ...(rawSuite.comparison as Record<string, unknown>) } as Record<string, unknown>)
      : null;

  const availableIntercityCount = [flightRes, trainRes, busRes, roadRes].filter(
    (m) => m && m.available === true
  ).length;

  if (comparison && availableIntercityCount < 2) {
    comparison = {
      ...comparison,
      winnerDeclared: false,
      comparisonNote:
        String(comparison.comparisonNote || '') ||
        'Insufficient direct multi-mode options to declare a single overall winner; review available corridors separately.',
    };
  }

  // Warm individual sub-agent caches so immediate tab refreshes hit cache unless forceRefresh=true
  if (!suiteRes.cached) {
    if (busRes) setCachedAgentResult(buildTripCacheKey('transport:bus', params), busRes);
    if (trainRes) setCachedAgentResult(buildTripCacheKey('transport:train', params), trainRes);
    if (flightRes) setCachedAgentResult(buildTripCacheKey('transport:flight', params), flightRes);
    if (roadRes) setCachedAgentResult(buildTripCacheKey('transport:road', params), roadRes);
    if (localRes) setCachedAgentResult(buildTripCacheKey('transport:local', params), localRes);
  }

  const { intercity, local } = buildIntercityAndLocalArrays(
    params,
    flightRes,
    trainRes,
    busRes,
    roadRes,
    localRes
  );

  return {
    cached: suiteRes.cached,
    data: {
      intercity,
      local,
      ...(busRes ? { bus: busRes } : {}),
      ...(trainRes ? { train: trainRes } : {}),
      ...(flightRes ? { flight: flightRes } : {}),
      ...(roadRes ? { road: roadRes } : {}),
      ...(localRes ? { localModes: localRes } : {}),
      ...(comparison ? { comparison } : {}),
    },
  };
}
