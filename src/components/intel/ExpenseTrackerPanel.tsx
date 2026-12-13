import { useEffect, useMemo, useState } from 'react';
import {
  derivePlannedCategoryBudgets,
  loadSavedExpenses,
  saveExpenses,
} from '../../lib/tripIntelligence';
import {
  formatInr,
  type ExpenseCategory,
  type ExpenseEntry,
  type TripPlan,
} from '../../types/trip';

interface ExpenseTrackerPanelProps {
  trip: TripPlan;
}

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Transport',
  'Accommodation',
  'Food',
  'Attractions',
  'Local Transit',
  'Shopping & Misc',
];

export function ExpenseTrackerPanel({ trip }: ExpenseTrackerPanelProps) {
  const [expenses, setExpenses] = useState<ExpenseEntry[]>([]);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('Food');
  const [amount, setAmount] = useState('');
  const [dayNumber, setDayNumber] = useState(1);
  const [paidBy, setPaidBy] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setExpenses(loadSavedExpenses(trip));
  }, [trip]);

  const plannedByCategory = useMemo(() => derivePlannedCategoryBudgets(trip), [trip]);
  const plannedTotal = useMemo(
    () =>
      trip.totalBudgetInr ||
      trip.estimatedTotalInr ||
      Object.values(plannedByCategory).reduce((s, v) => s + v, 0),
    [trip, plannedByCategory]
  );

  const actualByCategory = useMemo(() => {
    const map: Record<ExpenseCategory, number> = {
      Transport: 0,
      Accommodation: 0,
      Food: 0,
      Attractions: 0,
      'Local Transit': 0,
      'Shopping & Misc': 0,
    };
    for (const e of expenses) {
      map[e.category] = (map[e.category] || 0) + e.amountInr;
    }
    return map;
  }, [expenses]);

  const totalSpent = useMemo(
    () => expenses.reduce((sum, e) => sum + e.amountInr, 0),
    [expenses]
  );
  const remaining = plannedTotal - totalSpent;

  function handleAddExpense(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const cleanTitle = title.trim();
    const numericAmount = Number(amount);
    if (!cleanTitle) {
      setFormError('Please enter a short description for this expense.');
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFormError('Amount must be greater than ₹0.');
      return;
    }

    const entry: ExpenseEntry = {
      id: `exp-${Date.now()}`,
      title: cleanTitle,
      category,
      amountInr: Math.round(numericAmount),
      dayNumber: Math.max(1, Math.min(trip.days, dayNumber)),
      paidBy: paidBy.trim() || undefined,
      createdAtMs: Date.now(),
    };
    const next = [entry, ...expenses];
    setExpenses(next);
    saveExpenses(trip, next);
    setTitle('');
    setAmount('');
    setPaidBy('');
  }

  function handleDeleteExpense(id: string) {
    const next = expenses.filter((e) => e.id !== id);
    setExpenses(next);
    saveExpenses(trip, next);
  }

  function handleClearAll() {
    setExpenses([]);
    saveExpenses(trip, []);
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Top KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col gap-1">
          <span className="text-xs text-light-on-surface-variant font-medium">
            Planned Total Budget (estimated)
          </span>
          <p className="font-mono text-xl font-bold text-light-on-surface tabular-nums">
            {formatInr(plannedTotal)}
          </p>
          <span className="text-xs text-light-on-surface-variant">
            {trip.days} days · {trip.travelers} {trip.travelers === 1 ? 'person' : 'people'}
          </span>
        </div>

        <div className="bg-light-surface-container-lowest border border-light-primary/50 rounded-xl p-5 shadow-sm flex flex-col gap-1">
          <span className="text-xs text-light-primary font-semibold">
            Actual Spend Recorded
          </span>
          <p className="font-mono text-xl font-bold text-light-primary tabular-nums">
            {formatInr(totalSpent)}
          </p>
          <span className="text-xs text-light-on-surface-variant tabular-nums">
            {expenses.length} {expenses.length === 1 ? 'entry' : 'entries'} ·{' '}
            {formatInr(Math.round(totalSpent / Math.max(1, trip.travelers)))}/person
          </span>
        </div>

        <div className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-5 shadow-sm flex flex-col gap-1">
          <span className="text-xs text-light-on-surface-variant font-medium">
            Remaining vs Planned Budget
          </span>
          <p
            className={`font-mono text-xl font-bold tabular-nums ${
              remaining < 0 ? 'text-light-error' : 'text-light-primary'
            }`}
          >
            {remaining < 0
              ? `-${formatInr(Math.abs(remaining))} Over`
              : `${formatInr(remaining)} Left`}
          </p>
          <span className="text-xs text-light-on-surface-variant">
            Saved automatically on this browser
          </span>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Manual Expense Entry Form */}
        <form
          onSubmit={handleAddExpense}
          className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col gap-3.5"
        >
          <div>
            <h2 className="text-base font-semibold text-light-on-surface">Log Actual Expense</h2>
            <p className="text-xs text-light-on-surface-variant mt-0.5">
              Record real bookings or daily spending in INR to track variance.
            </p>
          </div>

          {formError && (
            <p className="text-xs font-medium text-light-error bg-light-error-container/60 rounded-md px-3 py-2">
              {formError}
            </p>
          )}

          <label className="flex flex-col gap-1 text-xs font-semibold text-light-on-surface">
            <span>Expense Description</span>
            <input
              type="text"
              placeholder="e.g. Airport taxi, Dal Lake Shikara, Lunch"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="px-3 py-2 rounded-md border border-light-outline-variant text-xs font-normal"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-xs font-semibold text-light-on-surface">
              <span>Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                className="px-2.5 py-2 rounded-md border border-light-outline-variant text-xs font-normal"
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs font-semibold text-light-on-surface">
              <span>Amount (INR)</span>
              <input
                type="number"
                min={1}
                placeholder="1500"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="px-3 py-2 rounded-md border border-light-outline-variant font-mono text-xs tabular-nums font-normal"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-xs font-semibold text-light-on-surface">
              <span>Trip Day</span>
              <select
                value={dayNumber}
                onChange={(e) => setDayNumber(Number(e.target.value))}
                className="px-2.5 py-2 rounded-md border border-light-outline-variant text-xs font-normal"
              >
                {Array.from({ length: trip.days }, (_, idx) => idx + 1).map((d) => (
                  <option key={d} value={d}>
                    Day {d}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs font-semibold text-light-on-surface">
              <span>Paid By (Optional)</span>
              <input
                type="text"
                placeholder="e.g. Me"
                value={paidBy}
                onChange={(e) => setPaidBy(e.target.value)}
                className="px-3 py-2 rounded-md border border-light-outline-variant text-xs font-normal"
              />
            </label>
          </div>

          <button
            type="submit"
            className="mt-1 px-4 py-2.5 rounded-md bg-light-primary text-light-on-primary text-xs font-semibold hover:bg-light-primary-container transition-colors"
          >
            Add Expense
          </button>
        </form>

        {/* Planned vs Actual Category Breakdown & Ledger */}
        <div className="lg:col-span-2 flex flex-col gap-6">
          <section className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col gap-4">
            <h3 className="text-base font-semibold text-light-on-surface">
              Actual vs Planned Spend by Category
            </h3>
            <div className="flex flex-col gap-3">
              {EXPENSE_CATEGORIES.map((cat) => {
                const actual = actualByCategory[cat];
                const planned = plannedByCategory[cat] || 1;
                const pct = Math.min(100, Math.round((actual / planned) * 100));
                const over = actual > planned;
                return (
                  <div key={cat} className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-light-on-surface">{cat}</span>
                      <span className="font-mono tabular-nums text-light-on-surface-variant">
                        <strong className={over ? 'text-light-error' : 'text-light-primary'}>
                          {formatInr(actual)}
                        </strong>{' '}
                        / {formatInr(planned)} planned
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-light-surface-container-low overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          over ? 'bg-light-error' : 'bg-light-primary'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-light-on-surface">
                Expense Ledger ({expenses.length})
              </h3>
              {expenses.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="text-xs font-semibold text-light-error hover:underline"
                >
                  Clear All
                </button>
              )}
            </div>

            {expenses.length === 0 ? (
              <p className="text-xs text-light-on-surface-variant py-4 text-center">
                No actual expenses recorded yet. Add your first booking or meal spend using the form on the left.
              </p>
            ) : (
              <div className="w-full overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                      <th className="py-2 pr-3 font-semibold">Day</th>
                      <th className="py-2 pr-3 font-semibold">Item</th>
                      <th className="py-2 pr-3 font-semibold">Category</th>
                      <th className="py-2 pr-3 font-semibold text-right">Amount</th>
                      <th className="py-2 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant/40">
                    {expenses.map((exp) => (
                      <tr key={exp.id}>
                        <td className="py-2.5 pr-3 font-mono whitespace-nowrap">
                          Day {exp.dayNumber}
                        </td>
                        <td className="py-2.5 pr-3 font-medium text-light-on-surface">
                          {exp.title}
                          {exp.paidBy ? (
                            <span className="text-light-on-surface-variant font-normal">
                              {' '}
                              · Paid by {exp.paidBy}
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2.5 pr-3 text-light-on-surface-variant whitespace-nowrap">
                          {exp.category}
                        </td>
                        <td className="py-2.5 pr-3 font-mono font-semibold text-right tabular-nums whitespace-nowrap">
                          {formatInr(exp.amountInr)}
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteExpense(exp.id)}
                            className="text-light-error font-semibold hover:underline"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
