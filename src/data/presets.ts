import type { ImageKey, TripPlan } from '../types/trip';

export const IMAGE_ASSETS: Record<ImageKey | 'hero', string> = {
  hero: '/src/assets/images/hero_travel_india_1796920384610.jpg',
  kashmir: '/src/assets/images/dest_kashmir_1796920384920.jpg',
  goa: '/src/assets/images/dest_goa_1796920385070.jpg',
  darjeeling: '/src/assets/images/dest_darjeeling_1796920384927.jpg',
  jaipur: '/src/assets/images/dest_jaipur_1796920385516.jpg',
  kerala: '/src/assets/images/dest_kerala_1796920385296.jpg',
  mountains: '/src/assets/images/dest_mountain_peaks_1796998195218.jpg',
  beaches: '/src/assets/images/dest_tropical_coast_1796998195628.jpg',
  heritage: '/src/assets/images/dest_cultural_heritage_1796998196126.jpg',
  cityscape: '/src/assets/images/dest_global_skyline_1796998197471.jpg',
  default: '/src/assets/images/hero_travel_india_1796920384610.jpg',
};

export interface PopularDestinationCard {
  id: string;
  name: string;
  daysLabel: string;
  tagline: string;
  imageKey: ImageKey;
  trip: TripPlan;
}

