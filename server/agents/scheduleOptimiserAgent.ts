import {
  executeStructuredAgentCall,
  getAiClient,
  type Schema,
  Type,
} from '../groqClient.ts';
import { geocodePlaceReal, haversineKm } from '../lib/geoUtils.ts';
import { SHARED_TRUST_RULES } from '../types.ts';

export interface ScheduleInputPlace {
  name: string;
  bestTimeToVisit?: string;
  openingHours?: string;
  openingHoursStatus?: string;
  timeNeeded?: string;
  description?: string;
}

export interface ScheduleInputDay {
  dayNumber: number;
  dayTitle: string;
  morning: string;
  afternoon: string;
  evening: string;
  routeOptimizationNote?: string;
  estimatedDayCostInr?: string;
}

export interface ScheduleOptimiserInput {
  destination: string;
  days: ScheduleInputDay[];
  places: ScheduleInputPlace[];
  useAi?: boolean;
}

interface GeocodedStop {
  name: string;
  lat: number | null;
  lng: number | null;
  verified: boolean;
  preferredSlot: 'Morning' | 'Afternoon' | 'Evening';
  bestTimeLabel: string;
  visitDuration: string;
  openingHoursStatus: string;
}

function inferPreferredSlot(place: ScheduleInputPlace): 'Morning' | 'Afternoon' | 'Evening' {
  const txt = `${place.bestTimeToVisit || ''} ${place.openingHours || ''} ${place.name}`.toLowerCase();
  if (/sunset|evening|night|aarti|bazaar|night market|dinner|cruise/.test(txt)) {
    return 'Evening';
  }
  if (/morning|sunrise|early|06:|07:|08:|09:|gondola|garden|temple/.test(txt)) {
    return 'Morning';
  }
  return 'Afternoon';
}

function cleanPlaceQuery(name: string): string {
  return name.replace(/\(unverified[^)]*\)/gi, '').trim();
}

function findMatchingStopsInDay(day: ScheduleInputDay, catalog: GeocodedStop[]): GeocodedStop[] {
  const haystack = `${day.dayTitle} ${day.morning} ${day.afternoon} ${day.evening}`.toLowerCase();
  const matched: Array<{ stop: GeocodedStop; pos: number }> = [];

  for (const stop of catalog) {
    const clean = cleanPlaceQuery(stop.name).toLowerCase();
    const tokens = clean
      .split(/[\s,/&()-]+/)
      .filter((w) => w.length >= 4 && !['lake', 'garden', 'park', 'fort', 'palace', 'valley', 'temple', 'market', 'beach', 'point'].includes(w));
    const searchKey = tokens[0] || clean.slice(0, 12);
    if (!searchKey || searchKey.length < 3) continue;
    const pos = haystack.indexOf(searchKey);
    if (pos >= 0) {
      matched.push({ stop, pos });
    }
  }

  matched.sort((a, b) => a.pos - b.pos);
  return matched.map((m) => m.stop);
}

function computeRouteKm(stops: GeocodedStop[]): number | null {
  const verified = stops.filter((s) => s.verified && s.lat !== null && s.lng !== null);
  if (verified.length < 2) return null;
  let total = 0;
  for (let i = 1; i < verified.length; i++) {
    total += haversineKm(
      verified[i - 1].lat!,
      verified[i - 1].lng!,
      verified[i].lat!,
      verified[i].lng!
    );
  }
  return Math.round(total * 10) / 10;
}

function orderStopsNearestNeighbor(stops: GeocodedStop[]): GeocodedStop[] {
  if (stops.length <= 2) return [...stops];
  const remaining = [...stops];
  // Start with morning-preferred stop if available
  const startIdx = remaining.findIndex((s) => s.preferredSlot === 'Morning');
  const ordered: GeocodedStop[] = [remaining.splice(startIdx >= 0 ? startIdx : 0, 1)[0]];

  while (remaining.length > 0) {
    const last = ordered[ordered.length - 1];
    let bestIdx = 0;
    let bestDist = Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const candidate = remaining[i];
      if (last.verified && candidate.verified && last.lat !== null && candidate.lat !== null) {
        const d = haversineKm(last.lat, last.lng!, candidate.lat, candidate.lng!);
        // Slight penalty if placing an evening attraction first when non-evening exists
        const slotPenalty = candidate.preferredSlot === 'Evening' && ordered.length === 1 ? 8 : 0;
        if (d + slotPenalty < bestDist) {
          bestDist = d + slotPenalty;
          bestIdx = i;
        }
      }
    }
    ordered.push(remaining.splice(bestIdx, 1)[0]);
  }
  return ordered;
}

