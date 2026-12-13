import {
  executeStructuredAgentCall,
  getAiClient,
  type Schema,
  Type,
} from '../groqClient.ts';
import { extractMidpointInrServer, geocodePlaceReal, haversineKm } from '../lib/geoUtils.ts';
import { SHARED_TRUST_RULES } from '../types.ts';

export interface DestinationDiscoveryInput {
  origin: string;
  budgetInr: number;
  days: number;
  month: string;
  travelers: number;
  scope: 'Domestic' | 'International' | 'Either';
  selectedTraits: string[];
  searchQuery?: string;
  rankingPriorities?: string[];
  useReferenceCatalog?: boolean;
  bypassCache?: boolean;
}

function inferImageKey(name: string, themes: string[]): string {
  const hay = `${name} ${themes.join(' ')}`.toLowerCase();
  if (hay.includes('kashmir') || hay.includes('srinagar') || hay.includes('gulmarg')) return 'kashmir';
  if (hay.includes('goa')) return 'goa';
  if (hay.includes('darjeeling') || hay.includes('kalimpong')) return 'darjeeling';
  if (hay.includes('jaipur') || hay.includes('udaipur') || hay.includes('rajasthan')) return 'jaipur';
  if (hay.includes('kerala') || hay.includes('munnar') || hay.includes('kochi') || hay.includes('alleppey')) return 'kerala';
  if (/(beach|island|bali|phuket|krabi|maldives|andaman|pondicherry|gokarna|varkala|langkawi|coast|sri lanka)/.test(hay)) {
    return 'beaches';
  }
  if (/(mountain|himalaya|manali|shimla|ladakh|leh|spiti|coorg|ooty|gangtok|sikkim|rishikesh|nepal|pokhara|bhutan|swiss|valley)/.test(hay)) {
    return 'mountains';
  }
  if (/(heritage|fort|palace|temple|history|hampi|varanasi|agra|mysuru|madurai|kyoto|angkor|rome|culture|spirituality)/.test(hay)) {
    return 'heritage';
  }
  if (/(singapore|dubai|bangkok|tokyo|london|paris|kuala lumpur|hanoi|vietnam|istanbul|city|shopping)/.test(hay)) {
    return 'cityscape';
  }
  return 'default';
}

const DISCOVERY_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    budgetGuidanceNote: { type: Type.STRING },
    destinations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          regionOrCountry: { type: Type.STRING },
          scope: { type: Type.STRING },
          shortDescription: { type: Type.STRING },
          estimatedBudgetRangeInr: { type: Type.STRING },
          estimatedBudgetMidpointInr: { type: Type.NUMBER },
          suitableDurationLabel: { type: Type.STRING },
          recommendedDays: { type: Type.INTEGER },
          bestTravelMonths: { type: Type.STRING },
          estimatedTravelTime: { type: Type.STRING },
          personalityMatchReasons: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          matchedThemes: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          seasonalFitNote: { type: Type.STRING },
          highlights: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: [
          'name',
          'regionOrCountry',
          'scope',
          'shortDescription',
          'estimatedBudgetRangeInr',
          'estimatedBudgetMidpointInr',
          'suitableDurationLabel',
          'recommendedDays',
          'bestTravelMonths',
          'estimatedTravelTime',
          'personalityMatchReasons',
          'matchedThemes',
          'seasonalFitNote',
          'highlights',
        ],
      },
    },
  },
  required: ['budgetGuidanceNote', 'destinations'],
};

interface ReferenceDestinationSeed {
  name: string;
  regionOrCountry: string;
  scope: 'Domestic' | 'International';
  baseDailyPerPersonInr: number;
  baseTransitPerPersonInr: number;
  recommendedDays: number;
  bestTravelMonths: string;
  estimatedTravelTime: string;
  themes: string[];
  shortDescription: string;
  highlights: string[];
}

