// server/vercelEntry.ts
import "dotenv/config";

// server/app.ts
import express from "express";

// server/groqClient.ts
import OpenAI from "openai";
var GROQ_BASE_URL = "https://api.groq.com/openai/v1";
var RAW_GROQ_MODEL = process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-120b";
var DEFAULT_MODEL = RAW_GROQ_MODEL === "gpt-oss-120b" ? "openai/gpt-oss-120b" : RAW_GROQ_MODEL;
var CACHE_TTL_MS = 15 * 60 * 1e3;
var MAX_CACHE_ENTRIES = 250;
var MAX_CONCURRENT_CALLS = 3;
var SchemaType = {
  OBJECT: "object",
  ARRAY: "array",
  STRING: "string",
  NUMBER: "number",
  INTEGER: "integer",
  BOOLEAN: "boolean"
};
var Type = SchemaType;
var responseCache = /* @__PURE__ */ new Map();
var activeRequests = 0;
var waitQueue = [];
async function acquireSlot() {
  if (activeRequests < MAX_CONCURRENT_CALLS) {
    activeRequests += 1;
    return;
  }
  await new Promise((resolve) => {
    waitQueue.push(() => {
      activeRequests += 1;
      resolve();
    });
  });
}
function releaseSlot() {
  activeRequests = Math.max(0, activeRequests - 1);
  const next = waitQueue.shift();
  if (next) next();
}
function getAiClient() {
  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (!groqKey || groqKey === "MY_GROQ_API_KEY") {
    return null;
  }
  return new OpenAI({
    apiKey: groqKey,
    baseURL: GROQ_BASE_URL
  });
}
function buildTripCacheKey(agentName, params, extra = "") {
  const normalizedInterests = [...params.interests].sort().join(",").toLowerCase();
  return [
    agentName,
    params.origin.toLowerCase(),
    params.destination.toLowerCase(),
    params.month.toLowerCase(),
    params.startDate ?? "",
    params.endDate ?? "",
    params.days,
    params.travelers,
    params.travelerType ?? "",
    params.budgetTier,
    params.totalBudgetInr ?? "",
    params.diet,
    normalizedInterests,
    extra
  ].join("|");
}
function getFromCache(key) {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  responseCache.delete(key);
  responseCache.set(key, entry);
  return entry.value;
}
function setCachedAgentResult(key, value) {
  if (!key) return;
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(key, {
    value,
    expiresAt: Date.now() + CACHE_TTL_MS
  });
}
function parseAgentJson(rawText) {
  let cleaned = rawText.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const fencedMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fencedMatch && fencedMatch[1]) {
    cleaned = fencedMatch[1].trim();
  }
  try {
    const parsed = JSON.parse(cleaned);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      return parsed;
    }
  } catch {
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        const sliced = cleaned.slice(firstBrace, lastBrace + 1);
        const parsed = JSON.parse(sliced);
        if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
          return parsed;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}
function extractErrorText(err) {
  if (!err) return "Groq simulation agent failed.";
  if (typeof err === "string") return err.trim() || "Groq simulation agent failed.";
  if (err instanceof Error && err.message.trim()) return err.message.trim();
  if (typeof err === "object") {
    const obj = err;
    if (obj.error && typeof obj.error === "object") {
      const nested = obj.error;
      if (typeof nested.message === "string" && nested.message.trim()) {
        return nested.message.trim();
      }
    }
    if (typeof obj.message === "string" && obj.message.trim()) {
      return obj.message.trim();
    }
    try {
      return JSON.stringify(obj);
    } catch {
      return "Groq simulation agent failed.";
    }
  }
  return String(err);
}
function formatGroqError(err) {
  const errObj = err;
  const statusFromErr = typeof errObj?.status === "number" ? errObj.status : void 0;
  const codeFromErr = typeof errObj?.code === "string" ? errObj.code : typeof errObj?.error?.code === "string" ? errObj.error.code : "";
  const rawMessage = extractErrorText(err);
  const combined = `${statusFromErr ?? ""} ${codeFromErr} ${rawMessage}`.toLowerCase();
  if (statusFromErr === 429 || combined.includes("429") || combined.includes("rate_limit") || combined.includes("rate limit") || combined.includes("quota")) {
    return {
      status: 429,
      message: "Groq API rate limit or quota reached. Please wait a few seconds and click Retry."
    };
  }
  if (statusFromErr === 401 || statusFromErr === 403 || combined.includes("invalid_api_key") || combined.includes("invalid api key") || combined.includes("unauthorized") || combined.includes("authentication")) {
    return {
      status: 401,
      message: "Groq API key is invalid or unauthorized. Please verify GROQ_API_KEY in your server environment variables."
    };
  }
  if (statusFromErr === 503 || combined.includes("503") || combined.includes("overloaded") || combined.includes("unavailable") || combined.includes("service_unavailable")) {
    return {
      status: 503,
      message: "Groq AI service is temporarily experiencing high demand. Please click Retry in a few seconds."
    };
  }
  if (combined.includes("timed out") || combined.includes("aborted")) {
    return {
      status: 504,
      message: rawMessage.includes("timed out") ? rawMessage : "Groq AI request timed out. Please retry."
    };
  }
  if (statusFromErr === 404 || combined.includes("model_not_found") || combined.includes("malformed json") || combined.includes("empty response") || combined.includes("json_validate_failed")) {
    return {
      status: 502,
      message: rawMessage
    };
  }
  return {
    status: statusFromErr && statusFromErr >= 400 && statusFromErr < 600 ? statusFromErr : 500,
    message: rawMessage.length > 260 ? `${rawMessage.slice(0, 257)}...` : rawMessage
  };
}
async function executeStructuredAgentCall({
  ai,
  agentLabel,
  systemInstruction,
  prompt,
  schema,
  cacheKey,
  bypassCache = false,
  timeoutMs = 45e3
}) {
  if (cacheKey && !bypassCache) {
    const hit = getFromCache(cacheKey);
    if (hit) {
      return { data: hit, cached: true };
    }
  }
  let lastError;
  const schemaText = JSON.stringify(schema);
  let useJsonMode = true;
  let useReasoningEffort = DEFAULT_MODEL.includes("gpt-oss");
  for (let attempt = 0; attempt < 2; attempt++) {
    await acquireSlot();
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort(new Error(`${agentLabel} timed out after ${Math.round(timeoutMs / 1e3)}s.`));
    }, timeoutMs);
    try {
      const response = await ai.chat.completions.create(
        {
          model: DEFAULT_MODEL,
          temperature: 0.35,
          max_completion_tokens: 8192,
          ...useReasoningEffort ? { reasoning_effort: "low" } : {},
          ...useJsonMode ? { response_format: { type: "json_object" } } : {},
          messages: [
            {
              role: "system",
              content: `${systemInstruction}

STRICT JSON OUTPUT REQUIREMENT:
Return ONLY a single valid JSON object (no markdown fences, no commentary) matching this exact JSON Schema (include every required field):
${schemaText}`
            },
            {
              role: "user",
              content: prompt
            }
          ]
        },
        { signal: controller.signal }
      );
      const choice = response.choices?.[0];
      const rawText = (choice?.message?.content ?? "").trim();
      if (!rawText) {
        const reason = choice?.finish_reason ? ` (finish_reason: ${choice.finish_reason})` : "";
        throw new Error(`${agentLabel} returned an empty response${reason}.`);
      }
      const parsed = parseAgentJson(rawText);
      if (!parsed) {
        throw new Error(`${agentLabel} returned malformed JSON.`);
      }
      if (cacheKey) {
        setCachedAgentResult(cacheKey, parsed);
      }
      return { data: parsed, cached: false };
    } catch (err) {
      lastError = controller.signal.aborted && controller.signal.reason instanceof Error ? controller.signal.reason : err;
      const msg = extractErrorText(lastError).toLowerCase();
      const status = err?.status;
      if (msg.includes("json_validate_failed")) {
        useJsonMode = false;
      }
      if (msg.includes("reasoning_effort")) {
        useReasoningEffort = false;
      }
      const isTransient = status === 503 || status === 502 || msg.includes("503") || msg.includes("econnreset") || msg.includes("etimedout") || msg.includes("empty response") || msg.includes("malformed json") || msg.includes("json_validate_failed") || msg.includes("reasoning_effort");
      if (attempt === 0 && isTransient) {
        await new Promise((r) => setTimeout(r, 700));
        continue;
      }
      throw lastError;
    } finally {
      clearTimeout(timer);
      releaseSlot();
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`${agentLabel} failed.`);
}

// server/types.ts
var SHARED_TRUST_RULES = [
  "STRICT RELIABILITY & PRICING RULES (NON-NEGOTIABLE):",
  '1. Always express every cost in Indian Rupees (INR / \u20B9) as realistic RANGES labeled "(estimated)" (e.g., "\u20B94,500 \u2013 \u20B97,200 (estimated)").',
  '2. Distinguish clearly between: (a) Verified live information (only if actually retrieved from a live feed \u2014 we have NO live booking/schedule/weather API connected here, so NEVER claim "Verified live"), (b) Reliable reference not confirmed live ("Reliable reference \u2014 unconfirmed live"), (c) AI-generated estimate ("AI Estimate"), and (d) Unavailable ("Unavailable / Unverified").',
  "3. NEVER invent live transport schedules, train/flight numbers, hotel room availability, star ratings/review counts, ticket availability, opening-hour guarantees, or booking URLs.",
  '4. Whenever an exact operator name, property name, restaurant name, opening hour, or entry fee is uncertain, explicitly write "unverified" (e.g., "Boutique Stay in Old Town (unverified)").',
  '5. Always set sourceName to an honest attribution (e.g., "AI travel simulation estimate (no live API feed)") and lastChecked to "Not checked live".',
  "6. Return only clean, valid JSON strictly matching the schema."
].join("\n");
function deriveTravelerGroupType(travelers, requested) {
  if (requested === "Solo" || requested === "Couple" || requested === "Family" || requested === "Group") {
    return requested;
  }
  if (travelers === 1) return "Solo";
  if (travelers === 2) return "Couple";
  if (travelers <= 5) return "Family";
  return "Group";
}
function sanitizeSimulationRequest(body) {
  const origin = typeof body.origin === "string" ? body.origin.trim().slice(0, 100) : "";
  const destination = typeof body.destination === "string" ? body.destination.trim().slice(0, 100) : "";
  const month = typeof body.month === "string" ? body.month.trim().slice(0, 30) : "May";
  const daysRaw = Number(body.days);
  const travelersRaw = Number(body.travelers);
  const budgetTier = body.budgetTier;
  const diet = body.diet;
  const interestsRaw = Array.isArray(body.interests) ? body.interests : [];
  const startDate = typeof body.startDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.startDate.trim()) ? body.startDate.trim() : void 0;
  const endDate = typeof body.endDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.endDate.trim()) ? body.endDate.trim() : void 0;
  const totalBudgetRaw = Number(body.totalBudgetInr);
  const totalBudgetInr = Number.isFinite(totalBudgetRaw) && totalBudgetRaw > 0 ? Math.min(1e8, Math.round(totalBudgetRaw)) : void 0;
  if (!origin) return "Please provide an origin city.";
  if (!destination) return "Please provide a destination.";
  if (!Number.isInteger(daysRaw) || daysRaw < 1 || daysRaw > 30) {
    return "Number of days must be between 1 and 30.";
  }
  if (!Number.isInteger(travelersRaw) || travelersRaw < 1 || travelersRaw > 20) {
    return "Number of travelers must be between 1 and 20.";
  }
  if (budgetTier !== "Budget" && budgetTier !== "Mid-range" && budgetTier !== "Luxury") {
    return "Invalid budget tier.";
  }
  if (diet !== "Veg" && diet !== "Non-veg") {
    return "Invalid diet preference.";
  }
  const interests = interestsRaw.filter((item) => typeof item === "string" && item.trim().length > 0).map((item) => item.trim().slice(0, 40)).slice(0, 10);
  return {
    origin,
    destination,
    month: month || "May",
    days: daysRaw,
    travelers: travelersRaw,
    budgetTier,
    diet,
    interests,
    ...startDate ? { startDate } : {},
    ...endDate ? { endDate } : {},
    travelerType: deriveTravelerGroupType(travelersRaw, body.travelerType),
    ...totalBudgetInr ? { totalBudgetInr } : {}
  };
}

// server/agents/coordinatorAgent.ts
var COORDINATOR_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    tripBrief: { type: Type.STRING },
    normalizedGroupSummary: { type: Type.STRING },
    missingInformation: { type: Type.ARRAY, items: { type: Type.STRING } },
    inconsistencies: { type: Type.ARRAY, items: { type: Type.STRING } },
    weatherAdvisory: {
      type: Type.OBJECT,
      properties: {
        available: { type: Type.BOOLEAN },
        summary: { type: Type.STRING },
        verificationStatus: { type: Type.STRING }
      },
      required: ["available", "summary", "verificationStatus"]
    },
    taskDistribution: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          agentName: { type: Type.STRING },
          objective: { type: Type.STRING },
          keyInputsUsed: { type: Type.ARRAY, items: { type: Type.STRING } }
        },
        required: ["agentName", "objective", "keyInputsUsed"]
      }
    },
    consistencyNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
    reliabilityNotice: { type: Type.STRING }
  },
  required: [
    "tripBrief",
    "normalizedGroupSummary",
    "missingInformation",
    "inconsistencies",
    "weatherAdvisory",
    "taskDistribution",
    "consistencyNotes",
    "reliabilityNotice"
  ]
};
var COORDINATOR_INSTRUCTION = `You are TripSim's Central Trip Coordinator Agent.
Responsibilities:
1. Extract and confirm origin, destination, travel dates/month, duration, number of travelers, group type (Solo/Couple/Family/Group), and budget target/tier.
2. Identify missing information (e.g., exact departure dates not supplied, optional target budget not set, dietary specifics) and practical inconsistencies (e.g., long overland distance for short trip days, peak-season demand vs tight budget, high-altitude travel speed).
3. Coordinate the 6 specialist agent groups (Transport Intelligence, Accommodation Intelligence, Food Intelligence, Tourist Attractions Intelligence, Smart Itinerary Generator, Smart Budget Management) with non-overlapping tasks and shared rules to avoid duplicate or contradictory recommendations.
4. For weatherAdvisory: NO live weather API is connected. Always set available to false and verificationStatus to "Unavailable (no live weather feed)" while giving only general seasonal notes if relevant.
${SHARED_TRUST_RULES}`;
async function runCoordinatorAgent(ai, params, bypassCache = false) {
  const dateText = params.startDate && params.endDate ? `${params.startDate} to ${params.endDate} (${params.month})` : `${params.month} (exact dates unspecified)`;
  const budgetText = params.totalBudgetInr ? `${params.budgetTier} tier with target cap \u20B9${params.totalBudgetInr.toLocaleString("en-IN")}` : `${params.budgetTier} tier (no explicit cap given)`;
  const prompt = [
    `Analyze and coordinate this trip simulation:`,
    `- Origin: ${params.origin}`,
    `- Destination: ${params.destination}`,
    `- Dates / Month: ${dateText}`,
    `- Duration: ${params.days} day(s)`,
    `- Travelers: ${params.travelers} (${params.travelerType})`,
    `- Budget: ${budgetText}`,
    `- Diet: ${params.diet}`,
    `- Interests: ${params.interests.join(", ") || "General sightseeing"}`,
    `Provide a concise tripBrief, identify missingInformation & inconsistencies honestly, distribute tasks across all 6 specialist domains, and list consistency rules so agents do not contradict one another.`
  ].join("\n");
  return executeStructuredAgentCall({
    ai,
    agentLabel: "Trip Coordinator Agent",
    systemInstruction: COORDINATOR_INSTRUCTION,
    prompt,
    schema: COORDINATOR_SCHEMA,
    cacheKey: buildTripCacheKey("coordinator", params),
    bypassCache
  });
}

// server/agents/transportAgent.ts
var BUS_SCHEMA = {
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
          lastChecked: { type: Type.STRING }
        },
        required: [
          "operatorType",
          "routeSummary",
          "boardingPoints",
          "droppingPoints",
          "duration",
          "estimatedFareRangeInr",
          "notes",
          "verificationStatus",
          "priceLabel",
          "sourceName",
          "lastChecked"
        ]
      }
    }
  },
  required: ["available", "statusNote", "routes"]
};
var BUS_INSTRUCTION = `You are TripSim's Bus Intelligence Suite coordinating:
- Bus Route Discovery Agent
- Bus Operator Comparison Agent (state RTC vs private AC sleeper/Volvo \u2014 mark uncertain names "unverified")
- Bus Fare Estimation Agent (INR ranges labeled "estimated")
- Boarding and Dropping Point Agent
- Bus Journey Duration Agent
If there is no practical direct bus between origin and destination, set available=false or explain the required transfer leg honestly. Never invent live bus departure times or seat counts.
${SHARED_TRUST_RULES}`;
var TRAIN_SCHEMA = {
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
          lastChecked: { type: Type.STRING }
        },
        required: [
          "trainServiceType",
          "routeSummary",
          "classesAvailable",
          "stationConnectivity",
          "scheduleNote",
          "duration",
          "estimatedFareRangeInr",
          "verificationStatus",
          "priceLabel",
          "sourceName",
          "lastChecked"
        ]
      }
    }
  },
  required: ["available", "statusNote", "routes"]
};
var TRAIN_INSTRUCTION = `You are TripSim's Train Intelligence Suite coordinating:
- Train Route Discovery Agent
- Train Schedule Verification Agent (NEVER invent live train numbers, PNR availability, or confirmed departure timings; state "Schedule unverified live \u2014 check IRCTC/NTES")
- Train Class and Fare Agent (Sleeper, 3AC, 2AC, Chair Car estimated INR ranges)
- Station Connectivity Agent (nearest railhead & last-mile transfer if destination has no railway station)
- Train Journey Comparison Agent
${SHARED_TRUST_RULES}`;
var FLIGHT_SCHEMA = {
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
          lastChecked: { type: Type.STRING }
        },
        required: [
          "airlineCategory",
          "airportRoute",
          "connectionType",
          "duration",
          "estimatedFareRangeInr",
          "notes",
          "verificationStatus",
          "priceLabel",
          "sourceName",
          "lastChecked"
        ]
      }
    }
  },
  required: ["available", "statusNote", "nearestAirports", "routes"]
};
var FLIGHT_INSTRUCTION = `You are TripSim's Flight Intelligence Suite coordinating:
- Airport Discovery Agent (nearest origin & destination airports + airport transfer note)
- Flight Route Agent
- Airline Comparison Agent (full-service vs low-cost carrier categories; never fabricate flight numbers or live seat fares)
- Connecting Flight Agent (direct vs 1-stop hub options)
- Flight Fare Estimation Agent (INR fare range for all travelers labeled "estimated")
${SHARED_TRUST_RULES}`;
var ROAD_SCHEMA = {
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
    lastChecked: { type: Type.STRING }
  },
  required: [
    "available",
    "primaryHighway",
    "distanceKm",
    "estimatedDuration",
    "estimatedFuelCostInr",
    "estimatedTollInr",
    "taxiVsSelfDrive",
    "notes",
    "verificationStatus",
    "priceLabel",
    "sourceName",
    "lastChecked"
  ]
};
var ROAD_INSTRUCTION = `You are TripSim's Road Travel Intelligence Suite coordinating:
- Road Route Planning Agent
- Distance and Duration Agent
- Fuel Cost Estimation Agent (INR estimate based on typical fuel mileage)
- Toll Estimation Agent (FASTag highway toll estimate labeled "estimated" or "unverified")
- Taxi and Self-Drive Comparison Agent
${SHARED_TRUST_RULES}`;
var LOCAL_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    metroOrLocalTrain: {
      type: Type.OBJECT,
      properties: {
        available: { type: Type.BOOLEAN },
        estimatedPriceRangeInr: { type: Type.STRING },
        notes: { type: Type.STRING },
        verificationStatus: { type: Type.STRING }
      },
      required: ["available", "estimatedPriceRangeInr", "notes", "verificationStatus"]
    },
    localBus: {
      type: Type.OBJECT,
      properties: {
        available: { type: Type.BOOLEAN },
        estimatedPriceRangeInr: { type: Type.STRING },
        notes: { type: Type.STRING },
        verificationStatus: { type: Type.STRING }
      },
      required: ["available", "estimatedPriceRangeInr", "notes", "verificationStatus"]
    },
    autoRickshaw: {
      type: Type.OBJECT,
      properties: {
        available: { type: Type.BOOLEAN },
        estimatedPriceRangeInr: { type: Type.STRING },
        notes: { type: Type.STRING },
        verificationStatus: { type: Type.STRING }
      },
      required: ["available", "estimatedPriceRangeInr", "notes", "verificationStatus"]
    },
    taxiAndCab: {
      type: Type.OBJECT,
      properties: {
        available: { type: Type.BOOLEAN },
        estimatedPriceRangeInr: { type: Type.STRING },
        notes: { type: Type.STRING },
        verificationStatus: { type: Type.STRING }
      },
      required: ["available", "estimatedPriceRangeInr", "notes", "verificationStatus"]
    },
    lastMileConnectivity: {
      type: Type.OBJECT,
      properties: {
        summary: { type: Type.STRING },
        estimatedPriceRangeInr: { type: Type.STRING },
        verificationStatus: { type: Type.STRING }
      },
      required: ["summary", "estimatedPriceRangeInr", "verificationStatus"]
    }
  },
  required: [
    "metroOrLocalTrain",
    "localBus",
    "autoRickshaw",
    "taxiAndCab",
    "lastMileConnectivity"
  ]
};
var LOCAL_INSTRUCTION = `You are TripSim's Local Transport Intelligence Suite coordinating:
- Metro and Local Train Agent (honestly set available=false if the destination has no metro/suburban rail)
- Local Bus Agent
- Auto-Rickshaw Agent
- Taxi and Cab Agent (app cabs, union taxis, full-day rentals)
- Last-Mile Connectivity Agent (station/airport to hotel/town center)
${SHARED_TRUST_RULES}`;
var COMPARISON_SCHEMA = {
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
          notes: { type: Type.STRING }
        },
        required: [
          "mode",
          "estimatedTotalCostInr",
          "duration",
          "transfers",
          "convenience",
          "informationReliability",
          "notes"
        ]
      }
    },
    mostEconomical: { type: Type.STRING },
    fastest: { type: Type.STRING },
    mostConvenient: { type: Type.STRING },
    winnerDeclared: { type: Type.BOOLEAN },
    comparisonNote: { type: Type.STRING }
  },
  required: [
    "rows",
    "mostEconomical",
    "fastest",
    "mostConvenient",
    "winnerDeclared",
    "comparisonNote"
  ]
};
var COMPARISON_INSTRUCTION = `You are TripSim's Transport Comparison Agent.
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
async function runTransportSubAgent(ai, subAgent, params, bypassCache = false) {
  const baseContext = `${params.travelers} traveler(s) (${params.travelerType}) from ${params.origin} to ${params.destination} in ${params.month} for ${params.days} days (Budget tier: ${params.budgetTier}).`;
  if (subAgent === "bus") {
    const res = await executeStructuredAgentCall({
      ai,
      agentLabel: "Bus Intelligence Agent",
      systemInstruction: BUS_INSTRUCTION,
      prompt: `Analyze bus travel for: ${baseContext} Include operator comparison, boarding/dropping hubs, duration, and INR fare estimates.`,
      schema: BUS_SCHEMA,
      cacheKey: buildTripCacheKey("transport:bus", params),
      bypassCache
    });
    return {
      ...res,
      data: {
        ...res.data,
        subAgentsUsed: [
          "Bus Route Discovery Agent",
          "Bus Operator Comparison Agent",
          "Bus Fare Estimation Agent",
          "Boarding and Dropping Point Agent",
          "Bus Journey Duration Agent"
        ]
      }
    };
  }
  if (subAgent === "train") {
    const res = await executeStructuredAgentCall({
      ai,
      agentLabel: "Train Intelligence Agent",
      systemInstruction: TRAIN_INSTRUCTION,
      prompt: `Analyze rail connectivity for: ${baseContext} Include train classes, station connectivity, unconfirmed schedule disclaimer, duration, and INR fare estimates.`,
      schema: TRAIN_SCHEMA,
      cacheKey: buildTripCacheKey("transport:train", params),
      bypassCache
    });
    return {
      ...res,
      data: {
        ...res.data,
        subAgentsUsed: [
          "Train Route Discovery Agent",
          "Train Schedule Verification Agent",
          "Train Class and Fare Agent",
          "Station Connectivity Agent",
          "Train Journey Comparison Agent"
        ]
      }
    };
  }
  if (subAgent === "flight") {
    const res = await executeStructuredAgentCall({
      ai,
      agentLabel: "Flight Intelligence Agent",
      systemInstruction: FLIGHT_INSTRUCTION,
      prompt: `Analyze air travel for: ${baseContext} Identify nearest airports, direct vs connecting routes, airline categories, duration, and INR round-trip estimates.`,
      schema: FLIGHT_SCHEMA,
      cacheKey: buildTripCacheKey("transport:flight", params),
      bypassCache
    });
    return {
      ...res,
      data: {
        ...res.data,
        subAgentsUsed: [
          "Airport Discovery Agent",
          "Flight Route Agent",
          "Airline Comparison Agent",
          "Connecting Flight Agent",
          "Flight Fare Estimation Agent"
        ]
      }
    };
  }
  if (subAgent === "road") {
    return executeStructuredAgentCall({
      ai,
      agentLabel: "Road Travel Intelligence Agent",
      systemInstruction: ROAD_INSTRUCTION,
      prompt: `Analyze road travel (self-drive and outstation taxi) for: ${baseContext} Include highway route, distance, duration, estimated fuel cost, estimated tolls, and taxi vs self-drive trade-offs.`,
      schema: ROAD_SCHEMA,
      cacheKey: buildTripCacheKey("transport:road", params),
      bypassCache
    });
  }
  return executeStructuredAgentCall({
    ai,
    agentLabel: "Local Transport Intelligence Agent",
    systemInstruction: LOCAL_INSTRUCTION,
    prompt: `Analyze intra-city & last-mile local transport inside ${params.destination} for: ${baseContext}`,
    schema: LOCAL_SCHEMA,
    cacheKey: buildTripCacheKey("transport:local", params),
    bypassCache
  });
}
var TRANSPORT_SUITE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    bus: BUS_SCHEMA,
    train: TRAIN_SCHEMA,
    flight: FLIGHT_SCHEMA,
    road: ROAD_SCHEMA,
    localModes: LOCAL_SCHEMA,
    comparison: COMPARISON_SCHEMA
  },
  required: ["bus", "train", "flight", "road", "localModes", "comparison"]
};
var TRANSPORT_COORDINATOR_INSTRUCTION = `You are TripSim's Transportation Intelligence Coordinator unifying six specialized transport planners in one structured analysis:
1. BUS INTELLIGENCE (Bus Route Discovery, Operator Comparison, Fare Estimation, Boarding/Dropping Points, Duration)
2. TRAIN INTELLIGENCE (Train Route Discovery, Schedule Verification with "Schedule unverified live \u2014 check IRCTC/NTES", Classes & Fares, Station Connectivity, Comparison)
3. FLIGHT INTELLIGENCE (Airport Discovery, Flight Routes, Airline Categories, Connecting Flights, INR Fare Estimation)
4. ROAD TRAVEL INTELLIGENCE (Highway Route, Distance & Duration, Fuel Cost, FASTag Tolls, Taxi vs Self-Drive)
5. LOCAL TRANSPORT INTELLIGENCE (Metro/Local Rail, Local Bus, Auto-Rickshaw, Taxi/Cab, Last-Mile Connectivity)
6. TRANSPORT COMPARISON AGENT (Compare total INR cost, duration, transfers, convenience, and reliability; show mostEconomical, fastest, and mostConvenient separately; set winnerDeclared=false whenever any mode is unavailable, lacks data, or relies purely on rough estimates).