export const KASHMIR_TRIP: TripPlan = {
  id: 'curated-kashmir',
  title: 'Bengaluru → Kashmir Valley',
  origin: 'Bengaluru',
  destination: 'Kashmir',
  month: 'May',
  days: 5,
  travelers: 2,
  budgetTier: 'Mid-range',
  diet: 'Veg',
  interests: ['Nature', 'Culture', 'Food'],
  estimatedTotalInr: 54800,
  estimatedTotalLabel: '₹51,000 – ₹59,000 (estimated)',
  summaryText: 'Houseboat, Gulmarg Gondola & Pahalgam.',
  imageKey: 'kashmir',
  isCurated: true,
  simulationData: {
    transport: {
      intercity: [
        {
          mode: 'Flight',
          routeTitle: 'BLR → SXR (Direct or 1-stop via Delhi)',
          estimatedFareRangeInr: '₹16,000 – ₹22,000 round-trip for 2 (estimated)',
          duration: '3h 25m non-stop / 6h 30m 1-stop',
          tips: 'Book morning departures so you reach Srinagar before afternoon lake check-in.',
        },
        {
          mode: 'Train',
          routeTitle: 'Bengaluru → Jammu Tawi + Cab to Srinagar',
          estimatedFareRangeInr: '₹8,000 – ₹14,000 round-trip for 2 (estimated)',
          duration: '46–52 hours total',
          tips: 'Long multi-day rail journey; only recommended if combining with Jammu stops.',
        },
        {
          mode: 'Bus',
          routeTitle: 'No direct bus from Bengaluru (via Delhi/Jammu)',
          estimatedFareRangeInr: '₹3,200 – ₹5,500 for Jammu–Srinagar leg (estimated)',
          duration: '8–10 hours from Jammu',
          tips: 'NH-44 mountain highway can face weather delays; check morning traffic advisories.',
        },
        {
          mode: 'Road',
          routeTitle: 'Private SUV from Jammu/Chandigarh',
          estimatedFareRangeInr: '₹7,000 – ₹11,000 one-way cab (estimated)',
          duration: '7–9 hours from Jammu',
          tips: 'Best reserved for multi-stop road trips rather than flying from Bengaluru.',
        },
      ],
      local: [
        {
          name: 'Dedicated Private Cab (Innova / Etios)',
          estimatedPriceRangeInr: '₹2,500 – ₹3,800 / day (estimated)',
          notes: 'Most reliable way to cover Srinagar, Gulmarg, and Pahalgam across 5 days.',
        },
        {
          name: 'Gulmarg Union Cab & Gondola',
          estimatedPriceRangeInr: '₹1,600 – ₹2,400 / person (estimated)',
          notes: 'Pre-book Phase 1 + Phase 2 Gondola passes online weeks ahead in May.',
        },
        {
          name: 'Dal Lake Shikara Rides',
          estimatedPriceRangeInr: '₹600 – ₹1,000 / hour per boat (estimated)',
          notes: 'Standardized J&K Tourism rate cards are posted at major ghats.',
        },
      ],
    },
    stay: {
      budget: [
        {
          name: 'Zostel Srinagar / Backpacker Guesthouse',
          area: 'Nishat / Dal Lake East',
          estimatedPricePerNightInr: '₹1,200 – ₹2,400 / night (estimated)',
          pros: ['Social atmosphere', 'Close to Mughal Gardens', 'Budget-friendly'],
          cons: ['Basic heating', 'Further from city center markets'],
        },
        {
          name: 'Traditional Budget Houseboat (unverified)',
          area: 'Dal Lake Boulevard',
          estimatedPricePerNightInr: '₹1,800 – ₹3,000 / night (estimated)',
          pros: ['Iconic lakefront morning views', 'Shikara crossing included'],
          cons: ['Older plumbing on budget boats', 'Boat hawkers near main ghats'],
        },
        {
          name: 'Pahalgam Main Market Lodge (unverified)',
          area: 'Pahalgam Town',
          estimatedPricePerNightInr: '₹1,600 – ₹2,600 / night (estimated)',
          pros: ['Walkable to veg dhabas', 'Easy taxi stand access'],
          cons: ['Lacks riverside garden privacy'],
        },
      ],
      midRange: [
        {
          name: 'Nigeen Lake Cedar Houseboat',
          area: 'Nigeen Lake',
          estimatedPricePerNightInr: '₹3,800 – ₹5,500 / night (estimated)',
          pros: ['Quieter than Dal Lake', 'Hand-carved walnut interiors', 'Warm hospitality'],
          cons: ['15-minute cab ride to Boulevard restaurants'],
        },
        {
          name: 'Gulmarg Alpine Lodge (unverified)',
          area: 'Near Gondola Base',
          estimatedPricePerNightInr: '₹4,200 – ₹6,500 / night (estimated)',
          pros: ['Walkable to Gondola', 'Central heating'],
          cons: ['Peak May rates book out quickly'],
        },
        {
          name: 'Lidder Riverfront Cottage (unverified)',
          area: 'Pahalgam Valley',
          estimatedPricePerNightInr: '₹3,800 – ₹5,400 / night (estimated)',
          pros: ['Stream-side lawns', 'Peaceful pine setting'],
          cons: ['3 km outside main market'],
        },
      ],
      luxury: [
        {
          name: 'The Lalit Grand Palace Srinagar',
          area: 'Gupkar Road',
          estimatedPricePerNightInr: '₹18,000 – ₹28,000 / night (estimated)',
          pros: ['Historic royal palace grounds', 'Sweeping Dal Lake views'],
          cons: ['High tariff during May tulip/spring season'],
        },
        {
          name: 'The Khyber Himalayan Resort & Spa',
          area: 'Gulmarg',
          estimatedPricePerNightInr: '₹24,000 – ₹38,000 / night (estimated)',
          pros: ['Heated indoor pool', 'Direct views of Affarwat peaks'],
          cons: ['Requires early advance booking'],
        },
        {
          name: 'Welcomhotel Pine N Peak',
          area: 'Pahalgam Plateau',
          estimatedPricePerNightInr: '₹14,000 – ₹22,000 / night (estimated)',
          pros: ['Elevated forest views', 'Full-service spa and dining'],
          cons: ['Steeper approach road'],
        },
      ],
    },
    food: {
      famousDishes: [
        {
          name: 'Kashmiri Dum Aloo',
          dietTag: 'Pure Veg',
          estimatedPriceRangeInr: '₹220 – ₹380 (estimated)',
          description: 'Baby potatoes slow-simmered in aromatic yogurt, fennel, and dry-ginger gravy.',
        },
        {
          name: 'Nadru Yakhni (Lotus Stem)',
          dietTag: 'Pure Veg',
          estimatedPriceRangeInr: '₹250 – ₹420 (estimated)',
          description: 'Crisp sliced lotus stem cooked in mild cardamom-scented yogurt sauce.',
        },
        {
          name: 'Saffron Kashmiri Kahwa',
          dietTag: 'Veg / Vegan',
          estimatedPriceRangeInr: '₹90 – ₹180 (estimated)',
          description: 'Traditional green tea infused with Pampore saffron, cinnamon, and crushed almonds.',
        },
        {
          name: 'Haak Saag & Steamed Basmati',
          dietTag: 'Pure Veg',
          estimatedPriceRangeInr: '₹180 – ₹300 (estimated)',
          description: 'Comforting collard greens gently spiced with mustard oil and whole chilies.',
        },
      ],
      restaurants: [
        {
          name: 'Chai Jaai Tea Room',
          area: 'The Bund, Srinagar',
          estimatedPricePerPersonInr: '₹300 – ₹500 / person (estimated)',
          whatToOrder: 'Saffron Kahwa, Noon Chai, walnut tarts',
          notes: 'Heritage wooden interiors overlooking the Jhelum river.',
        },
        {
          name: 'Krishna Vaishno Dhaba',
          area: 'Durganag, Srinagar',
          estimatedPricePerPersonInr: '₹200 – ₹350 / person (estimated)',
          whatToOrder: 'Rajma Chawal, Kashmiri Dum Aloo, Paneer',
          notes: 'Long-running pure vegetarian favorite near Dal Gate.',
        },
        {
          name: 'Dana Pani (unverified exact pricing)',
          area: 'Main Market, Pahalgam',
          estimatedPricePerPersonInr: '₹280 – ₹450 / person (estimated)',
          whatToOrder: 'Veg North Indian thali, fresh tandoori roti',
          notes: 'Convenient stop after Betaab and Aru valley excursions.',
        },
        {
          name: '14th Avenue Café (unverified)',
          area: 'Rajbagh, Srinagar',
          estimatedPricePerPersonInr: '₹350 – ₹600 / person (estimated)',
          whatToOrder: 'Wood-fired veg pizzas, spiced hot chocolate',
          notes: 'Reliable evening café option for relaxed dinners.',
        },
      ],
    },
    places: {
      majorAttractions: [
        {
          name: 'Nishat Bagh & Shalimar Mughal Gardens',
          entryFeeInr: '₹30 – ₹80 / person (estimated)',
          bestTimeToVisit: 'Early morning (08:30 – 10:30 AM)',
          timeNeeded: '2 – 2.5 hours',
          description: '17th-century terraced chinar gardens set between Dal Lake and Zabarwan slopes.',
        },
        {
          name: 'Gulmarg Gondola (Phase 1 & 2)',
          entryFeeInr: '₹800 – ₹1,850 / person (estimated)',
          bestTimeToVisit: 'Morning slot (09:00 – 11:30 AM)',
          timeNeeded: '3 – 4 hours',
          description: 'High-altitude cable car ascending to Kongdoori and Apharwat snowfields.',
        },
        {
          name: 'Dal Lake & Nigeen Lake Shikara Circuit',
          entryFeeInr: 'Free entry (boat ₹600 – ₹1,000 estimated)',
          bestTimeToVisit: 'Sunset (05:00 – 06:30 PM)',
          timeNeeded: '1.5 hours',
          description: 'Floating vegetable gardens, wooden houseboats, and calm Himalayan reflections.',
        },
        {
          name: 'Betaab & Aru Valleys (Pahalgam)',
          entryFeeInr: '₹100 – ₹200 / person (estimated)',
          bestTimeToVisit: 'Late morning (10:00 AM – 02:00 PM)',
          timeNeeded: '3 – 4 hours',
          description: 'Alpine meadows beside glacial rivers surrounded by deodar pine forests.',
        },
      ],
      hiddenGems: [
        {
          name: 'Dachigam Lower Trail / Harwan Garden',
          entryFeeInr: '₹50 – ₹150 (estimated, permit rules vary)',
          bestTimeToVisit: 'Morning (08:00 – 11:00 AM)',
          timeNeeded: '2 hours',
          description: 'Quiet chinar-lined streams near ancient Harwan archaeological ruins.',
        },
        {
          name: 'Naranag Alpine Stream & Temple Ruins',
          entryFeeInr: 'Free / unverified local parking fee',
          bestTimeToVisit: 'Midday (10:30 AM – 03:00 PM)',
          timeNeeded: 'Half day',
          description: '8th-century stone temple ruins nestled beside Wangath river boulders.',
        },
        {
          name: 'Pampore Saffron Fields & Old Heritage Walk',
          entryFeeInr: 'Free',
          bestTimeToVisit: 'Late afternoon',
          timeNeeded: '1 hour en route to Pahalgam',
          description: 'Historic saffron-growing plateau and authentic local spice co-ops.',
        },
      ],
    },
    itinerary: {
      days: [
        {
          dayNumber: 1,
          dayTitle: 'Arrival in Srinagar & Nigeen Lake',
          morning: 'Fly BLR → SXR, transfer to Nigeen Lake cedar houseboat and unwind with welcome Kahwa.',
          afternoon: 'Explore Boulevard Road lakeside promenade and Hazratbal outer lawns.',
          evening: 'Sunset Shikara cruise across quiet Nigeen and Dal backwaters; veg dinner at Krishna Vaishno Dhaba.',
        },
        {
          dayNumber: 2,
          dayTitle: 'Mughal Gardens & Old Srinagar',
          morning: 'Visit Nishat Bagh, Shalimar Bagh, and Chashme Shahi before midday crowds.',
          afternoon: 'Tea and walnut tarts at Chai Jaai along The Bund; stroll Lal Chowk craft shops.',
          evening: 'Relaxed lakeside walk and traditional Kashmiri Dum Aloo dinner.',
        },
        {
          dayNumber: 3,
          dayTitle: 'Gulmarg Gondola & Alpine Ridges',
          morning: 'Drive 2 hours up to Gulmarg and board Phase 1 & Phase 2 Gondola to Apharwat Peak.',
          afternoon: 'Enjoy snow ridge views, strawberry valley walk, and hot lunch near Kongdoori.',
          evening: 'Check into Gulmarg alpine lodge and warm up by the lounge.',
        },
        {
          dayNumber: 4,
          dayTitle: 'Pahalgam, Betaab & Aru Valleys',
          morning: 'Scenic drive south via Pampore saffron plateau and Awantipora ruins to Pahalgam.',
          afternoon: 'Local union cab excursion through Betaab Valley and Aru pine meadows.',
          evening: 'Riverside walk beside Lidder stream and hearty veg thali dinner at Dana Pani.',
        },
        {
          dayNumber: 5,
          dayTitle: 'Saffron Souvenirs & Departure',
          morning: 'Unwind over breakfast by the Lidder river; drive back toward Srinagar.',
          afternoon: 'Pick up Pampore saffron & kahwa tins en route to SXR airport for evening flight to Bengaluru.',
          evening: 'Arrive back in Bengaluru.',
        },
      ],
    },
    budget: {
      recommendedTier: 'Comfortable',
      tiers: [
        {
          tierName: 'Budget',
          estimatedTotalRangeInr: '₹32,000 – ₹41,000 (estimated)',
          estimatedMidpointInr: 36500,
          perTravelerRangeInr: '₹16,000 – ₹20,500 / person (estimated)',
          dailyAverageRangeInr: '₹6,400 – ₹8,200 / day (estimated)',
          bufferNote: 'Includes 12% contingency buffer (₹3,400 – ₹4,400 estimated)',
          breakdown: [
            { category: 'Transport', details: 'Saver flights/train mix + shared local cabs', estimatedCostRangeInr: '₹14,000 – ₹18,000 (estimated)' },
            { category: 'Stay', details: '4 nights in hostels or budget guesthouses', estimatedCostRangeInr: '₹6,000 – ₹9,000 (estimated)' },
            { category: 'Food', details: 'Local dhabas and simple veg meals (5 days)', estimatedCostRangeInr: '₹4,000 – ₹5,200 (estimated)' },
            { category: 'Sightseeing & Local Travel', details: 'Gardens, Phase 1 Gondola, Shikara', estimatedCostRangeInr: '₹4,600 – ₹5,400 (estimated)' },
            { category: 'Contingency Buffer (12%)', details: 'Weather delays, warm gear rentals, tips', estimatedCostRangeInr: '₹3,400 – ₹4,400 (estimated)' },
          ],
        },
        {
          tierName: 'Comfortable',
          estimatedTotalRangeInr: '₹51,000 – ₹59,000 (estimated)',
          estimatedMidpointInr: 54800,
          perTravelerRangeInr: '₹25,500 – ₹29,500 / person (estimated)',
          dailyAverageRangeInr: '₹10,200 – ₹11,800 / day (estimated)',
          bufferNote: 'Includes 12% contingency buffer (₹5,500 – ₹6,400 estimated)',
          breakdown: [
            { category: 'Transport', details: 'BLR ↔ SXR flights + 5-day private cab', estimatedCostRangeInr: '₹23,000 – ₹27,000 (estimated)' },
            { category: 'Stay', details: '4 nights (Nigeen houseboat, Gulmarg, Pahalgam)', estimatedCostRangeInr: '₹15,000 – ₹18,500 (estimated)' },
            { category: 'Food', details: 'Veg kitchens, tea rooms & café stops', estimatedCostRangeInr: '₹4,200 – ₹5,000 (estimated)' },
            { category: 'Sightseeing & Local Travel', details: 'Gondola Phase 1+2, union cabs, entries', estimatedCostRangeInr: '₹3,300 – ₹4,100 (estimated)' },
            { category: 'Contingency Buffer (12%)', details: 'Peak-season fare shifts & emergencies', estimatedCostRangeInr: '₹5,500 – ₹6,400 (estimated)' },
          ],
        },
        {
          tierName: 'Premium',
          estimatedTotalRangeInr: '₹1,15,000 – ₹1,48,000 (estimated)',
          estimatedMidpointInr: 131500,
          perTravelerRangeInr: '₹57,500 – ₹74,000 / person (estimated)',
          dailyAverageRangeInr: '₹23,000 – ₹29,600 / day (estimated)',
          bufferNote: 'Includes 15% contingency buffer (₹15,000 – ₹19,300 estimated)',
          breakdown: [
            { category: 'Transport', details: 'Flexible flights + private Innova Crysta', estimatedCostRangeInr: '₹28,000 – ₹35,000 (estimated)' },
            { category: 'Stay', details: '4 nights at heritage palaces & alpine resorts', estimatedCostRangeInr: '₹58,000 – ₹78,000 (estimated)' },
            { category: 'Food', details: 'Fine dining & curated tea experiences', estimatedCostRangeInr: '₹8,500 – ₹11,000 (estimated)' },
            { category: 'Sightseeing & Local Travel', details: 'Private guides, Gondola, priority passes', estimatedCostRangeInr: '₹5,500 – ₹6,700 (estimated)' },
            { category: 'Contingency Buffer (15%)', details: 'Private upgrades & weather flexibility', estimatedCostRangeInr: '₹15,000 – ₹19,300 (estimated)' },
          ],
        },
      ],
    },
  },
};

