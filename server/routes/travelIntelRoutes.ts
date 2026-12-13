import { Router } from 'express';
import { formatGroqError } from '../groqClient.ts';
import {
  runScheduleOptimiserAgent,
  type ScheduleInputDay,
  type ScheduleInputPlace,
} from '../agents/scheduleOptimiserAgent.ts';
import { runHotelIntelAgent, type HotelInputStay } from '../agents/hotelIntelAgent.ts';
import { runCrowdIntelAgent, type CrowdInputPlace } from '../agents/crowdIntelAgent.ts';
import { runSmartSavingsAgent, type SmartSavingsInput } from '../agents/smartSavingsAgent.ts';
import { runBookingReadinessAgent, type BookingInputPlace } from '../agents/bookingReadinessAgent.ts';

function asTrimmedString(val: unknown, maxLen = 160, fallback = ''): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : fallback;
}

export function createTravelIntelRouter(): Router {
  const router = Router();

  // 1. Smart Schedule Optimiser
  router.post('/schedule-optimise', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const destination = asTrimmedString(body.destination, 120);
    if (!destination) {
      res.status(400).json({ error: 'destination is required for schedule optimisation.' });
      return;
    }

    const days = Array.isArray(body.days)
      ? (body.days as ScheduleInputDay[]).filter(
          (d) => d && typeof d.dayNumber === 'number' && typeof d.dayTitle === 'string'
        )
      : [];
    const places = Array.isArray(body.places)
      ? (body.places as ScheduleInputPlace[]).filter((p) => p && typeof p.name === 'string')
      : [];

    if (days.length === 0) {
      res.status(400).json({ error: 'Provide at least one itinerary day to analyse.' });
      return;
    }

    try {
      const data = await runScheduleOptimiserAgent({
        destination,
        days,
        places,
        useAi: Boolean(body.useAi),
      });
      res.json({ agent: 'schedule-optimiser', data });
    } catch (err) {
      const { status, message } = formatGroqError(err);
      res.status(status).json({ error: message });
    }
  });

  // 2. Hotel Location Intelligence
  router.post('/hotel-intelligence', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const destination = asTrimmedString(body.destination, 120);
    if (!destination) {
      res.status(400).json({ error: 'destination is required for hotel intelligence.' });
      return;
    }

    const stays = Array.isArray(body.stays)
      ? (body.stays as HotelInputStay[]).filter((s) => s && typeof s.name === 'string')
      : [];
    if (stays.length === 0) {
      res.status(400).json({ error: 'At least one accommodation property is required.' });
      return;
    }

    const attractions = Array.isArray(body.attractions)
      ? body.attractions.filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
      : [];
    const nearestAirportHint = asTrimmedString(body.nearestAirportHint, 120) || undefined;

    try {
      const data = await runHotelIntelAgent({
        destination,
        stays,
        attractions,
        nearestAirportHint,
      });
      res.json({ agent: 'hotel-intelligence', data });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to compute hotel location intelligence.',
      });
    }
  });

  // 3. Crowd Intelligence Agent
  router.post('/crowd-insights', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const destination = asTrimmedString(body.destination, 120);
    if (!destination) {
      res.status(400).json({ error: 'destination is required for crowd insights.' });
      return;
    }

    const month = asTrimmedString(body.month, 30, 'May');
    const startDate = asTrimmedString(body.startDate, 20) || undefined;
    const places = Array.isArray(body.places)
      ? (body.places as CrowdInputPlace[]).filter((p) => p && typeof p.name === 'string')
      : [];
    const hiddenGems = Array.isArray(body.hiddenGems)
      ? (body.hiddenGems as CrowdInputPlace[]).filter((p) => p && typeof p.name === 'string')
      : [];

    try {
      const data = await runCrowdIntelAgent({
        destination,
        month,
        startDate,
        places,
        hiddenGems,
        useAi: Boolean(body.useAi),
      });
      res.json({ agent: 'crowd-insights', data });
    } catch (err) {
      const { status, message } = formatGroqError(err);
      res.status(status).json({ error: message });
    }
  });

  // 4. Smart Savings Agent
  router.post('/smart-savings', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const destination = asTrimmedString(body.destination, 120);
    if (!destination) {
      res.status(400).json({ error: 'destination is required for smart savings analysis.' });
      return;
    }

    const budgetTier =
      body.budgetTier === 'Budget' || body.budgetTier === 'Luxury' ? body.budgetTier : 'Mid-range';
    const diet = body.diet === 'Non-veg' ? 'Non-veg' : 'Veg';
    const travelerType =
      body.travelerType === 'Solo' ||
      body.travelerType === 'Couple' ||
      body.travelerType === 'Family' ||
      body.travelerType === 'Group'
        ? body.travelerType
        : undefined;

    const input: SmartSavingsInput = {
      destination,
      days: Math.max(1, Number(body.days) || 4),
      travelers: Math.max(1, Number(body.travelers) || 2),
      budgetTier,
      diet,
      travelerType,
      totalBudgetInr: Number(body.totalBudgetInr) > 0 ? Number(body.totalBudgetInr) : undefined,
      estimatedTotalInr: Math.max(0, Number(body.estimatedTotalInr) || 0),
      transportOptions: Array.isArray(body.transportOptions)
        ? (body.transportOptions as SmartSavingsInput['transportOptions'])
        : [],
      selectedTransportMode: asTrimmedString(body.selectedTransportMode, 80) || null,
      stayData: (body.stayData as SmartSavingsInput['stayData']) ?? null,
      selectedStayName: asTrimmedString(body.selectedStayName, 140) || null,
      foodData: (body.foodData as SmartSavingsInput['foodData']) ?? null,
      useAi: Boolean(body.useAi),
    };

    try {
      const data = await runSmartSavingsAgent(input);
      res.json({ agent: 'smart-savings', data });
    } catch (err) {
      const { status, message } = formatGroqError(err);
      res.status(status).json({ error: message });
    }
  });

  // 5. Booking Readiness Agent
  router.post('/booking-readiness', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const destination = asTrimmedString(body.destination, 120);
    const origin = asTrimmedString(body.origin, 120, 'Origin');
    if (!destination) {
      res.status(400).json({ error: 'destination is required for booking checklist.' });
      return;
    }

    const data = runBookingReadinessAgent({
      origin,
      destination,
      days: Math.max(1, Number(body.days) || 4),
      travelers: Math.max(1, Number(body.travelers) || 2),
      budgetTier: asTrimmedString(body.budgetTier, 30, 'Mid-range'),
      selectedTransportMode: asTrimmedString(body.selectedTransportMode, 80) || null,
      selectedStayName: asTrimmedString(body.selectedStayName, 140) || null,
      transportModes: Array.isArray(body.transportModes)
        ? body.transportModes.filter((m): m is string => typeof m === 'string')
        : [],
      stayExampleName: asTrimmedString(body.stayExampleName, 140) || undefined,
      places: Array.isArray(body.places) ? (body.places as BookingInputPlace[]) : [],
    });

    res.json({ agent: 'booking-readiness', data });
  });

  return router;
}
