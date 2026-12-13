export type BudgetTier = 'Budget' | 'Mid-range' | 'Luxury';
export type DietPreference = 'Veg' | 'Non-veg';
export type TravelerGroupType = 'Solo' | 'Couple' | 'Family' | 'Group';
export type PreferenceFocus =
  | 'lowest-cost'
  | 'shortest-time'
  | 'fewer-transfers'
  | 'more-comfortable'
  | 'family-friendly';
export type ImageKey =
  | 'kashmir'
  | 'goa'
  | 'darjeeling'
  | 'jaipur'
  | 'kerala'
  | 'mountains'
  | 'beaches'
  | 'heritage'
  | 'cityscape'
  | 'default';
export type AgentTabId =
  | 'coordinator'
  | 'transport'
  | 'stay'
  | 'food'
  | 'places'
  | 'itinerary'
  | 'budget';

export type IntelToolTabId =
  | 'what-if'
  | 'weather'
  | 'plan-b'
  | 'group'
  | 'packing'
  | 'expenses'
  | 'hidden-gems'
  | 'safety'
  | 'export';

export type TravelIntelSubTabId =
  | 'schedule-optimiser'
  | 'hotel-intelligence'
  | 'crowd-insights'
  | 'smart-savings'
  | 'booking-checklist';

export type ResultsViewTabId = AgentTabId | IntelToolTabId | 'travel-intel';

export type VerificationLevel =
  | 'verified_live'
  | 'reliable_unconfirmed'
  | 'ai_estimate'
  | 'unavailable';

export interface TrustMeta {
  verificationLevel?: VerificationLevel;
  verificationStatus?: string;
  priceLabel?: string;
  sourceName?: string;
  lastChecked?: string;
}

export interface TripParams {
  origin: string;
  destination: string;
  month: string;
  days: number;
  travelers: number;
  budgetTier: BudgetTier;
  diet: DietPreference;
  interests: string[];
  startDate?: string;
  endDate?: string;
  travelerType?: TravelerGroupType;
  totalBudgetInr?: number;
}

/* ---------------- PART 1: CENTRAL TRIP COORDINATOR ---------------- */
export interface CoordinatorTaskItem {
  agentName: string;
  objective: string;
  keyInputsUsed: string[];
}

export interface CoordinatorAgentData {
  tripBrief: string;
  normalizedGroupSummary: string;
  missingInformation: string[];
  inconsistencies: string[];
  weatherAdvisory: {
    available: boolean;
    summary: string;
    verificationStatus: string;
  };
  taskDistribution: CoordinatorTaskItem[];
  consistencyNotes: string[];
  reliabilityNotice: string;
}

/* ---------------- PART 2: TRANSPORTATION INTELLIGENCE ---------------- */
export interface IntercityTransportOption extends TrustMeta {
  mode: string;
  routeTitle: string;
  estimatedFareRangeInr: string;
  duration: string;
  tips: string;
}

export interface LocalTransportOption extends TrustMeta {
  name: string;
  estimatedPriceRangeInr: string;
  notes: string;
}

export interface BusRouteItem extends TrustMeta {
  operatorType: string;
  routeSummary: string;
  boardingPoints: string;
  droppingPoints: string;
  duration: string;
  estimatedFareRangeInr: string;
  notes: string;
}

export interface TrainRouteItem extends TrustMeta {
  trainServiceType: string;
  routeSummary: string;
  classesAvailable: string;
  stationConnectivity: string;
  scheduleNote: string;
  duration: string;
  estimatedFareRangeInr: string;
}

export interface FlightRouteItem extends TrustMeta {
  airlineCategory: string;
  airportRoute: string;
  connectionType: string;
  duration: string;
  estimatedFareRangeInr: string;
  notes: string;
}

export interface RoadTravelDetails extends TrustMeta {
  available: boolean;
  primaryHighway: string;
  distanceKm: string;
  estimatedDuration: string;
  estimatedFuelCostInr: string;
  estimatedTollInr: string;
  taxiVsSelfDrive: string;
  notes: string;
}