function makeCompactPreset(
  base: Omit<TripPlan, 'simulationData' | 'estimatedTotalLabel'> & {
    totalRange: string;
    flightText: string;
    stayName: string;
    stayArea: string;
    stayPrice: string;
    dishName: string;
    restName: string;
    placeName: string;
    dayTitles: string[];
  }
): TripPlan {
  return {
    id: base.id,
    title: base.title,
    origin: base.origin,
    destination: base.destination,
    month: base.month,
    days: base.days,
    travelers: base.travelers,
    budgetTier: base.budgetTier,
    diet: base.diet,
    interests: base.interests,
    estimatedTotalInr: base.estimatedTotalInr,
    estimatedTotalLabel: base.totalRange,
    summaryText: base.summaryText,
    imageKey: base.imageKey,
    isCurated: true,
    simulationData: {
      transport: {
        intercity: [
          {
            mode: 'Flight / Rail',
            routeTitle: `${base.origin} → ${base.destination}`,
            estimatedFareRangeInr: base.flightText,
            duration: 'Varies by carrier',
            tips: 'Book 3–4 weeks prior for balanced morning arrivals.',
          },
          {
            mode: 'Train',
            routeTitle: `${base.origin} → ${base.destination} Express Rail`,
            estimatedFareRangeInr: '₹2,200 – ₹6,500 (estimated)',
            duration: 'Overnight / Express',
            tips: 'AC 2-Tier or Chair Car recommended for comfort.',
          },
          {
            mode: 'Bus',
            routeTitle: 'Intercity AC Sleeper / Volvo',
            estimatedFareRangeInr: '₹1,400 – ₹3,600 (estimated)',
            duration: 'Overnight route',
            tips: 'Good backup option on well-connected highway corridors.',
          },
          {
            mode: 'Road',
            routeTitle: 'Self-drive or Highway Cab',
            estimatedFareRangeInr: '₹4,500 – ₹9,500 (estimated)',
            duration: 'Flexible stops',
            tips: 'Ideal for groups splitting fuel and tolls.',
          },
        ],
        local: [
          {
            name: 'Local Cab / Scooter Rental',
            estimatedPriceRangeInr: '₹450 – ₹2,500 / day (estimated)',
            notes: 'Choose two-wheelers for coastal/city hopping or cabs for hills.',
          },
          {
            name: 'Auto-rickshaws & App Taxis',
            estimatedPriceRangeInr: '₹150 – ₹600 / trip (estimated)',
            notes: 'Convenient for short evening market hops.',
          },
        ],
      },
      stay: {
        budget: [
          {
            name: `${base.destination} Backpacker Hostel (unverified)`,
            area: base.stayArea,
            estimatedPricePerNightInr: '₹1,100 – ₹2,200 / night (estimated)',
            pros: ['Social lounges', 'Walkable neighborhood'],
            cons: ['Compact room sizes'],
          },
          {
            name: `${base.destination} Heritage Homestay (unverified)`,
            area: 'Old Quarter',
            estimatedPricePerNightInr: '₹1,500 – ₹2,600 / night (estimated)',
            pros: ['Local hosts', 'Home-cooked breakfast'],
            cons: ['Limited late-night reception'],
          },
          {
            name: `${base.destination} Budget Inn (unverified)`,
            area: 'Transit Hub',
            estimatedPricePerNightInr: '₹1,400 – ₹2,500 / night (estimated)',
            pros: ['Quick station access'],
            cons: ['Busier street noise'],
          },
        ],
        midRange: [
          {
            name: base.stayName,
            area: base.stayArea,
            estimatedPricePerNightInr: base.stayPrice,
            pros: ['Strong guest ratings', 'Well-connected location'],
            cons: ['Fills quickly in peak season'],
          },
          {
            name: `${base.destination} Boutique Courtyard Stay (unverified)`,
            area: 'Central Heritage Zone',
            estimatedPricePerNightInr: '₹3,600 – ₹5,500 / night (estimated)',
            pros: ['Calm courtyard', 'Attentive service'],
            cons: ['Fewer on-site leisure facilities'],
          },
          {
            name: `${base.destination} Eco Lodge (unverified)`,
            area: 'Scenic Outskirts',
            estimatedPricePerNightInr: '₹3,900 – ₹5,800 / night (estimated)',
            pros: ['Quiet greenery', 'Spacious verandas'],
            cons: ['Requires cab to town center'],
          },
        ],
        luxury: [
          {
            name: `${base.destination} Heritage Palace / Resort (unverified)`,
            area: 'Prime Scenic District',
            estimatedPricePerNightInr: '₹14,000 – ₹26,000 / night (estimated)',
            pros: ['Full spa & pool', 'Signature architecture'],
            cons: ['Premium seasonal tariffs'],
          },
          {
            name: `${base.destination} Private Villa Retreat (unverified)`,
            area: 'Quiet Waterfront / Hills',
            estimatedPricePerNightInr: '₹12,000 – ₹21,000 / night (estimated)',
            pros: ['Complete privacy', 'Dedicated concierge'],
            cons: ['Advance minimum stay policies'],
          },
          {
            name: `${base.destination} Flagship 5-Star Hotel (unverified)`,
            area: 'City Center',
            estimatedPricePerNightInr: '₹11,000 – ₹19,000 / night (estimated)',
            pros: ['Consistent service standards', 'Multiple restaurants'],
            cons: ['Less boutique local character'],
          },
        ],
      },
      food: {
        famousDishes: [
          {
            name: base.dishName,
            dietTag: base.diet,
            estimatedPriceRangeInr: '₹220 – ₹480 (estimated)',
            description: `Signature regional specialty in ${base.destination}.`,
          },
          {
            name: 'Regional Artisan Thali / Platter',
            dietTag: base.diet,
            estimatedPriceRangeInr: '₹300 – ₹600 (estimated)',
            description: 'Curated tasting plate showcasing local spices and seasonal produce.',
          },
          {
            name: 'Local Chai / Artisanal Filter Coffee',
            dietTag: 'Veg',
            estimatedPriceRangeInr: '₹60 – ₹180 (estimated)',
            description: 'Classic mid-afternoon café pairing.',
          },
        ],
        restaurants: [
          {
            name: base.restName,
            area: base.stayArea,
            estimatedPricePerPersonInr: '₹400 – ₹800 / person (estimated)',
            whatToOrder: base.dishName,
            notes: 'Popular regional kitchen with reliable hygiene.',
          },
          {
            name: `${base.destination} Heritage Café (unverified)`,
            area: 'Old Town',
            estimatedPricePerPersonInr: '₹300 – ₹550 / person (estimated)',
            whatToOrder: 'Single-origin coffee & fresh bakes',
            notes: 'Great midday stop between sightseeing spots.',
          },
        ],
      },
      places: {
        majorAttractions: [
          {
            name: base.placeName,
            entryFeeInr: '₹50 – ₹250 (estimated)',
            bestTimeToVisit: 'Morning (08:30 – 11:00 AM)',
            timeNeeded: '2 – 3 hours',
            description: `Signature highlight of ${base.destination}.`,
          },
          {
            name: `${base.destination} Old Quarter & Bazaar`,
            entryFeeInr: 'Free',
            bestTimeToVisit: 'Late Afternoon (04:30 – 07:00 PM)',
            timeNeeded: '2 hours',
            description: 'Historic lanes, craft workshops, and vibrant evening energy.',
          },
        ],
        hiddenGems: [
          {
            name: `${base.destination} Sunrise Ridge / Quiet Cove`,
            entryFeeInr: 'Free / unverified parking',
            bestTimeToVisit: 'Sunrise (06:00 – 08:00 AM)',
            timeNeeded: '1.5 hours',
            description: 'Peaceful viewpoint away from tour-bus crowds.',
          },
        ],
      },
      itinerary: {
        days: base.dayTitles.map((title, idx) => ({
          dayNumber: idx + 1,
          dayTitle: title,
          morning: `Start early around ${base.placeName} and local heritage lanes.`,
          afternoon: `Lunch at ${base.restName}, followed by relaxed sightseeing.`,
          evening: `Golden-hour walk and regional ${base.diet.toLowerCase()} dinner.`,
        })),
      },
      budget: {
        recommendedTier:
          base.budgetTier === 'Budget'
            ? 'Budget'
            : base.budgetTier === 'Luxury'
            ? 'Premium'
            : 'Comfortable',
        tiers: [
          {
            tierName: 'Budget',
            estimatedTotalRangeInr: `${formatApprox(base.estimatedTotalInr * 0.65)} – ${formatApprox(base.estimatedTotalInr * 0.78)} (estimated)`,
            estimatedMidpointInr: Math.round(base.estimatedTotalInr * 0.72),
            perTravelerRangeInr: `${formatApprox((base.estimatedTotalInr * 0.72) / base.travelers)} / person (estimated)`,
            dailyAverageRangeInr: `${formatApprox((base.estimatedTotalInr * 0.72) / base.days)} / day (estimated)`,
            bufferNote: 'Includes 12% contingency buffer',
            breakdown: [
              { category: 'Transport', details: 'Saver rail/bus + shared transit', estimatedCostRangeInr: `${formatApprox(base.estimatedTotalInr * 0.22)} (estimated)` },
              { category: 'Stay', details: 'Budget hostels or homestays', estimatedCostRangeInr: `${formatApprox(base.estimatedTotalInr * 0.25)} (estimated)` },
              { category: 'Food & Sightseeing', details: 'Local eats & entry passes', estimatedCostRangeInr: `${formatApprox(base.estimatedTotalInr * 0.17)} (estimated)` },
              { category: 'Buffer (12%)', details: 'Unexpected travel expenses', estimatedCostRangeInr: `${formatApprox(base.estimatedTotalInr * 0.08)} (estimated)` },
            ],
          },
          {
            tierName: 'Comfortable',
            estimatedTotalRangeInr: base.totalRange,
            estimatedMidpointInr: base.estimatedTotalInr,
            perTravelerRangeInr: `${formatApprox(base.estimatedTotalInr / base.travelers)} / person (estimated)`,
            dailyAverageRangeInr: `${formatApprox(base.estimatedTotalInr / base.days)} / day (estimated)`,
            bufferNote: 'Includes 12% contingency buffer',
            breakdown: [
              { category: 'Transport', details: `${base.origin} ↔ ${base.destination} + local cab`, estimatedCostRangeInr: `${formatApprox(base.estimatedTotalInr * 0.34)} (estimated)` },
              { category: 'Stay', details: 'Boutique mid-range accommodations', estimatedCostRangeInr: `${formatApprox(base.estimatedTotalInr * 0.36)} (estimated)` },
              { category: 'Food & Sightseeing', details: 'Popular cafés, dining & monument passes', estimatedCostRangeInr: `${formatApprox(base.estimatedTotalInr * 0.18)} (estimated)` },
              { category: 'Buffer (12%)', details: '10–15% contingency reserve', estimatedCostRangeInr: `${formatApprox(base.estimatedTotalInr * 0.12)} (estimated)` },
            ],
          },
          {
            tierName: 'Premium',
            estimatedTotalRangeInr: `${formatApprox(base.estimatedTotalInr * 1.6)} – ${formatApprox(base.estimatedTotalInr * 1.95)} (estimated)`,
            estimatedMidpointInr: Math.round(base.estimatedTotalInr * 1.78),
            perTravelerRangeInr: `${formatApprox((base.estimatedTotalInr * 1.78) / base.travelers)} / person (estimated)`,
            dailyAverageRangeInr: `${formatApprox((base.estimatedTotalInr * 1.78) / base.days)} / day (estimated)`,
            bufferNote: 'Includes 15% contingency buffer',
            breakdown: [
              { category: 'Transport', details: 'Direct flights + chauffeur SUV', estimatedCostRangeInr: `${formatApprox(base.estimatedTotalInr * 0.52)} (estimated)` },
              { category: 'Stay', details: 'Heritage resorts & luxury villas', estimatedCostRangeInr: `${formatApprox(base.estimatedTotalInr * 0.78)} (estimated)` },
              { category: 'Food & Sightseeing', details: 'Signature dining & private guides', estimatedCostRangeInr: `${formatApprox(base.estimatedTotalInr * 0.25)} (estimated)` },
              { category: 'Buffer (15%)', details: 'Premium trip contingency', estimatedCostRangeInr: `${formatApprox(base.estimatedTotalInr * 0.23)} (estimated)` },
            ],
          },
        ],
      },
    },
  };
}

