import { useState, type ReactNode } from 'react';
import {
  PREFERENCE_OPTIONS,
  type CostTransparencySpec,
  type SmartRecommendationCard,
} from '../../lib/tripRecommendations';
import type { AgentTabId, AgentsStateMap, PreferenceFocus } from '../../types/trip';

export function TabSkeleton({ label, columns = 3 }: { label: string; columns?: 2 | 3 }) {
  const gridCols =
    columns === 2 ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3';
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-live="polite">
      <div className="flex items-center gap-2.5 text-sm font-semibold text-light-primary">
        <span
          className="w-4 h-4 border-2 border-light-primary border-t-transparent rounded-full animate-spin shrink-0"
          aria-hidden="true"
        />
        <span>{label}</span>
      </div>
      <div className={`grid ${gridCols} gap-6`}>
        {[0, 1, 2].map((idx) => (
          <div
            key={idx}
            className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col gap-3 animate-pulse"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="h-4 w-2/3 bg-light-surface-container rounded" />
              <div className="h-3 w-14 bg-light-surface-container rounded" />
            </div>
            <div className="h-3 w-1/2 bg-light-surface-container rounded" />
            <div className="h-12 w-full bg-light-surface-container-low rounded" />
            <div className="h-4 w-1/3 bg-light-surface-container rounded mt-1" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function TabErrorOrEmpty({
  title,
  message,
  onRetry,
  retryLabel = 'Try Again',
  alternatives,
}: {
  title: string;
  message: string;
  onRetry: () => void;
  retryLabel?: string;
  alternatives?: { label: string; onClick: () => void }[];
}) {
  return (
    <div className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-8 flex flex-col items-center text-center gap-4">
      <span className="w-12 h-12 rounded-xl bg-secondary-95 text-light-secondary flex items-center justify-center">
        <span className="material-symbols-outlined text-2xl" aria-hidden="true">
          info
        </span>
      </span>
      <div className="max-w-lg flex flex-col gap-1">
        <h2 className="text-base font-semibold text-light-on-surface">{title}</h2>
        <p className="text-sm text-light-on-surface-variant leading-relaxed">{message}</p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-light-primary text-light-on-primary text-xs font-semibold hover:bg-light-primary-container transition-colors whitespace-nowrap shrink-0"
        >
          <span className="material-symbols-outlined text-base" aria-hidden="true">
            refresh
          </span>
          <span>{retryLabel}</span>
        </button>
        {alternatives?.map((alt) => (
          <button
            key={alt.label}
            type="button"
            onClick={alt.onClick}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface text-xs font-semibold hover:bg-light-surface-container-low transition-colors whitespace-nowrap shrink-0"
          >
            <span>{alt.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function AlternativesFallbackPanel({
  title,
  explanation,
  suggestions,
  onRetry,
  retryLabel,
}: {
  title: string;
  explanation: string;
  suggestions: { label: string; detail: string; actionLabel: string; onAction: () => void }[];
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <section className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-6 flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1 max-w-2xl">
          <h3 className="text-base font-semibold text-light-on-surface">{title}</h3>
          <p className="text-sm text-light-on-surface-variant leading-relaxed">{explanation}</p>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low whitespace-nowrap shrink-0"
          >
            <span className="material-symbols-outlined text-sm" aria-hidden="true">
              refresh
            </span>
            <span>{retryLabel || 'Check Again'}</span>
          </button>
        )}
      </div>

      {suggestions.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-3 border-t border-light-outline-variant/40">
          {suggestions.map((s) => (
            <div
              key={s.label}
              className="flex flex-col justify-between gap-2 p-4 rounded-lg bg-light-surface-container-low"
            >
              <div className="flex flex-col gap-1">
                <span className="text-sm font-semibold text-light-on-surface">{s.label}</span>
                <p className="text-xs text-light-on-surface-variant leading-relaxed">{s.detail}</p>
              </div>
              <button
                type="button"
                onClick={s.onAction}
                className="self-start text-xs font-semibold text-light-primary hover:underline whitespace-nowrap"
              >
                {s.actionLabel} →
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function VerificationLabel({
  status,
  sourceName,
  lastChecked,
}: {
  status?: string;
  sourceName?: string;
  lastChecked?: string;
}) {
  const normalized = (status || 'Estimated (AI estimate)').trim();
  const lower = normalized.toLowerCase();
  const icon = lower.includes('unavailable')
    ? 'block'
    : lower.includes('unverified')
    ? 'help_outline'
    : lower.includes('live') && !lower.includes('unconfirmed')
    ? 'verified'
    : 'analytics';

  const toneClass = lower.includes('unavailable')
    ? 'text-light-error'
    : lower.includes('unverified')
    ? 'text-light-secondary'
    : 'text-light-primary';

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-light-on-surface-variant">
      <span className={`inline-flex items-center gap-1 font-semibold ${toneClass}`}>
        <span className="material-symbols-outlined text-sm" aria-hidden="true">
          {icon}
        </span>
        <span>{normalized}</span>
      </span>
      {sourceName && (
        <>
          <span aria-hidden="true">·</span>
          <span>{sourceName}</span>
        </>
      )}
      {lastChecked && (
        <>
          <span aria-hidden="true">·</span>
          <span>Checked: {lastChecked}</span>
        </>
      )}
    </div>
  );
}

export function CostTransparencyMeta({
  spec,
  compact = false,
}: {
  spec: CostTransparencySpec;
  compact?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1 text-xs text-light-on-surface-variant">
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
        <span className="font-medium text-light-on-surface">{spec.scopeLabel}</span>
        <span aria-hidden="true">·</span>
        <span>{spec.cadenceLabel}</span>
        <span aria-hidden="true">·</span>
        <span className="font-semibold text-light-primary">{spec.reliabilityLabel}</span>
      </div>
      {!compact && (
        <div className="flex flex-col gap-0.5 text-xs leading-relaxed">
          <span>
            <strong className="text-light-on-surface">Includes:</strong> {spec.included}
          </span>
          <span>
            <strong className="text-light-on-surface">Excludes:</strong> {spec.excluded}
          </span>
        </div>
      )}
    </div>
  );
}

export function SmartRecommendationsGrid({
  heading = 'Smart Recommendations',
  cards,
  selectedValue,
  onSelectValue,
}: {
  heading?: string;
  cards: SmartRecommendationCard[];
  selectedValue?: string | null;
  onSelectValue?: (value: string) => void;
}) {
  if (cards.length === 0) return null;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold text-light-on-surface">{heading}</h2>
        <span className="text-xs text-light-on-surface-variant">
          Updates automatically based on your active preferences
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {cards.map((card) => {
          const isSelected = Boolean(
            selectedValue &&
              card.targetValue &&
              selectedValue.toLowerCase() === card.targetValue.toLowerCase()
          );
          const isBestOverall = card.badge.toLowerCase().includes('best overall');

          return (
            <article
              key={card.badge}
              className={`rounded-xl p-5 flex flex-col justify-between gap-3 transition-colors ${
                isSelected
                  ? 'bg-primary-95/35 border-2 border-light-primary'
                  : isBestOverall
                  ? 'bg-light-surface-container-lowest border border-light-primary/50 shadow-sm'
                  : 'bg-light-surface-container-lowest border border-light-outline-variant/60 shadow-sm'
              }`}
            >
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-xs font-semibold ${
                      card.badge.toLowerCase().includes('fastest')
                        ? 'text-light-secondary'
                        : 'text-light-primary'
                    }`}
                  >
                    {card.badge}
                  </span>
                  {isSelected && (
                    <span className="text-xs font-semibold text-light-primary whitespace-nowrap">
                      Selected
                    </span>
                  )}
                </div>

                <h3 className="text-base font-semibold text-light-on-surface text-balance">
                  {card.title}
                </h3>

                <p className="font-mono text-sm font-semibold text-light-on-surface tabular-nums">
                  {card.highlightValue}
                </p>

                <p className="text-xs text-light-on-surface-variant leading-relaxed">
                  {card.reason}
                </p>
              </div>

              {onSelectValue && card.targetValue && card.targetActionLabel && (
                <div className="pt-2 border-t border-light-outline-variant/40">
                  <button
                    type="button"
                    onClick={() => onSelectValue(card.targetValue!)}
                    className={`text-xs font-semibold whitespace-nowrap hover:underline ${
                      isSelected ? 'text-light-primary' : 'text-light-on-surface'
                    }`}
                  >
                    {isSelected ? 'Currently Selected in Trip Summary' : `${card.targetActionLabel} →`}
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function ExpandableDetails({
  summary = 'View More Details',
  children,
  defaultOpen = false,
}: {
  summary?: string;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="pt-2 border-t border-light-outline-variant/40">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1 text-xs font-semibold text-light-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded py-1"
      >
        <span>{open ? 'Hide Details' : summary}</span>
        <span className="material-symbols-outlined text-sm" aria-hidden="true">
          {open ? 'expand_less' : 'expand_more'}
        </span>
      </button>
      {open && (
        <div className="mt-2.5 flex flex-col gap-2 text-xs text-light-on-surface-variant leading-relaxed">
          {children}
        </div>
      )}
    </div>
  );
}

export function PersonalisationBar({
  preferences,
  onTogglePreference,
  onClearPreferences,
}: {
  preferences: PreferenceFocus[];
  onTogglePreference: (pref: PreferenceFocus) => void;
  onClearPreferences: () => void;
}) {
  return (
    <section
      aria-label="Personalise recommendations"
      className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl px-4 py-3.5 shadow-sm flex flex-col gap-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-base text-light-primary" aria-hidden="true">
            tune
          </span>
          <span className="text-xs font-semibold text-light-on-surface">
            Prioritise Your Trip Preferences
          </span>
          <span className="hidden sm:inline text-xs text-light-on-surface-variant">
            · Adjusts Smart Recommendations across sections immediately
          </span>
        </div>
        {preferences.length > 0 && (
          <button
            type="button"
            onClick={onClearPreferences}
            className="text-xs font-semibold text-light-secondary hover:underline whitespace-nowrap shrink-0"
          >
            Reset priorities
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {PREFERENCE_OPTIONS.map((opt) => {
          const active = preferences.includes(opt.id);
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={active}
              onClick={() => onTogglePreference(opt.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                active
                  ? 'bg-primary-95 border border-light-primary text-light-primary'
                  : 'bg-light-surface-container-low border border-transparent text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              <span className="material-symbols-outlined text-sm" aria-hidden="true">
                {opt.icon}
              </span>
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

const AGENT_DISPLAY_LABELS: { id: AgentTabId; label: string }[] = [
  { id: 'coordinator', label: 'Trip Overview' },
  { id: 'transport', label: 'Transportation' },
  { id: 'stay', label: 'Accommodation' },
  { id: 'food', label: 'Food' },
  { id: 'places', label: 'Attractions' },
  { id: 'itinerary', label: 'Itinerary' },
  { id: 'budget', label: 'Budget' },
];

export function AgentPreparationStatus({
  agentsState,
  onSelectTab,
  onRetryAgent,
}: {
  agentsState: AgentsStateMap;
  onSelectTab: (tab: AgentTabId) => void;
  onRetryAgent: (tab: AgentTabId) => void;
}) {
  const loadingSections = AGENT_DISPLAY_LABELS.filter(
    (item) => agentsState[item.id].status === 'loading'
  );
  const errorSections = AGENT_DISPLAY_LABELS.filter(
    (item) => agentsState[item.id].status === 'error'
  );

  if (loadingSections.length === 0 && errorSections.length === 0) {
    return null;
  }

  return (
    <section
      aria-live="polite"
      className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-xl p-4 shadow-sm flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-light-on-surface">
          {loadingSections.length > 0 ? (
            <>
              <span
                className="w-3.5 h-3.5 border-2 border-light-primary border-t-transparent rounded-full animate-spin shrink-0"
                aria-hidden="true"
              />
              <span>
                Currently preparing: {loadingSections.map((s) => s.label).join(', ')}
              </span>
            </>
          ) : (
            <>
              <span className="material-symbols-outlined text-base text-light-secondary" aria-hidden="true">
                warning_amber
              </span>
              <span>
                {errorSections.length}{' '}
                {errorSections.length === 1 ? 'section needs' : 'sections need'} attention
              </span>
            </>
          )}
        </div>
        <span className="text-xs text-light-on-surface-variant">
          Each planner loads independently — ready tabs can be explored right away
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 pt-2 border-t border-light-outline-variant/40">
        {AGENT_DISPLAY_LABELS.map((item) => {
          const st = agentsState[item.id];
          const isLoading = st.status === 'loading';
          const isError = st.status === 'error' || st.status === 'empty';

          return (
            <div
              key={item.id}
              className="flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg bg-light-surface-container-low text-xs"
            >
              <button
                type="button"
                onClick={() => onSelectTab(item.id)}
                className="font-medium text-light-on-surface hover:text-light-primary truncate text-left"
              >
                {item.label}
              </button>

              {isLoading ? (
                <span
                  className="w-3 h-3 border-2 border-light-primary border-t-transparent rounded-full animate-spin shrink-0"
                  aria-label={`${item.label} preparing`}
                />
              ) : isError ? (
                <button
                  type="button"
                  onClick={() => onRetryAgent(item.id)}
                  title={`Retry ${item.label}`}
                  className="text-light-secondary font-semibold hover:underline shrink-0"
                >
                  Retry
                </button>
              ) : (
                <span
                  className="material-symbols-outlined text-sm text-light-primary shrink-0"
                  aria-label={`${item.label} ready`}
                >
                  check_circle
                </span>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