If a mode has no practical service for this origin-destination pair (for example, no direct bus on an island/long-haul corridor, or no metro rail in a hill station), set available=false honestly. Never fabricate flight/train numbers, live departure times, or seat availability.
${SHARED_TRUST_RULES}`;
function buildIntercityAndLocalArrays(params, flightRes, trainRes, busRes, roadRes, localRes) {
  const intercity = [];
  if (flightRes) {
    const routes = Array.isArray(flightRes.routes) ? flightRes.routes : [];
    const first = routes[0];
    intercity.push({
      mode: "Flight",
      routeTitle: first?.airportRoute ? String(first.airportRoute) : `${params.origin} \u2192 ${params.destination} by Air`,
      estimatedFareRangeInr: first?.estimatedFareRangeInr ? String(first.estimatedFareRangeInr) : String(flightRes.statusNote ?? "Unavailable"),
      duration: first?.duration ? String(first.duration) : "Varies",
      tips: String(flightRes.statusNote ?? first?.notes ?? ""),
      verificationStatus: first?.verificationStatus ? String(first.verificationStatus) : "AI Estimate"
    });
  }
  if (trainRes) {
    const routes = Array.isArray(trainRes.routes) ? trainRes.routes : [];
    const first = routes[0];
    intercity.push({
      mode: "Train",
      routeTitle: first?.routeSummary ? String(first.routeSummary) : `${params.origin} \u2192 ${params.destination} Rail`,
      estimatedFareRangeInr: first?.estimatedFareRangeInr ? String(first.estimatedFareRangeInr) : String(trainRes.statusNote ?? "Unavailable"),
      duration: first?.duration ? String(first.duration) : "Varies",
      tips: String(first?.scheduleNote ?? trainRes.statusNote ?? ""),
      verificationStatus: first?.verificationStatus ? String(first.verificationStatus) : "AI Estimate"
    });
  }
  if (busRes) {
    const routes = Array.isArray(busRes.routes) ? busRes.routes : [];
    const first = routes[0];
    intercity.push({
      mode: "Bus",
      routeTitle: first?.routeSummary ? String(first.routeSummary) : `${params.origin} \u2192 ${params.destination} Bus`,
      estimatedFareRangeInr: first?.estimatedFareRangeInr ? String(first.estimatedFareRangeInr) : String(busRes.statusNote ?? "Unavailable"),
      duration: first?.duration ? String(first.duration) : "Varies",
      tips: String(busRes.statusNote ?? first?.notes ?? ""),
      verificationStatus: first?.verificationStatus ? String(first.verificationStatus) : "AI Estimate"
    });
  }
  if (roadRes) {
    intercity.push({
      mode: "Road",
      routeTitle: String(roadRes.primaryHighway || `Road route to ${params.destination}`),
      estimatedFareRangeInr: `Fuel ${roadRes.estimatedFuelCostInr ?? "unverified"} + Toll ${roadRes.estimatedTollInr ?? "unverified"}`,
      duration: String(roadRes.estimatedDuration || "Varies"),
      tips: String(roadRes.taxiVsSelfDrive || roadRes.notes || ""),
      verificationStatus: String(roadRes.verificationStatus || "AI Estimate")
    });
  }
  const local = [];
  if (localRes) {
    const entries = [
      ["Metro / Local Rail", localRes.metroOrLocalTrain],
      ["Local Bus Network", localRes.localBus],
      ["Auto-Rickshaw", localRes.autoRickshaw],
      ["Taxi & App Cabs", localRes.taxiAndCab]
    ];
    for (const [label, obj] of entries) {
      if (obj) {
        local.push({
          name: obj.available ? label : `${label} (Unavailable)`,
          estimatedPriceRangeInr: String(obj.estimatedPriceRangeInr ?? "Unavailable"),
          notes: String(obj.notes ?? ""),
          verificationStatus: String(obj.verificationStatus ?? "AI Estimate")
        });
      }
    }
    const lastMile = localRes.lastMileConnectivity;
    if (lastMile) {
      local.push({
        name: "Last-Mile Transfers",
        estimatedPriceRangeInr: String(lastMile.estimatedPriceRangeInr ?? "unverified"),
        notes: String(lastMile.summary ?? ""),
        verificationStatus: String(lastMile.verificationStatus ?? "AI Estimate")
      });
    }
  }
  return { intercity, local };
}
async function runTransportCoordinator(ai, params, bypassCache = false) {
  const baseContext = `${params.travelers} traveler(s) (${params.travelerType}) from ${params.origin} to ${params.destination} in ${params.month} for ${params.days} days (Budget tier: ${params.budgetTier}${params.totalBudgetInr ? `, Target budget: \u20B9${params.totalBudgetInr}` : ""}).`;
  const suiteRes = await executeStructuredAgentCall({
    ai,
    agentLabel: "Transportation Intelligence Coordinator",
    systemInstruction: TRANSPORT_COORDINATOR_INSTRUCTION,
    prompt: `Build the complete Transportation Intelligence report for: ${baseContext} Include realistic INR ranges for the whole party, station/airport hubs, boarding points, highway fuel + tolls, intra-city transit, and a fair comparison.`,
    schema: TRANSPORT_SUITE_SCHEMA,
    cacheKey: buildTripCacheKey("transport:coordinator", params),
    bypassCache,
    timeoutMs: 6e4
  });
  const rawSuite = suiteRes.data;
  const busRes = rawSuite.bus && typeof rawSuite.bus === "object" ? {
    ...rawSuite.bus,
    subAgentsUsed: [
      "Bus Route Discovery Agent",
      "Bus Operator Comparison Agent",
      "Bus Fare Estimation Agent",
      "Boarding and Dropping Point Agent",
      "Bus Journey Duration Agent"
    ]
  } : null;
  const trainRes = rawSuite.train && typeof rawSuite.train === "object" ? {
    ...rawSuite.train,
    subAgentsUsed: [
      "Train Route Discovery Agent",
      "Train Schedule Verification Agent",
      "Train Class and Fare Agent",
      "Station Connectivity Agent",
      "Train Journey Comparison Agent"
    ]
  } : null;
  const flightRes = rawSuite.flight && typeof rawSuite.flight === "object" ? {
    ...rawSuite.flight,
    subAgentsUsed: [
      "Airport Discovery Agent",
      "Flight Route Agent",
      "Airline Comparison Agent",
      "Connecting Flight Agent",
      "Flight Fare Estimation Agent"
    ]
  } : null;
  const roadRes = rawSuite.road && typeof rawSuite.road === "object" ? rawSuite.road : null;
  const localRes = rawSuite.localModes && typeof rawSuite.localModes === "object" ? rawSuite.localModes : null;
  let comparison = rawSuite.comparison && typeof rawSuite.comparison === "object" ? { ...rawSuite.comparison } : null;
  const availableIntercityCount = [flightRes, trainRes, busRes, roadRes].filter(
    (m) => m && m.available === true
  ).length;
  if (comparison && availableIntercityCount < 2) {
    comparison = {
      ...comparison,
      winnerDeclared: false,
      comparisonNote: String(comparison.comparisonNote || "") || "Insufficient direct multi-mode options to declare a single overall winner; review available corridors separately."
    };
  }
  if (!suiteRes.cached) {
    if (busRes) setCachedAgentResult(buildTripCacheKey("transport:bus", params), busRes);
    if (trainRes) setCachedAgentResult(buildTripCacheKey("transport:train", params), trainRes);
    if (flightRes) setCachedAgentResult(buildTripCacheKey("transport:flight", params), flightRes);
    if (roadRes) setCachedAgentResult(buildTripCacheKey("transport:road", params), roadRes);
    if (localRes) setCachedAgentResult(buildTripCacheKey("transport:local", params), localRes);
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
      ...busRes ? { bus: busRes } : {},
      ...trainRes ? { train: trainRes } : {},
      ...flightRes ? { flight: flightRes } : {},
      ...roadRes ? { road: roadRes } : {},
      ...localRes ? { localModes: localRes } : {},
      ...comparison ? { comparison } : {}
    }
  };
}

// server/agents/stayAgent.ts
var STAY_ITEM_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    name: { type: Type.STRING },
    area: { type: Type.STRING },
    estimatedPricePerNightInr: { type: Type.STRING },
    distanceFromAttractions: { type: Type.STRING },
    amenities: { type: Type.ARRAY, items: { type: Type.STRING } },
    safetyAndSuitability: { type: Type.STRING },
    pros: { type: Type.ARRAY, items: { type: Type.STRING } },
    cons: { type: Type.ARRAY, items: { type: Type.STRING } },
    verificationStatus: { type: Type.STRING },
    priceLabel: { type: Type.STRING },
    sourceName: { type: Type.STRING },
    lastChecked: { type: Type.STRING }
  },
  required: [
    "name",
    "area",
    "estimatedPricePerNightInr",
    "distanceFromAttractions",
    "amenities",
    "safetyAndSuitability",
    "pros",
    "cons",
    "verificationStatus",
    "priceLabel",
    "sourceName",
    "lastChecked"
  ]
};
var STAY_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    budget: { type: Type.ARRAY, items: STAY_ITEM_SCHEMA },
    midRange: { type: Type.ARRAY, items: STAY_ITEM_SCHEMA },
    luxury: { type: Type.ARRAY, items: STAY_ITEM_SCHEMA },
    hostels: { type: Type.ARRAY, items: STAY_ITEM_SCHEMA },
    homestays: { type: Type.ARRAY, items: STAY_ITEM_SCHEMA },
    priceComparisonSummary: { type: Type.STRING },
    locationConnectivitySummary: { type: Type.STRING },
    safetyAdvisory: { type: Type.STRING }
  },
  required: [
    "budget",
    "midRange",
    "luxury",
    "hostels",
    "homestays",
    "priceComparisonSummary",
    "locationConnectivitySummary",
    "safetyAdvisory"
  ]
};
var STAY_INSTRUCTION = `You are TripSim's Accommodation Intelligence Coordinator combining 7 specialized sub-agents:
- Hotel Discovery Agent
- Hostel and Budget Stay Agent
- Homestay Agent
- Price Comparison Agent
- Location and Connectivity Agent (distance from major attractions & transit)
- Amenities Agent
- Safety and Suitability Information Agent (suitability for Solo, Couple, Family, or Group travelers)

Organize results into 5 categories:
1. budget (3 budget stays)
2. midRange (3 mid-range stays)
3. luxury (3 premium stays)
4. hostels (2-3 hostels and shared accommodation options)
5. homestays (2-3 homestays / guesthouses)

NEVER invent live hotel room availability, guest review scores, or live booking tariffs. Mark uncertain property names explicitly with "(unverified)". Label all nightly prices "estimated".
${SHARED_TRUST_RULES}`;
async function runStayAgent(ai, params, bypassCache = false) {
  const prompt = [
    `Plan stays in ${params.destination} for ${params.travelers} traveler(s) (${params.travelerType}) visiting in ${params.month} for ${params.days} days.`,
    `Preferred tier: ${params.budgetTier}. Interests: ${params.interests.join(", ") || "General sightseeing"}.`,
    `Provide 3 options each for budget, midRange, and luxury, plus 2-3 options each for hostels and homestays.`,
    `For every property include neighborhood/area, estimated nightly INR price range, distance from key attractions, key amenities, safety & suitability for a ${params.travelerType}, pros/cons, and honest verificationStatus.`
  ].join("\n");
  return executeStructuredAgentCall({
    ai,
    agentLabel: "Accommodation Intelligence Agent",
    systemInstruction: STAY_INSTRUCTION,
    prompt,
    schema: STAY_SCHEMA,
    cacheKey: buildTripCacheKey("stay:v2", params),
    bypassCache
  });
}

// server/agents/foodAgent.ts
var RESTAURANT_ITEM_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    name: { type: Type.STRING },
    area: { type: Type.STRING },
    distanceFromCenter: { type: Type.STRING },
    estimatedPricePerPersonInr: { type: Type.STRING },
    whatToOrder: { type: Type.STRING },
    dietSuitability: { type: Type.STRING },
    notes: { type: Type.STRING },
    verificationStatus: { type: Type.STRING },
    priceLabel: { type: Type.STRING },
    sourceName: { type: Type.STRING },
    lastChecked: { type: Type.STRING }
  },
  required: [
    "name",
    "area",
    "distanceFromCenter",
    "estimatedPricePerPersonInr",
    "whatToOrder",
    "dietSuitability",
    "notes",
    "verificationStatus",
    "priceLabel",
    "sourceName",
    "lastChecked"
  ]
};
var FOOD_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    famousDishes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          dietTag: { type: Type.STRING },
          estimatedPriceRangeInr: { type: Type.STRING },
          description: { type: Type.STRING },
          regionalOrigin: { type: Type.STRING },
          verificationStatus: { type: Type.STRING }
        },
        required: [
          "name",
          "dietTag",
          "estimatedPriceRangeInr",
          "description",
          "regionalOrigin",
          "verificationStatus"
        ]
      }
    },
    restaurants: { type: Type.ARRAY, items: RESTAURANT_ITEM_SCHEMA },
    streetFood: { type: Type.ARRAY, items: RESTAURANT_ITEM_SCHEMA },
    cafes: { type: Type.ARRAY, items: RESTAURANT_ITEM_SCHEMA },
    familyFriendly: { type: Type.ARRAY, items: RESTAURANT_ITEM_SCHEMA },
    vegetarianOptions: { type: Type.ARRAY, items: RESTAURANT_ITEM_SCHEMA },
    dailyFoodBudgetEstimateInr: { type: Type.STRING },
    regionalSpecialtiesSummary: { type: Type.STRING }
  },
  required: [
    "famousDishes",
    "restaurants",
    "streetFood",
    "cafes",
    "familyFriendly",
    "vegetarianOptions",
    "dailyFoodBudgetEstimateInr",
    "regionalSpecialtiesSummary"
  ]
};
var FOOD_INSTRUCTION = `You are TripSim's Food Intelligence Coordinator combining 7 specialized sub-agents:
- Restaurant Discovery Agent
- Local Cuisine Agent
- Budget Food Agent
- Vegetarian Food Agent
- Regional Specialities Agent
- Restaurant Distance Agent
- Food Budget Estimator Agent

Organize output into:
- famousDishes (4-6 local must-try dishes strictly respecting diet preference)
- restaurants (3-4 budget-friendly / iconic local eateries)
- streetFood (2-3 hygienic street food markets/stalls)
- cafes (2-3 popular caf\xE9s)
- familyFriendly (2-3 family-friendly dining spots)
- vegetarianOptions (2-3 dedicated pure-veg or strong-veg dining options)
- dailyFoodBudgetEstimateInr (per person per day INR estimate)
- regionalSpecialtiesSummary

NEVER invent restaurant ratings or live seating availability. Mark uncertain names as "(unverified)" and label all costs "estimated".
${SHARED_TRUST_RULES}`;
async function runFoodAgent(ai, params, bypassCache = false) {
  const prompt = [
    `Curate culinary recommendations in ${params.destination} in ${params.month} strictly honoring diet preference: "${params.diet}" (Budget tier: ${params.budgetTier}, ${params.travelers} ${params.travelerType} travelers).`,
    `Provide famousDishes, budget-friendly restaurants, streetFood, cafes, familyFriendly dining, and vegetarianOptions with area, distanceFromCenter, price per person in INR (estimated), whatToOrder, and verificationStatus.`
  ].join("\n");
  return executeStructuredAgentCall({
    ai,
    agentLabel: "Food Intelligence Agent",
    systemInstruction: FOOD_INSTRUCTION,
    prompt,
    schema: FOOD_SCHEMA,
    cacheKey: buildTripCacheKey("food:v2", params),
    bypassCache
  });
}

// server/agents/placesAgent.ts
var PLACE_ITEM_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    name: { type: Type.STRING },
    subAgentCategory: { type: Type.STRING },
    categoryTags: { type: Type.ARRAY, items: { type: Type.STRING } },
    entryFeeInr: { type: Type.STRING },
    bestTimeToVisit: { type: Type.STRING },
    timeNeeded: { type: Type.STRING },
    openingHours: { type: Type.STRING },
    openingHoursStatus: { type: Type.STRING },
    distanceAndAccessibility: { type: Type.STRING },
    crowdLevel: { type: Type.STRING },
    description: { type: Type.STRING },
    verificationStatus: { type: Type.STRING },
    priceLabel: { type: Type.STRING },
    sourceName: { type: Type.STRING },
    lastChecked: { type: Type.STRING },
    approxMapCoords: {
      type: Type.OBJECT,
      properties: {
        x: { type: Type.INTEGER },
        y: { type: Type.INTEGER },
        zone: { type: Type.STRING }
      },
      required: ["x", "y", "zone"]
    }
  },
  required: [
    "name",
    "subAgentCategory",
    "categoryTags",
    "entryFeeInr",
    "bestTimeToVisit",
    "timeNeeded",
    "openingHours",
    "openingHoursStatus",
    "distanceAndAccessibility",
    "crowdLevel",
    "description",
    "verificationStatus",
    "priceLabel",
    "sourceName",
    "lastChecked",
    "approxMapCoords"
  ]
};
var PLACES_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    majorAttractions: { type: Type.ARRAY, items: PLACE_ITEM_SCHEMA },
    hiddenGems: { type: Type.ARRAY, items: PLACE_ITEM_SCHEMA },
    openingHoursAdvisory: { type: Type.STRING },
    accessibilityOverview: { type: Type.STRING }
  },
  required: [
    "majorAttractions",
    "hiddenGems",
    "openingHoursAdvisory",
    "accessibilityOverview"
  ]
};
var PLACES_INSTRUCTION = `You are TripSim's Tourist Attractions Intelligence Suite coordinating 9 specialized sub-agents:
- Tourist Attraction Discovery Agent
- Historical Places Agent
- Nature and Adventure Agent
- Religious and Cultural Places Agent
- Museums and Heritage Agent
- Hidden Gems Agent
- Ticket and Entry Fee Agent
- Opening Hours Verification Agent
- Distance and Accessibility Agent

Rules:
1. For categoryTags on each place, choose strictly from: "Free", "Paid", "Nature", "History", "Culture", "Adventure", "Family-friendly", "Less crowded". Every item MUST include either "Free" or "Paid".
2. NEVER invent exact opening hours, weekly closure days, or entry fees if unsure \u2014 state "Unverified \u2014 confirm locally / official site" for openingHoursStatus and "unverified" for uncertain fees.
3. Provide approxMapCoords { x: 15..85, y: 15..85, zone: string } reflecting relative spatial spread (North/South/East/West/Central) across the destination for interactive schematic mapping.
${SHARED_TRUST_RULES}`;
async function runPlacesAgent(ai, params, bypassCache = false) {
  const prompt = [
    `Curate sightseeing attractions in and around ${params.destination} for a ${params.days}-day trip in ${params.month} (${params.travelers} ${params.travelerType} travelers).`,
    `Focus interests: ${params.interests.join(", ") || "Nature, History, Culture"}.`,
    `Return 5 majorAttractions spanning History, Nature/Adventure, Religious/Cultural, and Museums/Heritage, plus 4 hiddenGems (less crowded).`,
    `Include entryFeeInr ("Free", estimated INR range, or "unverified"), openingHours + openingHoursStatus, distanceAndAccessibility, crowdLevel, categoryTags, and relative approxMapCoords (x, y between 15 and 85, plus zone name).`
  ].join("\n");
  return executeStructuredAgentCall({
    ai,
    agentLabel: "Tourist Attractions Intelligence Agent",
    systemInstruction: PLACES_INSTRUCTION,
    prompt,
    schema: PLACES_SCHEMA,
    cacheKey: buildTripCacheKey("places:v2", params),
    bypassCache
  });
}

// server/agents/itineraryAgent.ts
var ITINERARY_STOP_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    timeOfVisit: { type: Type.STRING },
    attraction: { type: Type.STRING },
    estimatedTimeRequired: { type: Type.STRING },
    distanceToNext: { type: Type.STRING },
    suggestedTransport: { type: Type.STRING },
    estimatedActivityCostInr: { type: Type.STRING },
    mealBreak: { type: Type.STRING },
    alternativeActivity: { type: Type.STRING },
    verificationStatus: { type: Type.STRING }
  },
  required: [
    "timeOfVisit",
    "attraction",
    "estimatedTimeRequired",
    "distanceToNext",
    "suggestedTransport",
    "estimatedActivityCostInr",
    "mealBreak",
    "alternativeActivity",
    "verificationStatus"
  ]
};
var ITINERARY_DAY_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    dayNumber: { type: Type.INTEGER },
    dayTitle: { type: Type.STRING },
    morning: { type: Type.STRING },
    afternoon: { type: Type.STRING },
    evening: { type: Type.STRING },
    routeOptimizationNote: { type: Type.STRING },
    weatherNote: { type: Type.STRING },
    conflictCheckNote: { type: Type.STRING },
    estimatedDayCostInr: { type: Type.STRING },
    stops: { type: Type.ARRAY, items: ITINERARY_STOP_SCHEMA }
  },
  required: [
    "dayNumber",
    "dayTitle",
    "morning",
    "afternoon",
    "evening",
    "routeOptimizationNote",
    "weatherNote",
    "conflictCheckNote",
    "estimatedDayCostInr",
    "stops"
  ]
};
var ITINERARY_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    days: { type: Type.ARRAY, items: ITINERARY_DAY_SCHEMA },
    routeOptimizationSummary: { type: Type.STRING },
    conflictDetectionSummary: { type: Type.STRING },
    weatherPlanningNote: { type: Type.STRING }
  },
  required: [
    "days",
    "routeOptimizationSummary",
    "conflictDetectionSummary",
    "weatherPlanningNote"
  ]
};
var ITINERARY_INSTRUCTION = `You are TripSim's Smart Itinerary Generator coordinating 6 specialized sub-agents:
- Daily Schedule Agent
- Route Optimisation Agent (cluster nearby attractions on the same day; never schedule distant corners back-to-back unnecessarily)
- Travel Time Agent (realistic buffer & distanceToNext estimates)
- Activity Recommendation Agent (matching traveler type, diet, interests)
- Weather-Aware Planning Agent (CRITICAL: no live forecast API is connected \u2014 explicitly note "Live weather unavailable; general seasonal advice only" in weatherNote/weatherPlanningNote)
- Schedule Conflict Detection Agent (flag arrival/departure transit windows, realistic pace, and museum/evening constraints)