const REFERENCE_CATALOG: ReferenceDestinationSeed[] = [
  {
    name: 'Udaipur',
    regionOrCountry: 'Rajasthan, India',
    scope: 'Domestic',
    baseDailyPerPersonInr: 2900,
    baseTransitPerPersonInr: 6500,
    recommendedDays: 4,
    bestTravelMonths: 'Oct – Mar, Jul – Sep (monsoon lakes)',
    estimatedTravelTime: '2.5h flight or overnight rail/road (varies by origin)',
    themes: ['History and heritage', 'Culture and spirituality', 'Relaxation', 'Food and local experiences'],
    shortDescription: 'Lakefront palaces, marble courtyards, and serene Aravalli sunset ghats.',
    highlights: ['City Palace & Lake Pichola', 'Bagore Ki Haveli', 'Old City rooftop dining'],
  },
  {
    name: 'Munnar & Alleppey (Kerala)',
    regionOrCountry: 'Kerala, India',
    scope: 'Domestic',
    baseDailyPerPersonInr: 3100,
    baseTransitPerPersonInr: 6000,
    recommendedDays: 5,
    bestTravelMonths: 'Sep – Mar, May (cool hills)',
    estimatedTravelTime: '1.5–3h flight to Kochi + 4h scenic drive',
    themes: ['Nature and mountains', 'Relaxation', 'Food and local experiences'],
    shortDescription: 'Misty tea estates paired with quiet palm-fringed backwater canals.',
    highlights: ['Eravikulam & tea slopes', 'Vembanad backwater cruise', 'Traditional Kerala sadya'],
  },
  {
    name: 'Gokarna & North Goa',
    regionOrCountry: 'Karnataka / Goa, India',
    scope: 'Domestic',
    baseDailyPerPersonInr: 2600,
    baseTransitPerPersonInr: 4800,
    recommendedDays: 4,
    bestTravelMonths: 'Oct – Mar',
    estimatedTravelTime: '1.5h flight or overnight train/sleeper bus',
    themes: ['Beaches', 'Relaxation', 'Food and local experiences', 'Culture and spirituality'],
    shortDescription: 'Quiet cove trails, coastal cliff walks, and relaxed seaside cafes.',
    highlights: ['Kudle & Om Beach trail', 'Fontainhas heritage lanes', 'Coastal seafood & veg thalis'],
  },
  {
    name: 'Rishikesh & Mussoorie',
    regionOrCountry: 'Uttarakhand, India',
    scope: 'Domestic',
    baseDailyPerPersonInr: 2400,
    baseTransitPerPersonInr: 5500,
    recommendedDays: 4,
    bestTravelMonths: 'Feb – Jun, Sep – Nov',
    estimatedTravelTime: '2.5h flight to Dehradun + 1h drive',
    themes: ['Nature and mountains', 'Adventure', 'Culture and spirituality', 'Food and local experiences'],
    shortDescription: 'Himalayan foothills combining river rafting, Ganga Aarti, and ridge walks.',
    highlights: ['Triveni Ghat evening Aarti', 'Shivpuri river stretches', 'Landour bakery walk'],
  },
  {
    name: 'Jaipur',
    regionOrCountry: 'Rajasthan, India',
    scope: 'Domestic',
    baseDailyPerPersonInr: 2700,
    baseTransitPerPersonInr: 5500,
    recommendedDays: 3,
    bestTravelMonths: 'Oct – Mar',
    estimatedTravelTime: '1.5–2.5h flight or direct express train',
    themes: ['History and heritage', 'Shopping and city exploration', 'Food and local experiences'],
    shortDescription: 'Hilltop Amber Fort, pink sandstone bazaars, and rich Rajasthani street fare.',
    highlights: ['Amber Fort & Nahargarh', 'Johari & Bapu Bazaar', 'Pyaz Kachori & Dal Baati'],
  },
  {
    name: 'Darjeeling & Kalimpong',
    regionOrCountry: 'West Bengal, India',
    scope: 'Domestic',
    baseDailyPerPersonInr: 2800,
    baseTransitPerPersonInr: 7200,
    recommendedDays: 5,
    bestTravelMonths: 'Mar – May, Oct – Dec',
    estimatedTravelTime: '2.5h flight to Bagdogra + 3h hill cab',
    themes: ['Nature and mountains', 'Relaxation', 'Culture and spirituality', 'Food and local experiences'],
    shortDescription: 'Kanchenjunga dawn ridges, heritage toy trains, and fragrant Himalayan tea.',
    highlights: ['Tiger Hill sunrise', 'Darjeeling Himalayan Railway', 'Ghoom Monastery & momos'],
  },
  {
    name: 'Hampi',
    regionOrCountry: 'Karnataka, India',
    scope: 'Domestic',
    baseDailyPerPersonInr: 2000,
    baseTransitPerPersonInr: 3200,
    recommendedDays: 3,
    bestTravelMonths: 'Oct – Feb',
    estimatedTravelTime: 'Overnight train / bus or short flight to Hubli/Vidyanagar',
    themes: ['History and heritage', 'Adventure', 'Culture and spirituality'],
    shortDescription: 'UNESCO boulder-strewn Vijayanagara temple ruins and Tungabhadra sunsets.',
    highlights: ['Vittala Stone Chariot', 'Matanga Hill sunrise', 'Coracle river crossing'],
  },
  {
    name: 'Kochi & Fort Kochi',
    regionOrCountry: 'Kerala, India',
    scope: 'Domestic',
    baseDailyPerPersonInr: 2700,
    baseTransitPerPersonInr: 5000,
    recommendedDays: 3,
    bestTravelMonths: 'Oct – Mar',
    estimatedTravelTime: '1–2.5h direct flight or rail',
    themes: ['History and heritage', 'Food and local experiences', 'Shopping and city exploration'],
    shortDescription: 'Spice-trade port lanes, Chinese fishing nets, and vibrant art cafes.',
    highlights: ['Fort Kochi promenade', 'Mattancherry Spice Market', 'Kathakali evening performance'],
  },
  {
    name: 'Da Nang & Hoi An',
    regionOrCountry: 'Central Vietnam (International)',
    scope: 'International',
    baseDailyPerPersonInr: 4200,
    baseTransitPerPersonInr: 22000,
    recommendedDays: 5,
    bestTravelMonths: 'Feb – May',
    estimatedTravelTime: '4.5–7h flight (direct or 1-stop)',
    themes: ['Beaches', 'History and heritage', 'Food and local experiences', 'Shopping and city exploration'],
    shortDescription: 'Lantern-lit riverside old town, golden sandy bays, and Marble Mountains.',
    highlights: ['Hoi An Ancient Town', 'My Khe Beach', 'Ba Na Hills & street banh mi'],
  },
  {
    name: 'Kuala Lumpur & Langkawi',
    regionOrCountry: 'Malaysia (International)',
    scope: 'International',
    baseDailyPerPersonInr: 4600,
    baseTransitPerPersonInr: 19000,
    recommendedDays: 5,
    bestTravelMonths: 'Dec – Apr, Jun – Aug',
    estimatedTravelTime: '4–5h direct flight from major Indian metros',
    themes: ['Shopping and city exploration', 'Beaches', 'Food and local experiences'],
    shortDescription: 'Vibrant hawker food & skyline malls paired with duty-free island beaches.',
    highlights: ['Petronas & Bukit Bintang', 'Langkawi SkyCab', 'Jalan Alor food market'],
  },
  {
    name: 'Kathmandu & Pokhara',
    regionOrCountry: 'Nepal (International)',
    scope: 'International',
    baseDailyPerPersonInr: 3200,
    baseTransitPerPersonInr: 14000,
    recommendedDays: 5,
    bestTravelMonths: 'Mar – May, Oct – Dec',
    estimatedTravelTime: '1.5–3h flight from North/East India',
    themes: ['Nature and mountains', 'Adventure', 'Culture and spirituality', 'History and heritage'],
    shortDescription: 'Ancient Durbar Squares and Annapurna mountain reflections on Phewa Lake.',
    highlights: ['Phewa Lake & Sarangkot', 'Boudhanath Stupa', 'Himalayan cafe streets'],
  },
  {
    name: 'Bangkok & Krabi',
    regionOrCountry: 'Thailand (International)',
    scope: 'International',
    baseDailyPerPersonInr: 4500,
    baseTransitPerPersonInr: 20000,
    recommendedDays: 5,
    bestTravelMonths: 'Nov – Apr',
    estimatedTravelTime: '3.5–4.5h direct flight',
    themes: ['Beaches', 'Shopping and city exploration', 'Food and local experiences', 'Culture and spirituality'],
    shortDescription: 'Limestone Andaman cliffs, night markets, and ornate Chao Phraya temples.',
    highlights: ['Railay & Phi Phi coves', 'Grand Palace & Wat Arun', 'Chatuchak & night food stalls'],
  },
  {
    name: 'Singapore',
    regionOrCountry: 'Singapore (International)',
    scope: 'International',
    baseDailyPerPersonInr: 7200,
    baseTransitPerPersonInr: 24000,
    recommendedDays: 4,
    bestTravelMonths: 'Year-round (Feb – Apr driest)',
    estimatedTravelTime: '4–5.5h direct flight',
    themes: ['Shopping and city exploration', 'Food and local experiences', 'Relaxation'],
    shortDescription: 'Clean MRT-connected island city of botanical domes and Michelin hawker centres.',
    highlights: ['Gardens by the Bay', 'Marina Bay & Sentosa', 'Maxwell & Tiong Bahru hawkers'],
  },
];

