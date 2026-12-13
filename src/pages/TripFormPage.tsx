import { useEffect, useState, type FormEvent } from 'react';
import type {
  BudgetTier,
  DietPreference,
  TravelerGroupType,
  TripParams,
} from '../types/trip';

interface TripFormPageProps {
  initialParams: TripParams;
  onStartSimulation: (params: TripParams) => void;
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const BUDGET_OPTIONS: { value: BudgetTier; subtitle: string }[] = [
  { value: 'Budget', subtitle: 'Hostels, trains, buses & local eats' },
  { value: 'Mid-range', subtitle: 'Boutique stays, comfort rail & flights' },
  { value: 'Luxury', subtitle: 'Resorts, heritage hotels & private cars' },
];

const TRAVELER_PROFILES: { value: TravelerGroupType; icon: string }[] = [
  { value: 'Solo', icon: 'person' },
  { value: 'Couple', icon: 'group' },
  { value: 'Family', icon: 'family_restroom' },
  { value: 'Group', icon: 'groups' },
];

const INTEREST_OPTIONS: { label: string; icon: string }[] = [
  { label: 'Nature', icon: 'forest' },
  { label: 'History', icon: 'account_balance' },
  { label: 'Culture', icon: 'museum' },
  { label: 'Adventure', icon: 'hiking' },
  { label: 'Food', icon: 'restaurant' },
  { label: 'Religious', icon: 'temple_hindu' },
  { label: 'Shopping', icon: 'shopping_bag' },
];

function inferGroupType(count: number): TravelerGroupType {
  if (count <= 1) return 'Solo';
  if (count === 2) return 'Couple';
  if (count <= 5) return 'Family';
  return 'Group';
}

export function TripFormPage({ initialParams, onStartSimulation }: TripFormPageProps) {
  const [origin, setOrigin] = useState(initialParams.origin);
  const [destination, setDestination] = useState(initialParams.destination);
  const [startDate, setStartDate] = useState(initialParams.startDate ?? '');
  const [endDate, setEndDate] = useState(initialParams.endDate ?? '');
  const [month, setMonth] = useState(initialParams.month);
  const [days, setDays] = useState(initialParams.days);
  const [travelers, setTravelers] = useState(initialParams.travelers);
  const [travelerType, setTravelerType] = useState<TravelerGroupType>(
    initialParams.travelerType ?? inferGroupType(initialParams.travelers)
  );
  const [budgetTier, setBudgetTier] = useState<BudgetTier>(initialParams.budgetTier);
  const [totalBudgetInput, setTotalBudgetInput] = useState(
    initialParams.totalBudgetInr ? String(initialParams.totalBudgetInr) : ''
  );
  const [interests, setInterests] = useState<string[]>(initialParams.interests);
  const [diet, setDiet] = useState<DietPreference>(initialParams.diet);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    setOrigin(initialParams.origin);
    setDestination(initialParams.destination);
    setStartDate(initialParams.startDate ?? '');
    setEndDate(initialParams.endDate ?? '');
    setMonth(initialParams.month);
    setDays(initialParams.days);
    setTravelers(initialParams.travelers);
    setTravelerType(initialParams.travelerType ?? inferGroupType(initialParams.travelers));
    setBudgetTier(initialParams.budgetTier);
    setTotalBudgetInput(initialParams.totalBudgetInr ? String(initialParams.totalBudgetInr) : '');
    setInterests(initialParams.interests);
    setDiet(initialParams.diet);
  }, [initialParams]);

  function handleDateSync(nextStart: string, nextEnd: string) {
    setStartDate(nextStart);
    setEndDate(nextEnd);
    if (nextStart) {
      const parsedStart = new Date(`${nextStart}T00:00:00`);
      if (!Number.isNaN(parsedStart.getTime())) {
        setMonth(MONTHS[parsedStart.getMonth()] ?? month);
      }
      if (nextEnd) {
        const parsedEnd = new Date(`${nextEnd}T00:00:00`);
        if (!Number.isNaN(parsedEnd.getTime()) && parsedEnd >= parsedStart) {
          const diffDays = Math.round(
            (parsedEnd.getTime() - parsedStart.getTime()) / (1000 * 60 * 60 * 24)
          );
          setDays(Math.min(30, Math.max(1, diffDays + 1)));
        }
      }
    }
  }

  function handleTravelersChange(nextCount: number) {
    const safe = Math.min(20, Math.max(1, Math.round(nextCount || 1)));
    setTravelers(safe);
    setTravelerType(inferGroupType(safe));
  }

  function handleSwapCities() {
    setOrigin(destination);
    setDestination(origin);
  }

  function toggleInterest(label: string) {
    setInterests((prev) =>
      prev.includes(label) ? prev.filter((item) => item !== label) : [...prev, label]
    );
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setValidationError(null);

    const cleanOrigin = origin.trim();
    const cleanDestination = destination.trim();
    if (!cleanOrigin || !cleanDestination) {
      setValidationError('Please enter both an origin city and a destination.');
      return;
    }
    if (cleanOrigin.toLowerCase() === cleanDestination.toLowerCase()) {
      setValidationError('Origin and destination should be different cities or regions.');
      return;
    }
    if (startDate && endDate && endDate < startDate) {
      setValidationError('Return date cannot be earlier than the departure date.');
      return;
    }

    const parsedTargetBudget = Number(totalBudgetInput.replace(/[^0-9]/g, ''));

    onStartSimulation({
      origin: cleanOrigin,
      destination: cleanDestination,
      month,
      days: Math.min(30, Math.max(1, Math.round(Number(days) || 1))),
      travelers: Math.min(20, Math.max(1, Math.round(Number(travelers) || 1))),
      travelerType,
      budgetTier,
      diet,
      interests: interests.length > 0 ? interests : ['Nature', 'Culture'],
      ...(startDate ? { startDate } : {}),
      ...(endDate ? { endDate } : {}),
      ...(Number.isFinite(parsedTargetBudget) && parsedTargetBudget > 0
        ? { totalBudgetInr: Math.min(100000000, parsedTargetBudget) }
        : {}),
    });
  }

  return (
    <div className="max-w-4xl mx-auto flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-bold text-light-on-surface tracking-tight text-balance">
          Plan Your Trip Simulation
        </h1>
        <p className="text-sm text-light-on-surface-variant">
          Enter where you are traveling from, your dates, party size, and budget. We will organize
          your routes, stays, food, sights, daily plan, and cost breakdown automatically.
        </p>
      </div>

      {validationError && (
        <div
          role="alert"
          className="bg-light-error-container text-light-on-error-container border border-light-error/30 rounded-xl p-4 text-sm font-medium"
        >
          {validationError}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 lg:p-8 shadow-sm flex flex-col gap-6"
      >
        {/* 1. Origin & Destination */}
        <div className="flex flex-col md:flex-row items-stretch md:items-end gap-3">
          <label className="flex-1 flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-light-on-surface">Traveling From</span>
            <div className="relative flex items-center">
              <span
                className="material-symbols-outlined absolute left-3 text-light-primary text-xl"
                aria-hidden="true"
              >
                flight_takeoff
              </span>
              <input
                type="text"
                required
                maxLength={100}
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
                placeholder="e.g., Bengaluru"
                className="w-full pl-10 pr-4 py-2.5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface text-sm focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              />
            </div>
          </label>

          <button
            type="button"
            onClick={handleSwapCities}
            aria-label="Swap origin and destination"
            title="Swap cities"
            className="self-center md:self-auto h-[42px] px-3 rounded-md border border-light-outline-variant bg-light-surface-container-low text-light-on-surface-variant hover:text-light-primary hover:bg-light-surface-container transition-colors flex items-center justify-center shrink-0"
          >
            <span className="material-symbols-outlined text-lg" aria-hidden="true">
              swap_horiz
            </span>
          </button>

          <label className="flex-1 flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-light-on-surface">Destination</span>
            <div className="relative flex items-center">
              <span
                className="material-symbols-outlined absolute left-3 text-light-secondary text-xl"
                aria-hidden="true"
              >
                location_on
              </span>
              <input
                type="text"
                required
                maxLength={100}
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="e.g., Kashmir, Goa, Jaipur"
                className="w-full pl-10 pr-4 py-2.5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface text-sm focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              />
            </div>
          </label>
        </div>

        {/* 2. Dates & Duration */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-light-on-surface">
              Departure Date (Optional)
            </span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => handleDateSync(e.target.value, endDate)}
              className="w-full px-3.5 py-2.5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface text-sm tabular-nums focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-light-on-surface">
              Return Date (Optional)
            </span>
            <input
              type="date"
              min={startDate || undefined}
              value={endDate}
              onChange={(e) => handleDateSync(startDate, e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface text-sm tabular-nums focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-light-on-surface">Travel Month</span>
            <select
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface text-sm focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
            >
              {MONTHS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-light-on-surface">Trip Days (1–30)</span>
            <input
              type="number"
              min={1}
              max={30}
              required
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface text-sm tabular-nums focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
            />
          </label>
        </div>

        {/* 3. Travellers & Group Style */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-light-on-surface">
              Number of Travellers
            </span>
            <input
              type="number"
              min={1}
              max={20}
              required
              value={travelers}
              onChange={(e) => handleTravelersChange(Number(e.target.value))}
              className="w-full px-4 py-2.5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface text-sm tabular-nums focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
            />
          </label>

          <div className="md:col-span-2 flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-light-on-surface">Traveller Type</span>
            <div
              className="grid grid-cols-4 gap-1.5 p-1 rounded-md bg-light-surface-container-low border border-light-outline-variant/60"
              role="radiogroup"
              aria-label="Traveller group type"
            >
              {TRAVELER_PROFILES.map((profile) => {
                const selected = travelerType === profile.value;
                return (
                  <button
                    key={profile.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => {
                      setTravelerType(profile.value);
                      if (profile.value === 'Solo') setTravelers(1);
                      else if (profile.value === 'Couple' && travelers === 1) setTravelers(2);
                      else if (profile.value === 'Family' && travelers < 3) setTravelers(4);
                      else if (profile.value === 'Group' && travelers < 4) setTravelers(6);
                    }}
                    className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-sm text-xs font-semibold transition-colors whitespace-nowrap ${
                      selected
                        ? 'bg-light-primary text-light-on-primary shadow-sm'
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    <span className="material-symbols-outlined text-base" aria-hidden="true">
                      {profile.icon}
                    </span>
                    <span>{profile.value}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 4. Budget Selection */}
        <div className="flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-xs font-semibold text-light-on-surface">Budget Style</span>
            <span className="text-xs text-light-on-surface-variant">
              All trip costs are estimated in INR with a 10–15% contingency buffer
            </span>
          </div>
          <div
            className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
            role="radiogroup"
            aria-label="Budget level"
          >
            {BUDGET_OPTIONS.map((opt) => {
              const selected = budgetTier === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setBudgetTier(opt.value)}
                  className={`flex flex-col items-start gap-0.5 p-4 rounded-xl text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                    selected
                      ? 'border-2 border-light-primary bg-primary-95/50'
                      : 'border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container-low'
                  }`}
                >
                  <span
                    className={`text-base font-semibold ${
                      selected ? 'text-light-primary' : 'text-light-on-surface'
                    }`}
                  >
                    {opt.value}
                  </span>
                  <span className="text-sm text-light-on-surface-variant">{opt.subtitle}</span>
                </button>
              );
            })}
          </div>

          <label className="flex flex-col gap-1.5 max-w-sm">
            <span className="text-xs font-semibold text-light-on-surface">
              Target Total Trip Budget in INR (Optional)
            </span>
            <div className="relative flex items-center">
              <span className="absolute left-3.5 text-sm font-mono font-semibold text-light-on-surface-variant">
                ₹
              </span>
              <input
                type="number"
                min={1000}
                max={100000000}
                step={500}
                value={totalBudgetInput}
                onChange={(e) => setTotalBudgetInput(e.target.value)}
                placeholder="e.g., 50000"
                className="w-full pl-8 pr-4 py-2 rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface text-sm font-mono tabular-nums focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              />
            </div>
          </label>
        </div>

        {/* 5. Travel Preferences (Interests & Diet) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
          <div className="md:col-span-2 flex flex-col gap-2">
            <span className="text-xs font-semibold text-light-on-surface">Travel Preferences</span>
            <div className="flex flex-wrap items-center gap-2">
              {INTEREST_OPTIONS.map((item) => {
                const active = interests.includes(item.label);
                return (
                  <button
                    key={item.label}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleInterest(item.label)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                      active
                        ? 'bg-primary-95 border border-light-primary text-light-primary'
                        : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface-variant hover:bg-light-surface-container-low'
                    }`}
                  >
                    <span className="material-symbols-outlined text-base" aria-hidden="true">
                      {item.icon}
                    </span>
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-light-on-surface">Food Preference</span>
            <div
              className="inline-flex self-start p-1 rounded-md bg-light-surface-container-low border border-light-outline-variant/60 gap-1"
              role="radiogroup"
              aria-label="Diet preference"
            >
              {(['Veg', 'Non-veg'] as DietPreference[]).map((option) => {
                const selected = diet === option;
                return (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setDiet(option)}
                    className={`px-5 py-2 rounded-sm text-xs font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                      selected
                        ? 'bg-light-primary text-light-on-primary'
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    {option}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 6. Single Prominent Submit Button */}
        <div className="pt-2">
          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-2 px-8 py-4 rounded-md bg-light-secondary text-light-on-secondary text-sm font-semibold hover:bg-light-secondary-container hover:text-light-on-secondary-container transition-colors duration-150 shadow-sm whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary"
          >
            <span className="material-symbols-outlined text-xl" aria-hidden="true">
              auto_awesome
            </span>
            <span>Simulate My Trip</span>
          </button>
        </div>
      </form>
    </div>
  );
}