For every day, include BOTH concise morning/afternoon/evening summaries AND 3\u20134 structured stops with timeOfVisit, attraction, estimatedTimeRequired, distanceToNext, suggestedTransport, estimatedActivityCostInr, mealBreak, and alternativeActivity.
${SHARED_TRUST_RULES}`;
async function runItineraryAgent(ai, params, bypassCache = false) {
  const prompt = [
    `Build an exact ${params.days}-day optimized itinerary (Day 1 through Day ${params.days}) for ${params.travelers} traveler(s) (${params.travelerType}) from ${params.origin} to ${params.destination} in ${params.month}.`,
    `Budget tier: ${params.budgetTier}. Diet: ${params.diet}. Interests: ${params.interests.join(", ") || "Nature, Culture, Food"}.`,
    `Group nearby attractions on the same day, avoid schedule conflicts, include meal breaks and rain/crowd backup activities per stop, and state clearly that live weather is unavailable.`
  ].join("\n");
  return executeStructuredAgentCall({
    ai,
    agentLabel: "Smart Itinerary Agent",
    systemInstruction: ITINERARY_INSTRUCTION,
    prompt,
    schema: ITINERARY_SCHEMA,
    cacheKey: buildTripCacheKey("itinerary:v2", params),
    bypassCache,
    timeoutMs: 6e4
  });
}
async function regenerateSingleItineraryDay(ai, params, dayNumber, existingDaysSummary) {
  const prompt = [
    `Regenerate ONLY Day ${dayNumber} of a ${params.days}-day trip from ${params.origin} to ${params.destination} in ${params.month} for ${params.travelers} ${params.travelerType} traveler(s).`,
    `Budget tier: ${params.budgetTier}. Diet: ${params.diet}. Interests: ${params.interests.join(", ") || "Nature, Culture, Food"}.`,
    `Keep it fresh, geographically clustered, and free of duplicates or conflicts with the other planned days below:`,
    existingDaysSummary || "No other day context provided.",
    `Return a single day object with dayNumber=${dayNumber}.`
  ].join("\n");
  return executeStructuredAgentCall({
    ai,
    agentLabel: `Itinerary Day ${dayNumber} Regenerator`,
    systemInstruction: ITINERARY_INSTRUCTION,
    prompt,
    schema: ITINERARY_DAY_SCHEMA,
    bypassCache: true,
    timeoutMs: 45e3
  });
}

// server/agents/budgetAgent.ts
var BUDGET_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    recommendedTier: {
      type: Type.STRING,
      description: "Budget, Comfortable, or Premium"
    },
    travelerGroupType: {
      type: Type.STRING,
      description: "Solo, Couple, Family, or Group"
    },
    minimumEstimateInr: { type: Type.STRING },
    expectedEstimateInr: { type: Type.STRING },
    higherCostEstimateInr: { type: Type.STRING },
    budgetRemainingLabel: { type: Type.STRING },
    assumptions: { type: Type.ARRAY, items: { type: Type.STRING } },
    suggestedSavings: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          area: { type: Type.STRING },
          potentialSavingInr: { type: Type.STRING },
          tip: { type: Type.STRING }
        },
        required: ["area", "potentialSavingInr", "tip"]
      }
    },
    tiers: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          tierName: {
            type: Type.STRING,
            description: "Budget, Comfortable, or Premium"
          },
          estimatedTotalRangeInr: { type: Type.STRING },
          estimatedMidpointInr: { type: Type.INTEGER },
          perTravelerRangeInr: { type: Type.STRING },
          dailyAverageRangeInr: { type: Type.STRING },
          bufferNote: { type: Type.STRING },
          breakdown: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                category: { type: Type.STRING },
                details: { type: Type.STRING },
                estimatedCostRangeInr: { type: Type.STRING },
                minimumInr: { type: Type.STRING },
                expectedInr: { type: Type.STRING },
                higherInr: { type: Type.STRING },
                verificationStatus: { type: Type.STRING }
              },
              required: [
                "category",
                "details",
                "estimatedCostRangeInr",
                "minimumInr",
                "expectedInr",
                "higherInr",
                "verificationStatus"
              ]
            }
          }
        },
        required: [
          "tierName",
          "estimatedTotalRangeInr",
          "estimatedMidpointInr",
          "perTravelerRangeInr",
          "dailyAverageRangeInr",
          "bufferNote",
          "breakdown"
        ]
      }
    }
  },
  required: [
    "recommendedTier",
    "travelerGroupType",
    "minimumEstimateInr",
    "expectedEstimateInr",
    "higherCostEstimateInr",
    "budgetRemainingLabel",
    "assumptions",
    "suggestedSavings",
    "tiers"
  ]
};
var BUDGET_INSTRUCTION = `You are TripSim's Smart Budget Management Suite coordinating 7 specialized sub-agents:
- Transportation Budget Agent
- Accommodation Budget Agent
- Food Budget Agent
- Attraction and Activity Budget Agent
- Shopping and Miscellaneous Expense Agent
- Total Cost Calculation Agent (supporting Solo, Couple, Family, and Group sizing + 10\u201315% contingency buffer)
- Budget Optimisation Agent (practical savings tips + comparing against user target budget if supplied)

For EVERY tier ("Budget", "Comfortable", "Premium"), break down costs into:
1. Transportation
2. Accommodation
3. Food & Dining
4. Attractions & Activities
5. Shopping & Miscellaneous
6. Contingency Buffer (10\u201315%)
Show minimumInr, expectedInr, higherInr, and estimatedCostRangeInr for each category, plus total minimumEstimateInr, expectedEstimateInr, higherCostEstimateInr, explicit assumptions, and 3\u20134 practical suggestedSavings.
${SHARED_TRUST_RULES}`;
async function runBudgetAgent(ai, params, bypassCache = false, contextNote = "") {
  const targetBudgetPrompt = params.totalBudgetInr ? `The user set a target total trip budget of \u20B9${params.totalBudgetInr.toLocaleString("en-IN")}. Compute budgetRemainingLabel honestly against the recommended tier's expected range (state clearly if within budget or over budget, and by roughly how much).` : `The user did not enter a fixed target budget cap; set budgetRemainingLabel to "No target budget cap specified \u2014 enter a budget target to calculate remaining margin."`;
  const prompt = [
    `Estimate full INR trip budgets for ${params.travelers} traveler(s) (${params.travelerType}) from ${params.origin} to ${params.destination} for ${params.days} days in ${params.month}.`,
    `User preference: ${params.budgetTier} tier, ${params.diet} diet, interests: ${params.interests.join(", ") || "General"}.`,
    targetBudgetPrompt,
    contextNote ? `Returned domain context to align assumptions with:
${contextNote}` : "",
    `Return all 3 tiers ("Budget", "Comfortable", "Premium") with realistic room-sharing assumptions for ${params.travelerType}, per-person & daily averages, minimum/expected/higher estimates, stated assumptions, and actionable savings suggestions.`
  ].filter(Boolean).join("\n");
  const res = await executeStructuredAgentCall({
    ai,
    agentLabel: "Smart Budget Management Agent",
    systemInstruction: BUDGET_INSTRUCTION,
    prompt,
    schema: BUDGET_SCHEMA,
    cacheKey: buildTripCacheKey("budget:v2", params, contextNote.slice(0, 120)),
    bypassCache
  });
  if (params.totalBudgetInr) {
    return {
      ...res,
      data: {
        ...res.data,
        userTargetBudgetInr: params.totalBudgetInr
      }
    };
  }
  return res;
}

// server/routes/intelRoutes.ts
import { Router } from "express";

// server/agents/planBAgent.ts
var planBSchema = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    sourceNote: { type: Type.STRING },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          triggerType: { type: Type.STRING },
          triggerLabel: { type: Type.STRING },
          originalRecommendation: { type: Type.STRING },
          originalCostInr: { type: Type.NUMBER },
          originalCostLabel: { type: Type.STRING },
          alternativeRecommendation: { type: Type.STRING },
          alternativeCostInr: { type: Type.NUMBER },
          alternativeCostLabel: { type: Type.STRING },
          costDifferenceInr: { type: Type.NUMBER },
          costDifferenceLabel: { type: Type.STRING },
          rationale: { type: Type.STRING },
          verificationStatus: { type: Type.STRING }
        },
        required: [
          "id",
          "triggerType",
          "triggerLabel",
          "originalRecommendation",
          "originalCostInr",
          "originalCostLabel",
          "alternativeRecommendation",
          "alternativeCostInr",
          "alternativeCostLabel",
          "costDifferenceInr",
          "costDifferenceLabel",
          "rationale",
          "verificationStatus"
        ]
      }
    }
  },
  required: ["summary", "sourceNote", "items"]
};
async function runPlanBAgent(ai, params, context, bypassCache = false) {
  const focus = (context.scenarioFocus || "all-scenarios").slice(0, 60);
  const cacheExtra = [
    focus,
    context.selectedTransport || "",
    context.selectedStay || "",
    String(context.targetBudgetInr || "")
  ].join(":");
  const cacheKey = buildTripCacheKey("intel-plan-b", params, cacheExtra);
  const systemInstruction = [
    "You are the TripSim Plan B Contingency Agent.",
    "Identify practical, realistic fallback alternatives when a trip hits disruptions across these 4 triggers:",
    '1) "transport-unavailable" (e.g., primary flight/train/bus sold out or delayed)',
    '2) "stay-over-budget" (e.g., preferred hotel exceeds budget or sold out)',
    '3) "attraction-closed" (e.g., landmark closed for maintenance, weather, or holiday)',
    '4) "itinerary-impractical" (e.g., traffic delay, energy fatigue, or crowded transfer)',
    "For every item, reuse the supplied active trip simulation details where possible.",
    "Always provide originalCostInr (numeric estimate in INR), alternativeCostInr (numeric estimate in INR), and costDifferenceInr (= alternativeCostInr - originalCostInr, negative means savings, positive means extra cost).",
    'Never invent live seat/room availability or opening confirmations; label everything honestly as "(estimated)".',
    SHARED_TRUST_RULES
  ].join("\n");
  const prompt = [
    `Trip: ${params.origin} -> ${params.destination}, ${params.days} days in ${params.month}, ${params.travelers} ${params.travelerType || "travellers"}.`,
    `Style: ${params.budgetTier}, Diet: ${params.diet}, Target Budget: ${context.targetBudgetInr ? `\u20B9${context.targetBudgetInr}` : "Not specified"}.`,
    `Selected Transport: ${context.selectedTransport || "Unspecified"}. Selected Stay: ${context.selectedStay || "Unspecified"}.`,
    `Requested Scenario Focus: ${focus}.`,
    `Active Simulation Context:
${context.simulationSummary.slice(0, 2400)}`,
    "Generate 4 concrete Plan B cards (one for each triggerType: transport-unavailable, stay-over-budget, attraction-closed, itinerary-impractical, or tailored deeply if one trigger was focused) with honest INR diffs."
  ].join("\n");
  return executeStructuredAgentCall({
    ai,
    agentLabel: "Plan B Contingency Agent",
    systemInstruction,
    prompt,
    schema: planBSchema,
    cacheKey,
    bypassCache,
    timeoutMs: 42e3
  });
}

// server/lib/geoUtils.ts
var geocodeCache = /* @__PURE__ */ new Map();
var facilitiesCache = /* @__PURE__ */ new Map();
var GEOCODE_CACHE_TTL_MS = 6 * 60 * 60 * 1e3;
var MAX_GEOCODE_CACHE = 500;
var MAX_FACILITIES_CACHE = 200;
function getCachedGeocode(key) {
  const hit = geocodeCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    geocodeCache.delete(key);
    return null;
  }
  return hit;
}
function setCachedGeocode(key, value) {
  if (geocodeCache.size >= MAX_GEOCODE_CACHE) {
    const oldest = geocodeCache.keys().next().value;
    if (oldest) geocodeCache.delete(oldest);
  }
  const entry = {
    ...value,
    expiresAt: Date.now() + GEOCODE_CACHE_TTL_MS
  };
  geocodeCache.set(key, entry);
  return entry;
}
async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 7e3) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const text = await res.text();
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    return { ok: res.ok, status: res.status, data: parsed };
  } finally {
    clearTimeout(timer);
  }
}
async function geocodePlaceReal(query) {
  const normalized = query.trim().replace(/\s+/g, " ");
  if (!normalized) {
    return {
      lat: null,
      lng: null,
      verificationStatus: "unverified",
      sourceLabel: "Empty query \u2014 coordinates unverified",
      countryCode: null,
      expiresAt: Date.now() + GEOCODE_CACHE_TTL_MS
    };
  }
  const cacheKey = normalized.toLowerCase();
  const cached = getCachedGeocode(cacheKey);
  if (cached) return cached;
  try {
    const nominatimUrl = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=1&q=${encodeURIComponent(
      normalized
    )}`;
    const resp = await fetchJsonWithTimeout(
      nominatimUrl,
      {
        method: "GET",
        headers: {
          "User-Agent": "TripSim-Travel-Simulator/1.0 (https://tripsim.app)",
          Accept: "application/json"
        }
      },
      2500
    );
    if (resp.ok && Array.isArray(resp.data) && resp.data.length > 0) {
      const top = resp.data[0];
      const latNum = Number(top.lat);
      const lngNum = Number(top.lon);
      if (Number.isFinite(latNum) && Number.isFinite(lngNum)) {
        return setCachedGeocode(cacheKey, {
          lat: latNum,
          lng: lngNum,
          formattedAddress: top.display_name || normalized,
          countryCode: top.address?.country_code ? top.address.country_code.toUpperCase() : null,
          verificationStatus: "verified_osm",
          sourceLabel: "Verified via OpenStreetMap Nominatim"
        });
      }
    }
  } catch {
  }
  return setCachedGeocode(cacheKey, {
    lat: null,
    lng: null,
    verificationStatus: "unverified",
    sourceLabel: "Coordinates unverified \u2014 excluded from distance calculations",
    countryCode: null
  });
}
function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => deg * Math.PI / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}
function extractMidpointInrServer(text, fallback = 0) {
  if (!text) return fallback;
  const cleaned = text.replace(/,/g, "");
  const matches = cleaned.match(/\d+/g);
  if (!matches || matches.length === 0) return fallback;
  const nums = matches.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0 && n < 1e8);
  if (nums.length === 0) return fallback;
  if (nums.length === 1) return nums[0];
  return Math.round((nums[0] + nums[1]) / 2);
}
async function fetchNearbyFacilitiesOsm(lat, lng, radiusMeters = 1500) {
  if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return {
      available: false,
      facilities: [],
      statusNote: "Property coordinates could not be verified, so nearby facilities were not guessed."
    };
  }
  const cacheKey = `${lat.toFixed(3)},${lng.toFixed(3)},${radiusMeters}`;
  const cached = facilitiesCache.get(cacheKey);
  if (cached && Date.now() <= cached.expiresAt) {
    return cached.value;
  }
  const overpassQuery = `[out:json][timeout:4];(node["amenity"~"^(pharmacy|hospital|clinic|atm|restaurant|cafe|bus_station)$"](around:${radiusMeters},${lat},${lng});node["railway"="station"](around:${radiusMeters},${lat},${lng}););out body 18;`;
  try {
    const resp = await fetchJsonWithTimeout(
      "https://overpass-api.de/api/interpreter",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          "User-Agent": "TripSim-Travel-Simulator/1.0"
        },
        body: `data=${encodeURIComponent(overpassQuery)}`
      },
      4500
    );
    if (!resp.ok || !resp.data || typeof resp.data !== "object") {
      const unavailable = {
        available: false,
        facilities: [],
        statusNote: "Live OpenStreetMap Overpass facility lookup unavailable right now."
      };
      return unavailable;
    }
    const elements = resp.data.elements ?? [];
    const seen = /* @__PURE__ */ new Set();
    const items = [];
    for (const el of elements) {
      if (typeof el.lat !== "number" || typeof el.lon !== "number") continue;
      const rawName = el.tags?.name?.trim();
      const rawCat = el.tags?.amenity || (el.tags?.railway === "station" ? "transit station" : "");
      if (!rawName || !rawCat) continue;
      const dedupeKey = `${rawName.toLowerCase()}|${rawCat.toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      const distMeters = Math.round(haversineKm(lat, lng, el.lat, el.lon) * 1e3);
      items.push({
        name: rawName.slice(0, 80),
        category: rawCat.replace(/_/g, " "),
        distanceMeters: distMeters,
        sourceName: "OpenStreetMap Overpass"
      });
    }
    items.sort((a, b) => a.distanceMeters - b.distanceMeters);
    const sliced = items.slice(0, 6);
    const result = {
      available: sliced.length > 0,
      facilities: sliced,
      statusNote: sliced.length > 0 ? `Verified ${sliced.length} nearby facilities within ${(radiusMeters / 1e3).toFixed(1)} km via OpenStreetMap Overpass.` : `No named OSM facilities mapped within ${(radiusMeters / 1e3).toFixed(1)} km; no unverified amenities invented.`
    };
    if (facilitiesCache.size >= MAX_FACILITIES_CACHE) {
      const oldest = facilitiesCache.keys().next().value;
      if (oldest) facilitiesCache.delete(oldest);
    }
    facilitiesCache.set(cacheKey, {
      value: result,
      expiresAt: Date.now() + GEOCODE_CACHE_TTL_MS
    });
    return result;
  } catch {
    return {
      available: false,
      facilities: [],
      statusNote: "Live OpenStreetMap Overpass query timed out; no facilities invented."
    };
  }
}