async function buildReferenceDiscovery(input: DestinationDiscoveryInput) {
  const originGeo = await geocodePlaceReal(input.origin);
  const filteredPool = REFERENCE_CATALOG.filter((item) => {
    if (input.scope === 'Domestic') return item.scope === 'Domestic';
    if (input.scope === 'International') return item.scope === 'International';
    return true;
  });

  const q = (input.searchQuery || '').trim().toLowerCase();
  const traitsLower = input.selectedTraits.map((t) => t.toLowerCase());

  const prescored = filteredPool.map((item, idx) => {
    const estMid = Math.round(
      (item.baseTransitPerPersonInr + item.baseDailyPerPersonInr * input.days) * input.travelers
    );
    const low = Math.round(estMid * 0.85);
    const high = Math.round(estMid * 1.18);
    const within = estMid <= input.budgetInr;
    const diff = estMid - input.budgetInr;

    let matchPoints = 0;
    const reasons: string[] = [];
    for (const th of item.themes) {
      if (traitsLower.some((t) => th.toLowerCase().includes(t) || t.includes(th.toLowerCase()))) {
        matchPoints += 3;
      }
    }
    if (
      q &&
      `${item.name} ${item.regionOrCountry} ${item.shortDescription} ${item.themes.join(' ')}`
        .toLowerCase()
        .includes(q)
    ) {
      matchPoints += 5;
      reasons.push(`Matches search focus "${input.searchQuery}".`);
    }
    if (within) {
      matchPoints += 4;
      reasons.push(
        `Estimated total (~₹${estMid.toLocaleString('en-IN')}) fits within your ₹${input.budgetInr.toLocaleString('en-IN')} budget.`
      );
    } else {
      reasons.push(
        `Estimated ~₹${diff.toLocaleString('en-IN')} above stated budget — adjust duration or stay tier to bring closer to target.`
      );
    }
    if (item.themes.length > 0) {
      reasons.push(`Strong alignment with ${item.themes.slice(0, 2).join(' & ')}.`);
    }

    return {
      idx,
      item,
      estMid,
      low,
      high,
      within,
      diff,
      reasons,
      score: matchPoints + (within ? 5 : -2),
    };
  });

  prescored.sort((a, b) => b.score - a.score);
  const selectedTop = prescored.slice(0, 6);

  const top = await Promise.all(
    selectedTop.map(async ({ idx, item, estMid, low, high, within, diff, reasons }) => {
      const destGeo = await geocodePlaceReal(item.name);
      const distKm =
        originGeo.lat !== null && originGeo.lng !== null && destGeo.lat !== null && destGeo.lng !== null
          ? haversineKm(originGeo.lat, originGeo.lng, destGeo.lat, destGeo.lng)
          : null;

      return {
        id: `ref-dest-${idx}`,
        name: item.name,
        regionOrCountry: item.regionOrCountry,
        scope: item.scope,
        imageKey: inferImageKey(item.name, item.themes),
        shortDescription: item.shortDescription,
        estimatedBudgetRangeInr: `₹${low.toLocaleString('en-IN')} – ₹${high.toLocaleString('en-IN')} (estimated)`,
        estimatedBudgetMidpointInr: estMid,
        withinStatedBudget: within,
        budgetDifferenceNote: within
          ? `Within stated budget (est. ~₹${Math.abs(diff).toLocaleString('en-IN')} headroom)`
          : `Exceeds stated budget by ~₹${diff.toLocaleString('en-IN')} (estimated)`,
        suitableDurationLabel: `${item.recommendedDays}–${item.recommendedDays + 1} days`,
        recommendedDays: item.recommendedDays,
        bestTravelMonths: item.bestTravelMonths,
        distanceFromOriginKm: distKm,
        distanceVerificationLabel:
          distKm !== null
            ? `${distKm.toLocaleString('en-IN')} km straight-line (verified coords)`
            : 'Distance unverified (geocode unavailable)',
        estimatedTravelTime: item.estimatedTravelTime,
        personalityMatchReasons: reasons,
        matchedThemes: item.themes,
        seasonalFitNote: `Recommended window: ${item.bestTravelMonths} (checking ${input.month}).`,
        highlights: item.highlights,
        verificationStatus: 'Curated Reference Catalog Estimate (non-AI)',
      };
    })
  );

  return {
    data: {
      origin: input.origin,
      budgetInr: input.budgetInr,
      days: input.days,
      month: input.month,
      travelers: input.travelers,
      scope: input.scope,
      mode: 'reference_catalog' as const,
      sourceAttribution:
        'TripSim Reference Destination Atlas + Verified Google/OSM Coordinates (non-AI mode)',
      destinations: top,
      budgetGuidanceNote: top.some((d) => d.withinStatedBudget)
        ? `Showing destinations aligned with ₹${input.budgetInr.toLocaleString('en-IN')} for ${input.travelers} ${
            input.travelers === 1 ? 'traveller' : 'travellers'
          } over ${input.days} days.`
        : `At ₹${input.budgetInr.toLocaleString('en-IN')} for ${input.travelers} ${
            input.travelers === 1 ? 'traveller' : 'travellers'
          } (${input.scope}), nearest matches exceed budget — exact differences are labeled clearly.`,
      generatedAt: new Date().toISOString(),
    },
    cached: false,
  };
}

