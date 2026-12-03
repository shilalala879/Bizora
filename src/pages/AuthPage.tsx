import {useEffect, useState} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {Loader2, Monitor, Moon, ShieldCheck, Sun} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {useTheme} from '../contexts/ThemeContext';
import {useToast} from '../contexts/ToastContext';

export type AuthMode = 'login' | 'signup';

export function AuthPage({mode}: {mode: AuthMode}) {
  const navigate = useNavigate();
  const {signInWithGoogle} = useAuth();
  const {preference, cycleTheme} = useTheme();
  const {addToast} = useToast();

  useEffect(() => {
    document.title = `${mode === 'signup' ? 'Create account' : 'Sign in'} — Bizora`;
  }, [mode]);

  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleGoogleSignIn = async () => {
    setFormError(null);
    setSubmitting(true);
    const {error} = await signInWithGoogle();
    setSubmitting(false);

    if (error) {
      setFormError(error);
      addToast({type: 'error', title: 'Sign in failed', description: error});
      return;
    }

    addToast({type: 'success', title: 'Signed in to Bizora'});
    navigate('/dashboard', {replace: true});
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4 dark:border-slate-800 dark:bg-slate-900">
        <Link
          to="/login"
          className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100"
        >
          Bizora
        </Link>
        <button
          type="button"
          onClick={cycleTheme}
          aria-label="Toggle color theme"
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          {preference === 'light' && <Sun className="h-4 w-4" />}
          {preference === 'dark' && <Moon className="h-4 w-4" />}
          {preference === 'system' && <Monitor className="h-4 w-4" />}
          <span className="capitalize">{preference}</span>
        </button>
      </header>

      <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 items-center gap-12 px-6 py-12 lg:grid-cols-12">
        <section className="hidden space-y-6 lg:col-span-6 lg:block">
          <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
            Your Business. Your Intelligence. Your Growth.
          </p>
          <h1 className="text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Run every business from one clear workspace
          </h1>
          <p className="max-w-lg text-base leading-relaxed text-slate-600 dark:text-slate-400">
            Configure your stores, services, currency, and tax preferences in minutes. Switch
            between multiple businesses with isolated ledgers and owner-verified access.
          </p>
          <div className="grid max-w-lg grid-cols-2 gap-4 pt-2">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Guided or manual setup
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Enable only the modules your business actually uses.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Multi-business ready
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Switch entities anytime with persistent scoped views.
              </p>
            </div>
          </div>
        </section>

        <section className="mx-auto w-full max-w-md lg:col-span-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-6">
              <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {mode === 'signup' ? 'Create your owner workspace' : 'Sign in to Bizora'}
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                {mode === 'signup'
                  ? 'Sign in with Google to set up your owner profile and first business.'
                  : 'Access your businesses, settings, and financial overview.'}
              </p>
            </div>

            {formError && (
              <div
                role="alert"
                className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200"
              >
                {formError}
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              disabled={submitting}
              className="inline-flex min-h-12 w-full items-center justify-center gap-3 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              {submitting ? (
                <Loader2 className="h-5 w-5 animate-spin text-indigo-600 dark:text-indigo-400" />
              ) : (
                <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
              )}
              <span>{submitting ? 'Signing in…' : 'Continue with Google'}</span>
            </button>

            <div className="mt-6 flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>
                Secured by Firebase Authentication and strict per-owner Firestore security rules.
              </span>
            </div>

            <p className="mt-6 text-center text-sm text-slate-600 dark:text-slate-400">
              {mode === 'login' ? (
                <>
                  New to Bizora?{' '}
                  <Link
                    to="/signup"
                    className="font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
                  >
                    Create an account
                  </Link>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <Link
                    to="/login"
                    className="font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
                  >
                    Sign in
                  </Link>
                </>
              )}
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