export interface LocalTransportSuite {
  metroOrLocalTrain: {
    available: boolean;
    estimatedPriceRangeInr: string;
    notes: string;
    verificationStatus: string;
  };
  localBus: {
    available: boolean;
    estimatedPriceRangeInr: string;
    notes: string;
    verificationStatus: string;
  };
  autoRickshaw: {
    available: boolean;
    estimatedPriceRangeInr: string;
    notes: string;
    verificationStatus: string;
  };
  taxiAndCab: {
    available: boolean;
    estimatedPriceRangeInr: string;
    notes: string;
    verificationStatus: string;
  };
  lastMileConnectivity: {
    summary: string;
    estimatedPriceRangeInr: string;
    verificationStatus: string;
  };
}

export interface TransportComparisonRow {
  mode: string;
  estimatedTotalCostInr: string;
  duration: string;
  transfers: string;
  convenience: string;
  informationReliability: string;
  notes: string;
}

export interface TransportComparisonSummary {
  rows: TransportComparisonRow[];
  mostEconomical: string;
  fastest: string;
  mostConvenient: string;
  winnerDeclared: boolean;
  comparisonNote: string;
}

export interface TransportAgentData {
  intercity: IntercityTransportOption[];
  local: LocalTransportOption[];
  bus?: {
    available: boolean;
    statusNote: string;
    routes: BusRouteItem[];
    subAgentsUsed?: string[];
  };
  train?: {
    available: boolean;
    statusNote: string;
    routes: TrainRouteItem[];
    subAgentsUsed?: string[];
  };
  flight?: {
    available: boolean;
    statusNote: string;
    nearestAirports: string;
    routes: FlightRouteItem[];
    subAgentsUsed?: string[];
  };
  road?: RoadTravelDetails;
  localModes?: LocalTransportSuite;
  comparison?: TransportComparisonSummary;
  partialFailures?: string[];
}

/* ---------------- PART 3: ACCOMMODATION INTELLIGENCE ---------------- */
export type StayCategory = 'Budget' | 'Mid-range' | 'Premium' | 'Hostel' | 'Homestay';

export interface StayOption extends TrustMeta {
  name: string;
  area: string;
  estimatedPricePerNightInr: string;
  pros: string[];
  cons: string[];
  category?: StayCategory;
  distanceFromAttractions?: string;
  amenities?: string[];
  safetyAndSuitability?: string;
}

export interface StayAgentData {
  budget: StayOption[];
  midRange: StayOption[];
  luxury: StayOption[];
  hostels?: StayOption[];
  homestays?: StayOption[];
  priceComparisonSummary?: string;
  locationConnectivitySummary?: string;
  safetyAdvisory?: string;
}

/* ---------------- PART 4: FOOD INTELLIGENCE ---------------- */
export type FoodCategory =
  | 'Budget-friendly'
  | 'Street Food'
  | 'Cafe'
  | 'Family-friendly'
  | 'Vegetarian'
  | 'Regional';

export interface DishItem extends TrustMeta {
  name: string;
  dietTag: string;
  estimatedPriceRangeInr: string;
  description: string;
  regionalOrigin?: string;
}

export interface RestaurantItem extends TrustMeta {
  name: string;
  area: string;
  estimatedPricePerPersonInr: string;
  whatToOrder: string;
  notes: string;
  category?: FoodCategory;
  distanceFromCenter?: string;
  dietSuitability?: string;
}

export interface FoodAgentData {
  famousDishes: DishItem[];
  restaurants: RestaurantItem[];
  streetFood?: RestaurantItem[];
  cafes?: RestaurantItem[];
  familyFriendly?: RestaurantItem[];
  vegetarianOptions?: RestaurantItem[];
  dailyFoodBudgetEstimateInr?: string;
  regionalSpecialtiesSummary?: string;
}