function formatApprox(val: number): string {
  const rounded = Math.round(val / 100) * 100;
  return `₹${rounded.toLocaleString('en-IN')}`;
}

export const JAIPUR_TRIP = makeCompactPreset({
  id: 'curated-jaipur',
  title: 'Delhi → Jaipur Heritage Loop',
  origin: 'Delhi',
  destination: 'Jaipur',
  month: 'October',
  days: 3,
  travelers: 2,
  budgetTier: 'Mid-range',
  diet: 'Veg',
  interests: ['Culture', 'Food', 'Shopping'],
  estimatedTotalInr: 28400,
  totalRange: '₹26,000 – ₹31,500 (estimated)',
  summaryText: 'Amber Fort, Hawa Mahal & Johari Bazaar.',
  imageKey: 'jaipur',
  flightText: '₹3,800 – ₹5,000 Shatabdi Express round-trip for 2 (estimated)',
  stayName: 'Dera Mandawa Heritage Haveli',
  stayArea: 'Sansar Chandra Road',
  stayPrice: '₹4,200 – ₹5,400 / night (estimated)',
  dishName: 'Rajasthani Dal Baati Churma & Ghevar',
  restName: 'Laxmi Mishthan Bhandar (LMB)',
  placeName: 'Amber Fort & Hawa Mahal',
  dayTitles: ['Pink City Core & Hawa Mahal', 'Amber Fort & Nahargarh Sunset', 'Patrika Gate & Bazaar Crafts'],
});