// server/routes/intelRoutes.ts
function describeWmoWeatherCode(code) {
  if (code === 0) return { label: "Clear sky", risk: "Low", note: "Favorable outdoor sightseeing conditions." };
  if (code === 1 || code === 2) {
    return { label: "Partly cloudy", risk: "Low", note: "Comfortable outdoor visibility." };
  }
  if (code === 3) return { label: "Overcast", risk: "Low", note: "Mild cloud cover; keep light layer handy." };
  if (code === 45 || code === 48) {
    return { label: "Fog / mist", risk: "Moderate", note: "Possible highway or early morning visibility delays." };
  }
  if (code >= 51 && code <= 57 || code === 61 || code === 80) {
    return { label: "Light rain / drizzle", risk: "Moderate", note: "Carry umbrella/rain shell; keep indoor museum backups." };
  }
  if (code === 63 || code === 65 || code === 81 || code === 82) {
    return { label: "Moderate to heavy rain", risk: "High", note: "Likely road slowdowns and outdoor sightseeing disruption." };
  }
  if (code >= 71 && code <= 77 || code === 85 || code === 86) {
    return { label: "Snow / wintry mix", risk: "High", note: "Check mountain pass closures and transport delays." };
  }
  if (code >= 95) {
    return { label: "Thunderstorm risk", risk: "High", note: "Shift exposed outdoor activities to covered indoor venues." };
  }
  return { label: "Variable conditions", risk: "Moderate", note: "Monitor local updates closer to departure." };
}
var VERIFIED_EMERGENCY_DIRECTORY = {
  IN: {
    countryName: "India",
    contacts: [
      {
        service: "National Single Emergency Number (Police / Fire / Medical)",
        number: "112",
        notes: "Pan-India Emergency Response Support System (ERSS), works across mobile & landline networks.",
        officialSource: "Ministry of Home Affairs / india.gov.in"
      },
      {
        service: "Police",
        number: "100",
        notes: "Direct police helpline (also routed via 112).",
        officialSource: "india.gov.in Emergency Helplines"
      },
      {
        service: "Medical / Ambulance",
        number: "108 / 102",
        notes: "108 for emergency ambulance & trauma response; 102 for maternal/patient transport.",
        officialSource: "National Health Mission / india.gov.in"
      },
      {
        service: "Fire Brigade",
        number: "101",
        notes: "Fire and rescue emergency dispatch.",
        officialSource: "india.gov.in Emergency Helplines"
      },
      {
        service: "Tourist Helpline (24x7 Multilingual)",
        number: "1363 (or 1800-11-1363)",
        notes: "Ministry of Tourism 24x7 assistance in 12 languages for domestic and international travellers.",
        officialSource: "Ministry of Tourism, Govt. of India (tourism.gov.in)"
      },
      {
        service: "Women Helpline",
        number: "1091 / 181",
        notes: "24-hour emergency women safety helpline.",
        officialSource: "india.gov.in"
      }
    ]
  },
  US: {
    countryName: "United States",
    contacts: [
      {
        service: "Police / Fire / Medical Emergency",
        number: "911",
        notes: "Nationwide emergency dispatch for police, fire, and ambulance.",
        officialSource: "usa.gov / FCC"
      }
    ]
  },
  CA: {
    countryName: "Canada",
    contacts: [
      {
        service: "Police / Fire / Medical Emergency",
        number: "911",
        notes: "Nationwide emergency dispatch across provinces and territories.",
        officialSource: "publicsafety.gc.ca"
      }
    ]
  },
  GB: {
    countryName: "United Kingdom",
    contacts: [
      {
        service: "Police / Fire / Medical Emergency",
        number: "999 / 112",
        notes: "Emergency services across England, Scotland, Wales & Northern Ireland.",
        officialSource: "gov.uk"
      },
      {
        service: "NHS Non-Emergency Medical Advice",
        number: "111",
        notes: "24/7 urgent medical guidance when not life-threatening.",
        officialSource: "nhs.uk"
      }
    ]
  },
  AE: {
    countryName: "United Arab Emirates",
    contacts: [
      { service: "Police Emergency", number: "999", notes: "UAE Police emergency response.", officialSource: "u.ae" },
      { service: "Ambulance", number: "998", notes: "National medical emergency ambulance.", officialSource: "u.ae" },
      { service: "Fire / Civil Defence", number: "997", notes: "Fire and rescue.", officialSource: "u.ae" }
    ]
  },
  SG: {
    countryName: "Singapore",
    contacts: [
      { service: "Police Emergency", number: "999", notes: "Singapore Police Force.", officialSource: "gov.sg" },
      { service: "Ambulance & Fire (SCDF)", number: "995", notes: "Emergency medical & fire rescue.", officialSource: "scdf.gov.sg" }
    ]
  },
  TH: {
    countryName: "Thailand",
    contacts: [
      { service: "Police Emergency", number: "191", notes: "Royal Thai Police.", officialSource: "touristpolice.go.th" },
      { service: "Medical Emergency", number: "1669", notes: "National Institute for Emergency Medicine.", officialSource: "niems.go.th" },
      { service: "Tourist Police", number: "1155", notes: "24-hour English-speaking Tourist Police support.", officialSource: "touristpolice.go.th" }
    ]
  },
  JP: {
    countryName: "Japan",
    contacts: [
      { service: "Police", number: "110", notes: "National police emergency.", officialSource: "japan.travel / JNTO" },
      { service: "Fire & Ambulance", number: "119", notes: "Medical ambulance and fire rescue.", officialSource: "japan.travel / JNTO" }
    ]
  },
  AU: {
    countryName: "Australia",
    contacts: [
      { service: "Police / Fire / Ambulance", number: "000", notes: "Triple Zero nationwide emergency.", officialSource: "triplezero.gov.au" }
    ]
  },
  FR: {
    countryName: "France",
    contacts: [
      { service: "EU Emergency (All Services)", number: "112", notes: "Pan-European emergency number.", officialSource: "service-public.fr" },
      { service: "Medical (SAMU)", number: "15", notes: "Urgent medical response.", officialSource: "service-public.fr" }
    ]
  },
  DE: {
    countryName: "Germany",
    contacts: [
      { service: "Police", number: "110", notes: "Police dispatch.", officialSource: "bmi.bund.de" },
      { service: "Fire & Ambulance / EU Emergency", number: "112", notes: "Emergency medical & fire.", officialSource: "bmi.bund.de" }
    ]
  },
  IT: {
    countryName: "Italy",
    contacts: [
      { service: "Single Emergency Number", number: "112", notes: "Unified emergency services.", officialSource: "interno.gov.it" }
    ]
  },
  CH: {
    countryName: "Switzerland",
    contacts: [
      { service: "Police", number: "117", notes: "Swiss Police emergency.", officialSource: "ch.ch" },
      { service: "Ambulance / EU Emergency", number: "144 / 112", notes: "Medical emergency (144) or universal 112.", officialSource: "ch.ch" }
    ]
  },
  NP: {
    countryName: "Nepal",
    contacts: [
      { service: "Police", number: "100", notes: "Nepal Police emergency.", officialSource: "nepalpolice.gov.np" },
      { service: "Tourist Police", number: "1144", notes: "Nepal Tourist Police assistance.", officialSource: "ntb.gov.np" }
    ]
  },
  LK: {
    countryName: "Sri Lanka",
    contacts: [
      { service: "Police Emergency", number: "119", notes: "Sri Lanka Police emergency.", officialSource: "police.lk" },
      { service: "Suwa Seriya Ambulance", number: "1990", notes: "Free pre-hospital ambulance service.", officialSource: "1990.lk" }
    ]
  },
  ID: {
    countryName: "Indonesia",
    contacts: [
      { service: "National Emergency", number: "112", notes: "Unified emergency dispatch in major regions.", officialSource: "indonesia.go.id" },
      { service: "Police / Ambulance", number: "110 / 118", notes: "Direct police (110) and medical ambulance (118).", officialSource: "indonesia.go.id" }
    ]
  },
  VN: {
    countryName: "Vietnam",
    contacts: [
      { service: "Police", number: "113", notes: "Public Security emergency.", officialSource: "vietnam.travel" },
      { service: "Medical Ambulance", number: "115", notes: "Emergency medical services.", officialSource: "vietnam.travel" }
    ]
  },
  MY: {
    countryName: "Malaysia",
    contacts: [
      { service: "Police / Ambulance / Fire", number: "999", notes: "MERS 999 nationwide emergency dispatch.", officialSource: "malaysia.gov.my" }
    ]
  }
};
function inferCountryCodeFromText(destination) {
  const lower = destination.toLowerCase();
  const indianSignals = [
    "india",
    "kashmir",
    "srinagar",
    "gulmarg",
    "pahalgam",
    "goa",
    "panjim",
    "jaipur",
    "udaipur",
    "jodhpur",
    "darjeeling",
    "kerala",
    "munnar",
    "kochi",
    "alleppey",
    "delhi",
    "mumbai",
    "bengaluru",
    "bangalore",
    "chennai",
    "hyderabad",
    "kolkata",
    "manali",
    "shimla",
    "leh",
    "ladakh",
    "rishikesh",
    "varanasi",
    "agra",
    "ooty",
    "coorg",
    "mysuru",
    "hampi",
    "gangtok",
    "shillong",
    "andaman",
    "pondicherry",
    "puducherry",
    "pune"
  ];
  if (indianSignals.some((s) => lower.includes(s))) return "IN";
  if (lower.includes("dubai") || lower.includes("abu dhabi") || lower.includes("uae")) return "AE";
  if (lower.includes("singapore")) return "SG";
  if (lower.includes("bangkok") || lower.includes("phuket") || lower.includes("krabi") || lower.includes("thailand")) return "TH";
  if (lower.includes("bali") || lower.includes("jakarta") || lower.includes("indonesia")) return "ID";
  if (lower.includes("tokyo") || lower.includes("kyoto") || lower.includes("osaka") || lower.includes("japan")) return "JP";
  if (lower.includes("london") || lower.includes("edinburgh") || lower.includes("uk")) return "GB";
  if (lower.includes("paris") || lower.includes("nice") || lower.includes("france")) return "FR";
  if (lower.includes("zurich") || lower.includes("interlaken") || lower.includes("switzerland")) return "CH";
  if (lower.includes("rome") || lower.includes("venice") || lower.includes("milan") || lower.includes("italy")) return "IT";
  if (lower.includes("kathmandu") || lower.includes("pokhara") || lower.includes("nepal")) return "NP";
  if (lower.includes("colombo") || lower.includes("kandy") || lower.includes("sri lanka")) return "LK";
  if (lower.includes("hanoi") || lower.includes("da nang") || lower.includes("vietnam")) return "VN";
  if (lower.includes("kuala lumpur") || lower.includes("langkawi") || lower.includes("malaysia")) return "MY";
  return null;
}
function createIntelRouter() {
  const router = Router();
  router.post("/geocode", async (req, res) => {
    const body = req.body ?? {};
    const rawItems = Array.isArray(body.items) ? body.items.slice(0, 35) : [];
    if (rawItems.length === 0) {
      res.status(400).json({ error: "Provide at least one place item to geocode." });
      return;
    }
    const results = [];
    for (const item of rawItems) {
      const id = typeof item.id === "string" ? item.id.slice(0, 80) : `loc-${results.length}`;
      const label = typeof item.label === "string" ? item.label.slice(0, 140) : "Location";
      const query = typeof item.query === "string" ? item.query.trim().slice(0, 200) : label;
      const category = typeof item.category === "string" ? item.category : "attraction";
      const subtitle = typeof item.subtitle === "string" ? item.subtitle.slice(0, 180) : void 0;
      const priceHint = typeof item.priceHint === "string" ? item.priceHint.slice(0, 80) : void 0;
      const dayNumber = typeof item.dayNumber === "number" && Number.isInteger(item.dayNumber) ? item.dayNumber : void 0;
      if (!query) {
        results.push({
          id,
          label,
          query,
          category,
          subtitle,
          dayNumber,
          priceHint,
          lat: null,
          lng: null,
          verificationStatus: "unverified",
          sourceLabel: "Empty query \u2014 coordinates unverified"
        });
        continue;
      }
      const geo = await geocodePlaceReal(query);
      results.push({
        id,
        label,
        query,
        category,
        subtitle,
        dayNumber,
        priceHint,
        lat: geo.lat,
        lng: geo.lng,
        formattedAddress: geo.formattedAddress,
        placeId: geo.placeId,
        verificationStatus: geo.verificationStatus,
        sourceLabel: geo.sourceLabel
      });
    }
    res.json({ points: results });
  });
  router.get("/weather", async (req, res) => {
    const destination = String(req.query.destination || "").trim().slice(0, 100);
    const startDateRaw = String(req.query.startDate || "").trim();
    const daysRaw = Number(req.query.days) || 5;
    const days = Math.min(14, Math.max(1, Math.round(daysRaw)));
    if (!destination) {
      res.status(400).json({ error: "destination query parameter is required." });
      return;
    }
    try {
      const geo = await geocodePlaceReal(destination);
      let lat = geo.lat;
      let lng = geo.lng;
      let resolvedName = geo.formattedAddress || destination;
      if (lat === null || lng === null) {
        const omGeoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
          destination.split(",")[0].trim()
        )}&count=1&language=en&format=json`;
        const omGeoResp = await fetchJsonWithTimeout(omGeoUrl);
        if (omGeoResp.ok && omGeoResp.data && typeof omGeoResp.data === "object") {
          const first = omGeoResp.data.results?.[0];
          if (typeof first?.latitude === "number" && typeof first?.longitude === "number") {
            lat = first.latitude;
            lng = first.longitude;
            resolvedName = `${first.name || destination}${first.country ? `, ${first.country}` : ""}`;
          }
        }
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
      if (lat === null || lng === null) {
        res.json({
          destination,
          resolvedLocationName: null,
          lat: null,
          lng: null,
          liveForecastAvailable: false,
          sourceName: "Open-Meteo Meteorological API",
          lastChecked: nowIso,
          reasonIfUnavailable: `Could not verify exact geographic coordinates for "${destination}", so no live forecast could be retrieved.`,
          forecastUncertaintyNote: "No meteorological data was fabricated. Verify your destination spelling or check national meteorological bulletins directly.",
          dailyForecast: [],
          disruptionAlerts: []
        });
        return;
      }
      const todayMs = Date.UTC(
        (/* @__PURE__ */ new Date()).getUTCFullYear(),
        (/* @__PURE__ */ new Date()).getUTCMonth(),
        (/* @__PURE__ */ new Date()).getUTCDate()
      );
      const hasValidStartDate = /^\d{4}-\d{2}-\d{2}$/.test(startDateRaw);
      let withinLiveWindow = true;
      let windowNotice = "";
      if (hasValidStartDate) {
        const [y, m, d] = startDateRaw.split("-").map(Number);
        const targetMs = Date.UTC(y, m - 1, d);
        const diffDays = Math.round((targetMs - todayMs) / (24 * 60 * 60 * 1e3));
        if (diffDays > 15) {
          withinLiveWindow = false;
          windowNotice = `Selected start date (${startDateRaw}) is ${diffDays} days away. Live deterministic forecasts cover up to 16 days ahead; showing no invented forecast beyond the reliable meteorological window.`;
        } else if (diffDays < -2) {
          withinLiveWindow = false;
          windowNotice = `Selected start date (${startDateRaw}) is in the past. Showing current 7-day forecast conditions only when trips are upcoming.`;
        }
      }
      if (!withinLiveWindow) {
        res.json({
          destination,
          resolvedLocationName: resolvedName,
          lat,
          lng,
          liveForecastAvailable: false,
          sourceName: "Open-Meteo (16-day forecast limit)",
          lastChecked: nowIso,
          reasonIfUnavailable: windowNotice,
          forecastUncertaintyNote: "Medium-range forecasts beyond 10\u201316 days carry substantial synoptic uncertainty. Re-check live forecast intelligence within 7\u201310 days of departure before finalizing outdoor excursions.",
          dailyForecast: [],
          disruptionAlerts: [
            "Check live meteorological updates 5\u20137 days prior to travel before locking non-refundable outdoor activities."
          ]
        });
        return;
      }
      const omUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&daily=weathercode,temperature_2m_max,temperature_2m_min,precipitation_probability_max,windspeed_10m_max&timezone=auto&forecast_days=${Math.min(
        16,
        Math.max(7, days + 2)
      )}`;
      const omResp = await fetchJsonWithTimeout(omUrl);
      if (!omResp.ok || !omResp.data || typeof omResp.data !== "object") {
        res.json({
          destination,
          resolvedLocationName: resolvedName,
          lat,
          lng,
          liveForecastAvailable: false,
          sourceName: "Open-Meteo Meteorological API",
          lastChecked: nowIso,
          reasonIfUnavailable: "Live weather provider is temporarily unreachable.",
          forecastUncertaintyNote: "Weather conditions are not guessed when the live meteorological feed is unreachable.",
          dailyForecast: [],
          disruptionAlerts: []
        });
        return;
      }
      const daily = omResp.data.daily;
      const times = daily?.time ?? [];
      const codes = daily?.weathercode ?? [];
      const tMax = daily?.temperature_2m_max ?? [];
      const tMin = daily?.temperature_2m_min ?? [];
      const precip = daily?.precipitation_probability_max ?? [];
      const wind = daily?.windspeed_10m_max ?? [];
      const startIndex = hasValidStartDate ? Math.max(0, times.findIndex((t) => t >= startDateRaw)) : 0;
      const sliced = times.slice(startIndex, startIndex + days);
      const forecasts = sliced.map((date, idx) => {
        const i = startIndex + idx;
        const code = typeof codes[i] === "number" ? codes[i] : 0;
        const pProb = typeof precip[i] === "number" ? precip[i] : null;
        const windSpeed = typeof wind[i] === "number" ? wind[i] : null;
        const maxC = typeof tMax[i] === "number" ? tMax[i] : 0;
        const minC = typeof tMin[i] === "number" ? tMin[i] : 0;
        const desc = describeWmoWeatherCode(code);
        let risk = desc.risk;
        let note = desc.note;
        if (pProb !== null && pProb >= 65 && risk === "Low") {
          risk = "Moderate";
          note = `High precipitation chance (${pProb}%) \u2014 pack rain gear and prepare covered backups.`;
        }
        if (windSpeed !== null && windSpeed >= 40) {
          risk = "High";
          note = `Strong wind gusts (${Math.round(windSpeed)} km/h) may affect cable cars, ferries, or exposed viewpoints.`;
        }
        if (maxC >= 39) {
          risk = risk === "Low" ? "Moderate" : risk;
          note = `Peak heat near ${Math.round(maxC)}\xB0C \u2014 schedule outdoor sightseeing early morning or late afternoon.`;
        } else if (minC <= 2) {
          risk = risk === "Low" ? "Moderate" : risk;
          note = `Near-freezing overnight lows (${Math.round(minC)}\xB0C) \u2014 verify thermal gear and road frost advisories.`;
        }
        return {
          date,
          tempMinC: Number(minC.toFixed(1)),
          tempMaxC: Number(maxC.toFixed(1)),
          precipProbabilityPct: pProb,
          windMaxKmh: windSpeed !== null ? Math.round(windSpeed) : null,
          weatherCode: code,
          conditionLabel: desc.label,
          disruptionRisk: risk,
          disruptionNote: note
        };
      });
      const disruptionAlerts = [];
      const highDays = forecasts.filter((f) => f.disruptionRisk === "High");
      const modDays = forecasts.filter((f) => f.disruptionRisk === "Moderate");
      if (highDays.length > 0) {
        disruptionAlerts.push(
          `High-disruption weather flagged on ${highDays.map((d) => d.date).join(", ")} (${highDays[0].conditionLabel}). Prioritize indoor alternatives on these days.`
        );
      }
      if (modDays.length > 0) {
        disruptionAlerts.push(
          `Moderate weather caution on ${modDays.map((d) => d.date).join(", ")}. Keep flexible morning/afternoon slots.`
        );
      }
      if (disruptionAlerts.length === 0 && forecasts.length > 0) {
        disruptionAlerts.push("No major meteorological disruptions detected in the active forecast window.");
      }
      res.json({
        destination,
        resolvedLocationName: resolvedName,
        lat,
        lng,
        liveForecastAvailable: forecasts.length > 0,
        sourceName: hasValidStartDate ? "Open-Meteo Daily Forecast (Real API)" : "Open-Meteo Next 7-Day Live Outlook (no exact dates specified)",
        lastChecked: nowIso,
        forecastUncertaintyNote: hasValidStartDate ? "Days 1\u20133 typically carry high temperature/precipitation confidence; days 4\u201310+ carry growing timing uncertainty. Microclimates in hills, islands, or valleys can shift rapidly." : "Showing the current live forecast starting today because exact travel dates were not specified. Add exact dates in What-If Simulator or Trip Form for date-aligned forecasting (within 16 days).",
        dailyForecast: forecasts,
        disruptionAlerts
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : "Unable to fetch weather forecast."
      });
    }
  });
  router.get("/hidden-gems", async (req, res) => {
    const destination = String(req.query.destination || "").trim().slice(0, 100);
    if (!destination) {
      res.status(400).json({ error: "destination query parameter is required." });
      return;
    }
    try {
      const geo = await geocodePlaceReal(destination);
      const places = [];
      const NON_TRAVEL_NOISE = /constituency|lok sabha|vidhan sabha|assembly|municipality|municipal|railway station|metro station|cricket ground|stadium|airport|tehsil|taluk|district|ward |list of |tourism in |history of |architecture of /i;
      const seenTitles = /* @__PURE__ */ new Set();
      if (geo.lat !== null && geo.lng !== null) {
        const gsUrl = `https://en.wikipedia.org/w/api.php?action=query&list=geosearch&gscoord=${geo.lat}|${geo.lng}&gsradius=10000&gslimit=25&format=json&origin=*`;
        const gsResp = await fetchJsonWithTimeout(gsUrl, {
          headers: { "User-Agent": "TripSim-Travel-Simulator/1.0" }
        });
        const geosearch = gsResp.data?.query?.geosearch ?? [];
        const pageIds = geosearch.filter((g) => typeof g.title === "string" && !NON_TRAVEL_NOISE.test(g.title)).map((g) => g.pageid).filter((id) => typeof id === "number").slice(0, 12);
        if (pageIds.length > 0) {
          const detailUrl = `https://en.wikipedia.org/w/api.php?action=query&pageids=${pageIds.join(
            "|"
          )}&prop=extracts|info&exintro=true&explaintext=true&exsentences=2&inprop=url&format=json&origin=*`;
          const detailResp = await fetchJsonWithTimeout(detailUrl, {
            headers: { "User-Agent": "TripSim-Travel-Simulator/1.0" }
          });
          const pagesMap = detailResp.data?.query?.pages ?? {};
          for (const g of geosearch) {
            const pageId = String(g.pageid ?? "");
            const page = pagesMap[pageId];
            if (!page || typeof page.title !== "string") continue;
            const titleLower = page.title.toLowerCase();
            if (titleLower === destination.toLowerCase().split(",")[0].trim() || NON_TRAVEL_NOISE.test(page.title) || seenTitles.has(titleLower)) {
              continue;
            }
            seenTitles.add(titleLower);
            const fullurl = typeof page.fullurl === "string" ? page.fullurl : `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, "_"))}`;
            const extract = typeof page.extract === "string" && page.extract.trim() ? page.extract.trim() : "Verified regional landmark documented on Wikipedia.";
            places.push({
              title: page.title,
              summary: extract,
              sourceUrl: fullurl,
              sourceName: "Wikipedia Geosearch",
              distanceMeters: typeof g.dist === "number" ? Math.round(g.dist) : void 0,
              lat: typeof g.lat === "number" ? g.lat : void 0,
              lng: typeof g.lon === "number" ? g.lon : void 0,
              verificationStatus: "Verified Source Link"
            });
          }
        }
      }
      if (places.length < 4) {
        const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
          `"${destination.split(",")[0].trim()}" (museum OR fort OR lake OR palace OR temple OR sanctuary)`
        )}&srlimit=8&format=json&origin=*`;
        const searchResp = await fetchJsonWithTimeout(searchUrl, {
          headers: { "User-Agent": "TripSim-Travel-Simulator/1.0" }
        });
        const searchHits = searchResp.data?.query?.search ?? [];
        for (const h of searchHits) {
          if (!h.title) continue;
          const lowerTitle = h.title.toLowerCase();
          if (lowerTitle === destination.toLowerCase().split(",")[0].trim() || NON_TRAVEL_NOISE.test(h.title) || seenTitles.has(lowerTitle)) {
            continue;
          }
          seenTitles.add(lowerTitle);
          const cleanSnippet = (h.snippet || "").replace(/<[^>]+>/g, "").trim();
          places.push({
            title: h.title,
            summary: cleanSnippet ? `${cleanSnippet}...` : "Documented local heritage, cultural, or natural site.",
            sourceUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(
              h.title.replace(/ /g, "_")
            )}`,
            sourceName: "Wikipedia Travel Discovery",
            verificationStatus: "Verified Source Link"
          });
        }
      }
      res.json({
        destination,
        resolvedCoords: geo.lat !== null && geo.lng !== null ? { lat: geo.lat, lng: geo.lng } : null,
        items: places.slice(0, 8)
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : "Could not fetch verified hidden gem sources."
      });
    }
  });
  router.get("/safety", async (req, res) => {
    const destination = String(req.query.destination || "").trim().slice(0, 100);
    if (!destination) {
      res.status(400).json({ error: "destination query parameter is required." });
      return;
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    const geo = await geocodePlaceReal(destination);
    const countryCode = geo.countryCode || inferCountryCodeFromText(destination);
    const directoryEntry = countryCode ? VERIFIED_EMERGENCY_DIRECTORY[countryCode] : void 0;
    let liveAdvisoryAvailable = false;
    let liveAdvisoryScore;
    let liveAdvisoryMessage;
    let liveAdvisorySource;
    if (countryCode) {
      try {
        const advResp = await fetchJsonWithTimeout(
          `https://www.travel-advisory.info/api?countrycode=${encodeURIComponent(countryCode)}`,
          {},
          3500
        );
        if (advResp.ok && advResp.data && typeof advResp.data === "object") {
          const entry = advResp.data.data?.[countryCode];
          if (entry?.advisory && typeof entry.advisory.score === "number") {
            liveAdvisoryAvailable = true;
            liveAdvisoryScore = entry.advisory.score;
            liveAdvisoryMessage = entry.advisory.message;
            liveAdvisorySource = entry.advisory.source || "travel-advisory.info";
          }
        }
      } catch {
      }
    }
    const officialAdvisoryLinks = [
      ...countryCode === "IN" ? [
        {
          label: "Ministry of Tourism \u2014 Incredible India Safe Travel",
          url: "https://www.incredibleindia.gov.in/",
          issuer: "Government of India"
        },
        {
          label: "National Disaster Management Authority (NDMA Alerts)",
          url: "https://ndma.gov.in/",
          issuer: "NDMA India"
        }
      ] : [],
      {
        label: "Ministry of External Affairs (MEA India) Advisories",
        url: "https://www.mea.gov.in/travel-advisories.htm",
        issuer: "MEA India"
      },
      {
        label: "UK Foreign Travel Advice",
        url: "https://www.gov.uk/foreign-travel-advice",
        issuer: "UK FCDO"
      },
      {
        label: "US State Department Travel Advisories",
        url: "https://travel.state.gov/content/travel/en/traveladvisories/traveladvisories.html",
        issuer: "US Dept. of State"
      },
      {
        label: "WHO International Travel & Health",
        url: "https://www.who.int/health-topics/travel-and-health",
        issuer: "World Health Organization"
      }
    ];
    res.json({
      destination,
      countryCode: countryCode || null,
      countryName: directoryEntry?.countryName || (countryCode === "IN" ? "India" : null),
      emergencyNumbersVerified: Boolean(directoryEntry),
      emergencyContacts: directoryEntry?.contacts ?? [],
      ...directoryEntry ? {} : {
        unverifiedWarning: `Verified official emergency numbers are not cached in TripSim's static registry for "${destination}". Rather than guessing or inventing emergency phone numbers, please verify official local police/ambulance numbers via your hotel concierge or national government portal upon arrival.`
      },
      liveAdvisoryAvailable,
      liveAdvisoryScore,
      liveAdvisoryMessage,
      liveAdvisorySource,
      officialAdvisoryLinks,
      localSafetyGuidance: [
        "Keep digital and offline copies of ID/passport, booking confirmations, and emergency contacts.",
        "Save your accommodation pin and verified local transit station before heading into low-connectivity zones.",
        "Check local weather/road warnings before mountain passes, coastal ferry crossings, or late-night intercity drives."
      ],
      lastChecked: nowIso
    });
  });
  router.post("/plan-b", async (req, res) => {
    const body = req.body ?? {};
    const parsed = sanitizeSimulationRequest(body);
    if (typeof parsed === "string") {
      res.status(400).json({ error: parsed });
      return;
    }
    const ai = getAiClient();
    if (!ai) {
      res.status(500).json({
        error: "Groq API key is not configured on the server. Add GROQ_API_KEY in your server environment variables."
      });
      return;
    }
    const scenarioFocus = typeof body.scenarioFocus === "string" ? body.scenarioFocus.slice(0, 80) : void 0;
    const selectedTransport = typeof body.selectedTransport === "string" ? body.selectedTransport.slice(0, 120) : void 0;
    const selectedStay = typeof body.selectedStay === "string" ? body.selectedStay.slice(0, 140) : void 0;
    const simulationSummary = typeof body.simulationSummary === "string" ? body.simulationSummary.slice(0, 2600) : "";
    const bypassCache = Boolean(body.forceRefresh);
    try {
      const result = await runPlanBAgent(
        ai,
        parsed,
        {
          scenarioFocus,
          selectedTransport,
          selectedStay,
          targetBudgetInr: parsed.totalBudgetInr,
          simulationSummary
        },
        bypassCache
      );
      res.json({ agent: "plan-b", data: result.data, cached: result.cached });
    } catch (err) {
      const { status, message } = formatGroqError(err);
      res.status(status).json({ error: message });
    }
  });
  return router;
}

// server/routes/travelIntelRoutes.ts
import { Router as Router2 } from "express";

