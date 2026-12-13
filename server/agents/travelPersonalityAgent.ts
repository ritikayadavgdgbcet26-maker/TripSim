import {
  executeStructuredAgentCall,
  getAiClient,
  type Schema,
  Type,
} from '../groqClient.ts';
import { SHARED_TRUST_RULES } from '../types.ts';

export const VALID_PERSONALITY_TRAITS = [
  'Nature and mountains',
  'Beaches',
  'Adventure',
  'History and heritage',
  'Culture and spirituality',
  'Shopping and city exploration',
  'Relaxation',
  'Food and local experiences',
] as const;

export type ValidTrait = (typeof VALID_PERSONALITY_TRAITS)[number];

export interface TravelPersonalityInput {
  selectedTraits: string[];
  searchQuery?: string;
  days: number;
  travelers: number;
  scope: 'Domestic' | 'International' | 'Either';
  bypassCache?: boolean;
}

const PERSONALITY_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    personaTitle: { type: Type.STRING },
    profileSummary: { type: Type.STRING },
    dominantThemes: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    idealTripPacing: { type: Type.STRING },
    rankingPriorities: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    whatToAvoid: { type: Type.STRING },
  },
  required: [
    'personaTitle',
    'profileSummary',
    'dominantThemes',
    'idealTripPacing',
    'rankingPriorities',
    'whatToAvoid',
  ],
};

export async function runTravelPersonalityAgent(input: TravelPersonalityInput) {
  const ai = getAiClient();
  if (!ai) {
    throw new Error(
      'Groq API key is not configured on the server. Add GROQ_API_KEY in your server environment variables.'
    );
  }

  const traits = input.selectedTraits.filter((t): t is ValidTrait =>
    (VALID_PERSONALITY_TRAITS as readonly string[]).includes(t)
  );
  const safeTraits = traits.length > 0 ? traits : (['Nature and mountains', 'Food and local experiences'] as ValidTrait[]);

  const prompt = [
    `Selected travel preferences: ${safeTraits.join(', ')}`,
    input.searchQuery ? `Search focus / mood note: "${input.searchQuery}"` : '',
    `Trip context: ${input.days} days, ${input.travelers} ${input.travelers === 1 ? 'traveller' : 'travellers'}, scope: ${input.scope}.`,
    `Create a concise, insightful travel personality profile and 3–4 concrete ranking priorities that an AI discovery agent should use to rank destinations for this traveller.`,
  ]
    .filter(Boolean)
    .join('\n');

  const cacheKey = [
    'discover-personality',
    [...safeTraits].sort().join(',').toLowerCase(),
    (input.searchQuery || '').toLowerCase(),
    input.days,
    input.travelers,
    input.scope,
  ].join('|');

  const res = await executeStructuredAgentCall<{
    personaTitle: string;
    profileSummary: string;
    dominantThemes: string[];
    idealTripPacing: string;
    rankingPriorities: string[];
    whatToAvoid: string;
  }>({
    ai,
    agentLabel: 'Travel Personality Agent',
    systemInstruction: `${SHARED_TRUST_RULES}\nSynthesize a grounded, non-cliché traveller personality profile based strictly on the selected preferences. Do not invent numeric personality test scores.`,
    prompt,
    schema: PERSONALITY_SCHEMA,
    cacheKey,
    bypassCache: Boolean(input.bypassCache),
  });

  const raw = res.data as Partial<{
    personaTitle: unknown;
    profileSummary: unknown;
    dominantThemes: unknown;
    idealTripPacing: unknown;
    rankingPriorities: unknown;
    whatToAvoid: unknown;
  }>;

  const toStr = (v: unknown, fallback: string) =>
    typeof v === 'string' && v.trim() ? v.trim() : fallback;
  const toStrArr = (v: unknown, fallback: string[]) => {
    const arr = Array.isArray(v)
      ? v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim())
      : [];
    return arr.length > 0 ? arr : fallback;
  };

  return {
    data: {
      personaTitle: toStr(raw.personaTitle, `${safeTraits[0]} Explorer`),
      profileSummary: toStr(
        raw.profileSummary,
        `Tailored ${input.days}-day itinerary preferences focused on ${safeTraits.join(', ')}.`
      ),
      dominantThemes: toStrArr(raw.dominantThemes, safeTraits.slice(0, 3)),
      idealTripPacing: toStr(raw.idealTripPacing, 'Balanced pace'),
      rankingPriorities: toStrArr(raw.rankingPriorities, [
        `Strong alignment with ${safeTraits.slice(0, 2).join(' and ')}`,
        'Realistic total trip budget in INR',
        'Smooth transit connectivity for the chosen duration',
      ]),
      whatToAvoid: toStr(
        raw.whatToAvoid,
        'Overpacked multi-stop transit routes that eat into rest and exploration time.'
      ),
      selectedTraits: safeTraits,
      sourceLabel: 'Groq AI Travel Personality Agent',
      generatedAt: new Date().toISOString(),
    },
    cached: res.cached,
  };
}
