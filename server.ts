import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatGroqError, getAiClient } from './server/groqClient.ts';
import {
  sanitizeSimulationRequest,
  type AgentDomainId,
  type TransportSubAgentId,
} from './server/types.ts';
import { runCoordinatorAgent } from './server/agents/coordinatorAgent.ts';
import { runTransportCoordinator, runTransportSubAgent } from './server/agents/transportAgent.ts';
import { runStayAgent } from './server/agents/stayAgent.ts';
import { runFoodAgent } from './server/agents/foodAgent.ts';
import { runPlacesAgent } from './server/agents/placesAgent.ts';
import {
  regenerateSingleItineraryDay,
  runItineraryAgent,
} from './server/agents/itineraryAgent.ts';
import { runBudgetAgent } from './server/agents/budgetAgent.ts';
import { createIntelRouter } from './server/routes/intelRoutes.ts';
import { createTravelIntelRouter } from './server/routes/travelIntelRoutes.ts';
import { createDiscoverRouter } from './server/routes/discoverRoutes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const distPath = path.resolve(__dirname, 'dist');
const distIndexPath = path.join(distPath, 'index.html');
const isProd =
  process.env.NODE_ENV === 'production' ||
  (process.env.NODE_ENV !== 'development' && fs.existsSync(distIndexPath));

const VALID_DOMAINS: AgentDomainId[] = [
  'coordinator',
  'transport',
  'stay',
  'food',
  'places',
  'itinerary',
  'budget',
];

const VALID_TRANSPORT_MODES: Array<Exclude<TransportSubAgentId, 'compare'>> = [
  'flight',
  'train',
  'bus',
  'road',
  'local',
];

function mapErrorStatus(err: unknown): { status: number; message: string } {
  return formatGroqError(err);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      mode: isProd ? 'production' : 'development',
      agents: VALID_DOMAINS,
      transportSubAgents: VALID_TRANSPORT_MODES,
      groqConfigured: Boolean(getAiClient()),
      aiConfigured: Boolean(getAiClient()),
    });
  });

  // Travel Intelligence Suite endpoints (Weather, Hidden Gems, Safety, Plan B)
  app.use('/api/intel', createIntelRouter());
  app.use('/api/intel', createTravelIntelRouter());
  app.use('/api/discover', createDiscoverRouter());

  // Regenerate a single day of an itinerary without regenerating all days
  app.post('/api/simulate/itinerary/day', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const parsed = sanitizeSimulationRequest(body);
    if (typeof parsed === 'string') {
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
        error:
          'No AI API key is configured on the server. Add GEMINI_API_KEY or GROQ_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const existingDaysSummary =
      typeof body.existingDaysSummary === 'string' ? body.existingDaysSummary.slice(0, 2000) : '';

    try {
      const result = await regenerateSingleItineraryDay(ai, parsed, dayNumber, existingDaysSummary);
      res.json({ agent: 'itinerary-day', dayNumber, data: result.data, cached: false });
    } catch (err) {
      const { status, message } = mapErrorStatus(err);
      res.status(status).json({ error: message });
    }
  });

  // Run or retry a single transport sub-agent (bus, train, flight, road, local)
  app.post('/api/simulate/transport/:subagent', async (req, res) => {
    const subagent = req.params.subagent as Exclude<TransportSubAgentId, 'compare'>;
    if (!VALID_TRANSPORT_MODES.includes(subagent)) {
      res.status(400).json({ error: `Unknown transport intelligence sub-agent: ${subagent}` });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const parsed = sanitizeSimulationRequest(body);
    if (typeof parsed === 'string') {
      res.status(400).json({ error: parsed });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(500).json({
        error:
          'No AI API key is configured on the server. Add GEMINI_API_KEY or GROQ_API_KEY in Settings > Secrets.',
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

  // Run any of the 7 domain orchestrator agents
  app.post('/api/simulate/:agent', async (req, res) => {
    const agentParam = req.params.agent as AgentDomainId;
    if (!VALID_DOMAINS.includes(agentParam)) {
      res.status(400).json({ error: `Unknown simulation agent: ${req.params.agent}` });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const parsed = sanitizeSimulationRequest(body);
    if (typeof parsed === 'string') {
      res.status(400).json({ error: parsed });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(500).json({
        error:
          'No AI API key is configured on the server. Add GEMINI_API_KEY or GROQ_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const bypassCache = Boolean(body.forceRefresh);
    const contextNote =
      typeof body.contextNote === 'string' ? body.contextNote.trim().slice(0, 1200) : '';

    try {
      let result: { data: Record<string, unknown>; cached: boolean };
      if (agentParam === 'coordinator') {
        result = await runCoordinatorAgent(ai, parsed, bypassCache);
      } else if (agentParam === 'transport') {
        result = await runTransportCoordinator(ai, parsed, bypassCache);
      } else if (agentParam === 'stay') {
        result = await runStayAgent(ai, parsed, bypassCache);
      } else if (agentParam === 'food') {
        result = await runFoodAgent(ai, parsed, bypassCache);
      } else if (agentParam === 'places') {
        result = await runPlacesAgent(ai, parsed, bypassCache);
      } else if (agentParam === 'itinerary') {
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

  // Never allow unmatched /api/* routes to fall through to Vite SPA or dist/index.html
  app.use('/api', (req, res) => {
    res.status(404).json({
      error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
    });
  });

  // Always return JSON for Express body-parser / middleware errors on API routes
  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (req.path.startsWith('/api') || req.headers.accept?.includes('application/json')) {
        const errObj = err as { status?: unknown; statusCode?: unknown };
        const rawStatus =
          typeof errObj?.status === 'number'
            ? errObj.status
            : typeof errObj?.statusCode === 'number'
            ? errObj.statusCode
            : 500;
        const status = rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
        const message =
          err instanceof SyntaxError
            ? 'Invalid JSON request body sent to the simulation API.'
            : err instanceof Error
            ? err.message
            : 'Unexpected server error.';
        if (!res.headersSent) {
          res.status(status).json({ error: message });
        }
        return;
      }
      next(err);
    }
  );

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(distIndexPath);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TripSim server listening on http://0.0.0.0:${PORT} (${isProd ? 'prod' : 'dev'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