// server/agents/scheduleOptimiserAgent.ts
function inferPreferredSlot(place) {
  const txt = `${place.bestTimeToVisit || ""} ${place.openingHours || ""} ${place.name}`.toLowerCase();
  if (/sunset|evening|night|aarti|bazaar|night market|dinner|cruise/.test(txt)) {
    return "Evening";
  }
  if (/morning|sunrise|early|06:|07:|08:|09:|gondola|garden|temple/.test(txt)) {
    return "Morning";
  }
  return "Afternoon";
}
function cleanPlaceQuery(name) {
  return name.replace(/\(unverified[^)]*\)/gi, "").trim();
}
function findMatchingStopsInDay(day, catalog) {
  const haystack = `${day.dayTitle} ${day.morning} ${day.afternoon} ${day.evening}`.toLowerCase();
  const matched = [];
  for (const stop of catalog) {
    const clean = cleanPlaceQuery(stop.name).toLowerCase();
    const tokens = clean.split(/[\s,/&()-]+/).filter((w) => w.length >= 4 && !["lake", "garden", "park", "fort", "palace", "valley", "temple", "market", "beach", "point"].includes(w));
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
function computeRouteKm(stops) {
  const verified = stops.filter((s) => s.verified && s.lat !== null && s.lng !== null);
  if (verified.length < 2) return null;
  let total = 0;
  for (let i = 1; i < verified.length; i++) {
    total += haversineKm(
      verified[i - 1].lat,
      verified[i - 1].lng,
      verified[i].lat,
      verified[i].lng
    );
  }
  return Math.round(total * 10) / 10;
}
function orderStopsNearestNeighbor(stops) {
  if (stops.length <= 2) return [...stops];
  const remaining = [...stops];
  const startIdx = remaining.findIndex((s) => s.preferredSlot === "Morning");
  const ordered = [remaining.splice(startIdx >= 0 ? startIdx : 0, 1)[0]];
  while (remaining.length > 0) {
    const last = ordered[ordered.length - 1];
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const candidate = remaining[i];
      if (last.verified && candidate.verified && last.lat !== null && candidate.lat !== null) {
        const d = haversineKm(last.lat, last.lng, candidate.lat, candidate.lng);
        const slotPenalty = candidate.preferredSlot === "Evening" && ordered.length === 1 ? 8 : 0;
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
function buildSlotText(stop, fallbackText, slotLabel) {
  if (!stop) return fallbackText;
  const durationNote = stop.visitDuration ? ` (${stop.visitDuration})` : "";
  const windowNote = stop.bestTimeLabel ? ` \xB7 Best: ${stop.bestTimeLabel}` : "";
  return `Visit ${stop.name}${durationNote}${windowNote}. Aligns ${slotLabel.toLowerCase()} timing with nearby stops to prevent cross-town backtracking.`;
}
var AI_SCHEDULE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    aiReviewNote: { type: Type.STRING },
    timingAdvice: {
      type: Type.ARRAY,
      items: { type: Type.STRING }
    }
  },
  required: ["aiReviewNote", "timingAdvice"]
};
async function runScheduleOptimiserAgent(input) {
  const destination = input.destination.trim();
  const originalDays = Array.isArray(input.days) ? input.days : [];
  const rawPlaces = Array.isArray(input.places) ? input.places.slice(0, 12) : [];
  const geocodedCatalog = await Promise.all(
    rawPlaces.map(async (p) => {
      const cleanName = cleanPlaceQuery(p.name);
      const geo = await geocodePlaceReal(`${cleanName}, ${destination}`);
      return {
        name: p.name,
        lat: geo.lat,
        lng: geo.lng,
        verified: geo.lat !== null && geo.lng !== null,
        preferredSlot: inferPreferredSlot(p),
        bestTimeLabel: p.bestTimeToVisit || "Daytime",
        visitDuration: p.timeNeeded || "1.5 \u2013 2 hours (estimated)",
        openingHoursStatus: p.openingHours || p.openingHoursStatus || "Opening hours unverified \u2014 confirm locally"
      };
    })
  );
  const verifiedCount = geocodedCatalog.filter((c) => c.verified).length;
  const unverifiedLocations = geocodedCatalog.filter((c) => !c.verified).map((c) => c.name);
  const dayAssignments = originalDays.map((day) => ({
    day,
    stops: findMatchingStopsInDay(day, geocodedCatalog)
  }));
  const backtrackingAlerts = [];
  const centroids = dayAssignments.map((da) => {
    const valid = da.stops.filter((s) => s.verified && s.lat !== null && s.lng !== null);
    if (valid.length === 0) return null;
    const lat = valid.reduce((sum, s) => sum + s.lat, 0) / valid.length;
    const lng = valid.reduce((sum, s) => sum + s.lng, 0) / valid.length;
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
        severity: "High",
        dayContext: `Days ${a.dayNumber} \u2192 ${b.dayNumber} \u2192 ${c.dayNumber}`,
        issueSummary: `Cross-day corridor bounce detected: Day ${a.dayNumber} (${a.firstPlace}) moves ${dAB} km toward ${b.firstPlace} on Day ${b.dayNumber}, then doubles back within ${dAC} km of Day ${a.dayNumber} on Day ${c.dayNumber}.`,
        suggestedFix: `Cluster Day ${c.dayNumber} sights alongside Day ${a.dayNumber} before relocating to ${b.firstPlace}.`,
        estimatedKmSaved: estSaved > 0 ? estSaved : Math.round(dAB * 0.4 * 10) / 10
      });
    }
  }
  let totalOriginalKm = 0;
  let totalOptimisedKm = 0;
  let trackedRouteDays = 0;
  const optimisedDays = [];
  const dayStopsBreakdown = [];
  const workingAssignments = dayAssignments.map((d) => ({
    day: { ...d.day },
    stops: [...d.stops]
  }));
  if (backtrackingAlerts.length > 0 && workingAssignments.length >= 4) {
    const middleIndices = workingAssignments.map((_, idx) => idx).filter((idx) => idx >= 1 && idx < workingAssignments.length - 1);
    const middleStops = middleIndices.flatMap((idx) => workingAssignments[idx].stops);
    const uniqueStopsMap = /* @__PURE__ */ new Map();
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
    const sequenceChanged = optimisedStops.map((s) => s.name).join("|") !== orig.stops.map((s) => s.name).join("|");
    if (origKm !== null && optKm !== null) {
      trackedRouteDays += 1;
      totalOriginalKm += origKm;
      totalOptimisedKm += Math.min(origKm, optKm);
      if (origKm - optKm >= 1.5) {
        backtrackingAlerts.push({
          id: `intra-day-${orig.day.dayNumber}`,
          severity: origKm - optKm >= 8 ? "High" : "Moderate",
          dayContext: `Day ${orig.day.dayNumber}`,
          issueSummary: `Intra-day zig-zagging covers ~${origKm} km between tracked sights instead of nearest-neighbor order (~${optKm} km).`,
          suggestedFix: `Reorder Day ${orig.day.dayNumber} stops sequentially: ${optimisedStops.map((s) => s.name).join(" \u2192 ")}.`,
          estimatedKmSaved: Math.round((origKm - optKm) * 10) / 10
        });
      }
    }
    const eveningSpot = optimisedStops.find((s) => s.preferredSlot === "Evening");
    const morningSpot = optimisedStops.find((s) => s.preferredSlot === "Morning");
    const afternoonSpot = optimisedStops.find(
      (s) => s !== morningSpot && s !== eveningSpot
    );
    if (eveningSpot && orig.day.morning.toLowerCase().includes(cleanPlaceQuery(eveningSpot.name).split(" ")[0].toLowerCase())) {
      backtrackingAlerts.push({
        id: `timing-day-${orig.day.dayNumber}`,
        severity: "Moderate",
        dayContext: `Day ${orig.day.dayNumber} Timing`,
        issueSummary: `${eveningSpot.name} is best visited in the evening/sunset (${eveningSpot.bestTimeLabel}), but appears in the morning block.`,
        suggestedFix: `Shift ${eveningSpot.name} to Evening and anchor Morning with ${morningSpot?.name || "an early-opening attraction"}.`,
        estimatedKmSaved: null
      });
    }
    const isArrivalOrDeparture = idx === 0 || idx === workingAssignments.length - 1;
    const reorderedChangedThisDay = sequenceChanged || origKm !== null && optKm !== null && origKm - optKm >= 1.5;
    optimisedDays.push({
      ...orig.day,
      morning: !isArrivalOrDeparture && reorderedChangedThisDay && morningSpot ? buildSlotText(morningSpot, orig.day.morning, "Morning") : orig.day.morning,
      afternoon: !isArrivalOrDeparture && reorderedChangedThisDay && afternoonSpot ? buildSlotText(afternoonSpot, orig.day.afternoon, "Afternoon") : orig.day.afternoon,
      evening: !isArrivalOrDeparture && reorderedChangedThisDay && eveningSpot ? buildSlotText(eveningSpot, orig.day.evening, "Evening") : orig.day.evening,
      routeOptimizationNote: reorderedChangedThisDay && optKm !== null ? `Optimised cluster (~${optKm} km tracked leg distance; reduces backtracking).` : orig.day.routeOptimizationNote || "Sequence already follows logical arrival/cluster order."
    });
    const mappedStops = optimisedStops.map((s, sIdx) => {
      const prev = sIdx > 0 ? optimisedStops[sIdx - 1] : null;
      const legKm = prev && prev.verified && s.verified && prev.lat !== null && s.lat !== null ? haversineKm(prev.lat, prev.lng, s.lat, s.lng) : null;
      return {
        name: s.name,
        slot: s.preferredSlot,
        timeWindowNote: s.bestTimeLabel,
        visitDuration: s.visitDuration,
        openingHoursStatus: s.openingHoursStatus,
        coordsVerified: s.verified,
        lat: s.lat,
        lng: s.lng,
        legFromPreviousKm: legKm
      };
    });
    dayStopsBreakdown.push({
      dayNumber: orig.day.dayNumber,
      originalRouteKm: origKm,
      optimisedRouteKm: optKm !== null && origKm !== null ? Math.min(origKm, optKm) : optKm,
      stops: mappedStops
    });
  }
  const totalOrigRounded = trackedRouteDays > 0 ? Math.round(totalOriginalKm * 10) / 10 : null;
  const totalOptRounded = trackedRouteDays > 0 ? Math.round(totalOptimisedKm * 10) / 10 : null;
  const savedKm = totalOrigRounded !== null && totalOptRounded !== null ? Math.max(0, Math.round((totalOrigRounded - totalOptRounded) * 10) / 10) : null;
  let aiReviewNote;
  if (input.useAi) {
    const ai = getAiClient();
    if (ai) {
      const prompt = [
        `Destination: ${destination}`,
        `Original days:
${originalDays.map((d) => `Day ${d.dayNumber}: ${d.morning} | ${d.afternoon} | ${d.evening}`).join("\n")}`,
        `Backtracking alerts detected:
${backtrackingAlerts.length > 0 ? backtrackingAlerts.map((a) => `- ${a.dayContext}: ${a.issueSummary}`).join("\n") : "No major geographic backtracking found."}`,
        `Provide a concise, grounded 2-sentence schedule review and 2-3 practical timing tips respecting opening hours without inventing live data.`
      ].join("\n\n");
      const aiRes = await executeStructuredAgentCall({
        ai,
        agentLabel: "Schedule Optimiser Review",
        systemInstruction: `${SHARED_TRUST_RULES}
Never invent exact opening hours if uncertain \u2014 label opening-hour checks as "verify locally".`,
        prompt,
        schema: AI_SCHEDULE_SCHEMA
      });
      aiReviewNote = `${aiRes.data.aiReviewNote} ${aiRes.data.timingAdvice?.length ? aiRes.data.timingAdvice.join(" \xB7 ") : ""}`.trim();
    }
  }
  const hasChangesSuggested = backtrackingAlerts.length > 0 || savedKm !== null && savedKm >= 1.5;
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
    optimizationSummary: hasChangesSuggested ? `Found ${backtrackingAlerts.length} route or timing optimisation${backtrackingAlerts.length === 1 ? "" : "s"}${savedKm && savedKm > 0 ? ` saving ~${savedKm} km of straight-line transit hops` : ""}. Review changes side-by-side below and choose Accept or Reject.` : "Your current itinerary already clusters attractions logically with minimal cross-town backtracking. You can still inspect verified stop distances and time windows below.",
    methodologyNote: "Distances use real straight-line Haversine calculations from verified Google/OpenStreetMap coordinates only. Actual road travel time varies by terrain and traffic; unverified stops are excluded from km totals.",
    ...aiReviewNote ? { aiReviewNote } : {},
    generatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}

// server/agents/hotelIntelAgent.ts
async function runHotelIntelAgent(input) {
  const destination = input.destination.trim();
  const stays = (Array.isArray(input.stays) ? input.stays : []).slice(0, 9);
  const topAttractions = (Array.isArray(input.attractions) ? input.attractions : []).slice(0, 4);
  const cityName = destination.split(",")[0].trim();
  const railQuery = `${cityName} railway station`;
  const airportQuery = input.nearestAirportHint && !input.nearestAirportHint.toLowerCase().includes("unavailable") && !input.nearestAirportHint.toLowerCase().includes("unverified") ? `${input.nearestAirportHint.split(/[,(]/)[0].trim()} airport` : `${cityName} airport`;
  const [attractionGeos, stationGeo, airportGeo] = await Promise.all([
    Promise.all(
      topAttractions.map(async (name) => {
        const clean = name.replace(/\(unverified[^)]*\)/gi, "").trim();
        const geo = await geocodePlaceReal(`${clean}, ${destination}`);
        return { name, geo };
      })
    ),
    geocodePlaceReal(railQuery),
    geocodePlaceReal(airportQuery)
  ]);
  const stationVerified = stationGeo.lat !== null && stationGeo.lng !== null;
  const airportVerified = airportGeo.lat !== null && airportGeo.lng !== null;
  const properties = await Promise.all(
    stays.map(async (stay, idx) => {
      const cleanName = stay.name.replace(/\(unverified[^)]*\)/gi, "").trim();
      const cleanArea = (stay.area || "").replace(/\(unverified[^)]*\)/gi, "").trim();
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
            distanceKm: haversineKm(geo.lat, geo.lng, aGeo.lat, aGeo.lng),
            verified: true
          };
        }
        return {
          attractionName: name,
          distanceKm: null,
          verified: false
        };
      });
      const validDistances = distancesToAttractions.map((d) => d.distanceKm).filter((d) => typeof d === "number");
      const avgAttractionDistanceKm = validDistances.length > 0 ? Math.round(validDistances.reduce((a, b) => a + b, 0) / validDistances.length * 10) / 10 : null;
      const distanceToStationKm = coordsVerified && stationVerified ? haversineKm(geo.lat, geo.lng, stationGeo.lat, stationGeo.lng) : null;
      const distanceToAirportKm = coordsVerified && airportVerified ? haversineKm(geo.lat, geo.lng, airportGeo.lat, airportGeo.lng) : null;
      const nearbyLookup = await fetchNearbyFacilitiesOsm(geo.lat, geo.lng, 1500);
      let connectivityAssessment = "Connectivity cannot be scored precisely because exact area coordinates could not be verified.";
      if (coordsVerified) {
        const parts = [];
        if (avgAttractionDistanceKm !== null) {
          parts.push(
            avgAttractionDistanceKm <= 4 ? `Central to key sights (~${avgAttractionDistanceKm} km avg straight-line)` : avgAttractionDistanceKm <= 12 ? `Moderate transit distance to sights (~${avgAttractionDistanceKm} km avg)` : `Scenic or peripheral zone (~${avgAttractionDistanceKm} km avg to main sights \u2014 plan dedicated cabs)`
          );
        }
        if (distanceToStationKm !== null) {
          parts.push(`~${distanceToStationKm} km from ${cityName} rail hub`);
        }
        if (nearbyLookup.available) {
          parts.push(`${nearbyLookup.facilities.length} mapped OSM amenities within 1.5 km`);
        }
        connectivityAssessment = parts.join(" \xB7 ") || "Area coordinates verified via geocoding.";
      }
      const midpoint = extractMidpointInrServer(stay.estimatedPricePerNightInr, 0);
      return {
        id: `hotel-intel-${idx}`,
        name: stay.name,
        category: stay.category || "Mid-range",
        area: stay.area || destination,
        estimatedPricePerNightInr: stay.estimatedPricePerNightInr,
        nightlyMidpointInr: midpoint,
        priceStatusLabel: "Estimated nightly rate (INR)",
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
        connectivityAssessment
      };
    })
  );
  return {
    destination,
    properties,
    trackedAttractions: topAttractions,
    stationReference: stationVerified ? `${cityName} Railway Hub` : null,
    airportReference: airportVerified ? airportQuery : null,
    comparisonNote: "Distances are real straight-line (Haversine) measurements from verified coordinates; road driving distances are typically 20\u201345% longer depending on terrain. Nearby facilities come strictly from OpenStreetMap Overpass when mapped.",
    generatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}