export const GOA_TRIP = makeCompactPreset({
  id: 'curated-goa',
  title: 'Pune → South Goa Coast',
  origin: 'Pune',
  destination: 'Goa',
  month: 'November',
  days: 4,
  travelers: 4,
  budgetTier: 'Budget',
  diet: 'Non-veg',
  interests: ['Nature', 'Food', 'Adventure'],
  estimatedTotalInr: 36200,
  totalRange: '₹33,000 – ₹40,000 (estimated)',
  summaryText: 'Palolem cove, scooter rentals & Panjim walks.',
  imageKey: 'goa',
  flightText: '₹6,400 – ₹8,500 overnight sleeper for 4 (estimated)',
  stayName: 'Palolem Palm Grove Cottages (unverified)',
  stayArea: 'Palolem & Agonda',
  stayPrice: '₹2,400 – ₹3,400 / night (estimated)',
  dishName: 'Goan Kingfish Curry & Chorizo Poee',
  restName: 'Fisherman’s Wharf South',
  placeName: 'Palolem Bay & Cabo de Rama Fort',
  dayTitles: ['Madgaon Pickup & Palolem Sunset', 'Butterfly Cove Kayak & Cola Lagoon', 'Cabo de Rama & Agonda Shore', 'Fontainhas Walk & Return'],
});

