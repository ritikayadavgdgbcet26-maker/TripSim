export interface BookingInputPlace {
  name: string;
  entryFeeInr?: string;
  bestTimeToVisit?: string;
}

export interface BookingReadinessInput {
  origin: string;
  destination: string;
  days: number;
  travelers: number;
  budgetTier: string;
  selectedTransportMode?: string | null;
  selectedStayName?: string | null;
  transportModes?: string[];
  stayExampleName?: string;
  places: BookingInputPlace[];
}

export function runBookingReadinessAgent(input: BookingReadinessInput) {
  const dest = input.destination.trim();
  const destLower = dest.toLowerCase();
  const origin = input.origin.trim();
  const nights = Math.max(1, (Number(input.days) || 4) - 1);

  const items: Array<{
    id: string;
    category: 'Transport' | 'Accommodation' | 'Attractions';
    title: string;
    timingPriority: string;
    costEstimateLabel: string;
    defaultStatus: 'Not started' | 'Needs verification' | 'Ready to book' | 'Booked';
    verificationGuidance: string;
    officialLinks: Array<{
      label: string;
      url: string;
      portalType: 'Official Government / Operator' | 'Trusted Discovery Portal';
      note: string;
    }>;
  }> = [];

  // 1. Intercity Transport Readiness
  const primaryMode = (
    input.selectedTransportMode ||
    input.transportModes?.[0] ||
    'Flight / Train'
  ).toLowerCase();

  if (primaryMode.includes('train') || input.transportModes?.some((m) => m.toLowerCase().includes('train'))) {
    items.push({
      id: 'booking-transport-rail',
      category: 'Transport',
      title: `Intercity Train Tickets: ${origin} ↔ ${dest}`,
      timingPriority: 'Book early (IRCTC advance reservation opens up to 60–120 days prior)',
      costEstimateLabel: 'Per simulated train fare range (INR, estimated)',
      defaultStatus: 'Needs verification',
      verificationGuidance:
        'Check exact train number, departure station, and Tatkal/AC quota availability directly on IRCTC.',
      officialLinks: [
        {
          label: 'IRCTC Official Rail Portal',
          url: 'https://www.irctc.co.in/',
          portalType: 'Official Government / Operator',
          note: 'Official Indian Railways ticket booking & PNR portal',
        },
      ],
    });
  }

  if (primaryMode.includes('flight') || primaryMode.includes('air') || !primaryMode.includes('train')) {
    items.push({
      id: 'booking-transport-flight',
      category: 'Transport',
      title: `Intercity Flights: ${origin} ↔ ${dest}`,
      timingPriority: 'Recommended 3–6 weeks before departure',
      costEstimateLabel: 'Per simulated flight fare range (INR, estimated)',
      defaultStatus: 'Not started',
      verificationGuidance:
        'Compare baggage allowances and non-stop vs 1-stop layover durations; finalize payment on the airline’s official site.',
      officialLinks: [
        {
          label: 'Google Flights Route Search',
          url: `https://www.google.com/travel/flights?q=${encodeURIComponent(
            `Flights from ${origin} to ${dest}`
          )}`,
          portalType: 'Trusted Discovery Portal',
          note: 'Official schedule discovery linking to airlines',
        },
      ],
    });
  }

  if (primaryMode.includes('bus') || input.transportModes?.some((m) => m.toLowerCase().includes('bus'))) {
    items.push({
      id: 'booking-transport-bus',
      category: 'Transport',
      title: `Overnight / State Intercity Bus`,
      timingPriority: 'Recommended 1–2 weeks before travel',
      costEstimateLabel: 'Per simulated bus fare range (INR, estimated)',
      defaultStatus: 'Not started',
      verificationGuidance:
        'Confirm exact boarding point address and sleeper vs seater coach layout before checkout.',
      officialLinks: [
        {
          label: 'RedBus India Coach Portal',
          url: 'https://www.redbus.in/',
          portalType: 'Trusted Discovery Portal',
          note: 'Verify operator ratings & boarding points',
        },
      ],
    });
  }

  // 2. Accommodation Readiness
  const stayLabel = input.selectedStayName || input.stayExampleName || `${input.budgetTier} Stay in ${dest}`;
  items.push({
    id: 'booking-stay-primary',
    category: 'Accommodation',
    title: `${stayLabel} (${nights} ${nights === 1 ? 'night' : 'nights'})`,
    timingPriority: 'Lock refundable room rate 2–4 weeks prior in peak season',
    costEstimateLabel: 'Per simulated nightly INR estimate',
    defaultStatus: input.selectedStayName ? 'Ready to book' : 'Needs verification',
    verificationGuidance:
      'Verify exact property address, check-in ID rules, cancellation policy, and total taxes directly on the property’s official website or trusted booking portal.',
    officialLinks: [
      ...(destLower.includes('kashmir') || destLower.includes('srinagar') || destLower.includes('gulmarg')
        ? [
            {
              label: 'J&K Tourism Official Directory',
              url: 'https://tourism.jk.gov.in/',
              portalType: 'Official Government / Operator' as const,
              note: 'Official registered houseboat & hotel directory',
            },
          ]
        : [
            {
              label: 'Incredible India Official Portal',
              url: 'https://www.incredibleindia.gov.in/',
              portalType: 'Official Government / Operator' as const,
              note: 'Ministry of Tourism regional travel directory',
            },
          ]),
    ],
  });

  // 3. Attraction Tickets & Permits derived from actual places
  const ticketedPlaces = (Array.isArray(input.places) ? input.places : []).filter((p) => {
    const fee = (p.entryFeeInr || '').toLowerCase();
    const nameLower = p.name.toLowerCase();
    return (
      !fee.startsWith('free') &&
      (/gondola|cable|safari|museum|palace|fort|monument|garden|park|ferry|boat|permit|toy train|darjeeling/.test(
        `${nameLower} ${fee}`
      ) ||
        /\d/.test(fee))
    );
  });

  ticketedPlaces.slice(0, 4).forEach((place, idx) => {
    const nameLower = place.name.toLowerCase();
    const links: Array<{
      label: string;
      url: string;
      portalType: 'Official Government / Operator' | 'Trusted Discovery Portal';
      note: string;
    }> = [];

    if (/gondola|gulmarg/.test(nameLower)) {
      links.push({
        label: 'J&K Cable Car Official Portal',
        url: 'https://www.jammukashmircablecar.com/',
        portalType: 'Official Government / Operator',
        note: 'Official Phase 1 & Phase 2 Gondola slot booking',
      });
    } else if (/toy train|dhr|darjeeling himalayan/.test(nameLower)) {
      links.push({
        label: 'IRCTC / DHR Heritage Joyride Booking',
        url: 'https://www.irctc.co.in/',
        portalType: 'Official Government / Operator',
        note: 'Official Indian Railways Darjeeling Himalayan Railway tickets',
      });
    } else if (/fort|palace|taj|qutub|red fort|hawa mahal|amber|garden|monument|museum|ruins/.test(nameLower)) {
      links.push({
        label: 'ASI Monument E-Ticketing Portal',
        url: 'https://asi.payumoney.com/',
        portalType: 'Official Government / Operator',
        note: 'Official Archaeological Survey of India entry tickets where applicable',
      });
    }

    if (links.length === 0) {
      links.push({
        label: 'Incredible India Destination Guide',
        url: 'https://www.incredibleindia.gov.in/',
        portalType: 'Official Government / Operator',
        note: 'Verify local ticket counter rules & timings before visiting',
      });
    }

    items.push({
      id: `booking-place-${idx}`,
      category: 'Attractions',
      title: `Entry / Slot Pass: ${place.name}`,
      timingPriority: /gondola|safari|toy train/.test(nameLower)
        ? 'High priority — timed slots sell out weeks ahead'
        : 'Confirm timings & e-ticket rules 2–3 days ahead',
      costEstimateLabel: place.entryFeeInr || 'Estimated entry fee',
      defaultStatus: 'Needs verification',
      verificationGuidance: `Confirm current entry fee and ${
        place.bestTimeToVisit ? `preferred ${place.bestTimeToVisit}` : 'opening'
      } slot directly at the official portal or gate.`,
      officialLinks: links,
    });
  });

  return {
    destination: dest,
    disclaimer:
      'TripSim prepares this booking checklist and official reference links for your convenience. TripSim does not complete external reservations, hold seats, or process payments automatically.',
    items,
    generatedAt: new Date().toISOString(),
  };
}