/* ---------------- PART 5: TOURIST ATTRACTIONS INTELLIGENCE ---------------- */
export type AttractionFilterTag =
  | 'Free'
  | 'Paid'
  | 'Nature'
  | 'History'
  | 'Culture'
  | 'Adventure'
  | 'Family-friendly'
  | 'Less crowded';

export interface PlaceItem extends TrustMeta {
  name: string;
  entryFeeInr: string;
  bestTimeToVisit: string;
  timeNeeded: string;
  description: string;
  categoryTags?: AttractionFilterTag[];
  subAgentCategory?: string;
  openingHours?: string;
  openingHoursStatus?: string;
  distanceAndAccessibility?: string;
  crowdLevel?: string;
  approxMapCoords?: {
    x: number;
    y: number;
    zone: string;
  };
}

export interface PlacesAgentData {
  majorAttractions: PlaceItem[];
  hiddenGems: PlaceItem[];
  openingHoursAdvisory?: string;
  accessibilityOverview?: string;
}

/* ---------------- PART 6: SMART ITINERARY GENERATOR ---------------- */
export interface ItineraryStop extends TrustMeta {
  timeOfVisit: string;
  attraction: string;
  estimatedTimeRequired: string;
  distanceToNext: string;
  suggestedTransport: string;
  estimatedActivityCostInr: string;
  mealBreak: string;
  alternativeActivity: string;
}

export interface ItineraryDay {
  dayNumber: number;
  dayTitle: string;
  morning: string;
  afternoon: string;
  evening: string;
  routeOptimizationNote?: string;
  weatherNote?: string;
  conflictCheckNote?: string;
  estimatedDayCostInr?: string;
  stops?: ItineraryStop[];
}

export interface ItineraryAgentData {
  days: ItineraryDay[];
  routeOptimizationSummary?: string;
  conflictDetectionSummary?: string;
  weatherPlanningNote?: string;
}

/* ---------------- PART 7: SMART BUDGET MANAGEMENT ---------------- */
export interface BudgetBreakdownLine {
  category: string;
  details: string;
  estimatedCostRangeInr: string;
  minimumInr?: string;
  expectedInr?: string;
  higherInr?: string;
  verificationStatus?: string;
}

export interface BudgetTierPlan {
  tierName: 'Budget' | 'Comfortable' | 'Premium';
  estimatedTotalRangeInr: string;
  estimatedMidpointInr: number;
  perTravelerRangeInr: string;
  dailyAverageRangeInr: string;
  bufferNote: string;
  breakdown: BudgetBreakdownLine[];
}

export interface BudgetSavingSuggestion {
  area: string;
  potentialSavingInr: string;
  tip: string;
}

export interface BudgetAgentData {
  recommendedTier: 'Budget' | 'Comfortable' | 'Premium';
  tiers: BudgetTierPlan[];
  travelerGroupType?: TravelerGroupType;
  userTargetBudgetInr?: number;
  minimumEstimateInr?: string;
  expectedEstimateInr?: string;
  higherCostEstimateInr?: string;
  budgetRemainingLabel?: string;
  assumptions?: string[];
  suggestedSavings?: BudgetSavingSuggestion[];
}

export interface TripSimulationData {
  coordinator?: CoordinatorAgentData | null;
  transport: TransportAgentData | null;
  stay: StayAgentData | null;
  food: FoodAgentData | null;
  places: PlacesAgentData | null;
  itinerary: ItineraryAgentData | null;
  budget: BudgetAgentData | null;
}

export type AgentStatus = 'idle' | 'loading' | 'success' | 'empty' | 'error';

export interface AgentTabState {
  status: AgentStatus;
  error?: string;
  partialWarning?: string;
  cached?: boolean;
}

export type AgentsStateMap = Record<AgentTabId, AgentTabState>;

