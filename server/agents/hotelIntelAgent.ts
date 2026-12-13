import {
  extractMidpointInrServer,
  fetchNearbyFacilitiesOsm,
  geocodePlaceReal,
  haversineKm,
} from '../lib/geoUtils.ts';

export interface HotelInputStay {
  name: string;
  area: string;
  estimatedPricePerNightInr: string;
  pros: string[];
  cons: string[];
  category?: 'Budget' | 'Mid-range' | 'Premium' | 'Hostel' | 'Homestay';
  verificationStatus?: string;
}

export interface HotelIntelInput {
  destination: string;
  stays: HotelInputStay[];
  attractions: string[];
  nearestAirportHint?: string;
}

export async function runHotelIntelAgent(input: HotelIntelInput) {
  const destination = input.destination.trim();
  const stays = (Array.isArray(input.stays) ? input.stays : []).slice(0, 9);
  const topAttractions = (Array.isArray(input.attractions) ? input.attractions : []).slice(0, 4);

  const cityName = destination.split(',')[0].trim();
  const railQuery = `${cityName} railway station`;
  const airportQuery =
    input.nearestAirportHint &&
    !input.nearestAirportHint.toLowerCase().includes('unavailable') &&
    !input.nearestAirportHint.toLowerCase().includes('unverified')
      ? `${input.nearestAirportHint.split(/[,(]/)[0].trim()} airport`
      : `${cityName} airport`;

  // Geocode anchor attractions + transit hubs in parallel
  const [attractionGeos, stationGeo, airportGeo] = await Promise.all([
    Promise.all(
      topAttractions.map(async (name) => {
        const clean = name.replace(/\(unverified[^)]*\)/gi, '').trim();
        const geo = await geocodePlaceReal(`${clean}, ${destination}`);
        return { name, geo };
      })
    ),
    geocodePlaceReal(railQuery),
    geocodePlaceReal(airportQuery),
  ]);

  const stationVerified = stationGeo.lat !== null && stationGeo.lng !== null;
  const airportVerified = airportGeo.lat !== null && airportGeo.lng !== null;

  // Geocode properties + fetch verified OSM nearby facilities
  const properties = await Promise.all(
    stays.map(async (stay, idx) => {
      const cleanName = stay.name.replace(/\(unverified[^)]*\)/gi, '').trim();
      const cleanArea = (stay.area || '').replace(/\(unverified[^)]*\)/gi, '').trim();
      // Prefer exact property + area, fall back to area + destination for generic unverified stays
      let geo = await geocodePlaceReal(
        cleanArea ? `${cleanName}, ${cleanArea}, ${destination}` : `${cleanName}, ${destination}`
      );
      if (geo.lat === null && cleanArea) {
        geo = await geocodePlaceReal(`${cleanArea}, ${destination}`);
      }

      const coordsVerified = geo.lat !== null && geo.lng !== null;

      const distancesToAttractions = attractionGeos.map(({ name, geo: aGeo }) => {
        if (coordsVerified && aGeo.lat !== null && aGeo.lng !== null) {
          return {
            attractionName: name,
            distanceKm: haversineKm(geo.lat!, geo.lng!, aGeo.lat, aGeo.lng),
            verified: true,
          };
        }
        return {
          attractionName: name,
          distanceKm: null,
          verified: false,
        };
      });

      const validDistances = distancesToAttractions
        .map((d) => d.distanceKm)
        .filter((d): d is number => typeof d === 'number');
      const avgAttractionDistanceKm =
        validDistances.length > 0
          ? Math.round((validDistances.reduce((a, b) => a + b, 0) / validDistances.length) * 10) /
            10
          : null;

      const distanceToStationKm =
        coordsVerified && stationVerified
          ? haversineKm(geo.lat!, geo.lng!, stationGeo.lat!, stationGeo.lng!)
          : null;

      const distanceToAirportKm =
        coordsVerified && airportVerified
          ? haversineKm(geo.lat!, geo.lng!, airportGeo.lat!, airportGeo.lng!)
          : null;

      const nearbyLookup = await fetchNearbyFacilitiesOsm(geo.lat, geo.lng, 1500);

      let connectivityAssessment = 'Connectivity cannot be scored precisely because exact area coordinates could not be verified.';
      if (coordsVerified) {
        const parts: string[] = [];
        if (avgAttractionDistanceKm !== null) {
          parts.push(
            avgAttractionDistanceKm <= 4
              ? `Central to key sights (~${avgAttractionDistanceKm} km avg straight-line)`
              : avgAttractionDistanceKm <= 12
              ? `Moderate transit distance to sights (~${avgAttractionDistanceKm} km avg)`
              : `Scenic or peripheral zone (~${avgAttractionDistanceKm} km avg to main sights — plan dedicated cabs)`
          );
        }
        if (distanceToStationKm !== null) {
          parts.push(`~${distanceToStationKm} km from ${cityName} rail hub`);
        }
        if (nearbyLookup.available) {
          parts.push(`${nearbyLookup.facilities.length} mapped OSM amenities within 1.5 km`);
        }
        connectivityAssessment = parts.join(' · ') || 'Area coordinates verified via geocoding.';
      }

      const midpoint = extractMidpointInrServer(stay.estimatedPricePerNightInr, 0);

      return {
        id: `hotel-intel-${idx}`,
        name: stay.name,
        category: stay.category || 'Mid-range',
        area: stay.area || destination,
        estimatedPricePerNightInr: stay.estimatedPricePerNightInr,
        nightlyMidpointInr: midpoint,
        priceStatusLabel: 'Estimated nightly rate (INR)',
        coordsVerified,
        coordSourceLabel: geo.sourceLabel,
        lat: geo.lat,
        lng: geo.lng,
        distancesToAttractions,
        avgAttractionDistanceKm,
        stationName: stationVerified ? `${cityName} Railway Hub` : null,
        distanceToStationKm,
        airportName: airportVerified ? airportQuery : null,
        distanceToAirportKm,
        nearbyFacilitiesAvailable: nearbyLookup.available,
        nearbyFacilities: nearbyLookup.facilities,
        nearbyFacilitiesNote: nearbyLookup.statusNote,
        pros: Array.isArray(stay.pros) ? stay.pros : [],
        cons: Array.isArray(stay.cons) ? stay.cons : [],
        connectivityAssessment,
      };
    })
  );

  return {
    destination,
    properties,
    trackedAttractions: topAttractions,
    stationReference: stationVerified ? `${cityName} Railway Hub` : null,
    airportReference: airportVerified ? airportQuery : null,
    comparisonNote:
      'Distances are real straight-line (Haversine) measurements from verified coordinates; road driving distances are typically 20–45% longer depending on terrain. Nearby facilities come strictly from OpenStreetMap Overpass when mapped.',
    generatedAt: new Date().toISOString(),
  };
}
