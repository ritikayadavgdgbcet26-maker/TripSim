import { useMemo, useState } from 'react';
import { computeGroupCompromise } from '../../lib/tripIntelligence';
import {
  formatInr,
  type BudgetTier,
  type DietPreference,
  type GroupMemberProfile,
  type TripPlan,
} from '../../types/trip';

interface GroupCoordinatorPanelProps {
  trip: TripPlan;
  onApplyGroupRecommendation?: (rec: { budgetTier: BudgetTier; diet: DietPreference }) => void;
}

const INTEREST_CHOICES = [
  'Nature',
  'History',
  'Food',
  'Adventure',
  'Culture',
  'Shopping',
  'Relaxation',
  'Photography',
];

export function GroupCoordinatorPanel({
  trip,
  onApplyGroupRecommendation,
}: GroupCoordinatorPanelProps) {
  const defaultBudget =
    Math.round((trip.totalBudgetInr || trip.estimatedTotalInr || 36000) / Math.max(1, trip.travelers));

  const [members, setMembers] = useState<GroupMemberProfile[]>(() => [
    {
      id: 'm-1',
      name: 'Traveller 1',
      maxBudgetInr: defaultBudget,
      diet: trip.diet,
      pace: 'Balanced',
      interests: trip.interests.length > 0 ? trip.interests.slice(0, 3) : ['Nature', 'Food'],
    },
    ...(trip.travelers > 1
      ? [
          {
            id: 'm-2',
            name: 'Traveller 2',
            maxBudgetInr: Math.round(defaultBudget * 1.15),
            diet: 'Flexible' as const,
            pace: 'Relaxed' as const,
            interests: ['Culture', 'Food', 'Photography'],
          },
        ]
      : []),
  ]);

  const [newName, setNewName] = useState('');
  const [newBudget, setNewBudget] = useState(String(defaultBudget));
  const [newDiet, setNewDiet] = useState<DietPreference | 'Flexible'>('Flexible');
  const [newPace, setNewPace] = useState<'Relaxed' | 'Balanced' | 'Packed'>('Balanced');
  const [newInterests, setNewInterests] = useState<string[]>(['Nature', 'Culture']);
  const [appliedMsg, setAppliedMsg] = useState(false);

  const compromise = useMemo(() => computeGroupCompromise(members, trip), [members, trip]);

  function toggleNewInterest(tag: string) {
    setNewInterests((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag].slice(0, 5)
    );
  }

  function toggleMemberInterest(memberId: string, tag: string) {
    setAppliedMsg(false);
    setMembers((prev) =>
      prev.map((m) => {
        if (m.id !== memberId) return m;
        const exists = m.interests.includes(tag);
        const nextInterests = exists
          ? m.interests.filter((i) => i !== tag)
          : [...m.interests, tag].slice(0, 5);
        return { ...m, interests: nextInterests.length > 0 ? nextInterests : [tag] };
      })
    );
  }

  function handleAddMember(e: React.FormEvent) {
    e.preventDefault();
    const label = newName.trim() || `Traveller ${members.length + 1}`;
    const budget = Math.max(3000, Number(newBudget) || defaultBudget);
    setMembers((prev) => [
      ...prev,
      {
        id: `m-${Date.now()}`,
        name: label,
        maxBudgetInr: budget,
        diet: newDiet,
        pace: newPace,
        interests: newInterests.length > 0 ? newInterests : ['Nature'],
      },
    ]);
    setNewName('');
    setAppliedMsg(false);
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Balanced Group Recommendation Hero */}
      <section className="bg-light-surface-container-lowest border border-light-primary/40 rounded-2xl p-6 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-light-on-surface">
              Group Travel Coordinator ({members.length}{' '}
              {members.length === 1 ? 'Traveller' : 'Travellers'})
            </h2>
            <p className="text-xs text-light-on-surface-variant mt-0.5">
              Collect preferences and budgets from everyone in your group to find shared interests and generate a fair, balanced compromise.
            </p>
          </div>
          {onApplyGroupRecommendation && (
            <button
              type="button"
              onClick={() => {
                onApplyGroupRecommendation({
                  budgetTier: compromise.recommendedStayTier,
                  diet: compromise.recommendedDietPolicy.toLowerCase().includes('vegetarian priority')
                    ? 'Veg'
                    : trip.diet,
                });
                setAppliedMsg(true);
              }}
              className="px-4 py-2 rounded-md bg-light-primary text-light-on-primary text-xs font-semibold hover:bg-light-primary-container whitespace-nowrap shrink-0"
            >
              {appliedMsg ? 'Applied to Trip Plan' : 'Apply Group Balance to Trip'}
            </button>
          )}
        </div>

        <p className="text-sm font-medium text-light-on-surface bg-primary-95/45 rounded-xl px-4 py-3 leading-relaxed">
          {compromise.compromiseSummary}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl bg-light-surface-container-low flex flex-col gap-1">
            <span className="text-xs text-light-on-surface-variant">Safe Group Cap / Person</span>
            <p className="font-mono text-base font-bold text-light-primary tabular-nums">
              {formatInr(compromise.recommendedBudgetCapInr)}
            </p>
            <span className="text-[11px] text-light-on-surface-variant tabular-nums">
              Median: {formatInr(compromise.medianBudgetInr)}
            </span>
          </div>

          <div className="p-4 rounded-xl bg-light-surface-container-low flex flex-col gap-1">
            <span className="text-xs text-light-on-surface-variant">Common Interests</span>
            <p className="text-sm font-semibold text-light-on-surface">
              {compromise.commonInterests.join(', ') || 'Balanced mix'}
            </p>
            <span className="text-[11px] text-light-on-surface-variant">Highest group overlap</span>
          </div>

          <div className="p-4 rounded-xl bg-light-surface-container-low flex flex-col gap-1">
            <span className="text-xs text-light-on-surface-variant">Recommended Stay &amp; Pace</span>
            <p className="text-sm font-semibold text-light-on-surface">
              {compromise.recommendedStayTier} · {compromise.recommendedPace}
            </p>
            <span className="text-[11px] text-light-on-surface-variant">Balances comfort &amp; energy</span>
          </div>

          <div className="p-4 rounded-xl bg-light-surface-container-low flex flex-col gap-1">
            <span className="text-xs text-light-on-surface-variant">Dietary Coordination</span>
            <p className="text-xs font-medium text-light-on-surface leading-snug">
              {compromise.recommendedDietPolicy}
            </p>
          </div>
        </div>

        {compromise.conflicts.length > 0 && (
          <div className="p-4 rounded-xl bg-secondary-95/70 flex flex-col gap-1 text-xs">
            <strong className="text-light-secondary">Trade-offs &amp; Conflict Resolution</strong>
            <ul className="list-disc pl-5 text-light-on-surface-variant space-y-0.5">
              {compromise.conflicts.map((c, idx) => (
                <li key={idx}>{c}</li>
              ))}
            </ul>
          </div>
        )}

        {(compromise.matchedAttractions.length > 0 || compromise.matchedDishes.length > 0) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-light-outline-variant/40 text-xs">
            <div>
              <strong className="text-light-on-surface block mb-1">
                Top Shared Attractions from Your Plan
              </strong>
              <p className="text-light-on-surface-variant">
                {compromise.matchedAttractions.join(' · ')}
              </p>
            </div>
            <div>
              <strong className="text-light-on-surface block mb-1">
                Group-Friendly Food Picks
              </strong>
              <p className="text-light-on-surface-variant">
                {compromise.matchedDishes.join(' · ') || 'See Food tab for regional picks'}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Member Cards + Add Member Form */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4">
          {members.map((member) => (
            <article
              key={member.id}
              className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col gap-3"
            >
              <div className="flex items-center justify-between gap-2">
                <input
                  type="text"
                  aria-label="Traveller name"
                  value={member.name}
                  onChange={(e) =>
                    setMembers((prev) =>
                      prev.map((m) => (m.id === member.id ? { ...m, name: e.target.value } : m))
                    )
                  }
                  className="text-sm font-semibold text-light-on-surface bg-transparent border-b border-transparent focus:border-light-primary focus:outline-none w-40"
                />
                {members.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setMembers((prev) => prev.filter((m) => m.id !== member.id))}
                    className="text-xs font-semibold text-light-error hover:underline"
                  >
                    Remove
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs">
                <label className="flex flex-col gap-1">
                  <span className="text-light-on-surface-variant">Max Budget</span>
                  <input
                    type="number"
                    min={2000}
                    step={1000}
                    value={member.maxBudgetInr}
                    onChange={(e) =>
                      setMembers((prev) =>
                        prev.map((m) =>
                          m.id === member.id
                            ? { ...m, maxBudgetInr: Math.max(0, Number(e.target.value) || 0) }
                            : m
                        )
                      )
                    }
                    className="px-2 py-1 rounded border border-light-outline-variant font-mono text-xs tabular-nums"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-light-on-surface-variant">Diet</span>
                  <select
                    value={member.diet}
                    onChange={(e) =>
                      setMembers((prev) =>
                        prev.map((m) =>
                          m.id === member.id
                            ? { ...m, diet: e.target.value as DietPreference | 'Flexible' }
                            : m
                        )
                      )
                    }
                    className="px-2 py-1 rounded border border-light-outline-variant text-xs"
                  >
                    <option value="Flexible">Flexible</option>
                    <option value="Veg">Veg</option>
                    <option value="Non-veg">Non-veg</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-light-on-surface-variant">Pace</span>
                  <select
                    value={member.pace}
                    onChange={(e) =>
                      setMembers((prev) =>
                        prev.map((m) =>
                          m.id === member.id
                            ? { ...m, pace: e.target.value as 'Relaxed' | 'Balanced' | 'Packed' }
                            : m
                        )
                      )
                    }
                    className="px-2 py-1 rounded border border-light-outline-variant text-xs"
                  >
                    <option value="Relaxed">Relaxed</option>
                    <option value="Balanced">Balanced</option>
                    <option value="Packed">Packed</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-1">
                {INTEREST_CHOICES.map((tag) => {
                  const active = member.interests.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleMemberInterest(member.id, tag)}
                      className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors ${
                        active
                          ? 'bg-primary-95 text-light-primary border border-light-primary/40'
                          : 'bg-light-surface-container-low text-light-on-surface-variant'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </article>
          ))}
        </div>

        {/* Add Traveller Form */}
        <form
          onSubmit={handleAddMember}
          className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col gap-3"
        >
          <h3 className="text-sm font-semibold text-light-on-surface">Add Group Traveller</h3>
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium text-light-on-surface-variant">Name / Role</span>
            <input
              type="text"
              placeholder={`e.g. Traveller ${members.length + 1}`}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="px-3 py-2 rounded-md border border-light-outline-variant text-xs"
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-light-on-surface-variant">Max Budget (INR)</span>
              <input
                type="number"
                min={2000}
                step={1000}
                value={newBudget}
                onChange={(e) => setNewBudget(e.target.value)}
                className="px-3 py-2 rounded-md border border-light-outline-variant font-mono text-xs tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-light-on-surface-variant">Diet</span>
              <select
                value={newDiet}
                onChange={(e) => setNewDiet(e.target.value as DietPreference | 'Flexible')}
                className="px-2.5 py-2 rounded-md border border-light-outline-variant text-xs"
              >
                <option value="Flexible">Flexible</option>
                <option value="Veg">Veg</option>
                <option value="Non-veg">Non-veg</option>
              </select>
            </label>
          </div>
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium text-light-on-surface-variant">Daily Pace</span>
            <select
              value={newPace}
              onChange={(e) => setNewPace(e.target.value as 'Relaxed' | 'Balanced' | 'Packed')}
              className="px-2.5 py-2 rounded-md border border-light-outline-variant text-xs"
            >
              <option value="Relaxed">Relaxed</option>
              <option value="Balanced">Balanced</option>
              <option value="Packed">Packed</option>
            </select>
          </label>
          <div className="flex flex-col gap-1.5 text-xs">
            <span className="font-medium text-light-on-surface-variant">Interests</span>
            <div className="flex flex-wrap gap-1.5">
              {INTEREST_CHOICES.map((tag) => {
                const active = newInterests.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleNewInterest(tag)}
                    className={`px-2 py-1 rounded text-[11px] font-semibold ${
                      active
                        ? 'bg-light-primary text-light-on-primary'
                        : 'bg-light-surface-container-low text-light-on-surface-variant'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>
          <button
            type="submit"
            className="mt-1 px-4 py-2 rounded-md bg-light-secondary text-light-on-secondary text-xs font-semibold hover:bg-light-secondary-container hover:text-light-on-secondary-container transition-colors"
          >
            Add Traveller to Group
          </button>
        </form>
      </div>
    </div>
  );
}