export interface TripPlan {
  id?: string;
  title: string;
  origin: string;
  destination: string;
  month: string;
  days: number;
  travelers: number;
  budgetTier: BudgetTier;
  diet: DietPreference;
  interests: string[];
  startDate?: string;
  endDate?: string;
  travelerType?: TravelerGroupType;
  totalBudgetInr?: number;
  estimatedTotalInr: number;
  estimatedTotalLabel: string;
  summaryText: string;
  imageKey: ImageKey;
  simulationData: TripSimulationData;
  isCurated?: boolean;
  createdAtMs?: number;
  updatedAtMs?: number;
}

/* ---------------- ADVANCED TRAVEL INTELLIGENCE MODULES ---------------- */
export type MapPointCategory =
  | 'origin'
  | 'destination'
  | 'stay'
  | 'food'
  | 'attraction'
  | 'station';

export interface GeocodeLookupItem {
  id: string;
  label: string;
  query: string;
  category: MapPointCategory;
  subtitle?: string;
  dayNumber?: number;
  priceHint?: string;
}

export interface GeocodedMapPoint extends GeocodeLookupItem {
  lat: number | null;
  lng: number | null;
  formattedAddress?: string;
  placeId?: string;
  verificationStatus: 'verified_osm' | 'unverified';
  sourceLabel: string;
}

export interface WeatherDayForecast {
  date: string;
  tempMinC: number;
  tempMaxC: number;
  precipProbabilityPct: number | null;
  windMaxKmh: number | null;
  weatherCode: number;
  conditionLabel: string;
  disruptionRisk: 'Low' | 'Moderate' | 'High';
  disruptionNote: string;
}

export interface WeatherIntelResponse {
  destination: string;
  resolvedLocationName: string | null;
  lat: number | null;
  lng: number | null;
  liveForecastAvailable: boolean;
  sourceName: string;
  lastChecked: string;
  reasonIfUnavailable?: string;
  forecastUncertaintyNote: string;
  dailyForecast: WeatherDayForecast[];
  disruptionAlerts: string[];
}

export type PlanBTriggerType =
  | 'transport-unavailable'
  | 'stay-over-budget'
  | 'attraction-closed'
  | 'itinerary-impractical';

export interface PlanBItem {
  id: string;
  triggerType: PlanBTriggerType;
  triggerLabel: string;
  originalRecommendation: string;
  originalCostInr: number | null;
  originalCostLabel: string;
  alternativeRecommendation: string;
  alternativeCostInr: number | null;
  alternativeCostLabel: string;
  costDifferenceInr: number | null;
  costDifferenceLabel: string;
  rationale: string;
  verificationStatus: string;
}

export interface PlanBResponseData {
  summary: string;
  items: PlanBItem[];
  sourceNote: string;
}

export interface GroupMemberProfile {
  id: string;
  name: string;
  maxBudgetInr: number;
  diet: DietPreference | 'Flexible';
  pace: 'Relaxed' | 'Balanced' | 'Packed';
  interests: string[];
}

export interface PackingChecklistItem {
  id: string;
  category: 'Documents & Essentials' | 'Clothing' | 'Weather Protection' | 'Health & Hygiene' | 'Tech & Power' | 'Activity & Stay Gear';
  label: string;
  reason: string;
  checked: boolean;
  isCustom?: boolean;
}

export type ExpenseCategory =
  | 'Transport'
  | 'Accommodation'
  | 'Food'
  | 'Attractions'
  | 'Local Transit'
  | 'Shopping & Misc';

export interface ExpenseEntry {
  id: string;
  title: string;
  category: ExpenseCategory;
  amountInr: number;
  dayNumber: number;
  paidBy?: string;
  createdAtMs: number;
}

export interface VerifiedHiddenGemLink {
  title: string;
  summary: string;
  sourceUrl: string;
  sourceName: string;
  distanceMeters?: number;
  lat?: number;
  lng?: number;
  verificationStatus: 'Verified Source Link' | 'AI Estimate (Unverified)';
}

