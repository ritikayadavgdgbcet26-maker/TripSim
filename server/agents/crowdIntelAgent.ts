import {
  executeStructuredAgentCall,
  getAiClient,
  type Schema,
  Type,
} from '../groqClient.ts';
import { SHARED_TRUST_RULES } from '../types.ts';

export interface CrowdInputPlace {
  name: string;
  bestTimeToVisit?: string;
  timeNeeded?: string;
  crowdLevel?: string;
  categoryTags?: string[];
  description?: string;
}

export interface CrowdIntelInput {
  destination: string;
  month: string;
  startDate?: string;
  places: CrowdInputPlace[];
  hiddenGems: CrowdInputPlace[];
  useAi?: boolean;
}

function classifySeason(destination: string, month: string): {
  classification:
    | 'Peak Season (Estimated)'
    | 'Shoulder Season (Estimated)'
    | 'Off-Peak / Monsoon Window (Estimated)';
  note: string;
} {
  const m = month.toLowerCase();
  const dest = destination.toLowerCase();

  const isBeachOrSouth = /goa|kerala|jaipur|udaipur|jodhpur|rajasthan|pondicherry|andaman/.test(dest);
  const isHillOrHimalaya = /kashmir|gulmarg|manali|shimla|leh|ladakh|darjeeling|munnar|ooty|gangtok/.test(dest);

  if (isBeachOrSouth) {
    if (/nov|dec|jan|feb/.test(m)) {
      return {
        classification: 'Peak Season (Estimated)',
        note: 'Cool dry winter season brings highest domestic and international visitor volume.',
      };
    }
    if (/jul|aug|sep/.test(m)) {
      return {
        classification: 'Off-Peak / Monsoon Window (Estimated)',
        note: 'Monsoon period generally sees thinner tourist queues and quieter beaches/forts.',
      };
    }
    return {
      classification: 'Shoulder Season (Estimated)',
      note: 'Transitional weather keeps daytime sightseeing noticeably calmer outside weekends.',
    };
  }

  if (isHillOrHimalaya) {
    if (/apr|may|jun|oct|dec/.test(m)) {
      return {
        classification: 'Peak Season (Estimated)',
        note: 'School holiday summer escapes and holiday snow windows create heavy midday queues at cable cars and view points.',
      };
    }
    if (/jul|aug|jan|feb/.test(m)) {
      return {
        classification: 'Off-Peak / Monsoon Window (Estimated)',
        note: 'Fewer casual groups visit during rain/deep winter; check weather/road openings.',
      };
    }
    return {
      classification: 'Shoulder Season (Estimated)',
      note: 'Pleasant transitional period with moderate crowds on weekdays.',
    };
  }

  if (/oct|nov|dec|may|jun/.test(m)) {
    return {
      classification: 'Peak Season (Estimated)',
      note: 'Major festive and school vacation months typically see elevated weekend footfall.',
    };
  }
  return {
    classification: 'Shoulder Season (Estimated)',
    note: 'Standard seasonal visitor flow with sharper weekend peaks.',
  };
}

