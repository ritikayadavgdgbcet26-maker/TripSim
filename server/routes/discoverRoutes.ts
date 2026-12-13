import { Router } from 'express';
import { formatGroqError } from '../groqClient.ts';
import { runTravelPersonalityAgent } from '../agents/travelPersonalityAgent.ts';
import { runDestinationDiscoveryAgent } from '../agents/destinationDiscoveryAgent.ts';
import { runAlternativeDestinationAgent } from '../agents/alternativeDestinationAgent.ts';
import { runDestinationComparisonAgent } from '../agents/destinationComparisonAgent.ts';
import { runSeasonalTravelAgent } from '../agents/seasonalTravelAgent.ts';

function cleanStr(val: unknown, maxLen = 140, fallback = ''): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : fallback;
}

function cleanScope(val: unknown): 'Domestic' | 'International' | 'Either' {
  if (val === 'Domestic' || val === 'International' || val === 'Either') return val;
  return 'Either';
}

export function createDiscoverRouter(): Router {
  const router = Router();

  // 1. Travel Personality Agent
  router.post('/personality', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const selectedTraits = Array.isArray(body.selectedTraits)
      ? body.selectedTraits.filter((t): t is string => typeof t === 'string')
      : [];
    const searchQuery = cleanStr(body.searchQuery, 160) || undefined;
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
        bypassCache,
      });
      res.json({ agent: 'personality', data: result.data, cached: result.cached });
    } catch (err) {
      const { status, message } = formatGroqError(err);
      res.status(status).json({ error: message });
    }
  });

  // 2. Destination Discovery Agent
  router.post('/recommendations', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const origin = cleanStr(body.origin, 100);
    if (!origin) {
      res.status(400).json({ error: 'Starting location (origin) is required.' });
      return;
    }

    const budgetRaw = Number(body.budgetInr);
    const budgetInr =
      Number.isFinite(budgetRaw) && budgetRaw > 0
        ? Math.min(100_000_000, Math.round(budgetRaw))
        : 45000;
    const days = Math.min(30, Math.max(1, Math.round(Number(body.days) || 5)));
    const travelers = Math.min(20, Math.max(1, Math.round(Number(body.travelers) || 2)));
    const month = cleanStr(body.month, 30, 'May');
    const scope = cleanScope(body.scope);
    const selectedTraits = Array.isArray(body.selectedTraits)
      ? body.selectedTraits.filter((t): t is string => typeof t === 'string')
      : [];
    const rankingPriorities = Array.isArray(body.rankingPriorities)
      ? body.rankingPriorities.filter((r): r is string => typeof r === 'string').slice(0, 6)
      : undefined;
    const searchQuery = cleanStr(body.searchQuery, 160) || undefined;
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
        bypassCache,
      });
      res.json({ agent: 'recommendations', data: result.data, cached: result.cached });
    } catch (err) {
      const { status, message } = formatGroqError(err);
      res.status(status).json({ error: message });
    }
  });

  // 3. Alternative Destination Agent
  router.post('/alternatives', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const destination = cleanStr(body.destination, 120);
    const origin = cleanStr(body.origin, 100, 'Bengaluru');
    if (!destination) {
      res.status(400).json({ error: 'destination is required to find alternatives.' });
      return;
    }

    const budgetInr = Math.max(5000, Math.round(Number(body.budgetInr) || 45000));
    const days = Math.min(30, Math.max(1, Math.round(Number(body.days) || 5)));
    const travelers = Math.min(20, Math.max(1, Math.round(Number(body.travelers) || 2)));
    const month = cleanStr(body.month, 30, 'May');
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
        bypassCache,
      });
      res.json({ agent: 'alternatives', data: result.data, cached: result.cached });
    } catch (err) {
      const { status, message } = formatGroqError(err);
      res.status(status).json({ error: message });
    }
  });

  // 4. Destination Comparison Agent (up to 4 destinations)
  router.post('/compare', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const destinations = Array.isArray(body.destinations)
      ? body.destinations
          .filter((d): d is string => typeof d === 'string' && d.trim().length > 0)
          .map((d) => d.trim().slice(0, 100))
          .slice(0, 4)
      : [];

    if (destinations.length < 2) {
      res.status(400).json({ error: 'Select at least 2 destinations (up to 4) to compare.' });
      return;
    }

    const origin = cleanStr(body.origin, 100, 'Bengaluru');
    const days = Math.min(30, Math.max(1, Math.round(Number(body.days) || 5)));
    const travelers = Math.min(20, Math.max(1, Math.round(Number(body.travelers) || 2)));
    const budgetInr = Math.max(5000, Math.round(Number(body.budgetInr) || 45000));
    const month = cleanStr(body.month, 30, 'May');
    const bypassCache = Boolean(body.forceRefresh);

    try {
      const result = await runDestinationComparisonAgent({
        destinations,
        origin,
        days,
        month,
        travelers,
        budgetInr,
        bypassCache,
      });
      res.json({ agent: 'compare', data: result.data, cached: result.cached });
    } catch (err) {
      const { status, message } = formatGroqError(err);
      res.status(status).json({ error: message });
    }
  });

  // 5. Seasonal Travel Agent
  router.post('/seasonal', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const destination = cleanStr(body.destination, 120);
    const month = cleanStr(body.month, 30, 'May');
    const origin = cleanStr(body.origin, 100) || undefined;
    const bypassCache = Boolean(body.forceRefresh);

    if (!destination) {
      res.status(400).json({ error: 'destination is required for seasonal travel analysis.' });
      return;
    }

    try {
      const result = await runSeasonalTravelAgent({
        destination,
        month,
        origin,
        bypassCache,
      });
      res.json({ agent: 'seasonal', data: result.data, cached: result.cached });
    } catch (err) {
      const { status, message } = formatGroqError(err);
      res.status(status).json({ error: message });
    }
  });

  return router;
}