export interface EmergencyContactItem {
  service: string;
  number: string;
  notes: string;
  officialSource: string;
}

export interface SafetyAdvisoryLink {
  label: string;
  url: string;
  issuer: string;
}

export interface TravelSafetyResponse {
  destination: string;
  countryCode: string | null;
  countryName: string | null;
  emergencyNumbersVerified: boolean;
  emergencyContacts: EmergencyContactItem[];
  unverifiedWarning?: string;
  liveAdvisoryAvailable: boolean;
  liveAdvisoryScore?: number;
  liveAdvisoryMessage?: string;
  liveAdvisorySource?: string;
  officialAdvisoryLinks: SafetyAdvisoryLink[];
  localSafetyGuidance: string[];
  lastChecked: string;
}

/* ---------------- FIVE TRAVEL INTELLIGENCE DASHBOARD MODULES ---------------- */
export interface OptimisedStopDetail {
  name: string;
  slot: 'Morning' | 'Afternoon' | 'Evening';
  timeWindowNote: string;
  visitDuration: string;
  openingHoursStatus: string;
  coordsVerified: boolean;
  lat: number | null;
  lng: number | null;
  legFromPreviousKm: number | null;
}

export interface BacktrackingAlert {
  id: string;
  severity: 'High' | 'Moderate';
  dayContext: string;
  issueSummary: string;
  suggestedFix: string;
  estimatedKmSaved: number | null;
}

export interface ScheduleOptimiserResult {
  destination: string;
  originalDays: ItineraryDay[];
  optimisedDays: ItineraryDay[];
  dayStopsBreakdown: Array<{
    dayNumber: number;
    originalRouteKm: number | null;
    optimisedRouteKm: number | null;
    stops: OptimisedStopDetail[];
  }>;
  backtrackingAlerts: BacktrackingAlert[];
  totalOriginalDistanceKm: number | null;
  totalOptimisedDistanceKm: number | null;
  distanceSavedKm: number | null;
  verifiedLocationsCount: number;
  totalTrackedLocations: number;
  unverifiedLocations: string[];
  hasChangesSuggested: boolean;
  optimizationSummary: string;
  methodologyNote: string;
  aiReviewNote?: string;
  generatedAt: string;
}

export interface HotelAttractionDistance {
  attractionName: string;
  distanceKm: number | null;
  verified: boolean;
}

export interface HotelNearbyFacility {
  name: string;
  category: string;
  distanceMeters: number;
  sourceName: string;
}

export interface HotelIntelligenceProperty {
  id: string;
  name: string;
  category: StayCategory;
  area: string;
  estimatedPricePerNightInr: string;
  nightlyMidpointInr: number;
  priceStatusLabel: string;
  coordsVerified: boolean;
  coordSourceLabel: string;
  lat: number | null;
  lng: number | null;
  distancesToAttractions: HotelAttractionDistance[];
  avgAttractionDistanceKm: number | null;
  stationName: string | null;
  distanceToStationKm: number | null;
  airportName: string | null;
  distanceToAirportKm: number | null;
  nearbyFacilitiesAvailable: boolean;
  nearbyFacilities: HotelNearbyFacility[];
  nearbyFacilitiesNote: string;
  pros: string[];
  cons: string[];
  connectivityAssessment: string;
}

export interface HotelIntelligenceResult {
  destination: string;
  properties: HotelIntelligenceProperty[];
  trackedAttractions: string[];
  stationReference: string | null;
  airportReference: string | null;
  comparisonNote: string;
  generatedAt: string;
}

export interface CrowdInsightItem {
  id: string;
  attractionName: string;
  categoryLabel: string;
  historicalPatternLabel: 'Historical / Seasonal Estimate';
  peakBusyWindows: string[];
  recommendedQuietWindows: string[];
  busyReason: string;
  alternativeSuggestion: string;
  liveCrowdAvailable: false;
  liveCrowdStatus: string;
}