function buildSlotText(stop: GeocodedStop | undefined, fallbackText: string, slotLabel: string): string {
  if (!stop) return fallbackText;
  const durationNote = stop.visitDuration ? ` (${stop.visitDuration})` : '';
  const windowNote = stop.bestTimeLabel ? ` · Best: ${stop.bestTimeLabel}` : '';
  return `Visit ${stop.name}${durationNote}${windowNote}. Aligns ${slotLabel.toLowerCase()} timing with nearby stops to prevent cross-town backtracking.`;
}

const AI_SCHEDULE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    aiReviewNote: { type: Type.STRING },
    timingAdvice: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: ['aiReviewNote', 'timingAdvice'],
};

export async function runScheduleOptimiserAgent(input: ScheduleOptimiserInput) {
  const destination = input.destination.trim();
  const originalDays = Array.isArray(input.days) ? input.days : [];
  const rawPlaces = Array.isArray(input.places) ? input.places.slice(0, 12) : [];

  // Geocode unique places in parallel batches (reusing shared cache)
  const geocodedCatalog: GeocodedStop[] = await Promise.all(
    rawPlaces.map(async (p) => {
      const cleanName = cleanPlaceQuery(p.name);
      const geo = await geocodePlaceReal(`${cleanName}, ${destination}`);
      return {
        name: p.name,
        lat: geo.lat,
        lng: geo.lng,
        verified: geo.lat !== null && geo.lng !== null,
        preferredSlot: inferPreferredSlot(p),
        bestTimeLabel: p.bestTimeToVisit || 'Daytime',
        visitDuration: p.timeNeeded || '1.5 – 2 hours (estimated)',
        openingHoursStatus:
          p.openingHours || p.openingHoursStatus || 'Opening hours unverified — confirm locally',
      };
    })
  );

  const verifiedCount = geocodedCatalog.filter((c) => c.verified).length;
  const unverifiedLocations = geocodedCatalog.filter((c) => !c.verified).map((c) => c.name);

  // Track original day stop assignments
  const dayAssignments = originalDays.map((day) => ({
    day,
    stops: findMatchingStopsInDay(day, geocodedCatalog),
  }));

  const backtrackingAlerts: Array<{
    id: string;
    severity: 'High' | 'Moderate';
    dayContext: string;
    issueSummary: string;
    suggestedFix: string;
    estimatedKmSaved: number | null;
  }> = [];

  // 1. Detect cross-day corridor bouncing (Day A -> far Day B -> back near Day A on Day C)
  const centroids = dayAssignments.map((da) => {
    const valid = da.stops.filter((s) => s.verified && s.lat !== null && s.lng !== null);
    if (valid.length === 0) return null;
    const lat = valid.reduce((sum, s) => sum + s.lat!, 0) / valid.length;
    const lng = valid.reduce((sum, s) => sum + s.lng!, 0) / valid.length;
    return { dayNumber: da.day.dayNumber, lat, lng, firstPlace: valid[0].name };
  });

  for (let i = 0; i < centroids.length - 2; i++) {
    const a = centroids[i];
    const b = centroids[i + 1];
    const c = centroids[i + 2];
    if (!a || !b || !c) continue;
    const dAB = haversineKm(a.lat, a.lng, b.lat, b.lng);
    const dBC = haversineKm(b.lat, b.lng, c.lat, c.lng);
    const dAC = haversineKm(a.lat, a.lng, c.lat, c.lng);
    if (dAB > 12 && dBC > 12 && dAC < dAB * 0.65) {
      const estSaved = Math.round((dAB + dBC - (dAC + dBC)) * 10) / 10;
      backtrackingAlerts.push({
        id: `cross-day-${a.dayNumber}-${c.dayNumber}`,
        severity: 'High',
        dayContext: `Days ${a.dayNumber} → ${b.dayNumber} → ${c.dayNumber}`,
        issueSummary: `Cross-day corridor bounce detected: Day ${a.dayNumber} (${a.firstPlace}) moves ${dAB} km toward ${b.firstPlace} on Day ${b.dayNumber}, then doubles back within ${dAC} km of Day ${a.dayNumber} on Day ${c.dayNumber}.`,
        suggestedFix: `Cluster Day ${c.dayNumber} sights alongside Day ${a.dayNumber} before relocating to ${b.firstPlace}.`,
        estimatedKmSaved: estSaved > 0 ? estSaved : Math.round(dAB * 0.4 * 10) / 10,
      });
    }
  }

  // 2. Analyze each day intra-day ordering + timing windows
  let totalOriginalKm = 0;
  let totalOptimisedKm = 0;
  let trackedRouteDays = 0;
  const optimisedDays: ScheduleInputDay[] = [];
  const dayStopsBreakdown: Array<{
    dayNumber: number;
    originalRouteKm: number | null;
    optimisedRouteKm: number | null;
    stops: Array<{
      name: string;
      slot: 'Morning' | 'Afternoon' | 'Evening';
      timeWindowNote: string;
      visitDuration: string;
      openingHoursStatus: string;
      coordsVerified: boolean;
      lat: number | null;
      lng: number | null;
      legFromPreviousKm: number | null;
    }>;
  }> = [];

  // Rebalance middle days if a strong cross-day bounce exists (never touch Day 1 arrival or last Day departure)
  const workingAssignments = dayAssignments.map((d) => ({
    day: { ...d.day },
    stops: [...d.stops],
  }));

  if (backtrackingAlerts.length > 0 && workingAssignments.length >= 4) {
    // Group middle day stops (Day 2 .. Day N-1) geographically by latitude+longitude sort
    const middleIndices = workingAssignments
      .map((_, idx) => idx)
      .filter((idx) => idx >= 1 && idx < workingAssignments.length - 1);
    const middleStops = middleIndices.flatMap((idx) => workingAssignments[idx].stops);
    const uniqueStopsMap = new Map<string, GeocodedStop>();
    for (const st of middleStops) {
      uniqueStopsMap.set(st.name, st);
    }
    const dedupedMiddle = Array.from(uniqueStopsMap.values());
    if (dedupedMiddle.length >= 2) {
      const sortedGeo = orderStopsNearestNeighbor(dedupedMiddle);
      const perDay = Math.max(1, Math.ceil(sortedGeo.length / middleIndices.length));
      middleIndices.forEach((dayIdx, offset) => {
        workingAssignments[dayIdx].stops = sortedGeo.slice(offset * perDay, (offset + 1) * perDay);
      });
    }
  }

  for (let idx = 0; idx < workingAssignments.length; idx++) {
    const orig = dayAssignments[idx];
    const work = workingAssignments[idx];
    const origKm = computeRouteKm(orig.stops);
    const optimisedStops = orderStopsNearestNeighbor(work.stops);
    const optKm = computeRouteKm(optimisedStops);

    const sequenceChanged =
      optimisedStops.map((s) => s.name).join('|') !== orig.stops.map((s) => s.name).join('|');

    if (origKm !== null && optKm !== null) {
      trackedRouteDays += 1;
      totalOriginalKm += origKm;
      totalOptimisedKm += Math.min(origKm, optKm);
      if (origKm - optKm >= 1.5) {
        backtrackingAlerts.push({
          id: `intra-day-${orig.day.dayNumber}`,
          severity: origKm - optKm >= 8 ? 'High' : 'Moderate',
          dayContext: `Day ${orig.day.dayNumber}`,
          issueSummary: `Intra-day zig-zagging covers ~${origKm} km between tracked sights instead of nearest-neighbor order (~${optKm} km).`,
          suggestedFix: `Reorder Day ${orig.day.dayNumber} stops sequentially: ${optimisedStops
            .map((s) => s.name)
            .join(' → ')}.`,
          estimatedKmSaved: Math.round((origKm - optKm) * 10) / 10,
        });
      }
    }

    // Check morning/evening window alignment on Day
    const eveningSpot = optimisedStops.find((s) => s.preferredSlot === 'Evening');
    const morningSpot = optimisedStops.find((s) => s.preferredSlot === 'Morning');
    const afternoonSpot = optimisedStops.find(
      (s) => s !== morningSpot && s !== eveningSpot
    );

    // Check if original text put a sunset/evening spot in morning
    if (eveningSpot && orig.day.morning.toLowerCase().includes(cleanPlaceQuery(eveningSpot.name).split(' ')[0].toLowerCase())) {
      backtrackingAlerts.push({
        id: `timing-day-${orig.day.dayNumber}`,
        severity: 'Moderate',
        dayContext: `Day ${orig.day.dayNumber} Timing`,
        issueSummary: `${eveningSpot.name} is best visited in the evening/sunset (${eveningSpot.bestTimeLabel}), but appears in the morning block.`,
        suggestedFix: `Shift ${eveningSpot.name} to Evening and anchor Morning with ${
          morningSpot?.name || 'an early-opening attraction'
        }.`,
        estimatedKmSaved: null,
      });
    }

    const isArrivalOrDeparture = idx === 0 || idx === workingAssignments.length - 1;
    const reorderedChangedThisDay = sequenceChanged || (origKm !== null && optKm !== null && origKm - optKm >= 1.5);

    optimisedDays.push({
      ...orig.day,
      morning:
        !isArrivalOrDeparture && reorderedChangedThisDay && morningSpot
          ? buildSlotText(morningSpot, orig.day.morning, 'Morning')
          : orig.day.morning,
      afternoon:
        !isArrivalOrDeparture && reorderedChangedThisDay && afternoonSpot
          ? buildSlotText(afternoonSpot, orig.day.afternoon, 'Afternoon')
          : orig.day.afternoon,
      evening:
        !isArrivalOrDeparture && reorderedChangedThisDay && eveningSpot
          ? buildSlotText(eveningSpot, orig.day.evening, 'Evening')
          : orig.day.evening,
      routeOptimizationNote:
        reorderedChangedThisDay && optKm !== null
          ? `Optimised cluster (~${optKm} km tracked leg distance; reduces backtracking).`
          : orig.day.routeOptimizationNote ||
            'Sequence already follows logical arrival/cluster order.',
    });

    const mappedStops = optimisedStops.map((s, sIdx) => {
      const prev = sIdx > 0 ? optimisedStops[sIdx - 1] : null;
      const legKm =
        prev && prev.verified && s.verified && prev.lat !== null && s.lat !== null
          ? haversineKm(prev.lat, prev.lng!, s.lat, s.lng!)
          : null;
      return {
        name: s.name,
        slot: s.preferredSlot,
        timeWindowNote: s.bestTimeLabel,
        visitDuration: s.visitDuration,
        openingHoursStatus: s.openingHoursStatus,
        coordsVerified: s.verified,
        lat: s.lat,
        lng: s.lng,
        legFromPreviousKm: legKm,
      };
    });

    dayStopsBreakdown.push({
      dayNumber: orig.day.dayNumber,
      originalRouteKm: origKm,
      optimisedRouteKm: optKm !== null && origKm !== null ? Math.min(origKm, optKm) : optKm,
      stops: mappedStops,
    });
  }

  const totalOrigRounded = trackedRouteDays > 0 ? Math.round(totalOriginalKm * 10) / 10 : null;
  const totalOptRounded = trackedRouteDays > 0 ? Math.round(totalOptimisedKm * 10) / 10 : null;
  const savedKm =
    totalOrigRounded !== null && totalOptRounded !== null
      ? Math.max(0, Math.round((totalOrigRounded - totalOptRounded) * 10) / 10)
      : null;

  let aiReviewNote: string | undefined;
  if (input.useAi) {
    const ai = getAiClient();
    if (ai) {
      const prompt = [
        `Destination: ${destination}`,
        `Original days:\n${originalDays
          .map((d) => `Day ${d.dayNumber}: ${d.morning} | ${d.afternoon} | ${d.evening}`)
          .join('\n')}`,
        `Backtracking alerts detected:\n${
          backtrackingAlerts.length > 0
            ? backtrackingAlerts.map((a) => `- ${a.dayContext}: ${a.issueSummary}`).join('\n')
            : 'No major geographic backtracking found.'
        }`,
        `Provide a concise, grounded 2-sentence schedule review and 2-3 practical timing tips respecting opening hours without inventing live data.`,
      ].join('\n\n');

      const aiRes = await executeStructuredAgentCall<{
        aiReviewNote: string;
        timingAdvice: string[];
      }>({
        ai,
        agentLabel: 'Schedule Optimiser Review',
        systemInstruction: `${SHARED_TRUST_RULES}\nNever invent exact opening hours if uncertain — label opening-hour checks as "verify locally".`,
        prompt,
        schema: AI_SCHEDULE_SCHEMA,
      });
      aiReviewNote = `${aiRes.data.aiReviewNote} ${
        aiRes.data.timingAdvice?.length ? aiRes.data.timingAdvice.join(' · ') : ''
      }`.trim();
    }
  }

  const hasChangesSuggested = backtrackingAlerts.length > 0 || (savedKm !== null && savedKm >= 1.5);

  return {
    destination,
    originalDays,
    optimisedDays,
    dayStopsBreakdown,
    backtrackingAlerts,
    totalOriginalDistanceKm: totalOrigRounded,
    totalOptimisedDistanceKm: totalOptRounded,
    distanceSavedKm: savedKm,
    verifiedLocationsCount: verifiedCount,
    totalTrackedLocations: geocodedCatalog.length,
    unverifiedLocations,
    hasChangesSuggested,
    optimizationSummary: hasChangesSuggested
      ? `Found ${backtrackingAlerts.length} route or timing optimisation${
          backtrackingAlerts.length === 1 ? '' : 's'
        }${savedKm && savedKm > 0 ? ` saving ~${savedKm} km of straight-line transit hops` : ''}. Review changes side-by-side below and choose Accept or Reject.`
      : 'Your current itinerary already clusters attractions logically with minimal cross-town backtracking. You can still inspect verified stop distances and time windows below.',
    methodologyNote:
      'Distances use real straight-line Haversine calculations from verified Google/OpenStreetMap coordinates only. Actual road travel time varies by terrain and traffic; unverified stops are excluded from km totals.',
    ...(aiReviewNote ? { aiReviewNote } : {}),
    generatedAt: new Date().toISOString(),
  };
}