export const KERALA_TRIP = makeCompactPreset({
  id: 'curated-kerala',
  title: 'Chennai → Kerala Backwaters',
  origin: 'Chennai',
  destination: 'Kerala',
  month: 'December',
  days: 6,
  travelers: 2,
  budgetTier: 'Luxury',
  diet: 'Non-veg',
  interests: ['Nature', 'Culture', 'Food'],
  estimatedTotalInr: 82500,
  totalRange: '₹76,000 – ₹90,000 (estimated)',
  summaryText: 'Private houseboat, Munnar tea estates & Kochi.',
  imageKey: 'kerala',
  flightText: '₹12,000 – ₹17,500 MAA ↔ COK round-trip for 2 (estimated)',
  stayName: 'Windermere Estate & Spice Routes Houseboat',
  stayArea: 'Munnar & Alleppey',
  stayPrice: '₹7,800 – ₹11,500 / night (estimated)',
  dishName: 'Karimeen Pollichathu & Appam Moilee',
  restName: 'Kashi Art Café & Paragon',
  placeName: 'Vembanad Backwaters & Fort Kochi',
  dayTitles: ['Kochi Arrival & Munnar Ascent', 'Eravikulam Tea Ridges', 'Thekkady Spice Forest', 'Private Kettuvallam Cruise', 'Fort Kochi Harbor & Kathakali', 'Jew Town & Return'],
});