function inferHistoricalCrowdPattern(
  place: CrowdInputPlace,
  season: ReturnType<typeof classifySeason>['classification'],
  gems: CrowdInputPlace[]
) {
  const hay = `${place.name} ${place.description || ''} ${(place.categoryTags || []).join(' ')}`.toLowerCase();
  const isLessCrowded =
    (place.categoryTags || []).some((t) => t.toLowerCase().includes('less crowded')) ||
    (place.crowdLevel || '').toLowerCase().includes('low');

  let peakBusyWindows = ['11:00 AM – 03:30 PM (estimated midday tour arrival)', 'Saturday & Sunday afternoons'];
  let recommendedQuietWindows = ['07:30 AM – 09:30 AM (opening hour)', 'Tuesday – Thursday mornings'];
  let busyReason = 'Historical visitor patterns show tour buses and day-trippers concentrating around midday.';

  if (/gondola|cable car|ropeway|boat|shikara|ferry/.test(hay)) {
    peakBusyWindows = ['10:00 AM – 02:30 PM (ticket & boarding queues)', 'Public holidays & long weekends'];
    recommendedQuietWindows = ['First morning slot (08:30 – 09:45 AM)', 'Pre-booked weekday afternoon slot'];
    busyReason = 'Fixed boarding capacity creates bottlenecks whenever tour groups arrive simultaneously.';
  } else if (/sunset|beach|promenade|lake|ghat|bazaar|market/.test(hay)) {
    peakBusyWindows = ['05:00 PM – 07:30 PM (sunset & evening stroll peak)', 'Friday – Sunday evenings'];
    recommendedQuietWindows = ['06:30 AM – 08:30 AM (calm sunrise window)', 'Late morning 09:30 – 11:30 AM'];
    busyReason = 'Evening golden-hour appeal and dinner footfall concentrate crowds before dusk.';
  } else if (/temple|shrine|monastery|mosque/.test(hay)) {
    peakBusyWindows = ['09:00 AM – 12:00 PM & festival mornings', 'Weekend darshan hours'];
    recommendedQuietWindows = ['Early morning opening (06:00 – 07:45 AM)', 'Mid-afternoon 02:30 – 04:00 PM'];
    busyReason = 'Morning prayer rituals and tour group timings overlap sharply.';
  } else if (isLessCrowded) {
    peakBusyWindows = ['12:00 PM – 02:30 PM on holiday weekends (usually light–moderate)'];
    recommendedQuietWindows = ['Morning or late afternoon on any weekday'];
    busyReason = 'Historically receives lower footfall than headline city landmarks, especially outside peak weekends.';
  } else if (season === 'Off-Peak / Monsoon Window (Estimated)') {
    peakBusyWindows = ['12:00 PM – 03:00 PM on weekends (moderate overall)'];
  }

  const swapGem = gems.find((g) => g.name !== place.name);
  const alternativeSuggestion = swapGem
    ? `Pair with ${swapGem.name} during peak hours, then visit ${place.name} at ${recommendedQuietWindows[0].split(' (')[0]}.`
    : `Target ${recommendedQuietWindows[0]} on a weekday instead of midday weekends.`;

  return {
    peakBusyWindows,
    recommendedQuietWindows,
    busyReason,
    alternativeSuggestion,
  };
}

const AI_CROWD_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    aiPatternNote: { type: Type.STRING },
  },
  required: ['aiPatternNote'],
};

export async function runCrowdIntelAgent(input: CrowdIntelInput) {
  const destination = input.destination.trim();
  const season = classifySeason(destination, input.month || 'May');
  const majorPlaces = Array.isArray(input.places) ? input.places.slice(0, 8) : [];
  const gems = Array.isArray(input.hiddenGems) ? input.hiddenGems.slice(0, 4) : [];
  const combined = [...majorPlaces, ...gems.slice(0, 2)];

  const items = combined.map((p, idx) => {
    const pattern = inferHistoricalCrowdPattern(p, season.classification, gems);
    return {
      id: `crowd-${idx}`,
      attractionName: p.name,
      categoryLabel: p.categoryTags?.slice(0, 2).join(' · ') || 'Sightseeing Landmark',
      historicalPatternLabel: 'Historical / Seasonal Estimate' as const,
      peakBusyWindows: pattern.peakBusyWindows,
      recommendedQuietWindows: pattern.recommendedQuietWindows,
      busyReason: `${pattern.busyReason} (${season.note})`,
      alternativeSuggestion: pattern.alternativeSuggestion,
      liveCrowdAvailable: false as const,
      liveCrowdStatus: 'Unavailable — no live footfall sensor connected',
    };
  });

  let aiPatternNote: string | undefined;
  if (input.useAi) {
    const ai = getAiClient();
    if (ai) {
      const res = await executeStructuredAgentCall<{ aiPatternNote: string }>({
        ai,
        agentLabel: 'Crowd Intelligence Pattern Advisor',
        systemInstruction: `${SHARED_TRUST_RULES}\nCRITICAL: NEVER invent real-time crowd percentages or live wait times. Label every insight strictly as a historical/seasonal estimate.`,
        prompt: `For ${destination} in ${input.month}${
          input.startDate ? ` (starting ${input.startDate})` : ''
        }, give a concise 2-sentence seasonal & weekday-vs-weekend crowd planning note covering ${combined
          .slice(0, 5)
          .map((p) => p.name)
          .join(', ')}.`,
        schema: AI_CROWD_SCHEMA,
      });
      aiPatternNote = res.data.aiPatternNote;
    }
  }

  return {
    destination,
    travelWindowLabel: input.startDate ? `${input.startDate} (${input.month})` : `${input.month} 2026`,
    seasonClassification: season.classification,
    liveCrowdFeedConnected: false as const,
    liveVsHistoricalNotice:
      'Live real-time crowd occupancy is NOT available (no live venue sensor feed connected) and is NEVER fabricated. All busy windows below are Historical / Seasonal Estimates only.',
    items,
    ...(aiPatternNote ? { aiPatternNote } : {}),
    generatedAt: new Date().toISOString(),
  };
}