export interface CrowdInsightsResult {
  destination: string;
  travelWindowLabel: string;
  seasonClassification: 'Peak Season (Estimated)' | 'Shoulder Season (Estimated)' | 'Off-Peak / Monsoon Window (Estimated)';
  liveCrowdFeedConnected: false;
  liveVsHistoricalNotice: string;
  items: CrowdInsightItem[];
  aiPatternNote?: string;
  generatedAt: string;
}

export interface SmartSavingsOpportunity {
  id: string;
  category: 'Transport' | 'Accommodation' | 'Food';
  currentOptionLabel: string;
  currentEstimatedCostInr: number;
  cheaperAlternativeLabel: string;
  alternativeEstimatedCostInr: number;
  estimatedSavingsInr: number;
  calculationBasis: string;
  comfortTradeoff: string;
  constraintsRespected: string[];
  verificationStatus: string;
}

export interface SmartSavingsResult {
  originalEstimatedTotalInr: number;
  totalPotentialSavingsInr: number;
  optimisedEstimatedTotalInr: number;
  savingsPercent: number;
  activeConstraints: string[];
  opportunities: SmartSavingsOpportunity[];
  noSafeSavingsNote?: string;
  methodologyNote: string;
  aiSavingsNote?: string;
  generatedAt: string;
}

export type BookingItemStatus =
  | 'Not started'
  | 'Needs verification'
  | 'Ready to book'
  | 'Booked';

export interface BookingPortalLink {
  label: string;
  url: string;
  portalType: 'Official Government / Operator' | 'Trusted Discovery Portal';
  note: string;
}

export interface BookingChecklistItem {
  id: string;
  category: 'Transport' | 'Accommodation' | 'Attractions';
  title: string;
  timingPriority: string;
  costEstimateLabel: string;
  defaultStatus: BookingItemStatus;
  verificationGuidance: string;
  officialLinks: BookingPortalLink[];
}

export interface BookingReadinessResult {
  destination: string;
  disclaimer: string;
  items: BookingChecklistItem[];
  generatedAt: string;
}

/* ---------------- AI DESTINATION DISCOVERY ENGINE ---------------- */
export type TravelPersonalityTrait =
  | 'Nature and mountains'
  | 'Beaches'
  | 'Adventure'
  | 'History and heritage'
  | 'Culture and spirituality'
  | 'Shopping and city exploration'
  | 'Relaxation'
  | 'Food and local experiences';

export type DiscoveryScope = 'Domestic' | 'International' | 'Either';

export interface TravelPersonalityProfile {
  personaTitle: string;
  profileSummary: string;
  dominantThemes: string[];
  idealTripPacing: string;
  rankingPriorities: string[];
  whatToAvoid: string;
  selectedTraits: TravelPersonalityTrait[];
  sourceLabel: string;
  generatedAt: string;
}

export interface DiscoveredDestinationCard {
  id: string;
  name: string;
  regionOrCountry: string;
  scope: 'Domestic' | 'International';
  imageKey: ImageKey;
  shortDescription: string;
  estimatedBudgetRangeInr: string;
  estimatedBudgetMidpointInr: number;
  withinStatedBudget: boolean;
  budgetDifferenceNote: string;
  suitableDurationLabel: string;
  recommendedDays: number;
  bestTravelMonths: string;
  distanceFromOriginKm: number | null;
  distanceVerificationLabel: string;
  estimatedTravelTime: string;
  personalityMatchReasons: string[];
  matchedThemes: string[];
  seasonalFitNote: string;
  highlights: string[];
  verificationStatus: string;
}

export interface DestinationDiscoveryResult {
  origin: string;
  budgetInr: number;
  days: number;
  month: string;
  travelers: number;
  scope: DiscoveryScope;
  mode: 'groq_ai' | 'reference_catalog';
  sourceAttribution: string;
  destinations: DiscoveredDestinationCard[];
  budgetGuidanceNote: string;
  generatedAt: string;
}

