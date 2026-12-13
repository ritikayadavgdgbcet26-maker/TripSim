import { useState } from 'react';
import {
  isFirebaseConfigured,
  signInWithGoogle,
  type AuthUser,
} from '../lib/firebase';

interface LoginPageProps {
  onBackToExplore: () => void;
  onLoginSuccess: (user: AuthUser) => void;
}

function mapFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Google sign-in popup was closed before completing authentication.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Browser blocked the sign-in popup. Please allow popups for this site and try again.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This preview domain is not yet added to Firebase Authentication > Settings > Authorized domains in your Firebase Console.';
  }
  return err instanceof Error ? err.message : 'Firebase authentication failed. Please try again.';
}

export function LoginPage({ onBackToExplore, onLoginSuccess }: LoginPageProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleGoogleSignIn() {
    setError(null);
    setSubmitting(true);
    try {
      const user = await signInWithGoogle();
      onLoginSuccess(user);
    } catch (err) {
      setError(mapFirebaseAuthError(err));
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
          className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 sm:p-8 shadow-sm flex flex-col gap-6"
        >
          <div className="flex flex-col items-center text-center gap-2">
            <span className="w-14 h-14 rounded-xl bg-primary-95 text-light-primary flex items-center justify-center">
              <span className="material-symbols-outlined text-3xl" aria-hidden="true">
                travel_explore
              </span>
            </span>
            <h1
              id="auth-card-title"
              className="text-2xl font-bold text-light-on-surface tracking-tight"
            >
              Welcome to TripSim
            </h1>
            <p className="text-sm text-light-on-surface-variant">
              Sign in with Google to save simulated itineraries, compare budgets, and access your
              trips in Firebase.
            </p>
          </div>

          {!isFirebaseConfigured && (
            <div
              role="alert"
              className="rounded-xl bg-light-error-container text-light-on-error-container px-4 py-3 text-xs sm:text-sm font-medium"
            >
              Firebase configuration environment variables (<code className="font-mono">VITE_FIREBASE_*</code>) are not configured yet. Add them in Settings &gt; Secrets to enable sign-in.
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

          <button
            type="button"
            disabled={submitting || !isFirebaseConfigured}
            onClick={() => void handleGoogleSignIn()}
            className="w-full inline-flex items-center justify-center gap-3 px-6 py-3.5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface text-sm font-semibold hover:bg-light-surface-container-low transition-colors shadow-sm disabled:opacity-60"
          >
            <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
              />
            </svg>
            <span>{submitting ? 'Signing in...' : 'Continue with Google'}</span>
          </button>
        </section>
      </div>
    </div>
  );
}