export const DARJEELING_TRIP = makeCompactPreset({
  id: 'curated-darjeeling',
  title: 'Kolkata → Darjeeling Tea Hills',
  origin: 'Kolkata',
  destination: 'Darjeeling',
  month: 'April',
  days: 4,
  travelers: 2,
  budgetTier: 'Mid-range',
  diet: 'Veg',
  interests: ['Nature', 'Culture', 'Food'],
  estimatedTotalInr: 34600,
  totalRange: '₹31,500 – ₹38,500 (estimated)',
  summaryText: 'Misty tea estates, Tiger Hill sunrise & toy train.',
  imageKey: 'darjeeling',
  flightText: '₹8,500 – ₹11,500 CCU ↔ IXB round-trip for 2 (estimated)',
  stayName: 'Glenburn Tea Estate Bungalow',
  stayArea: 'Tukvar Valley & The Mall',
  stayPrice: '₹3,800 – ₹5,200 / night (estimated)',
  dishName: 'Veg Momos, Thukpa & First Flush Tea',
  restName: 'Glenary’s & Kunga Tibetan Kitchen',
  placeName: 'Tiger Hill & Happy Valley Tea Estate',
  dayTitles: ['Bagdogra Ascent & Chowrasta', 'Tiger Hill Sunrise & Toy Train', 'Tea Tasting & Peace Pagoda', 'Mirik Pine Lake & Departure'],
});

