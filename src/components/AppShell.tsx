import type { ReactNode } from 'react';
import type { AuthUser } from '../lib/firebase';

export type AppRoute = 'explore' | 'discover' | 'plan' | 'results' | 'my-trips' | 'login';

interface AppShellProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  user: AuthUser | null;
  onSignOut: () => void;
  children: ReactNode;
}

const NAV_ITEMS: { id: Exclude<AppRoute, 'login'>; label: string; mobileLabel: string; icon: string }[] = [
  { id: 'explore', label: 'Explore', mobileLabel: 'Explore', icon: 'home' },
  { id: 'discover', label: 'Discover Destinations', mobileLabel: 'Discover', icon: 'travel_explore' },
  { id: 'plan', label: 'Plan Trip', mobileLabel: 'Plan', icon: 'edit_calendar' },
  { id: 'results', label: 'Simulation', mobileLabel: 'Results', icon: 'auto_awesome' },
  { id: 'my-trips', label: 'My Trips', mobileLabel: 'My Trips', icon: 'luggage' },
];

export function AppShell({ activeRoute, onNavigate, user, onSignOut, children }: AppShellProps) {
  return (
    <div className="flex min-h-screen bg-light-surface text-light-on-surface">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 h-screen bg-light-surface-container-lowest border-r border-light-outline-variant/60 justify-between p-6 sticky top-0">
        <div className="flex flex-col gap-8">
          <button
            type="button"
            onClick={() => onNavigate('explore')}
            className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded-md"
          >
            <span className="w-10 h-10 rounded-md bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-xl" aria-hidden="true">explore</span>
            </span>
            <div className="flex flex-col min-w-0">
              <span className="text-xl font-semibold text-light-on-surface leading-none whitespace-nowrap">
                TripSim
              </span>
              <span className="text-xs font-medium text-light-on-surface-variant mt-1 whitespace-nowrap">
                AI Travel Simulator
              </span>
            </div>
          </button>

          <nav aria-label="Primary navigation" className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const isActive = activeRoute === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex items-center gap-2.5 px-4 py-3 rounded-md text-sm font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                    isActive
                      ? 'bg-primary-95 text-light-primary'
                      : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
                  }`}
                >
                  <span
                    className={`material-symbols-outlined text-xl ${isActive ? 'material-symbols-filled' : ''}`}
                    aria-hidden="true"
                  >
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Account Section */}
        <div className="pt-4 border-t border-light-outline-variant/50">
          {user ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-full bg-primary-95 text-light-primary font-bold text-sm flex items-center justify-center shrink-0 uppercase">
                  {user.displayName.slice(0, 1) || user.username.slice(0, 1)}
                </span>
                <div className="flex flex-col min-w-0">
                  <span className="text-sm font-semibold text-light-on-surface truncate">
                    {user.displayName}
                  </span>
                  <span className="text-xs text-light-on-surface-variant truncate">
                    @{user.username}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low transition-colors"
              >
                <span className="material-symbols-outlined text-base" aria-hidden="true">
                  logout
                </span>
                <span>Sign Out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('login')}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-light-primary text-light-on-primary text-sm font-semibold hover:bg-light-primary-container transition-colors"
            >
              <span className="material-symbols-outlined text-lg" aria-hidden="true">
                login
              </span>
              <span>Sign In</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile Top Bar */}
        <header className="lg:hidden sticky top-0 z-30 bg-light-surface-container-lowest border-b border-light-outline-variant/60 px-4 py-3 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate('explore')}
            className="flex items-center gap-2 text-left whitespace-nowrap shrink-0"
          >
            <span className="w-8 h-8 rounded-md bg-light-primary text-light-on-primary flex items-center justify-center">
              <span className="material-symbols-outlined text-base" aria-hidden="true">explore</span>
            </span>
            <span className="text-base font-bold text-light-on-surface">TripSim</span>
          </button>

          {user ? (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-light-on-surface truncate max-w-[120px]">
                {user.displayName}
              </span>
              <button
                type="button"
                onClick={onSignOut}
                className="px-3 py-1.5 rounded-md border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low whitespace-nowrap shrink-0"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('login')}
              className="px-3.5 py-1.5 rounded-md bg-light-primary text-light-on-primary text-xs font-semibold hover:bg-light-primary-container whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
          )}
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 lg:py-8 pb-24 lg:pb-12 max-w-6xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-light-surface-container-lowest border-t border-light-outline-variant/60 px-2 py-1.5 grid grid-cols-5 gap-1"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-md transition-colors ${
                isActive ? 'text-light-primary' : 'text-light-on-surface-variant'
              }`}
            >
              <span
                className={`material-symbols-outlined text-xl ${isActive ? 'material-symbols-filled' : ''}`}
                aria-hidden="true"
              >
                {item.icon}
              </span>
              <span className="text-xs font-semibold whitespace-nowrap">{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