// server/agents/crowdIntelAgent.ts
function classifySeason(destination, month) {
  const m = month.toLowerCase();
  const dest = destination.toLowerCase();
  const isBeachOrSouth = /goa|kerala|jaipur|udaipur|jodhpur|rajasthan|pondicherry|andaman/.test(dest);
  const isHillOrHimalaya = /kashmir|gulmarg|manali|shimla|leh|ladakh|darjeeling|munnar|ooty|gangtok/.test(dest);
  if (isBeachOrSouth) {
    if (/nov|dec|jan|feb/.test(m)) {
      return {
        classification: "Peak Season (Estimated)",
        note: "Cool dry winter season brings highest domestic and international visitor volume."
      };
    }
    if (/jul|aug|sep/.test(m)) {
      return {
        classification: "Off-Peak / Monsoon Window (Estimated)",
        note: "Monsoon period generally sees thinner tourist queues and quieter beaches/forts."
      };
    }
    return {
      classification: "Shoulder Season (Estimated)",
      note: "Transitional weather keeps daytime sightseeing noticeably calmer outside weekends."
    };
  }
  if (isHillOrHimalaya) {
    if (/apr|may|jun|oct|dec/.test(m)) {
      return {
        classification: "Peak Season (Estimated)",
        note: "School holiday summer escapes and holiday snow windows create heavy midday queues at cable cars and view points."
      };
    }
    if (/jul|aug|jan|feb/.test(m)) {
      return {
        classification: "Off-Peak / Monsoon Window (Estimated)",
        note: "Fewer casual groups visit during rain/deep winter; check weather/road openings."
      };
    }
    return {
      classification: "Shoulder Season (Estimated)",
      note: "Pleasant transitional period with moderate crowds on weekdays."
    };
  }
  if (/oct|nov|dec|may|jun/.test(m)) {
    return {
      classification: "Peak Season (Estimated)",
      note: "Major festive and school vacation months typically see elevated weekend footfall."
    };
  }
  return {
    classification: "Shoulder Season (Estimated)",
    note: "Standard seasonal visitor flow with sharper weekend peaks."
  };
}
function inferHistoricalCrowdPattern(place, season, gems) {
  const hay = `${place.name} ${place.description || ""} ${(place.categoryTags || []).join(" ")}`.toLowerCase();
  const isLessCrowded = (place.categoryTags || []).some((t) => t.toLowerCase().includes("less crowded")) || (place.crowdLevel || "").toLowerCase().includes("low");
  let peakBusyWindows = ["11:00 AM \u2013 03:30 PM (estimated midday tour arrival)", "Saturday & Sunday afternoons"];
  let recommendedQuietWindows = ["07:30 AM \u2013 09:30 AM (opening hour)", "Tuesday \u2013 Thursday mornings"];
  let busyReason = "Historical visitor patterns show tour buses and day-trippers concentrating around midday.";
  if (/gondola|cable car|ropeway|boat|shikara|ferry/.test(hay)) {
    peakBusyWindows = ["10:00 AM \u2013 02:30 PM (ticket & boarding queues)", "Public holidays & long weekends"];
    recommendedQuietWindows = ["First morning slot (08:30 \u2013 09:45 AM)", "Pre-booked weekday afternoon slot"];
    busyReason = "Fixed boarding capacity creates bottlenecks whenever tour groups arrive simultaneously.";
  } else if (/sunset|beach|promenade|lake|ghat|bazaar|market/.test(hay)) {
    peakBusyWindows = ["05:00 PM \u2013 07:30 PM (sunset & evening stroll peak)", "Friday \u2013 Sunday evenings"];
    recommendedQuietWindows = ["06:30 AM \u2013 08:30 AM (calm sunrise window)", "Late morning 09:30 \u2013 11:30 AM"];
    busyReason = "Evening golden-hour appeal and dinner footfall concentrate crowds before dusk.";
  } else if (/temple|shrine|monastery|mosque/.test(hay)) {
    peakBusyWindows = ["09:00 AM \u2013 12:00 PM & festival mornings", "Weekend darshan hours"];
    recommendedQuietWindows = ["Early morning opening (06:00 \u2013 07:45 AM)", "Mid-afternoon 02:30 \u2013 04:00 PM"];
    busyReason = "Morning prayer rituals and tour group timings overlap sharply.";
  } else if (isLessCrowded) {
    peakBusyWindows = ["12:00 PM \u2013 02:30 PM on holiday weekends (usually light\u2013moderate)"];
    recommendedQuietWindows = ["Morning or late afternoon on any weekday"];
    busyReason = "Historically receives lower footfall than headline city landmarks, especially outside peak weekends.";
  } else if (season === "Off-Peak / Monsoon Window (Estimated)") {
    peakBusyWindows = ["12:00 PM \u2013 03:00 PM on weekends (moderate overall)"];
  }
  const swapGem = gems.find((g) => g.name !== place.name);
  const alternativeSuggestion = swapGem ? `Pair with ${swapGem.name} during peak hours, then visit ${place.name} at ${recommendedQuietWindows[0].split(" (")[0]}.` : `Target ${recommendedQuietWindows[0]} on a weekday instead of midday weekends.`;
  return {
    peakBusyWindows,
    recommendedQuietWindows,
    busyReason,
    alternativeSuggestion
  };
}
var AI_CROWD_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    aiPatternNote: { type: Type.STRING }
  },
  required: ["aiPatternNote"]
};
async function runCrowdIntelAgent(input) {
  const destination = input.destination.trim();
  const season = classifySeason(destination, input.month || "May");
  const majorPlaces = Array.isArray(input.places) ? input.places.slice(0, 8) : [];
  const gems = Array.isArray(input.hiddenGems) ? input.hiddenGems.slice(0, 4) : [];
  const combined = [...majorPlaces, ...gems.slice(0, 2)];
  const items = combined.map((p, idx) => {
    const pattern = inferHistoricalCrowdPattern(p, season.classification, gems);
    return {
      id: `crowd-${idx}`,
      attractionName: p.name,
      categoryLabel: p.categoryTags?.slice(0, 2).join(" \xB7 ") || "Sightseeing Landmark",
      historicalPatternLabel: "Historical / Seasonal Estimate",
      peakBusyWindows: pattern.peakBusyWindows,
      recommendedQuietWindows: pattern.recommendedQuietWindows,
      busyReason: `${pattern.busyReason} (${season.note})`,
      alternativeSuggestion: pattern.alternativeSuggestion,
      liveCrowdAvailable: false,
      liveCrowdStatus: "Unavailable \u2014 no live footfall sensor connected"
    };
  });
  let aiPatternNote;
  if (input.useAi) {
    const ai = getAiClient();
    if (ai) {
      const res = await executeStructuredAgentCall({
        ai,
        agentLabel: "Crowd Intelligence Pattern Advisor",
        systemInstruction: `${SHARED_TRUST_RULES}
CRITICAL: NEVER invent real-time crowd percentages or live wait times. Label every insight strictly as a historical/seasonal estimate.`,
        prompt: `For ${destination} in ${input.month}${input.startDate ? ` (starting ${input.startDate})` : ""}, give a concise 2-sentence seasonal & weekday-vs-weekend crowd planning note covering ${combined.slice(0, 5).map((p) => p.name).join(", ")}.`,
        schema: AI_CROWD_SCHEMA
      });
      aiPatternNote = res.data.aiPatternNote;
    }
  }
  return {
    destination,
    travelWindowLabel: input.startDate ? `${input.startDate} (${input.month})` : `${input.month} 2026`,
    seasonClassification: season.classification,
    liveCrowdFeedConnected: false,
    liveVsHistoricalNotice: "Live real-time crowd occupancy is NOT available (no live venue sensor feed connected) and is NEVER fabricated. All busy windows below are Historical / Seasonal Estimates only.",
    items,
    ...aiPatternNote ? { aiPatternNote } : {},
    generatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}

// server/agents/smartSavingsAgent.ts
var NON_VEG_KEYWORDS = /\b(chicken|mutton|lamb|goat|fish|prawn|seafood|crab|pork|beef|meat|non-veg|non veg|wazwan|rogan|gushtaba|tabak|kabab|kebab|egg)\b/i;
function isCompliantWithDiet(text, diet) {
  if (diet !== "Veg") return true;
  return !NON_VEG_KEYWORDS.test(text);
}
var AI_SAVINGS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    aiSavingsNote: { type: Type.STRING }
  },
  required: ["aiSavingsNote"]
};
async function runSmartSavingsAgent(input) {
  const days = Math.max(1, Number(input.days) || 4);
  const nights = Math.max(1, days - 1);
  const travelers = Math.max(1, Number(input.travelers) || 1);
  const rooms = Math.max(1, Math.ceil(travelers / 2));
  const groupType = input.travelerType || (travelers === 1 ? "Solo" : travelers === 2 ? "Couple" : "Family");
  const activeConstraints = [
    `Diet strictly respected: ${input.diet === "Veg" ? "Pure Vegetarian only" : "Non-veg / Mixed allowed"}`,
    `Duration & group preserved: ${days} days, ${travelers} ${travelers === 1 ? "traveller" : "travellers"} (${groupType})`
  ];
  if (groupType === "Family") {
    activeConstraints.push("Family-safe accommodation filter active (no dorm-only hostel downgrades)");
  }
  const opportunities = [];
  const transportWithCosts = (input.transportOptions || []).map((t) => ({
    ...t,
    midpoint: extractMidpointInrServer(t.estimatedFareRangeInr, 0)
  })).filter((t) => t.midpoint > 0);
  if (transportWithCosts.length >= 2) {
    const selectedOrMostExpensive = (input.selectedTransportMode ? transportWithCosts.find(
      (t) => t.mode.toLowerCase().includes(input.selectedTransportMode.toLowerCase())
    ) : null) || [...transportWithCosts].sort((a, b) => b.midpoint - a.midpoint)[0];
    const cheaperCandidates = transportWithCosts.filter((t) => t.mode !== selectedOrMostExpensive.mode && t.midpoint < selectedOrMostExpensive.midpoint).sort((a, b) => a.midpoint - b.midpoint);
    const bestCheaper = cheaperCandidates[0];
    if (bestCheaper && selectedOrMostExpensive.midpoint - bestCheaper.midpoint >= 500) {
      const savings = selectedOrMostExpensive.midpoint - bestCheaper.midpoint;
      opportunities.push({
        id: "savings-transport",
        category: "Transport",
        currentOptionLabel: `${selectedOrMostExpensive.mode}: ${selectedOrMostExpensive.routeTitle}`,
        currentEstimatedCostInr: selectedOrMostExpensive.midpoint,
        cheaperAlternativeLabel: `${bestCheaper.mode}: ${bestCheaper.routeTitle}`,
        alternativeEstimatedCostInr: bestCheaper.midpoint,
        estimatedSavingsInr: savings,
        calculationBasis: `Derived from simulated intercity fare midpoints (${selectedOrMostExpensive.estimatedFareRangeInr} vs ${bestCheaper.estimatedFareRangeInr}).`,
        comfortTradeoff: `Longer transit time (${bestCheaper.duration} vs ${selectedOrMostExpensive.duration}) and potentially extra station transfers.`,
        constraintsRespected: [`Preserves ${travelers}-traveller origin-destination corridor`],
        verificationStatus: "Calculated from simulated transport ranges (estimated)"
      });
    }
  }
  const stayData = input.stayData;
  if (stayData) {
    const currentPool = input.budgetTier === "Luxury" ? stayData.luxury ?? [] : input.budgetTier === "Budget" ? stayData.budget ?? [] : stayData.midRange ?? [];
    const currentStay = (input.selectedStayName ? [...stayData.luxury ?? [], ...stayData.midRange ?? [], ...stayData.budget ?? [], ...stayData.homestays ?? []].find(
      (s) => s.name === input.selectedStayName
    ) : null) || currentPool[0] || stayData.midRange?.[0];
    const cheaperStayPool = [
      ...stayData.homestays ?? [],
      ...stayData.budget ?? [],
      // Only allow hostels if NOT Family
      ...groupType !== "Family" ? stayData.hostels ?? [] : []
    ];
    const currentNightly = currentStay ? extractMidpointInrServer(currentStay.estimatedPricePerNightInr, 0) : 0;
    const validCheaperStays = cheaperStayPool.map((s) => ({ ...s, nightly: extractMidpointInrServer(s.estimatedPricePerNightInr, 0) })).filter((s) => s.nightly > 0 && currentNightly > 0 && s.nightly < currentNightly * 0.85).sort((a, b) => a.nightly - b.nightly);
    const bestCheaperStay = validCheaperStays[0];
    if (currentStay && bestCheaperStay) {
      const currentTotal = currentNightly * nights * rooms;
      const altTotal = bestCheaperStay.nightly * nights * rooms;
      const savings = currentTotal - altTotal;
      if (savings >= 800) {
        opportunities.push({
          id: "savings-stay",
          category: "Accommodation",
          currentOptionLabel: `${currentStay.name} (${currentStay.area})`,
          currentEstimatedCostInr: currentTotal,
          cheaperAlternativeLabel: `${bestCheaperStay.name} (${bestCheaperStay.area})`,
          alternativeEstimatedCostInr: altTotal,
          estimatedSavingsInr: savings,
          calculationBasis: `${nights} nights \xD7 ${rooms} ${rooms === 1 ? "room" : "rooms"}: ~\u20B9${currentNightly.toLocaleString(
            "en-IN"
          )}/night vs ~\u20B9${bestCheaperStay.nightly.toLocaleString("en-IN")}/night.`,
          comfortTradeoff: "Smaller room footprint, fewer full-service resort amenities, or slightly farther from prime tourist boulevards.",
          constraintsRespected: [
            `Preserves ${nights} nights & ${rooms} ${rooms === 1 ? "room" : "rooms"} for ${travelers} ${travelers === 1 ? "traveller" : "travellers"}`,
            ...groupType === "Family" ? ["Private-room / family-suitable stay kept"] : []
          ],
          verificationStatus: "Calculated from simulated accommodation nightly rates (estimated)"
        });
      }
    }
  }
  if (input.foodData) {
    const allDining = [
      ...input.foodData.vegetarianOptions ?? [],
      ...input.foodData.restaurants ?? [],
      ...input.foodData.streetFood ?? []
    ].filter((r) => isCompliantWithDiet(`${r.name} ${r.whatToOrder} ${r.dietSuitability || ""}`, input.diet));
    const pricedDining = allDining.map((r) => ({
      ...r,
      perMeal: extractMidpointInrServer(r.estimatedPricePerPersonInr, 0)
    })).filter((r) => r.perMeal > 0).sort((a, b) => b.perMeal - a.perMeal);
    if (pricedDining.length >= 2) {
      const higherSpot = pricedDining[0];
      const cheaperSpot = pricedDining[pricedDining.length - 1];
      const mealDiffPerPersonPerDay = (higherSpot.perMeal - cheaperSpot.perMeal) * 2;
      const totalFoodSavings = mealDiffPerPersonPerDay * days * travelers;
      if (totalFoodSavings >= 400) {
        const currentFoodTotal = higherSpot.perMeal * 2 * days * travelers;
        const altFoodTotal = cheaperSpot.perMeal * 2 * days * travelers;
        opportunities.push({
          id: "savings-food",
          category: "Food",
          currentOptionLabel: `${higherSpot.name} (${higherSpot.area}) \u2014 ~\u20B9${higherSpot.perMeal}/meal`,
          currentEstimatedCostInr: currentFoodTotal,
          cheaperAlternativeLabel: `${cheaperSpot.name} (${cheaperSpot.area}) \u2014 Order: ${cheaperSpot.whatToOrder}`,
          alternativeEstimatedCostInr: altFoodTotal,
          estimatedSavingsInr: totalFoodSavings,
          calculationBasis: `2 main meals/day \xD7 ${days} days \xD7 ${travelers} ${travelers === 1 ? "person" : "people"} using simulated per-person ranges.`,
          comfortTradeoff: "Casual dhaba / quick-service dining atmosphere instead of sit-down cafes or multi-course restaurants.",
          constraintsRespected: [
            input.diet === "Veg" ? "Strictly Pure Vegetarian option verified \u2014 zero non-veg recommendations" : "Matches user dietary preference"
          ],
          verificationStatus: "Calculated from simulated dining price ranges (estimated)"
        });
      }
    }
  }
  const originalEstimatedTotalInr = input.estimatedTotalInr > 0 ? input.estimatedTotalInr : input.totalBudgetInr || 35e3;
  const totalPotentialSavingsInr = opportunities.reduce((sum, o) => sum + o.estimatedSavingsInr, 0);
  const safeSavings = Math.min(totalPotentialSavingsInr, Math.round(originalEstimatedTotalInr * 0.65));
  const optimisedEstimatedTotalInr = Math.max(0, originalEstimatedTotalInr - safeSavings);
  const savingsPercent = originalEstimatedTotalInr > 0 ? Math.round(safeSavings / originalEstimatedTotalInr * 100) : 0;
  let aiSavingsNote;
  if (input.useAi) {
    const ai = getAiClient();
    if (ai) {
      const res = await executeStructuredAgentCall({
        ai,
        agentLabel: "Smart Savings Advisor",
        systemInstruction: `${SHARED_TRUST_RULES}
CRITICAL CONSTRAINT: User diet is "${input.diet}". If Veg, NEVER mention or recommend any non-vegetarian food, meat, fish, or egg dishes.`,
        prompt: `Destination: ${input.destination}, ${days} days, ${travelers} ${groupType} (${input.diet} diet), Budget Tier: ${input.budgetTier}. Estimated baseline total: \u20B9${originalEstimatedTotalInr}. Identified savings: \u20B9${safeSavings}. Write a concise 2-sentence practical money-saving tip respecting ${input.diet} diet and group safety.`,
        schema: AI_SAVINGS_SCHEMA
      });
      if (isCompliantWithDiet(res.data.aiSavingsNote, input.diet)) {
        aiSavingsNote = res.data.aiSavingsNote;
      }
    }
  }
  return {
    originalEstimatedTotalInr,
    totalPotentialSavingsInr: safeSavings,
    optimisedEstimatedTotalInr,
    savingsPercent,
    activeConstraints,
    opportunities,
    ...opportunities.length === 0 ? {
      noSafeSavingsNote: "Your selected plan is already near the lowest simulated cost bracket while honoring your diet and group requirements. No further downgrades were suggested."
    } : {},
    methodologyNote: "All savings are computed strictly from available INR estimate ranges in your active trip simulation and respect your stated diet, days, and group constraints.",
    ...aiSavingsNote ? { aiSavingsNote } : {},
    generatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}

// server/agents/bookingReadinessAgent.ts
function runBookingReadinessAgent(input) {
  const dest = input.destination.trim();
  const destLower = dest.toLowerCase();
  const origin = input.origin.trim();
  const nights = Math.max(1, (Number(input.days) || 4) - 1);
  const items = [];
  const primaryMode = (input.selectedTransportMode || input.transportModes?.[0] || "Flight / Train").toLowerCase();
  if (primaryMode.includes("train") || input.transportModes?.some((m) => m.toLowerCase().includes("train"))) {
    items.push({
      id: "booking-transport-rail",
      category: "Transport",
      title: `Intercity Train Tickets: ${origin} \u2194 ${dest}`,
      timingPriority: "Book early (IRCTC advance reservation opens up to 60\u2013120 days prior)",
      costEstimateLabel: "Per simulated train fare range (INR, estimated)",
      defaultStatus: "Needs verification",
      verificationGuidance: "Check exact train number, departure station, and Tatkal/AC quota availability directly on IRCTC.",
      officialLinks: [
        {
          label: "IRCTC Official Rail Portal",
          url: "https://www.irctc.co.in/",
          portalType: "Official Government / Operator",
          note: "Official Indian Railways ticket booking & PNR portal"
        }
      ]
    });
  }
  if (primaryMode.includes("flight") || primaryMode.includes("air") || !primaryMode.includes("train")) {
    items.push({
      id: "booking-transport-flight",
      category: "Transport",
      title: `Intercity Flights: ${origin} \u2194 ${dest}`,
      timingPriority: "Recommended 3\u20136 weeks before departure",
      costEstimateLabel: "Per simulated flight fare range (INR, estimated)",
      defaultStatus: "Not started",
      verificationGuidance: "Compare baggage allowances and non-stop vs 1-stop layover durations; finalize payment on the airline\u2019s official site.",
      officialLinks: [
        {
          label: "Google Flights Route Search",
          url: `https://www.google.com/travel/flights?q=${encodeURIComponent(
            `Flights from ${origin} to ${dest}`
          )}`,
          portalType: "Trusted Discovery Portal",
          note: "Official schedule discovery linking to airlines"
        }
      ]
    });
  }
  if (primaryMode.includes("bus") || input.transportModes?.some((m) => m.toLowerCase().includes("bus"))) {
    items.push({
      id: "booking-transport-bus",
      category: "Transport",
      title: `Overnight / State Intercity Bus`,
      timingPriority: "Recommended 1\u20132 weeks before travel",
      costEstimateLabel: "Per simulated bus fare range (INR, estimated)",
      defaultStatus: "Not started",
      verificationGuidance: "Confirm exact boarding point address and sleeper vs seater coach layout before checkout.",
      officialLinks: [
        {
          label: "RedBus India Coach Portal",
          url: "https://www.redbus.in/",
          portalType: "Trusted Discovery Portal",
          note: "Verify operator ratings & boarding points"
        }
      ]
    });
  }
  const stayLabel = input.selectedStayName || input.stayExampleName || `${input.budgetTier} Stay in ${dest}`;
  items.push({
    id: "booking-stay-primary",
    category: "Accommodation",
    title: `${stayLabel} (${nights} ${nights === 1 ? "night" : "nights"})`,
    timingPriority: "Lock refundable room rate 2\u20134 weeks prior in peak season",
    costEstimateLabel: "Per simulated nightly INR estimate",
    defaultStatus: input.selectedStayName ? "Ready to book" : "Needs verification",
    verificationGuidance: "Verify exact property address, check-in ID rules, cancellation policy, and total taxes directly on the property\u2019s official website or trusted booking portal.",
    officialLinks: [
      ...destLower.includes("kashmir") || destLower.includes("srinagar") || destLower.includes("gulmarg") ? [
        {
          label: "J&K Tourism Official Directory",
          url: "https://tourism.jk.gov.in/",
          portalType: "Official Government / Operator",
          note: "Official registered houseboat & hotel directory"
        }
      ] : [
        {
          label: "Incredible India Official Portal",
          url: "https://www.incredibleindia.gov.in/",
          portalType: "Official Government / Operator",
          note: "Ministry of Tourism regional travel directory"
        }
      ]
    ]
  });
  const ticketedPlaces = (Array.isArray(input.places) ? input.places : []).filter((p) => {
    const fee = (p.entryFeeInr || "").toLowerCase();
    const nameLower = p.name.toLowerCase();
    return !fee.startsWith("free") && (/gondola|cable|safari|museum|palace|fort|monument|garden|park|ferry|boat|permit|toy train|darjeeling/.test(
      `${nameLower} ${fee}`
    ) || /\d/.test(fee));
  });
  ticketedPlaces.slice(0, 4).forEach((place, idx) => {
    const nameLower = place.name.toLowerCase();
    const links = [];
    if (/gondola|gulmarg/.test(nameLower)) {
      links.push({
        label: "J&K Cable Car Official Portal",
        url: "https://www.jammukashmircablecar.com/",
        portalType: "Official Government / Operator",
        note: "Official Phase 1 & Phase 2 Gondola slot booking"
      });
    } else if (/toy train|dhr|darjeeling himalayan/.test(nameLower)) {
      links.push({
        label: "IRCTC / DHR Heritage Joyride Booking",
        url: "https://www.irctc.co.in/",
        portalType: "Official Government / Operator",
        note: "Official Indian Railways Darjeeling Himalayan Railway tickets"
      });
    } else if (/fort|palace|taj|qutub|red fort|hawa mahal|amber|garden|monument|museum|ruins/.test(nameLower)) {
      links.push({
        label: "ASI Monument E-Ticketing Portal",
        url: "https://asi.payumoney.com/",
        portalType: "Official Government / Operator",
        note: "Official Archaeological Survey of India entry tickets where applicable"
      });
    }
    if (links.length === 0) {
      links.push({
        label: "Incredible India Destination Guide",
        url: "https://www.incredibleindia.gov.in/",
        portalType: "Official Government / Operator",
        note: "Verify local ticket counter rules & timings before visiting"
      });
    }
    items.push({
      id: `booking-place-${idx}`,
      category: "Attractions",
      title: `Entry / Slot Pass: ${place.name}`,
      timingPriority: /gondola|safari|toy train/.test(nameLower) ? "High priority \u2014 timed slots sell out weeks ahead" : "Confirm timings & e-ticket rules 2\u20133 days ahead",
      costEstimateLabel: place.entryFeeInr || "Estimated entry fee",
      defaultStatus: "Needs verification",
      verificationGuidance: `Confirm current entry fee and ${place.bestTimeToVisit ? `preferred ${place.bestTimeToVisit}` : "opening"} slot directly at the official portal or gate.`,
      officialLinks: links
    });
  });
  return {
    destination: dest,
    disclaimer: "TripSim prepares this booking checklist and official reference links for your convenience. TripSim does not complete external reservations, hold seats, or process payments automatically.",
    items,
    generatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}

// server/routes/travelIntelRoutes.ts
function asTrimmedString(val, maxLen = 160, fallback = "") {
  return typeof val === "string" ? val.trim().slice(0, maxLen) : fallback;
}
function createTravelIntelRouter() {
  const router = Router2();
  router.post("/schedule-optimise", async (req, res) => {
    const body = req.body ?? {};
    const destination = asTrimmedString(body.destination, 120);
    if (!destination) {
      res.status(400).json({ error: "destination is required for schedule optimisation." });
      return;
    }
    const days = Array.isArray(body.days) ? body.days.filter(
      (d) => d && typeof d.dayNumber === "number" && typeof d.dayTitle === "string"
    ) : [];
    const places = Array.isArray(body.places) ? body.places.filter((p) => p && typeof p.name === "string") : [];
    if (days.length === 0) {
      res.status(400).json({ error: "Provide at least one itinerary day to analyse." });
      return;
    }
    try {
      const data = await runScheduleOptimiserAgent({
        destination,
        days,
        places,
        useAi: Boolean(body.useAi)
      });
      res.json({ agent: "schedule-optimiser", data });
    } catch (err) {
      const { status, message } = formatGroqError(err);
      res.status(status).json({ error: message });
    }
  });
  router.post("/hotel-intelligence", async (req, res) => {
    const body = req.body ?? {};
    const destination = asTrimmedString(body.destination, 120);
    if (!destination) {
      res.status(400).json({ error: "destination is required for hotel intelligence." });
      return;
    }
    const stays = Array.isArray(body.stays) ? body.stays.filter((s) => s && typeof s.name === "string") : [];
    if (stays.length === 0) {
      res.status(400).json({ error: "At least one accommodation property is required." });
      return;
    }
    const attractions = Array.isArray(body.attractions) ? body.attractions.filter((a) => typeof a === "string" && a.trim().length > 0) : [];
    const nearestAirportHint = asTrimmedString(body.nearestAirportHint, 120) || void 0;
    try {
      const data = await runHotelIntelAgent({
        destination,
        stays,
        attractions,
        nearestAirportHint
      });
      res.json({ agent: "hotel-intelligence", data });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : "Unable to compute hotel location intelligence."
      });
    }
  });
  router.post("/crowd-insights", async (req, res) => {
    const body = req.body ?? {};
    const destination = asTrimmedString(body.destination, 120);
    if (!destination) {
      res.status(400).json({ error: "destination is required for crowd insights." });
      return;
    }
    const month = asTrimmedString(body.month, 30, "May");
    const startDate = asTrimmedString(body.startDate, 20) || void 0;
    const places = Array.isArray(body.places) ? body.places.filter((p) => p && typeof p.name === "string") : [];
    const hiddenGems = Array.isArray(body.hiddenGems) ? body.hiddenGems.filter((p) => p && typeof p.name === "string") : [];
    try {
      const data = await runCrowdIntelAgent({
        destination,
        month,
        startDate,
        places,
        hiddenGems,
        useAi: Boolean(body.useAi)
      });
      res.json({ agent: "crowd-insights", data });
    } catch (err) {
      const { status, message } = formatGroqError(err);
      res.status(status).json({ error: message });
    }
  });
  router.post("/smart-savings", async (req, res) => {
    const body = req.body ?? {};
    const destination = asTrimmedString(body.destination, 120);
    if (!destination) {
      res.status(400).json({ error: "destination is required for smart savings analysis." });
      return;
    }
    const budgetTier = body.budgetTier === "Budget" || body.budgetTier === "Luxury" ? body.budgetTier : "Mid-range";
    const diet = body.diet === "Non-veg" ? "Non-veg" : "Veg";
    const travelerType = body.travelerType === "Solo" || body.travelerType === "Couple" || body.travelerType === "Family" || body.travelerType === "Group" ? body.travelerType : void 0;
    const input = {
      destination,
      days: Math.max(1, Number(body.days) || 4),
      travelers: Math.max(1, Number(body.travelers) || 2),
      budgetTier,
      diet,
      travelerType,
      totalBudgetInr: Number(body.totalBudgetInr) > 0 ? Number(body.totalBudgetInr) : void 0,
      estimatedTotalInr: Math.max(0, Number(body.estimatedTotalInr) || 0),
      transportOptions: Array.isArray(body.transportOptions) ? body.transportOptions : [],
      selectedTransportMode: asTrimmedString(body.selectedTransportMode, 80) || null,
      stayData: body.stayData ?? null,
      selectedStayName: asTrimmedString(body.selectedStayName, 140) || null,
      foodData: body.foodData ?? null,
      useAi: Boolean(body.useAi)
    };
    try {
      const data = await runSmartSavingsAgent(input);
      res.json({ agent: "smart-savings", data });
    } catch (err) {
      const { status, message } = formatGroqError(err);
      res.status(status).json({ error: message });
    }
  });
  router.post("/booking-readiness", (req, res) => {
    const body = req.body ?? {};
    const destination = asTrimmedString(body.destination, 120);
    const origin = asTrimmedString(body.origin, 120, "Origin");
    if (!destination) {
      res.status(400).json({ error: "destination is required for booking checklist." });
      return;
    }
    const data = runBookingReadinessAgent({
      origin,
      destination,
      days: Math.max(1, Number(body.days) || 4),
      travelers: Math.max(1, Number(body.travelers) || 2),
      budgetTier: asTrimmedString(body.budgetTier, 30, "Mid-range"),
      selectedTransportMode: asTrimmedString(body.selectedTransportMode, 80) || null,
      selectedStayName: asTrimmedString(body.selectedStayName, 140) || null,
      transportModes: Array.isArray(body.transportModes) ? body.transportModes.filter((m) => typeof m === "string") : [],
      stayExampleName: asTrimmedString(body.stayExampleName, 140) || void 0,
      places: Array.isArray(body.places) ? body.places : []
    });
    res.json({ agent: "booking-readiness", data });
  });
  return router;
}

// server/routes/discoverRoutes.ts
import { Router as Router3 } from "express";

// server/agents/travelPersonalityAgent.ts
var VALID_PERSONALITY_TRAITS = [
  "Nature and mountains",
  "Beaches",
  "Adventure",
  "History and heritage",
  "Culture and spirituality",
  "Shopping and city exploration",
  "Relaxation",
  "Food and local experiences"
];
var PERSONALITY_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    personaTitle: { type: Type.STRING },
    profileSummary: { type: Type.STRING },
    dominantThemes: {
      type: Type.ARRAY,
      items: { type: Type.STRING }
    },
    idealTripPacing: { type: Type.STRING },
    rankingPriorities: {
      type: Type.ARRAY,
      items: { type: Type.STRING }
    },
    whatToAvoid: { type: Type.STRING }
  },
  required: [
    "personaTitle",
    "profileSummary",
    "dominantThemes",
    "idealTripPacing",
    "rankingPriorities",
    "whatToAvoid"
  ]
};
async function runTravelPersonalityAgent(input) {
  const ai = getAiClient();
  if (!ai) {
    throw new Error(
      "Groq API key is not configured on the server. Add GROQ_API_KEY in your server environment variables."
    );
  }
  const traits = input.selectedTraits.filter(
    (t) => VALID_PERSONALITY_TRAITS.includes(t)
  );
  const safeTraits = traits.length > 0 ? traits : ["Nature and mountains", "Food and local experiences"];
  const prompt = [
    `Selected travel preferences: ${safeTraits.join(", ")}`,
    input.searchQuery ? `Search focus / mood note: "${input.searchQuery}"` : "",
    `Trip context: ${input.days} days, ${input.travelers} ${input.travelers === 1 ? "traveller" : "travellers"}, scope: ${input.scope}.`,
    `Create a concise, insightful travel personality profile and 3\u20134 concrete ranking priorities that an AI discovery agent should use to rank destinations for this traveller.`
  ].filter(Boolean).join("\n");
  const cacheKey = [
    "discover-personality",
    [...safeTraits].sort().join(",").toLowerCase(),
    (input.searchQuery || "").toLowerCase(),
    input.days,
    input.travelers,
    input.scope
  ].join("|");
  const res = await executeStructuredAgentCall({
    ai,
    agentLabel: "Travel Personality Agent",
    systemInstruction: `${SHARED_TRUST_RULES}
Synthesize a grounded, non-clich\xE9 traveller personality profile based strictly on the selected preferences. Do not invent numeric personality test scores.`,
    prompt,
    schema: PERSONALITY_SCHEMA,
    cacheKey,
    bypassCache: Boolean(input.bypassCache)
  });
  const raw = res.data;
  const toStr = (v, fallback) => typeof v === "string" && v.trim() ? v.trim() : fallback;
  const toStrArr = (v, fallback) => {
    const arr = Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim().length > 0).map((x) => x.trim()) : [];
    return arr.length > 0 ? arr : fallback;
  };
  return {
    data: {
      personaTitle: toStr(raw.personaTitle, `${safeTraits[0]} Explorer`),
      profileSummary: toStr(
        raw.profileSummary,
        `Tailored ${input.days}-day itinerary preferences focused on ${safeTraits.join(", ")}.`
      ),
      dominantThemes: toStrArr(raw.dominantThemes, safeTraits.slice(0, 3)),
      idealTripPacing: toStr(raw.idealTripPacing, "Balanced pace"),
      rankingPriorities: toStrArr(raw.rankingPriorities, [
        `Strong alignment with ${safeTraits.slice(0, 2).join(" and ")}`,
        "Realistic total trip budget in INR",
        "Smooth transit connectivity for the chosen duration"
      ]),
      whatToAvoid: toStr(
        raw.whatToAvoid,
        "Overpacked multi-stop transit routes that eat into rest and exploration time."
      ),
      selectedTraits: safeTraits,
      sourceLabel: "Groq AI Travel Personality Agent",
      generatedAt: (/* @__PURE__ */ new Date()).toISOString()
    },
    cached: res.cached
  };
}