export const POPULAR_DESTINATIONS: PopularDestinationCard[] = [
  {
    id: 'kashmir',
    name: 'Kashmir',
    daysLabel: '5 Days',
    tagline: 'Dal Lake houseboats, Gulmarg gondolas, and alpine meadows.',
    imageKey: 'kashmir',
    trip: KASHMIR_TRIP,
  },
  {
    id: 'goa',
    name: 'Goa',
    daysLabel: '4 Days',
    tagline: 'Sunlit beaches, Fontainhas heritage walks, and coastal seafood shacks.',
    imageKey: 'goa',
    trip: GOA_TRIP,
  },
  {
    id: 'darjeeling',
    name: 'Darjeeling',
    daysLabel: '4 Days',
    tagline: 'Misty tea estates, Tiger Hill sunrise, and Himalayan toy train rides.',
    imageKey: 'darjeeling',
    trip: DARJEELING_TRIP,
  },
  {
    id: 'jaipur',
    name: 'Jaipur',
    daysLabel: '3 Days',
    tagline: 'Amber Fort ramparts, Pink City bazaars, and royal courtyard dining.',
    imageKey: 'jaipur',
    trip: JAIPUR_TRIP,
  },
  {
    id: 'kerala',
    name: 'Kerala',
    daysLabel: '6 Days',
    tagline: 'Alleppey backwater cruises, Munnar spice hills, and Fort Kochi cafes.',
    imageKey: 'kerala',
    trip: KERALA_TRIP,
  },
];

export const CURATED_SAVED_TRIPS: TripPlan[] = [
  KASHMIR_TRIP,
  JAIPUR_TRIP,
  GOA_TRIP,
  KERALA_TRIP,
];
