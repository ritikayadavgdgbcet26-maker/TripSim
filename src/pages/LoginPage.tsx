import { useState, type FormEvent } from 'react';
import {
  isSupabaseConfigured,
  loginWithUsernamePassword,
  registerWithUsernamePassword,
  type AuthUser,
} from '../lib/supabase';

interface LoginPageProps {
  onBackToExplore: () => void;
  onLoginSuccess: (user: AuthUser) => void;
}

type AuthMode = 'login' | 'register';

function mapSupabaseAuthError(err: unknown): string {
  const rawMsg =
    err instanceof Error
      ? err.message
      : typeof (err as { message?: unknown })?.message === 'string'
      ? String((err as { message: string }).message)
      : 'Authentication failed. Please try again.';
  const lower = rawMsg.toLowerCase();

  if (lower.includes('invalid login credentials')) {
    return 'Incorrect username or password. Please check your credentials and try again.';
  }
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return 'This username is already taken. Please sign in or pick a different username.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Your Supabase project requires email confirmation. Go to Supabase Dashboard → Authentication → Providers → Email → turn OFF "Confirm email" and Save, then sign in.';
  }
  if (lower.includes('signups not allowed') || lower.includes('signup is disabled')) {
    return 'New account sign-ups are disabled in Supabase. Enable Email signups under Authentication → Providers → Email.';
  }
  if (lower.includes('password should be at least')) {
    return 'Password is too short. Please use at least 6 characters.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Too many attempts. Please wait a minute and try again.';
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'Network error while reaching Supabase. Verify VITE_SUPABASE_URL and your internet connection.';
  }
  return rawMsg;
}

export function LoginPage({ onBackToExplore, onLoginSuccess }: LoginPageProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!username.trim()) {
      setError('Please enter a username.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }
    if (mode === 'register') {
      if (password.length < 6) {
        setError('Password must be at least 6 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const user =
        mode === 'register'
          ? await registerWithUsernamePassword(username, password, displayName)
          : await loginWithUsernamePassword(username, password);
      onLoginSuccess(user);
    } catch (err) {
      setError(mapSupabaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-light-surface text-light-on-surface flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md flex flex-col gap-6">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBackToExplore}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-light-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
          >
            <span className="material-symbols-outlined text-lg" aria-hidden="true">
              arrow_back
            </span>
            <span>Back to Explore</span>
          </button>

          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-md bg-light-primary text-light-on-primary flex items-center justify-center">
              <span className="material-symbols-outlined text-base" aria-hidden="true">
                explore
              </span>
            </span>
            <span className="text-base font-bold text-light-on-surface">TripSim</span>
          </div>
        </div>

        <section
          aria-labelledby="auth-card-title"
          className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 sm:p-8 shadow-sm flex flex-col gap-5"
        >
          <div className="flex flex-col items-center text-center gap-2">
            <span className="w-14 h-14 rounded-xl bg-primary-95 text-light-primary flex items-center justify-center">
              <span className="material-symbols-outlined text-3xl" aria-hidden="true">
                person
              </span>
            </span>
            <h1
              id="auth-card-title"
              className="text-2xl font-bold text-light-on-surface tracking-tight"
            >
              {mode === 'login' ? 'Sign In to TripSim' : 'Create TripSim Account'}
            </h1>
            <p className="text-sm text-light-on-surface-variant">
              {mode === 'login'
                ? 'Sign in with your username and password to manage your saved trips.'
                : 'Create a username and password to store your simulated itineraries in Supabase.'}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Account mode"
            className="grid grid-cols-2 p-1 rounded-xl bg-light-surface-container-low border border-light-outline-variant/40"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => switchMode('login')}
              className={`py-2 text-sm font-semibold rounded-lg transition-colors ${
                mode === 'login'
                  ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => switchMode('register')}
              className={`py-2 text-sm font-semibold rounded-lg transition-colors ${
                mode === 'register'
                  ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              Create Account
            </button>
          </div>

          {!isSupabaseConfigured && (
            <div
              role="alert"
              className="rounded-xl bg-light-error-container text-light-on-error-container px-4 py-3 text-xs sm:text-sm font-medium"
            >
              Supabase environment variables (<code className="font-mono">VITE_SUPABASE_URL</code> and{' '}
              <code className="font-mono">VITE_SUPABASE_ANON_KEY</code>) are not configured yet. Add them in Vercel / Settings &gt; Secrets and redeploy.
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-light-error-container text-light-on-error-container px-4 py-3 text-xs sm:text-sm font-medium"
            >
              {error}
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="auth-username" className="text-xs font-semibold text-light-on-surface">
                Username
              </label>
              <input
                id="auth-username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. ritika_travels"
                className="w-full px-3.5 py-2.5 rounded-lg border border-light-outline-variant bg-light-surface text-sm text-light-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary"
              />
            </div>

            {mode === 'register' && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="auth-display-name" className="text-xs font-semibold text-light-on-surface">
                  Display Name (Optional)
                </label>
                <input
                  id="auth-display-name"
                  type="text"
                  autoComplete="name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Ritika Yadav"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-light-outline-variant bg-light-surface text-sm text-light-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary"
                />
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <label htmlFor="auth-password" className="text-xs font-semibold text-light-on-surface">
                Password
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'At least 6 characters' : 'Enter your password'}
                  className="w-full px-3.5 py-2.5 pr-10 rounded-lg border border-light-outline-variant bg-light-surface text-sm text-light-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-light-on-surface-variant hover:text-light-on-surface p-1"
                >
                  <span className="material-symbols-outlined text-lg" aria-hidden="true">
                    {showPassword ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
            </div>

            {mode === 'register' && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="auth-confirm-password" className="text-xs font-semibold text-light-on-surface">
                  Confirm Password
                </label>
                <input
                  id="auth-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-light-outline-variant bg-light-surface text-sm text-light-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !isSupabaseConfigured}
              className="mt-1 w-full inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-light-primary text-light-on-primary text-sm font-semibold hover:bg-light-primary-container transition-colors shadow-sm disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-lg" aria-hidden="true">
                {mode === 'login' ? 'login' : 'person_add'}
              </span>
              <span>
                {submitting
                  ? mode === 'login'
                    ? 'Signing in...'
                    : 'Creating account...'
                  : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account'}
              </span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
