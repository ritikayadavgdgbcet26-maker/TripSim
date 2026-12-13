import { useEffect, useMemo, useState } from 'react';
import {
  generateSmartPackingChecklist,
  loadSavedPackingState,
  savePackingState,
} from '../../lib/tripIntelligence';
import type {
  PackingChecklistItem,
  TripPlan,
  WeatherIntelResponse,
} from '../../types/trip';

interface SmartPackingPanelProps {
  trip: TripPlan;
  weather: WeatherIntelResponse | null;
  selectedStayName: string | null;
}

const CATEGORIES: PackingChecklistItem['category'][] = [
  'Documents & Essentials',
  'Clothing',
  'Weather Protection',
  'Activity & Stay Gear',
  'Health & Hygiene',
  'Tech & Power',
];

export function SmartPackingPanel({
  trip,
  weather,
  selectedStayName,
}: SmartPackingPanelProps) {
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});
  const [customItems, setCustomItems] = useState<PackingChecklistItem[]>([]);
  const [newItemText, setNewItemText] = useState('');
  const [newCategory, setNewCategory] =
    useState<PackingChecklistItem['category']>('Activity & Stay Gear');
  const [showUnpackedOnly, setShowUnpackedOnly] = useState(false);

  useEffect(() => {
    const saved = loadSavedPackingState(trip);
    setCheckedIds(saved.checkedIds);
    setCustomItems(saved.customItems);
  }, [trip]);

  const baseItems = useMemo(
    () => generateSmartPackingChecklist(trip, weather, selectedStayName),
    [trip, weather, selectedStayName]
  );

  const allItems = useMemo(
    () =>
      [...baseItems, ...customItems].map((item) => ({
        ...item,
        checked: Boolean(checkedIds[item.id]),
      })),
    [baseItems, customItems, checkedIds]
  );

  const packedCount = allItems.filter((i) => i.checked).length;

  function toggleItem(id: string) {
    const next = { ...checkedIds, [id]: !checkedIds[id] };
    setCheckedIds(next);
    savePackingState(trip, next, customItems);
  }

  function addCustomItem(e: React.FormEvent) {
    e.preventDefault();
    const label = newItemText.trim();
    if (!label) return;
    const item: PackingChecklistItem = {
      id: `custom-${Date.now()}`,
      category: newCategory,
      label,
      reason: 'Added manually to your trip checklist',
      checked: false,
      isCustom: true,
    };
    const nextCustom = [...customItems, item];
    setCustomItems(nextCustom);
    setNewItemText('');
    savePackingState(trip, checkedIds, nextCustom);
  }

  function removeCustomItem(id: string) {
    const nextCustom = customItems.filter((c) => c.id !== id);
    const nextChecked = { ...checkedIds };
    delete nextChecked[id];
    setCustomItems(nextCustom);
    setCheckedIds(nextChecked);
    savePackingState(trip, nextChecked, nextCustom);
  }

  function resetAll() {
    setCheckedIds({});
    savePackingState(trip, {}, customItems);
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-light-on-surface">
              Smart Packing Checklist
            </h2>
            <p className="text-xs text-light-on-surface-variant mt-0.5">
              Tailored for {trip.days} days in {trip.destination}, your planned activities ({trip.interests.join(', ') || 'General'}), {selectedStayName || `${trip.budgetTier} accommodation`}, and {weather?.liveForecastAvailable ? 'live weather data' : `${trip.month} regional climate`}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-xs font-semibold text-light-primary tabular-nums">
              {packedCount} / {allItems.length} packed
            </span>
            <button
              type="button"
              onClick={() => setShowUnpackedOnly((v) => !v)}
              className="px-3 py-1.5 rounded-md border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low whitespace-nowrap"
            >
              {showUnpackedOnly ? 'Show All Items' : 'Show Unpacked Only'}
            </button>
            {packedCount > 0 && (
              <button
                type="button"
                onClick={resetAll}
                className="text-xs font-semibold text-light-secondary hover:underline whitespace-nowrap"
              >
                Uncheck All
              </button>
            )}
          </div>
        </div>

        {/* Add Custom Item */}
        <form
          onSubmit={addCustomItem}
          className="flex flex-wrap items-center gap-2 pt-3 border-t border-light-outline-variant/40"
        >
          <input
            type="text"
            placeholder="Add custom packing item (e.g., DSLR tripod, trekking poles)..."
            value={newItemText}
            onChange={(e) => setNewItemText(e.target.value)}
            className="flex-1 min-w-[220px] px-3 py-2 rounded-md border border-light-outline-variant text-xs bg-light-surface-container-lowest"
          />
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as PackingChecklistItem['category'])}
            className="px-2.5 py-2 rounded-md border border-light-outline-variant text-xs bg-light-surface-container-lowest"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="px-4 py-2 rounded-md bg-light-primary text-light-on-primary text-xs font-semibold hover:bg-light-primary-container whitespace-nowrap shrink-0"
          >
            Add Item
          </button>
        </form>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {CATEGORIES.map((category) => {
          const catItems = allItems.filter(
            (i) => i.category === category && (!showUnpackedOnly || !i.checked)
          );
          if (catItems.length === 0) return null;
          return (
            <section
              key={category}
              className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col gap-3"
            >
              <h3 className="text-sm font-semibold text-light-on-surface border-b border-light-outline-variant/40 pb-2">
                {category}
              </h3>
              <ul className="flex flex-col gap-2">
                {catItems.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-start justify-between gap-2 text-xs p-2 rounded-lg hover:bg-light-surface-container-low transition-colors"
                  >
                    <label className="flex items-start gap-2.5 cursor-pointer flex-1">
                      <input
                        type="checkbox"
                        checked={item.checked}
                        onChange={() => toggleItem(item.id)}
                        className="mt-0.5 accent-light-primary w-4 h-4 shrink-0"
                      />
                      <span className="flex flex-col gap-0.5">
                        <span
                          className={`font-medium ${
                            item.checked
                              ? 'line-through text-light-on-surface-variant'
                              : 'text-light-on-surface'
                          }`}
                        >
                          {item.label}
                        </span>
                        <span className="text-[11px] text-light-on-surface-variant">
                          {item.reason}
                        </span>
                      </span>
                    </label>
                    {item.isCustom && (
                      <button
                        type="button"
                        onClick={() => removeCustomItem(item.id)}
                        className="text-[11px] font-semibold text-light-error hover:underline shrink-0"
                      >
                        Delete
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