export async function runDestinationDiscoveryAgent(input: DestinationDiscoveryInput) {
  if (input.useReferenceCatalog) {
    return buildReferenceDiscovery(input);
  }

  const ai = getAiClient();
  if (!ai) {
    throw new Error(
      'Groq API key is not configured on the server. Add GROQ_API_KEY in your server environment variables.'
    );
  }

  const prompt = [
    `Starting location (origin): ${input.origin}`,
    `Total stated trip budget: ₹${input.budgetInr.toLocaleString('en-IN')} INR for ALL ${input.travelers} ${
      input.travelers === 1 ? 'traveller' : 'travellers'
    } combined`,
    `Travel duration: ${input.days} days`,
    `Preferred travel month: ${input.month}`,
    `Scope preference: ${input.scope} destinations ONLY${
      input.scope === 'Domestic' ? ' (strictly within India)' : input.scope === 'International' ? ' (strictly outside India)' : ''
    }`,
    input.selectedTraits.length > 0
      ? `Travel personality selections: ${input.selectedTraits.join(', ')}`
      : 'Travel personality: Balanced sightseeing & local food',
    input.rankingPriorities?.length
      ? `Ranking priorities: ${input.rankingPriorities.join('; ')}`
      : '',
    input.searchQuery ? `User search query / constraint: "${input.searchQuery}"` : '',
    `Recommend 6 realistic destinations. Prioritize destinations that genuinely fit within ₹${input.budgetInr.toLocaleString(
      'en-IN'
    )} total for ${input.travelers} people and ${input.days} days from ${input.origin}. If any strong match slightly exceeds the budget (for instance, International flights from ${input.origin}), clearly reflect the real total cost in INR so we never misrepresent it as within budget.`,
  ]
    .filter(Boolean)
    .join('\n');

  const cacheKey = [
    'discover-recs',
    input.origin.toLowerCase(),
    input.budgetInr,
    input.days,
    input.month.toLowerCase(),
    input.travelers,
    input.scope,
    [...input.selectedTraits].sort().join(',').toLowerCase(),
    (input.searchQuery || '').toLowerCase(),
  ].join('|');

  const res = await executeStructuredAgentCall<{
    budgetGuidanceNote: string;
    destinations: Array<{
      name: string;
      regionOrCountry: string;
      scope: string;
      shortDescription: string;
      estimatedBudgetRangeInr: string;
      estimatedBudgetMidpointInr: number;
      suitableDurationLabel: string;
      recommendedDays: number;
      bestTravelMonths: string;
      estimatedTravelTime: string;
      personalityMatchReasons: string[];
      matchedThemes: string[];
      seasonalFitNote: string;
      highlights: string[];
    }>;
  }>({
    ai,
    agentLabel: 'Destination Discovery Agent',
    systemInstruction: `${SHARED_TRUST_RULES}\n7. Strictly verify budget realism in INR: do not understate flight/rail/hotel costs just to pretend a costly destination fits a low budget.`,
    prompt,
    schema: DISCOVERY_SCHEMA,
    cacheKey,
    bypassCache: Boolean(input.bypassCache),
  });

  // Ground every destination with real verified geocoding distance from origin
  const originGeoPromise = geocodePlaceReal(input.origin);
  const rawRecord = res.data as Record<string, unknown>;
  const rawList =
    (Array.isArray(rawRecord.destinations) && rawRecord.destinations) ||
    (Array.isArray(rawRecord.recommendations) && rawRecord.recommendations) ||
    (Array.isArray(rawRecord.results) && rawRecord.results) ||
    [];
  const rawDestinations = rawList.slice(0, 6);

  const toStr = (v: unknown, fallback: string) =>
    typeof v === 'string' && v.trim() ? v.trim() : fallback;
  const toStrArr = (v: unknown, fallback: string[] = []) => {
    const arr = Array.isArray(v)
      ? v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim())
      : [];
    return arr.length > 0 ? arr : fallback;
  };

  const enriched = await Promise.all(
    rawDestinations.map(async (rawItem, idx) => {
      const item = (rawItem ?? {}) as Record<string, unknown>;
      const destName = toStr(item.name ?? item.destination ?? item.title, `Destination ${idx + 1}`);
      const regionOrCountry = toStr(item.regionOrCountry, 'India');
      const [originGeo, destGeo] = await Promise.all([
        originGeoPromise,
        geocodePlaceReal(`${destName}, ${regionOrCountry}`),
      ]);
      const distKm =
        originGeo.lat !== null && originGeo.lng !== null && destGeo.lat !== null && destGeo.lng !== null
          ? haversineKm(originGeo.lat, originGeo.lng, destGeo.lat, destGeo.lng)
          : null;

      const rawBudgetRange = toStr(
        item.estimatedBudgetRangeInr,
        `₹${Math.round(input.budgetInr * 0.85).toLocaleString('en-IN')} – ₹${Math.round(
          input.budgetInr * 1.1
        ).toLocaleString('en-IN')} (estimated)`
      );
      const rawMidpoint = Number(item.estimatedBudgetMidpointInr);
      const parsedMid =
        Number.isFinite(rawMidpoint) && rawMidpoint > 0
          ? Math.round(rawMidpoint)
          : extractMidpointInrServer(rawBudgetRange, input.budgetInr);

      const within = parsedMid <= input.budgetInr * 1.05;
      const diff = parsedMid - input.budgetInr;
      const rawScope = toStr(item.scope, input.scope === 'International' ? 'International' : 'Domestic');
      const matchedThemes = toStrArr(item.matchedThemes, input.selectedTraits.slice(0, 3));
      const recDaysRaw = Number(item.recommendedDays);
      const recDays = Number.isFinite(recDaysRaw) && recDaysRaw >= 1 ? Math.round(recDaysRaw) : input.days;

      return {
        id: `ai-dest-${idx}`,
        name: destName,
        regionOrCountry,
        scope: rawScope.toLowerCase().includes('international')
          ? ('International' as const)
          : ('Domestic' as const),
        imageKey: inferImageKey(destName, matchedThemes),
        shortDescription: toStr(
          item.shortDescription,
          `Curated ${recDays}-day travel option matching your preferences.`
        ),
        estimatedBudgetRangeInr: rawBudgetRange.toLowerCase().includes('estimated')
          ? rawBudgetRange
          : `${rawBudgetRange} (estimated)`,
        estimatedBudgetMidpointInr: parsedMid,
        withinStatedBudget: within,
        budgetDifferenceNote: within
          ? diff <= 0
            ? `Fits within ₹${input.budgetInr.toLocaleString('en-IN')} budget (est. ~₹${Math.abs(diff).toLocaleString('en-IN')} buffer)`
            : `Near budget ceiling (+~₹${diff.toLocaleString('en-IN')} variance)`
          : `Exceeds stated budget by ~₹${diff.toLocaleString('en-IN')} (estimated)`,
        suitableDurationLabel: toStr(item.suitableDurationLabel, `${recDays} days`),
        recommendedDays: Math.max(1, recDays),
        bestTravelMonths: toStr(item.bestTravelMonths, input.month),
        distanceFromOriginKm: distKm,
        distanceVerificationLabel:
          distKm !== null
            ? `${distKm.toLocaleString('en-IN')} km straight-line (verified coords)`
            : 'Distance unverified (geocode unavailable)',
        estimatedTravelTime: toStr(item.estimatedTravelTime, 'Varies by transit mode (estimated)'),
        personalityMatchReasons: toStrArr(item.personalityMatchReasons, [
          `Aligned with your selected trip preferences for ${input.month}.`,
        ]),
        matchedThemes,
        seasonalFitNote: toStr(
          item.seasonalFitNote,
          `Recommended to review ${input.month} local weather before booking.`
        ),
        highlights: toStrArr(item.highlights, [`Explore ${destName} highlights`]),
        verificationStatus: 'AI Estimate + Verified Geocode Distance',
      };
    })
  );

  // Sort within-budget matches first while preserving AI personality ordering within each tier
  enriched.sort((a, b) => Number(b.withinStatedBudget) - Number(a.withinStatedBudget));

  return {
    data: {
      origin: input.origin,
      budgetInr: input.budgetInr,
      days: input.days,
      month: input.month,
      travelers: input.travelers,
      scope: input.scope,
      mode: 'groq_ai' as const,
      sourceAttribution: 'Groq AI Discovery Agent + Verified OSM Coordinates',
      destinations: enriched,
      budgetGuidanceNote: toStr(
        res.data.budgetGuidanceNote,
        `Showing ${enriched.length} recommendations compared against ₹${input.budgetInr.toLocaleString('en-IN')} for ${input.travelers} ${
          input.travelers === 1 ? 'traveller' : 'travellers'
        } over ${input.days} days.`
      ),
      generatedAt: new Date().toISOString(),
    },
    cached: res.cached,
  };
}