// server/agents/destinationDiscoveryAgent.ts
function inferImageKey(name, themes) {
  const hay = `${name} ${themes.join(" ")}`.toLowerCase();
  if (hay.includes("kashmir") || hay.includes("srinagar") || hay.includes("gulmarg")) return "kashmir";
  if (hay.includes("goa")) return "goa";
  if (hay.includes("darjeeling") || hay.includes("kalimpong")) return "darjeeling";
  if (hay.includes("jaipur") || hay.includes("udaipur") || hay.includes("rajasthan")) return "jaipur";
  if (hay.includes("kerala") || hay.includes("munnar") || hay.includes("kochi") || hay.includes("alleppey")) return "kerala";
  if (/(beach|island|bali|phuket|krabi|maldives|andaman|pondicherry|gokarna|varkala|langkawi|coast|sri lanka)/.test(hay)) {
    return "beaches";
  }
  if (/(mountain|himalaya|manali|shimla|ladakh|leh|spiti|coorg|ooty|gangtok|sikkim|rishikesh|nepal|pokhara|bhutan|swiss|valley)/.test(hay)) {
    return "mountains";
  }
  if (/(heritage|fort|palace|temple|history|hampi|varanasi|agra|mysuru|madurai|kyoto|angkor|rome|culture|spirituality)/.test(hay)) {
    return "heritage";
  }
  if (/(singapore|dubai|bangkok|tokyo|london|paris|kuala lumpur|hanoi|vietnam|istanbul|city|shopping)/.test(hay)) {
    return "cityscape";
  }
  return "default";
}
var DISCOVERY_SCHEMA = {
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
            items: { type: Type.STRING }
          },
          matchedThemes: {
            type: Type.ARRAY,
            items: { type: Type.STRING }
          },
          seasonalFitNote: { type: Type.STRING },
          highlights: {
            type: Type.ARRAY,
            items: { type: Type.STRING }
          }
        },
        required: [
          "name",
          "regionOrCountry",
          "scope",
          "shortDescription",
          "estimatedBudgetRangeInr",
          "estimatedBudgetMidpointInr",
          "suitableDurationLabel",
          "recommendedDays",
          "bestTravelMonths",
          "estimatedTravelTime",
          "personalityMatchReasons",
          "matchedThemes",
          "seasonalFitNote",
          "highlights"
        ]
      }
    }
  },
  required: ["budgetGuidanceNote", "destinations"]
};
var REFERENCE_CATALOG = [
  {
    name: "Udaipur",
    regionOrCountry: "Rajasthan, India",
    scope: "Domestic",
    baseDailyPerPersonInr: 2900,
    baseTransitPerPersonInr: 6500,
    recommendedDays: 4,
    bestTravelMonths: "Oct \u2013 Mar, Jul \u2013 Sep (monsoon lakes)",
    estimatedTravelTime: "2.5h flight or overnight rail/road (varies by origin)",
    themes: ["History and heritage", "Culture and spirituality", "Relaxation", "Food and local experiences"],
    shortDescription: "Lakefront palaces, marble courtyards, and serene Aravalli sunset ghats.",
    highlights: ["City Palace & Lake Pichola", "Bagore Ki Haveli", "Old City rooftop dining"]
  },
  {
    name: "Munnar & Alleppey (Kerala)",
    regionOrCountry: "Kerala, India",
    scope: "Domestic",
    baseDailyPerPersonInr: 3100,
    baseTransitPerPersonInr: 6e3,
    recommendedDays: 5,
    bestTravelMonths: "Sep \u2013 Mar, May (cool hills)",
    estimatedTravelTime: "1.5\u20133h flight to Kochi + 4h scenic drive",
    themes: ["Nature and mountains", "Relaxation", "Food and local experiences"],
    shortDescription: "Misty tea estates paired with quiet palm-fringed backwater canals.",
    highlights: ["Eravikulam & tea slopes", "Vembanad backwater cruise", "Traditional Kerala sadya"]
  },
  {
    name: "Gokarna & North Goa",
    regionOrCountry: "Karnataka / Goa, India",
    scope: "Domestic",
    baseDailyPerPersonInr: 2600,
    baseTransitPerPersonInr: 4800,
    recommendedDays: 4,
    bestTravelMonths: "Oct \u2013 Mar",
    estimatedTravelTime: "1.5h flight or overnight train/sleeper bus",
    themes: ["Beaches", "Relaxation", "Food and local experiences", "Culture and spirituality"],
    shortDescription: "Quiet cove trails, coastal cliff walks, and relaxed seaside cafes.",
    highlights: ["Kudle & Om Beach trail", "Fontainhas heritage lanes", "Coastal seafood & veg thalis"]
  },
  {
    name: "Rishikesh & Mussoorie",
    regionOrCountry: "Uttarakhand, India",
    scope: "Domestic",
    baseDailyPerPersonInr: 2400,
    baseTransitPerPersonInr: 5500,
    recommendedDays: 4,
    bestTravelMonths: "Feb \u2013 Jun, Sep \u2013 Nov",
    estimatedTravelTime: "2.5h flight to Dehradun + 1h drive",
    themes: ["Nature and mountains", "Adventure", "Culture and spirituality", "Food and local experiences"],
    shortDescription: "Himalayan foothills combining river rafting, Ganga Aarti, and ridge walks.",
    highlights: ["Triveni Ghat evening Aarti", "Shivpuri river stretches", "Landour bakery walk"]
  },
  {
    name: "Jaipur",
    regionOrCountry: "Rajasthan, India",
    scope: "Domestic",
    baseDailyPerPersonInr: 2700,
    baseTransitPerPersonInr: 5500,
    recommendedDays: 3,
    bestTravelMonths: "Oct \u2013 Mar",
    estimatedTravelTime: "1.5\u20132.5h flight or direct express train",
    themes: ["History and heritage", "Shopping and city exploration", "Food and local experiences"],
    shortDescription: "Hilltop Amber Fort, pink sandstone bazaars, and rich Rajasthani street fare.",
    highlights: ["Amber Fort & Nahargarh", "Johari & Bapu Bazaar", "Pyaz Kachori & Dal Baati"]
  },
  {
    name: "Darjeeling & Kalimpong",
    regionOrCountry: "West Bengal, India",
    scope: "Domestic",
    baseDailyPerPersonInr: 2800,
    baseTransitPerPersonInr: 7200,
    recommendedDays: 5,
    bestTravelMonths: "Mar \u2013 May, Oct \u2013 Dec",
    estimatedTravelTime: "2.5h flight to Bagdogra + 3h hill cab",
    themes: ["Nature and mountains", "Relaxation", "Culture and spirituality", "Food and local experiences"],
    shortDescription: "Kanchenjunga dawn ridges, heritage toy trains, and fragrant Himalayan tea.",
    highlights: ["Tiger Hill sunrise", "Darjeeling Himalayan Railway", "Ghoom Monastery & momos"]
  },
  {
    name: "Hampi",
    regionOrCountry: "Karnataka, India",
    scope: "Domestic",
    baseDailyPerPersonInr: 2e3,
    baseTransitPerPersonInr: 3200,
    recommendedDays: 3,
    bestTravelMonths: "Oct \u2013 Feb",
    estimatedTravelTime: "Overnight train / bus or short flight to Hubli/Vidyanagar",
    themes: ["History and heritage", "Adventure", "Culture and spirituality"],
    shortDescription: "UNESCO boulder-strewn Vijayanagara temple ruins and Tungabhadra sunsets.",
    highlights: ["Vittala Stone Chariot", "Matanga Hill sunrise", "Coracle river crossing"]
  },
  {
    name: "Kochi & Fort Kochi",
    regionOrCountry: "Kerala, India",
    scope: "Domestic",
    baseDailyPerPersonInr: 2700,
    baseTransitPerPersonInr: 5e3,
    recommendedDays: 3,
    bestTravelMonths: "Oct \u2013 Mar",
    estimatedTravelTime: "1\u20132.5h direct flight or rail",
    themes: ["History and heritage", "Food and local experiences", "Shopping and city exploration"],
    shortDescription: "Spice-trade port lanes, Chinese fishing nets, and vibrant art cafes.",
    highlights: ["Fort Kochi promenade", "Mattancherry Spice Market", "Kathakali evening performance"]
  },
  {
    name: "Da Nang & Hoi An",
    regionOrCountry: "Central Vietnam (International)",
    scope: "International",
    baseDailyPerPersonInr: 4200,
    baseTransitPerPersonInr: 22e3,
    recommendedDays: 5,
    bestTravelMonths: "Feb \u2013 May",
    estimatedTravelTime: "4.5\u20137h flight (direct or 1-stop)",
    themes: ["Beaches", "History and heritage", "Food and local experiences", "Shopping and city exploration"],
    shortDescription: "Lantern-lit riverside old town, golden sandy bays, and Marble Mountains.",
    highlights: ["Hoi An Ancient Town", "My Khe Beach", "Ba Na Hills & street banh mi"]
  },
  {
    name: "Kuala Lumpur & Langkawi",
    regionOrCountry: "Malaysia (International)",
    scope: "International",
    baseDailyPerPersonInr: 4600,
    baseTransitPerPersonInr: 19e3,
    recommendedDays: 5,
    bestTravelMonths: "Dec \u2013 Apr, Jun \u2013 Aug",
    estimatedTravelTime: "4\u20135h direct flight from major Indian metros",
    themes: ["Shopping and city exploration", "Beaches", "Food and local experiences"],
    shortDescription: "Vibrant hawker food & skyline malls paired with duty-free island beaches.",
    highlights: ["Petronas & Bukit Bintang", "Langkawi SkyCab", "Jalan Alor food market"]
  },
  {
    name: "Kathmandu & Pokhara",
    regionOrCountry: "Nepal (International)",
    scope: "International",
    baseDailyPerPersonInr: 3200,
    baseTransitPerPersonInr: 14e3,
    recommendedDays: 5,
    bestTravelMonths: "Mar \u2013 May, Oct \u2013 Dec",
    estimatedTravelTime: "1.5\u20133h flight from North/East India",
    themes: ["Nature and mountains", "Adventure", "Culture and spirituality", "History and heritage"],
    shortDescription: "Ancient Durbar Squares and Annapurna mountain reflections on Phewa Lake.",
    highlights: ["Phewa Lake & Sarangkot", "Boudhanath Stupa", "Himalayan cafe streets"]
  },
  {
    name: "Bangkok & Krabi",
    regionOrCountry: "Thailand (International)",
    scope: "International",
    baseDailyPerPersonInr: 4500,
    baseTransitPerPersonInr: 2e4,
    recommendedDays: 5,
    bestTravelMonths: "Nov \u2013 Apr",
    estimatedTravelTime: "3.5\u20134.5h direct flight",
    themes: ["Beaches", "Shopping and city exploration", "Food and local experiences", "Culture and spirituality"],
    shortDescription: "Limestone Andaman cliffs, night markets, and ornate Chao Phraya temples.",
    highlights: ["Railay & Phi Phi coves", "Grand Palace & Wat Arun", "Chatuchak & night food stalls"]
  },
  {
    name: "Singapore",
    regionOrCountry: "Singapore (International)",
    scope: "International",
    baseDailyPerPersonInr: 7200,
    baseTransitPerPersonInr: 24e3,
    recommendedDays: 4,
    bestTravelMonths: "Year-round (Feb \u2013 Apr driest)",
    estimatedTravelTime: "4\u20135.5h direct flight",
    themes: ["Shopping and city exploration", "Food and local experiences", "Relaxation"],
    shortDescription: "Clean MRT-connected island city of botanical domes and Michelin hawker centres.",
    highlights: ["Gardens by the Bay", "Marina Bay & Sentosa", "Maxwell & Tiong Bahru hawkers"]
  }
];
async function buildReferenceDiscovery(input) {
  const originGeo = await geocodePlaceReal(input.origin);
  const filteredPool = REFERENCE_CATALOG.filter((item) => {
    if (input.scope === "Domestic") return item.scope === "Domestic";
    if (input.scope === "International") return item.scope === "International";
    return true;
  });
  const q = (input.searchQuery || "").trim().toLowerCase();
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
    const reasons = [];
    for (const th of item.themes) {
      if (traitsLower.some((t) => th.toLowerCase().includes(t) || t.includes(th.toLowerCase()))) {
        matchPoints += 3;
      }
    }
    if (q && `${item.name} ${item.regionOrCountry} ${item.shortDescription} ${item.themes.join(" ")}`.toLowerCase().includes(q)) {
      matchPoints += 5;
      reasons.push(`Matches search focus "${input.searchQuery}".`);
    }
    if (within) {
      matchPoints += 4;
      reasons.push(
        `Estimated total (~\u20B9${estMid.toLocaleString("en-IN")}) fits within your \u20B9${input.budgetInr.toLocaleString("en-IN")} budget.`
      );
    } else {
      reasons.push(
        `Estimated ~\u20B9${diff.toLocaleString("en-IN")} above stated budget \u2014 adjust duration or stay tier to bring closer to target.`
      );
    }
    if (item.themes.length > 0) {
      reasons.push(`Strong alignment with ${item.themes.slice(0, 2).join(" & ")}.`);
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
      score: matchPoints + (within ? 5 : -2)
    };
  });
  prescored.sort((a, b) => b.score - a.score);
  const selectedTop = prescored.slice(0, 6);
  const top = await Promise.all(
    selectedTop.map(async ({ idx, item, estMid, low, high, within, diff, reasons }) => {
      const destGeo = await geocodePlaceReal(item.name);
      const distKm = originGeo.lat !== null && originGeo.lng !== null && destGeo.lat !== null && destGeo.lng !== null ? haversineKm(originGeo.lat, originGeo.lng, destGeo.lat, destGeo.lng) : null;
      return {
        id: `ref-dest-${idx}`,
        name: item.name,
        regionOrCountry: item.regionOrCountry,
        scope: item.scope,
        imageKey: inferImageKey(item.name, item.themes),
        shortDescription: item.shortDescription,
        estimatedBudgetRangeInr: `\u20B9${low.toLocaleString("en-IN")} \u2013 \u20B9${high.toLocaleString("en-IN")} (estimated)`,
        estimatedBudgetMidpointInr: estMid,
        withinStatedBudget: within,
        budgetDifferenceNote: within ? `Within stated budget (est. ~\u20B9${Math.abs(diff).toLocaleString("en-IN")} headroom)` : `Exceeds stated budget by ~\u20B9${diff.toLocaleString("en-IN")} (estimated)`,
        suitableDurationLabel: `${item.recommendedDays}\u2013${item.recommendedDays + 1} days`,
        recommendedDays: item.recommendedDays,
        bestTravelMonths: item.bestTravelMonths,
        distanceFromOriginKm: distKm,
        distanceVerificationLabel: distKm !== null ? `${distKm.toLocaleString("en-IN")} km straight-line (verified coords)` : "Distance unverified (geocode unavailable)",
        estimatedTravelTime: item.estimatedTravelTime,
        personalityMatchReasons: reasons,
        matchedThemes: item.themes,
        seasonalFitNote: `Recommended window: ${item.bestTravelMonths} (checking ${input.month}).`,
        highlights: item.highlights,
        verificationStatus: "Curated Reference Catalog Estimate (non-AI)"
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
      mode: "reference_catalog",
      sourceAttribution: "TripSim Reference Destination Atlas + Verified Google/OSM Coordinates (non-AI mode)",
      destinations: top,
      budgetGuidanceNote: top.some((d) => d.withinStatedBudget) ? `Showing destinations aligned with \u20B9${input.budgetInr.toLocaleString("en-IN")} for ${input.travelers} ${input.travelers === 1 ? "traveller" : "travellers"} over ${input.days} days.` : `At \u20B9${input.budgetInr.toLocaleString("en-IN")} for ${input.travelers} ${input.travelers === 1 ? "traveller" : "travellers"} (${input.scope}), nearest matches exceed budget \u2014 exact differences are labeled clearly.`,
      generatedAt: (/* @__PURE__ */ new Date()).toISOString()
    },
    cached: false
  };
}
async function runDestinationDiscoveryAgent(input) {
  if (input.useReferenceCatalog) {
    return buildReferenceDiscovery(input);
  }
  const ai = getAiClient();
  if (!ai) {
    throw new Error(
      "Groq API key is not configured on the server. Add GROQ_API_KEY in your server environment variables."
    );
  }
  const prompt = [
    `Starting location (origin): ${input.origin}`,
    `Total stated trip budget: \u20B9${input.budgetInr.toLocaleString("en-IN")} INR for ALL ${input.travelers} ${input.travelers === 1 ? "traveller" : "travellers"} combined`,
    `Travel duration: ${input.days} days`,
    `Preferred travel month: ${input.month}`,
    `Scope preference: ${input.scope} destinations ONLY${input.scope === "Domestic" ? " (strictly within India)" : input.scope === "International" ? " (strictly outside India)" : ""}`,
    input.selectedTraits.length > 0 ? `Travel personality selections: ${input.selectedTraits.join(", ")}` : "Travel personality: Balanced sightseeing & local food",
    input.rankingPriorities?.length ? `Ranking priorities: ${input.rankingPriorities.join("; ")}` : "",
    input.searchQuery ? `User search query / constraint: "${input.searchQuery}"` : "",
    `Recommend 6 realistic destinations. Prioritize destinations that genuinely fit within \u20B9${input.budgetInr.toLocaleString(
      "en-IN"
    )} total for ${input.travelers} people and ${input.days} days from ${input.origin}. If any strong match slightly exceeds the budget (for instance, International flights from ${input.origin}), clearly reflect the real total cost in INR so we never misrepresent it as within budget.`
  ].filter(Boolean).join("\n");
  const cacheKey = [
    "discover-recs",
    input.origin.toLowerCase(),
    input.budgetInr,
    input.days,
    input.month.toLowerCase(),
    input.travelers,
    input.scope,
    [...input.selectedTraits].sort().join(",").toLowerCase(),
    (input.searchQuery || "").toLowerCase()
  ].join("|");
  const res = await executeStructuredAgentCall({
    ai,
    agentLabel: "Destination Discovery Agent",
    systemInstruction: `${SHARED_TRUST_RULES}
7. Strictly verify budget realism in INR: do not understate flight/rail/hotel costs just to pretend a costly destination fits a low budget.`,
    prompt,
    schema: DISCOVERY_SCHEMA,
    cacheKey,
    bypassCache: Boolean(input.bypassCache)
  });
  const originGeoPromise = geocodePlaceReal(input.origin);
  const rawRecord = res.data;
  const rawList = Array.isArray(rawRecord.destinations) && rawRecord.destinations || Array.isArray(rawRecord.recommendations) && rawRecord.recommendations || Array.isArray(rawRecord.results) && rawRecord.results || [];
  const rawDestinations = rawList.slice(0, 6);
  const toStr = (v, fallback) => typeof v === "string" && v.trim() ? v.trim() : fallback;
  const toStrArr = (v, fallback = []) => {
    const arr = Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim().length > 0).map((x) => x.trim()) : [];
    return arr.length > 0 ? arr : fallback;
  };
  const enriched = await Promise.all(
    rawDestinations.map(async (rawItem, idx) => {
      const item = rawItem ?? {};
      const destName = toStr(item.name ?? item.destination ?? item.title, `Destination ${idx + 1}`);
      const regionOrCountry = toStr(item.regionOrCountry, "India");
      const [originGeo, destGeo] = await Promise.all([
        originGeoPromise,
        geocodePlaceReal(`${destName}, ${regionOrCountry}`)
      ]);
      const distKm = originGeo.lat !== null && originGeo.lng !== null && destGeo.lat !== null && destGeo.lng !== null ? haversineKm(originGeo.lat, originGeo.lng, destGeo.lat, destGeo.lng) : null;
      const rawBudgetRange = toStr(
        item.estimatedBudgetRangeInr,
        `\u20B9${Math.round(input.budgetInr * 0.85).toLocaleString("en-IN")} \u2013 \u20B9${Math.round(
          input.budgetInr * 1.1
        ).toLocaleString("en-IN")} (estimated)`
      );
      const rawMidpoint = Number(item.estimatedBudgetMidpointInr);
      const parsedMid = Number.isFinite(rawMidpoint) && rawMidpoint > 0 ? Math.round(rawMidpoint) : extractMidpointInrServer(rawBudgetRange, input.budgetInr);
      const within = parsedMid <= input.budgetInr * 1.05;
      const diff = parsedMid - input.budgetInr;
      const rawScope = toStr(item.scope, input.scope === "International" ? "International" : "Domestic");
      const matchedThemes = toStrArr(item.matchedThemes, input.selectedTraits.slice(0, 3));
      const recDaysRaw = Number(item.recommendedDays);
      const recDays = Number.isFinite(recDaysRaw) && recDaysRaw >= 1 ? Math.round(recDaysRaw) : input.days;
      return {
        id: `ai-dest-${idx}`,
        name: destName,
        regionOrCountry,
        scope: rawScope.toLowerCase().includes("international") ? "International" : "Domestic",
        imageKey: inferImageKey(destName, matchedThemes),
        shortDescription: toStr(
          item.shortDescription,
          `Curated ${recDays}-day travel option matching your preferences.`
        ),
        estimatedBudgetRangeInr: rawBudgetRange.toLowerCase().includes("estimated") ? rawBudgetRange : `${rawBudgetRange} (estimated)`,
        estimatedBudgetMidpointInr: parsedMid,
        withinStatedBudget: within,
        budgetDifferenceNote: within ? diff <= 0 ? `Fits within \u20B9${input.budgetInr.toLocaleString("en-IN")} budget (est. ~\u20B9${Math.abs(diff).toLocaleString("en-IN")} buffer)` : `Near budget ceiling (+~\u20B9${diff.toLocaleString("en-IN")} variance)` : `Exceeds stated budget by ~\u20B9${diff.toLocaleString("en-IN")} (estimated)`,
        suitableDurationLabel: toStr(item.suitableDurationLabel, `${recDays} days`),
        recommendedDays: Math.max(1, recDays),
        bestTravelMonths: toStr(item.bestTravelMonths, input.month),
        distanceFromOriginKm: distKm,
        distanceVerificationLabel: distKm !== null ? `${distKm.toLocaleString("en-IN")} km straight-line (verified coords)` : "Distance unverified (geocode unavailable)",
        estimatedTravelTime: toStr(item.estimatedTravelTime, "Varies by transit mode (estimated)"),
        personalityMatchReasons: toStrArr(item.personalityMatchReasons, [
          `Aligned with your selected trip preferences for ${input.month}.`
        ]),
        matchedThemes,
        seasonalFitNote: toStr(
          item.seasonalFitNote,
          `Recommended to review ${input.month} local weather before booking.`
        ),
        highlights: toStrArr(item.highlights, [`Explore ${destName} highlights`]),
        verificationStatus: "AI Estimate + Verified Geocode Distance"
      };
    })
  );
  enriched.sort((a, b) => Number(b.withinStatedBudget) - Number(a.withinStatedBudget));
  return {
    data: {
      origin: input.origin,
      budgetInr: input.budgetInr,
      days: input.days,
      month: input.month,
      travelers: input.travelers,
      scope: input.scope,
      mode: "groq_ai",
      sourceAttribution: "Groq AI Discovery Agent + Verified OSM Coordinates",
      destinations: enriched,
      budgetGuidanceNote: toStr(
        res.data.budgetGuidanceNote,
        `Showing ${enriched.length} recommendations compared against \u20B9${input.budgetInr.toLocaleString("en-IN")} for ${input.travelers} ${input.travelers === 1 ? "traveller" : "travellers"} over ${input.days} days.`
      ),
      generatedAt: (/* @__PURE__ */ new Date()).toISOString()
    },
    cached: res.cached
  };
}

// server/agents/alternativeDestinationAgent.ts
var ALTERNATIVES_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    alternatives: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          regionOrCountry: { type: Type.STRING },
          themesHint: { type: Type.STRING },
          whySimilar: { type: Type.STRING },
          costDifferenceLabel: { type: Type.STRING },
          estimatedTotalCostInr: { type: Type.STRING },
          travelConvenience: { type: Type.STRING },
          experienceDifferences: { type: Type.STRING }
        },
        required: [
          "name",
          "regionOrCountry",
          "themesHint",
          "whySimilar",
          "costDifferenceLabel",
          "estimatedTotalCostInr",
          "travelConvenience",
          "experienceDifferences"
        ]
      }
    }
  },
  required: ["alternatives"]
};
function inferAltImageKey(name, hint) {
  const hay = `${name} ${hint}`.toLowerCase();
  if (hay.includes("kashmir") || hay.includes("gulmarg")) return "kashmir";
  if (hay.includes("goa")) return "goa";
  if (hay.includes("darjeeling") || hay.includes("kalimpong")) return "darjeeling";
  if (hay.includes("jaipur") || hay.includes("udaipur")) return "jaipur";
  if (hay.includes("kerala") || hay.includes("munnar") || hay.includes("alleppey")) return "kerala";
  if (/(beach|island|bali|coast|gokarna|andaman|phuket|krabi|varkala)/.test(hay)) return "beaches";
  if (/(mountain|hill|valley|himalaya|coorg|shimla|manali|spiti|sikkim|nepal)/.test(hay)) return "mountains";
  if (/(heritage|fort|palace|temple|history|hampi|mysuru)/.test(hay)) return "heritage";
  if (/(city|shopping|singapore|bangkok|dubai|kuala lumpur)/.test(hay)) return "cityscape";
  return "default";
}
async function runAlternativeDestinationAgent(input) {
  const ai = getAiClient();
  if (!ai) {
    throw new Error(
      "Groq API key is not configured on the server. Add GROQ_API_KEY in your server environment variables."
    );
  }
  const prompt = [
    `Base destination: ${input.destination}`,
    `Trip parameters: Starting from ${input.origin}, ${input.days} days, ${input.travelers} ${input.travelers === 1 ? "traveller" : "travellers"}, budget ~\u20B9${input.budgetInr.toLocaleString("en-IN")} INR, month: ${input.month}, scope: ${input.scope}.`,
    `Recommend 3 comparable alternative destinations to ${input.destination}. For each alternative explain: why it is similar, cost difference in INR (estimated), travel convenience from ${input.origin}, and major differences in overall experience.`
  ].join("\n");
  const cacheKey = [
    "discover-alts",
    input.destination.toLowerCase(),
    input.origin.toLowerCase(),
    input.days,
    input.travelers,
    input.month.toLowerCase(),
    input.scope
  ].join("|");
  const res = await executeStructuredAgentCall({
    ai,
    agentLabel: "Alternative Destination Agent",
    systemInstruction: SHARED_TRUST_RULES,
    prompt,
    schema: ALTERNATIVES_SCHEMA,
    cacheKey,
    bypassCache: Boolean(input.bypassCache)
  });
  const originGeoPromise = geocodePlaceReal(input.origin);
  const toStr = (v, fallback) => typeof v === "string" && v.trim() ? v.trim() : fallback;
  const items = await Promise.all(
    (Array.isArray(res.data.alternatives) ? res.data.alternatives : []).slice(0, 3).map(async (rawAlt, idx) => {
      const alt = rawAlt ?? {};
      const altName = toStr(alt.name, `Alternative ${idx + 1}`);
      const regionOrCountry = toStr(alt.regionOrCountry, "India");
      const [originGeo, altGeo] = await Promise.all([
        originGeoPromise,
        geocodePlaceReal(`${altName}, ${regionOrCountry}`)
      ]);
      const distKm = originGeo.lat !== null && originGeo.lng !== null && altGeo.lat !== null && altGeo.lng !== null ? haversineKm(originGeo.lat, originGeo.lng, altGeo.lat, altGeo.lng) : null;
      const rawCost = toStr(alt.estimatedTotalCostInr, "Varies (estimated)");
      const whySimilar = toStr(alt.whySimilar, `Offers a comparable travel mood to ${input.destination}.`);
      const themesHint = toStr(alt.themesHint, whySimilar);
      return {
        id: `alt-${idx}`,
        name: altName,
        regionOrCountry,
        imageKey: inferAltImageKey(altName, themesHint),
        whySimilar,
        costDifferenceLabel: toStr(alt.costDifferenceLabel, "Comparable INR budget (estimated)"),
        estimatedTotalCostInr: rawCost.toLowerCase().includes("estimated") ? rawCost : `${rawCost} (estimated)`,
        travelConvenience: toStr(alt.travelConvenience, `Accessible from ${input.origin}.`),
        experienceDifferences: toStr(
          alt.experienceDifferences,
          "Distinct local landscape, pacing, and cultural character."
        ),
        verifiedDistanceFromOriginKm: distKm,
        distanceVerificationLabel: distKm !== null ? `${distKm.toLocaleString("en-IN")} km straight-line (verified coords)` : "Distance unverified",
        verificationStatus: "AI Estimate + Verified Geocode Distance"
      };
    })
  );
  return {
    data: {
      baseDestination: input.destination,
      sourceAttribution: "Groq AI Alternative Destination Agent + Verified Coordinates",
      alternatives: items,
      generatedAt: (/* @__PURE__ */ new Date()).toISOString()
    },
    cached: res.cached
  };
}

