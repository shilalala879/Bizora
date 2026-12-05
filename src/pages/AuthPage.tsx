import {useEffect, useState, type FormEvent} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Loader2,
  Monitor,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {useTheme} from '../contexts/ThemeContext';
import {useToast} from '../contexts/ToastContext';
import {evaluatePasswordStrength, validateEmail} from '../lib/validation';
import {BizoraLogo} from '../components/BizoraLogo';

export type AuthMode = 'login' | 'signup';

export function AuthPage({mode}: {mode: AuthMode}) {
  const navigate = useNavigate();
  const {signInWithGoogle, signInWithEmail, signUpWithEmail} = useAuth();
  const {preference, cycleTheme} = useTheme();
  const {addToast} = useToast();

  useEffect(() => {
    document.title = `${mode === 'signup' ? 'Create account' : 'Sign in'} — Bizora`;
  }, [mode]);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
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

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const emailErr = validateEmail(email);
    if (emailErr) {
      setFormError(emailErr);
      return;
    }

    if (mode === 'signup') {
      if (fullName.trim().length < 2) {
        setFormError('Please enter your full name (at least 2 characters).');
        return;
      }
      const strength = evaluatePasswordStrength(password);
      if (!strength.isValid) {
        setFormError(
          'Password must be at least 8 characters and include uppercase, lowercase, and a number.'
        );
        return;
      }
    } else if (!password) {
      setFormError('Password is required.');
      return;
    }

    setSubmitting(true);
    const {error} =
      mode === 'signup'
        ? await signUpWithEmail(fullName, email, password)
        : await signInWithEmail(email, password);
    setSubmitting(false);

    if (error) {
      setFormError(error);
      addToast({
        type: 'error',
        title: mode === 'signup' ? 'Account creation failed' : 'Sign in failed',
        description: error,
      });
      return;
    }

    addToast({
      type: 'success',
      title: mode === 'signup' ? 'Welcome to Bizora' : 'Signed in to Bizora',
    });
    navigate('/dashboard', {replace: true});
  };

  return (
    <div className="bizora-canvas flex min-h-screen flex-col text-[var(--text)]">
      <header className="bizora-shell-chrome flex items-center justify-between border-b border-[var(--border)] px-6 py-4">
        <div className="flex items-center gap-4">
          <Link to="/" className="shrink-0">
            <BizoraLogo tone="auto" size="md" />
          </Link>
          <Link
            to="/"
            className="hidden items-center gap-1 text-xs font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--accent-ink)] sm:inline-flex dark:hover:text-[var(--accent)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Home</span>
          </Link>
        </div>

        <button
          type="button"
          onClick={cycleTheme}
          aria-label="Toggle color theme"
          className="bizora-btn-secondary inline-flex min-h-10 items-center gap-2 px-3 py-2 text-xs font-medium"
        >
          {preference === 'light' && <Sun className="h-4 w-4" />}
          {preference === 'dark' && <Moon className="h-4 w-4 text-[var(--accent)]" />}
          {preference === 'system' && <Monitor className="h-4 w-4" />}
          <span className="capitalize">{preference}</span>
        </button>
      </header>

      <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 items-center gap-10 px-6 py-10 lg:grid-cols-12">
        {/* Left Deep Forest Green Showcase Panel */}
        <section className="bizora-hero-surface relative hidden overflow-hidden rounded-3xl p-8 text-white lg:col-span-6 lg:block">
          <div aria-hidden="true" className="bizora-hero-grid pointer-events-none absolute inset-0 opacity-65" />
          <div className="relative z-10 space-y-6">
            <p className="text-xs font-semibold tracking-wider text-[var(--accent)] uppercase">
              Your Business. Understood. Your Growth. Guided.
            </p>
            <h1 className="font-display text-3xl leading-tight font-semibold tracking-tight text-white xl:text-4xl">
              Run every business from one clear workspace
            </h1>
            <p className="max-w-lg text-sm leading-relaxed text-[#CFE0D8]">
              Configure your stores, services, currency (₹), and tax preferences in minutes. Switch
              between multiple businesses with isolated ledgers and owner-verified access.
            </p>

            <div className="grid grid-cols-2 gap-4 pt-2">
              <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-xs">
                <p className="text-sm font-semibold text-white">Guided or manual setup</p>
                <p className="mt-1 text-xs leading-relaxed text-[#CFE0D8]">
                  Enable only the modules your business actually uses.
                </p>
              </div>
              <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-xs">
                <p className="text-sm font-semibold text-white">Live financial clarity</p>
                <p className="mt-1 text-xs leading-relaxed text-[#CFE0D8]">
                  Every metric comes directly from your saved ledgers—never placeholder figures.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Right Authentication Card */}
        <section className="mx-auto w-full max-w-md lg:col-span-6">
          <div className="bizora-panel p-6 sm:p-8">
            <div className="mb-6">
              <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--text)]">
                {mode === 'signup' ? 'Create your owner workspace' : 'Sign in to Bizora'}
              </h2>
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                {mode === 'signup'
                  ? 'Sign up with Google or email to configure your first business.'
                  : 'Access your businesses, stock alerts, and financial overview.'}
              </p>
            </div>

            {formError && (
              <div
                role="alert"
                className="mb-5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs font-medium text-[var(--negative)]"
              >
                {formError}
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              disabled={submitting}
              className="bizora-btn-secondary inline-flex min-h-11 w-full items-center justify-center gap-3 px-4 py-2.5 text-sm font-semibold"
            >
              {submitting ? (
                <Loader2 className="h-5 w-5 animate-spin text-[var(--accent-ink)] dark:text-[var(--accent)]" />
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
              <span>Continue with Google</span>
            </button>

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-[var(--border)]" />
              <span className="text-[11px] font-medium text-[var(--text-muted)] uppercase">
                or with email
              </span>
              <div className="h-px flex-1 bg-[var(--border)]" />
            </div>

            <form onSubmit={handleEmailSubmit} noValidate className="space-y-4">
              {mode === 'signup' && (
                <div>
                  <label
                    htmlFor="auth-fullname"
                    className="block text-xs font-semibold text-[var(--text-soft)]"
                  >
                    Full name
                  </label>
                  <input
                    id="auth-fullname"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Rohan Kulkarni"
                    className="bizora-input mt-1.5 min-h-11 w-full px-3.5 py-2 text-sm"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-semibold text-[var(--text-soft)]"
                >
                  Work email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@business.in"
                  className="bizora-input mt-1.5 min-h-11 w-full px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-semibold text-[var(--text-soft)]"
                >
                  Password
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'Min 8 chars, Aa + number' : 'Enter your password'}
                    className="bizora-input min-h-11 w-full pr-10 pl-3.5 py-2 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-[var(--text-muted)] hover:text-[var(--text)]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="bizora-btn-primary inline-flex min-h-11 w-full items-center justify-center gap-2 px-4 py-2.5 text-sm disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{mode === 'signup' ? 'Create Account' : 'Sign In'}</span>
              </button>
            </form>

            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 text-xs text-[var(--text-muted)]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-ink)] dark:text-[var(--accent)]" />
              <span>
                Secured by Firebase Authentication and strict per-owner security rules.
              </span>
            </div>

            <p className="mt-5 text-center text-sm text-[var(--text-muted)]">
              {mode === 'login' ? (
                <>
                  New to Bizora?{' '}
                  <Link
                    to="/signup"
                    className="font-semibold text-[var(--accent-ink)] hover:underline dark:text-[var(--accent)]"
                  >
                    Create an account
                  </Link>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <Link
                    to="/login"
                    className="font-semibold text-[var(--accent-ink)] hover:underline dark:text-[var(--accent)]"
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