export interface AlternativeDestinationItem {
  id: string;
  name: string;
  regionOrCountry: string;
  imageKey: ImageKey;
  whySimilar: string;
  costDifferenceLabel: string;
  estimatedTotalCostInr: string;
  travelConvenience: string;
  experienceDifferences: string;
  verifiedDistanceFromOriginKm: number | null;
  distanceVerificationLabel: string;
  verificationStatus: string;
}

export interface AlternativeDestinationsResult {
  baseDestination: string;
  sourceAttribution: string;
  alternatives: AlternativeDestinationItem[];
  generatedAt: string;
}

export interface DestinationComparisonEntry {
  destination: string;
  regionOrCountry: string;
  imageKey: ImageKey;
  estimatedTotalTripCostInr: string;
  budgetFitLabel: string;
  distanceFromOriginKm: number | null;
  distanceVerificationLabel: string;
  estimatedTravelTime: string;
  accommodationOptions: string;
  majorAttractions: string[];
  localTransport: string;
  seasonalSuitability: string;
  travelConvenience: string;
  verificationNote: string;
}

export interface DestinationComparisonResult {
  origin: string;
  days: number;
  month: string;
  travelers: number;
  budgetInr: number;
  sourceAttribution: string;
  entries: DestinationComparisonEntry[];
  comparisonTakeaway: string;
  generatedAt: string;
}

export interface SeasonalTravelResult {
  destination: string;
  travelMonth: string;
  seasonClassification: 'Peak Season' | 'Shoulder Season' | 'Off-Season / Monsoon';
  historicalPatternLabel: 'Historical Seasonal Pattern (Estimated)';
  historicalWeatherSummary: string;
  monsoonAndWeatherRisks: string;
  peakVsOffSeasonNote: string;
  seasonalActivities: string[];
  travelAdvisories: string[];
  liveWeatherAvailable: boolean;
  liveWeatherWindowLabel: string;
  liveWeatherSummary: string;
  sourceAttribution: string;
  generatedAt: string;
}

export function clampString(value: string, maxLength: number, fallback = 'N/A'): string {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLength);
}

export function resolveImageKey(destination: string, themesHint = ''): ImageKey {
  const lower = `${destination} ${themesHint}`.toLowerCase();
  if (lower.includes('kashmir') || lower.includes('srinagar') || lower.includes('gulmarg')) return 'kashmir';
  if (lower.includes('goa') || lower.includes('panjim') || lower.includes('palolem')) return 'goa';
  if (lower.includes('darjeeling') || lower.includes('kalimpong')) return 'darjeeling';
  if (lower.includes('jaipur') || lower.includes('rajasthan') || lower.includes('udaipur')) return 'jaipur';
  if (lower.includes('kerala') || lower.includes('kochi') || lower.includes('munnar') || lower.includes('alleppey')) return 'kerala';
  if (/(beach|island|bali|phuket|krabi|maldives|andaman|pondicherry|gokarna|varkala|langkawi|coast|phuket|sri lanka|galle)/.test(lower)) {
    return 'beaches';
  }
  if (/(mountain|himalaya|manali|shimla|ladakh|leh|spiti|coorg|ooty|gangtok|sikkim|rishikesh|mussoorie|nepal|pokhara|bhutan|swiss|alps|valley)/.test(lower)) {
    return 'mountains';
  }
  if (/(heritage|fort|palace|temple|history|hampi|varanasi|agra|khajuraho|mysuru|madurai|kyoto|angkor|rome|cairo|petra|spirituality)/.test(lower)) {
    return 'heritage';
  }
  if (/(singapore|dubai|bangkok|tokyo|london|paris|kuala lumpur|hanoi|vietnam|istanbul|amsterdam|mumbai|delhi|bengaluru|shopping|city)/.test(lower)) {
    return 'cityscape';
  }
  return 'default';
}

export function formatInr(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return `₹${safe.toLocaleString('en-IN')}`;
}