// server/agents/destinationComparisonAgent.ts
var COMPARISON_SCHEMA2 = {
  type: Type.OBJECT,
  properties: {
    comparisonTakeaway: { type: Type.STRING },
    entries: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          destination: { type: Type.STRING },
          regionOrCountry: { type: Type.STRING },
          themesHint: { type: Type.STRING },
          estimatedTotalTripCostInr: { type: Type.STRING },
          budgetFitLabel: { type: Type.STRING },
          estimatedTravelTime: { type: Type.STRING },
          accommodationOptions: { type: Type.STRING },
          majorAttractions: {
            type: Type.ARRAY,
            items: { type: Type.STRING }
          },
          localTransport: { type: Type.STRING },
          seasonalSuitability: { type: Type.STRING },
          travelConvenience: { type: Type.STRING }
        },
        required: [
          "destination",
          "regionOrCountry",
          "themesHint",
          "estimatedTotalTripCostInr",
          "budgetFitLabel",
          "estimatedTravelTime",
          "accommodationOptions",
          "majorAttractions",
          "localTransport",
          "seasonalSuitability",
          "travelConvenience"
        ]
      }
    }
  },
  required: ["comparisonTakeaway", "entries"]
};
function inferCompareImageKey(name, hint) {
  const hay = `${name} ${hint}`.toLowerCase();
  if (hay.includes("kashmir") || hay.includes("gulmarg")) return "kashmir";
  if (hay.includes("goa")) return "goa";
  if (hay.includes("darjeeling")) return "darjeeling";
  if (hay.includes("jaipur") || hay.includes("udaipur")) return "jaipur";
  if (hay.includes("kerala") || hay.includes("munnar") || hay.includes("kochi")) return "kerala";
  if (/(beach|island|bali|coast|gokarna|andaman|phuket|krabi)/.test(hay)) return "beaches";
  if (/(mountain|hill|valley|himalaya|coorg|shimla|manali|nepal)/.test(hay)) return "mountains";
  if (/(heritage|fort|palace|temple|history|hampi)/.test(hay)) return "heritage";
  if (/(city|singapore|bangkok|dubai|kuala lumpur)/.test(hay)) return "cityscape";
  return "default";
}
async function runDestinationComparisonAgent(input) {
  const ai = getAiClient();
  if (!ai) {
    throw new Error(
      "Groq API key is not configured on the server. Add GROQ_API_KEY in your server environment variables."
    );
  }
  const dests = input.destinations.slice(0, 4);
  const prompt = [
    `Compare these ${dests.length} destinations side-by-side: ${dests.join(" | ")}`,
    `Traveller parameters: Origin = ${input.origin}, Duration = ${input.days} days, Month = ${input.month}, Travellers = ${input.travelers}, Stated Total Budget = \u20B9${input.budgetInr.toLocaleString(
      "en-IN"
    )} INR.`,
    `For EACH destination provide realistic INR estimates and practical details across: estimated total trip cost (and whether within \u20B9${input.budgetInr.toLocaleString(
      "en-IN"
    )}), estimated travel time from ${input.origin}, accommodation options & price bands, 3-4 major attractions, local transport, seasonal suitability in ${input.month}, and overall travel convenience.`
  ].join("\n");
  const cacheKey = [
    "discover-compare",
    dests.map((d) => d.toLowerCase()).sort().join("|"),
    input.origin.toLowerCase(),
    input.days,
    input.month.toLowerCase(),
    input.travelers,
    input.budgetInr
  ].join("::");
  const res = await executeStructuredAgentCall({
    ai,
    agentLabel: "Destination Comparison Agent",
    systemInstruction: SHARED_TRUST_RULES,
    prompt,
    schema: COMPARISON_SCHEMA2,
    cacheKey,
    bypassCache: Boolean(input.bypassCache)
  });
  const originGeoPromise = geocodePlaceReal(input.origin);
  const toStr = (v, fallback) => typeof v === "string" && v.trim() ? v.trim() : fallback;
  const entries = await Promise.all(
    (Array.isArray(res.data.entries) ? res.data.entries : []).slice(0, 4).map(async (rawEntry, idx) => {
      const entry = rawEntry ?? {};
      const destName = toStr(entry.destination, dests[idx] || `Destination ${idx + 1}`);
      const regionOrCountry = toStr(entry.regionOrCountry, "India");
      const [originGeo, destGeo] = await Promise.all([
        originGeoPromise,
        geocodePlaceReal(`${destName}, ${regionOrCountry}`)
      ]);
      const distKm = originGeo.lat !== null && originGeo.lng !== null && destGeo.lat !== null && destGeo.lng !== null ? haversineKm(originGeo.lat, originGeo.lng, destGeo.lat, destGeo.lng) : null;
      const rawCost = toStr(entry.estimatedTotalTripCostInr, "Varies (estimated)");
      const attractions = Array.isArray(entry.majorAttractions) ? entry.majorAttractions.filter((a) => typeof a === "string" && a.trim().length > 0).map((a) => a.trim()).slice(0, 4) : [];
      return {
        destination: destName,
        regionOrCountry,
        imageKey: inferCompareImageKey(destName, toStr(entry.themesHint, "")),
        estimatedTotalTripCostInr: rawCost.toLowerCase().includes("estimated") ? rawCost : `${rawCost} (estimated)`,
        budgetFitLabel: toStr(entry.budgetFitLabel, "Estimated budget fit"),
        distanceFromOriginKm: distKm,
        distanceVerificationLabel: distKm !== null ? `${distKm.toLocaleString("en-IN")} km straight-line (verified coords)` : "Distance unverified",
        estimatedTravelTime: toStr(entry.estimatedTravelTime, "Varies by transit mode (estimated)"),
        accommodationOptions: toStr(entry.accommodationOptions, "Budget hotels, homestays, and mid-range stays"),
        majorAttractions: attractions.length > 0 ? attractions : [`${destName} highlights`],
        localTransport: toStr(entry.localTransport, "Local cabs and public transit"),
        seasonalSuitability: toStr(entry.seasonalSuitability, `Check ${input.month} weather conditions`),
        travelConvenience: toStr(entry.travelConvenience, `Accessible from ${input.origin}`),
        verificationNote: "Distances verified via OpenStreetMap geocoding; costs & timings are AI estimates."
      };
    })
  );
  return {
    data: {
      origin: input.origin,
      days: input.days,
      month: input.month,
      travelers: input.travelers,
      budgetInr: input.budgetInr,
      sourceAttribution: "Groq AI Destination Comparison Agent + Verified Coordinates",
      entries,
      comparisonTakeaway: toStr(
        res.data.comparisonTakeaway,
        `Side-by-side comparison for ${entries.length} destinations from ${input.origin}.`
      ),
      generatedAt: (/* @__PURE__ */ new Date()).toISOString()
    },
    cached: res.cached
  };
}

// server/agents/seasonalTravelAgent.ts
var SEASONAL_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    seasonClassification: { type: Type.STRING },
    historicalWeatherSummary: { type: Type.STRING },
    monsoonAndWeatherRisks: { type: Type.STRING },
    peakVsOffSeasonNote: { type: Type.STRING },
    seasonalActivities: {
      type: Type.ARRAY,
      items: { type: Type.STRING }
    },
    travelAdvisories: {
      type: Type.ARRAY,
      items: { type: Type.STRING }
    }
  },
  required: [
    "seasonClassification",
    "historicalWeatherSummary",
    "monsoonAndWeatherRisks",
    "peakVsOffSeasonNote",
    "seasonalActivities",
    "travelAdvisories"
  ]
};
async function runSeasonalTravelAgent(input) {
  const ai = getAiClient();
  if (!ai) {
    throw new Error(
      "Groq API key is not configured on the server. Add GROQ_API_KEY in your server environment variables."
    );
  }
  const geo = await geocodePlaceReal(input.destination);
  let liveWeatherAvailable = false;
  let liveWeatherWindowLabel = "Current 7-day Open-Meteo check unavailable";
  let liveWeatherSummary = "Could not verify destination coordinates for live Open-Meteo telemetry.";
  if (geo.lat !== null && geo.lng !== null) {
    try {
      const omUrl = `https://api.open-meteo.com/v1/forecast?latitude=${geo.lat}&longitude=${geo.lng}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=7`;
      const omResp = await fetchJsonWithTimeout(omUrl, {}, 5e3);
      if (omResp.ok && omResp.data && typeof omResp.data === "object") {
        const daily = omResp.data.daily;
        const times = daily?.time ?? [];
        const tMax = daily?.temperature_2m_max ?? [];
        const tMin = daily?.temperature_2m_min ?? [];
        const precip = daily?.precipitation_probability_max ?? [];
        if (times.length > 0 && tMax.length > 0 && tMin.length > 0) {
          liveWeatherAvailable = true;
          liveWeatherWindowLabel = `Live Open-Meteo 7-Day Snapshot (${times[0]} to ${times[times.length - 1]})`;
          const minLow = Math.min(...tMin);
          const maxHigh = Math.max(...tMax);
          const maxRain = precip.length > 0 ? Math.max(...precip) : 0;
          liveWeatherSummary = `Current 7-day real forecast near ${input.destination}: ${minLow.toFixed(
            0
          )}\xB0C to ${maxHigh.toFixed(
            0
          )}\xB0C, peak daily precipitation probability ${maxRain}%. Note: Live forecasts reflect the upcoming 7 days only; ${input.month} outlook below is based on historical seasonal patterns.`;
        }
      }
    } catch {
      liveWeatherAvailable = false;
    }
  }
  const prompt = [
    `Destination: ${input.destination}`,
    `Intended Travel Month: ${input.month}`,
    `Analyze seasonal travel suitability for ${input.destination} in ${input.month}:`,
    `- Classify strictly as one of: "Peak Season", "Shoulder Season", or "Off-Season / Monsoon"`,
    `- Summarize typical historical weather patterns for ${input.month}`,
    `- Assess monsoon rainfall, snow closures, or heat risks`,
    `- Explain peak vs off-season tariff/crowd dynamics`,
    `- List 3\u20134 seasonal activities best done in ${input.month}`,
    `- List 2\u20133 relevant travel advisories (confirming official IMD/local transport advisories)`
  ].join("\n");
  const cacheKey = [
    "discover-seasonal",
    input.destination.toLowerCase(),
    input.month.toLowerCase()
  ].join("|");
  const res = await executeStructuredAgentCall({
    ai,
    agentLabel: "Seasonal Travel Agent",
    systemInstruction: `${SHARED_TRUST_RULES}
CRITICAL: Clearly distinguish historical seasonal climate averages for ${input.month} from live weather forecasts. Never pretend a multi-month forecast is live telemetry.`,
    prompt,
    schema: SEASONAL_SCHEMA,
    cacheKey,
    bypassCache: Boolean(input.bypassCache)
  });
  const raw = res.data;
  const toStr = (v, fallback) => typeof v === "string" && v.trim() ? v.trim() : fallback;
  const toStrArr = (v, fallback) => {
    const arr = Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim().length > 0).map((x) => x.trim()) : [];
    return arr.length > 0 ? arr : fallback;
  };
  const rawClass = toStr(raw.seasonClassification, "Shoulder Season").toLowerCase();
  const seasonClassification = rawClass.includes("off") || rawClass.includes("monsoon") ? "Off-Season / Monsoon" : rawClass.includes("shoulder") ? "Shoulder Season" : "Peak Season";
  return {
    data: {
      destination: input.destination,
      travelMonth: input.month,
      seasonClassification,
      historicalPatternLabel: "Historical Seasonal Pattern (Estimated)",
      historicalWeatherSummary: toStr(
        raw.historicalWeatherSummary,
        `Typical ${input.month} seasonal conditions for ${input.destination} vary by elevation and regional monsoon timing.`
      ),
      monsoonAndWeatherRisks: toStr(
        raw.monsoonAndWeatherRisks,
        "Check official regional weather advisories before confirming outdoor or hill transit."
      ),
      peakVsOffSeasonNote: toStr(
        raw.peakVsOffSeasonNote,
        "Room rates and local crowd levels shift noticeably between peak and shoulder windows."
      ),
      seasonalActivities: toStrArr(raw.seasonalActivities, [`Sightseeing in ${input.destination}`]).slice(0, 5),
      travelAdvisories: toStrArr(raw.travelAdvisories, [
        "Verify local road and weather advisories 48 hours before departure."
      ]).slice(0, 4),
      liveWeatherAvailable,
      liveWeatherWindowLabel,
      liveWeatherSummary,
      sourceAttribution: "Groq Seasonal Travel Agent (Historical Estimates) + Open-Meteo API (Live 7-Day Check)",
      generatedAt: (/* @__PURE__ */ new Date()).toISOString()
    },
    cached: res.cached
  };
}

// server/routes/discoverRoutes.ts
function cleanStr(val, maxLen = 140, fallback = "") {
  return typeof val === "string" ? val.trim().slice(0, maxLen) : fallback;
}
function cleanScope(val) {
  if (val === "Domestic" || val === "International" || val === "Either") return val;
  return "Either";
}
function createDiscoverRouter() {
  const router = Router3();
  router.post("/personality", async (req, res) => {
    const body = req.body ?? {};
    const selectedTraits = Array.isArray(body.selectedTraits) ? body.selectedTraits.filter((t) => typeof t === "string") : [];
    const searchQuery = cleanStr(body.searchQuery, 160) || void 0;
    const days = Math.min(30, Math.max(1, Math.round(Number(body.days) || 5)));
    const travelers = Math.min(20, Math.max(1, Math.round(Number(body.travelers) || 2)));
    const scope = cleanScope(body.scope);
    const bypassCache = Boolean(body.forceRefresh);
    try {
      const result = await runTravelPersonalityAgent({
        selectedTraits,
        searchQuery,
        days,
        travelers,
        scope,
        bypassCache
      });
      res.json({ agent: "personality", data: result.data, cached: result.cached });
    } catch (err) {
      const { status, message } = formatGroqError(err);
      res.status(status).json({ error: message });
    }
  });
  router.post("/recommendations", async (req, res) => {
    const body = req.body ?? {};
    const origin = cleanStr(body.origin, 100);
    if (!origin) {
      res.status(400).json({ error: "Starting location (origin) is required." });
      return;
    }
    const budgetRaw = Number(body.budgetInr);
    const budgetInr = Number.isFinite(budgetRaw) && budgetRaw > 0 ? Math.min(1e8, Math.round(budgetRaw)) : 45e3;
    const days = Math.min(30, Math.max(1, Math.round(Number(body.days) || 5)));
    const travelers = Math.min(20, Math.max(1, Math.round(Number(body.travelers) || 2)));
    const month = cleanStr(body.month, 30, "May");
    const scope = cleanScope(body.scope);
    const selectedTraits = Array.isArray(body.selectedTraits) ? body.selectedTraits.filter((t) => typeof t === "string") : [];
    const rankingPriorities = Array.isArray(body.rankingPriorities) ? body.rankingPriorities.filter((r) => typeof r === "string").slice(0, 6) : void 0;
    const searchQuery = cleanStr(body.searchQuery, 160) || void 0;
    const useReferenceCatalog = Boolean(body.useReferenceCatalog);
    const bypassCache = Boolean(body.forceRefresh);
    try {
      const result = await runDestinationDiscoveryAgent({
        origin,
        budgetInr,
        days,
        month,
        travelers,
        scope,
        selectedTraits,
        searchQuery,
        rankingPriorities,
        useReferenceCatalog,
        bypassCache
      });
      res.json({ agent: "recommendations", data: result.data, cached: result.cached });
    } catch (err) {
      const { status, message } = formatGroqError(err);
      res.status(status).json({ error: message });
    }
  });
  router.post("/alternatives", async (req, res) => {
    const body = req.body ?? {};
    const destination = cleanStr(body.destination, 120);
    const origin = cleanStr(body.origin, 100, "Bengaluru");
    if (!destination) {
      res.status(400).json({ error: "destination is required to find alternatives." });
      return;
    }
    const budgetInr = Math.max(5e3, Math.round(Number(body.budgetInr) || 45e3));
    const days = Math.min(30, Math.max(1, Math.round(Number(body.days) || 5)));
    const travelers = Math.min(20, Math.max(1, Math.round(Number(body.travelers) || 2)));
    const month = cleanStr(body.month, 30, "May");
    const scope = cleanScope(body.scope);
    const bypassCache = Boolean(body.forceRefresh);
    try {
      const result = await runAlternativeDestinationAgent({
        destination,
        origin,
        budgetInr,
        days,
        month,
        travelers,
        scope,
        bypassCache
      });
      res.json({ agent: "alternatives", data: result.data, cached: result.cached });
    } catch (err) {
      const { status, message } = formatGroqError(err);
      res.status(status).json({ error: message });
    }
  });
  router.post("/compare", async (req, res) => {
    const body = req.body ?? {};
    const destinations = Array.isArray(body.destinations) ? body.destinations.filter((d) => typeof d === "string" && d.trim().length > 0).map((d) => d.trim().slice(0, 100)).slice(0, 4) : [];
    if (destinations.length < 2) {
      res.status(400).json({ error: "Select at least 2 destinations (up to 4) to compare." });
      return;
    }
    const origin = cleanStr(body.origin, 100, "Bengaluru");
    const days = Math.min(30, Math.max(1, Math.round(Number(body.days) || 5)));
    const travelers = Math.min(20, Math.max(1, Math.round(Number(body.travelers) || 2)));
    const budgetInr = Math.max(5e3, Math.round(Number(body.budgetInr) || 45e3));
    const month = cleanStr(body.month, 30, "May");
    const bypassCache = Boolean(body.forceRefresh);
    try {
      const result = await runDestinationComparisonAgent({
        destinations,
        origin,
        days,
        month,
        travelers,
        budgetInr,
        bypassCache
      });
      res.json({ agent: "compare", data: result.data, cached: result.cached });
    } catch (err) {
      const { status, message } = formatGroqError(err);
      res.status(status).json({ error: message });
    }
  });
  router.post("/seasonal", async (req, res) => {
    const body = req.body ?? {};
    const destination = cleanStr(body.destination, 120);
    const month = cleanStr(body.month, 30, "May");
    const origin = cleanStr(body.origin, 100) || void 0;
    const bypassCache = Boolean(body.forceRefresh);
    if (!destination) {
      res.status(400).json({ error: "destination is required for seasonal travel analysis." });
      return;
    }
    try {
      const result = await runSeasonalTravelAgent({
        destination,
        month,
        origin,
        bypassCache
      });
      res.json({ agent: "seasonal", data: result.data, cached: result.cached });
    } catch (err) {
      const { status, message } = formatGroqError(err);
      res.status(status).json({ error: message });
    }
  });
  return router;
}

// server/app.ts
var VALID_DOMAINS = [
  "coordinator",
  "transport",
  "stay",
  "food",
  "places",
  "itinerary",
  "budget"
];
var VALID_TRANSPORT_MODES = [
  "flight",
  "train",
  "bus",
  "road",
  "local"
];
function mapErrorStatus(err) {
  return formatGroqError(err);
}
function createApiApp(options = {}) {
  const isProd = options.isProd ?? process.env.NODE_ENV === "production";
  const app2 = express();
  app2.use("/api", (req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
    } else {
      res.setHeader("Access-Control-Allow-Origin", "*");
    }
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type,Accept");
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });
  app2.use(express.json({ limit: "1mb" }));
  app2.get("/api/health", (_req, res) => {
    const aiClient = getAiClient();
    res.json({
      status: "ok",
      mode: isProd ? "production" : "development",
      agents: VALID_DOMAINS,
      transportSubAgents: VALID_TRANSPORT_MODES,
      groqConfigured: Boolean(aiClient),
      aiConfigured: Boolean(aiClient),
      provider: aiClient ? "groq" : null
    });
  });
  app2.use("/api/intel", createIntelRouter());
  app2.use("/api/intel", createTravelIntelRouter());
  app2.use("/api/discover", createDiscoverRouter());
  app2.post("/api/simulate/itinerary/day", async (req, res) => {
    const body = req.body ?? {};
    const parsed = sanitizeSimulationRequest(body);
    if (typeof parsed === "string") {
      res.status(400).json({ error: parsed });
      return;
    }
    const dayNumber = Number(body.dayNumber);
    if (!Number.isInteger(dayNumber) || dayNumber < 1 || dayNumber > parsed.days) {
      res.status(400).json({ error: `dayNumber must be an integer between 1 and ${parsed.days}.` });
      return;
    }
    const ai = getAiClient();
    if (!ai) {
      res.status(500).json({
        error: "Groq API key is not configured on the server. Add GROQ_API_KEY in your server environment variables."
      });
      return;
    }
    const existingDaysSummary = typeof body.existingDaysSummary === "string" ? body.existingDaysSummary.slice(0, 2e3) : "";
    try {
      const result = await regenerateSingleItineraryDay(ai, parsed, dayNumber, existingDaysSummary);
      res.json({ agent: "itinerary-day", dayNumber, data: result.data, cached: false });
    } catch (err) {
      const { status, message } = mapErrorStatus(err);
      res.status(status).json({ error: message });
    }
  });
  app2.post("/api/simulate/transport/:subagent", async (req, res) => {
    const subagent = req.params.subagent;
    if (!VALID_TRANSPORT_MODES.includes(subagent)) {
      res.status(400).json({ error: `Unknown transport intelligence sub-agent: ${subagent}` });
      return;
    }
    const body = req.body ?? {};
    const parsed = sanitizeSimulationRequest(body);
    if (typeof parsed === "string") {
      res.status(400).json({ error: parsed });
      return;
    }
    const ai = getAiClient();
    if (!ai) {
      res.status(500).json({
        error: "Groq API key is not configured on the server. Add GROQ_API_KEY in your server environment variables."
      });
      return;
    }
    const bypassCache = Boolean(body.forceRefresh);
    try {
      const result = await runTransportSubAgent(ai, subagent, parsed, bypassCache);
      res.json({ agent: `transport/${subagent}`, data: result.data, cached: result.cached });
    } catch (err) {
      const { status, message } = mapErrorStatus(err);
      res.status(status).json({ error: message });
    }
  });
  app2.post("/api/simulate/:agent", async (req, res) => {
    const agentParam = req.params.agent;
    if (!VALID_DOMAINS.includes(agentParam)) {
      res.status(400).json({ error: `Unknown simulation agent: ${req.params.agent}` });
      return;
    }
    const body = req.body ?? {};
    const parsed = sanitizeSimulationRequest(body);
    if (typeof parsed === "string") {
      res.status(400).json({ error: parsed });
      return;
    }
    const ai = getAiClient();
    if (!ai) {
      res.status(500).json({
        error: "Groq API key is not configured on the server. Add GROQ_API_KEY in your server environment variables."
      });
      return;
    }
    const bypassCache = Boolean(body.forceRefresh);
    const contextNote = typeof body.contextNote === "string" ? body.contextNote.trim().slice(0, 1200) : "";
    try {
      let result;
      if (agentParam === "coordinator") {
        result = await runCoordinatorAgent(ai, parsed, bypassCache);
      } else if (agentParam === "transport") {
        result = await runTransportCoordinator(ai, parsed, bypassCache);
      } else if (agentParam === "stay") {
        result = await runStayAgent(ai, parsed, bypassCache);
      } else if (agentParam === "food") {
        result = await runFoodAgent(ai, parsed, bypassCache);
      } else if (agentParam === "places") {
        result = await runPlacesAgent(ai, parsed, bypassCache);
      } else if (agentParam === "itinerary") {
        result = await runItineraryAgent(ai, parsed, bypassCache);
      } else {
        result = await runBudgetAgent(ai, parsed, bypassCache, contextNote);
      }
      res.json({ agent: agentParam, data: result.data, cached: result.cached });
    } catch (err) {
      const { status, message } = mapErrorStatus(err);
      res.status(status).json({ error: message });
    }
  });
  app2.use("/api", (req, res) => {
    res.status(404).json({
      error: `API endpoint not found: ${req.method} ${req.originalUrl}`
    });
  });
  app2.use(
    (err, req, res, next) => {
      if (req.path.startsWith("/api") || req.headers.accept?.includes("application/json")) {
        const errObj = err;
        const rawStatus = typeof errObj?.status === "number" ? errObj.status : typeof errObj?.statusCode === "number" ? errObj.statusCode : 500;
        const status = rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
        const message = err instanceof SyntaxError ? "Invalid JSON request body sent to the simulation API." : err instanceof Error ? err.message : "Unexpected server error.";
        if (!res.headersSent) {
          res.status(status).json({ error: message });
        }
        return;
      }
      next(err);
    }
  );
  return app2;
}

// server/vercelEntry.ts
var config = {
  maxDuration: 60
};
var app = createApiApp({ isProd: true });
function handler(req, res) {
  if (req.url) {
    const parsed = new URL(req.url, "http://localhost");
    const rewrittenPath = parsed.searchParams.get("__vercel_path");
    if (rewrittenPath !== null) {
      parsed.searchParams.delete("__vercel_path");
      const cleanSub = rewrittenPath.replace(/^\/+/, "");
      const qs = parsed.searchParams.toString();
      req.url = `/api/${cleanSub}${qs ? `?${qs}` : ""}`;
    }
  }
  const reqWithBody = req;
  if (reqWithBody.body !== void 0 && reqWithBody.readableEnded && !reqWithBody._body) {
    if (typeof reqWithBody.body === "string" && reqWithBody.body.trim()) {
      try {
        reqWithBody.body = JSON.parse(reqWithBody.body);
      } catch {
      }
    } else if (Buffer.isBuffer(reqWithBody.body)) {
      const text = reqWithBody.body.toString("utf8").trim();
      if (text) {
        try {
          reqWithBody.body = JSON.parse(text);
        } catch {
        }
      }
    }
    reqWithBody._body = true;
  }
  return app(req, res);
}
export {
  config,
  handler as default
};
