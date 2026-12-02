import {useEffect, useState, type FormEvent} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Loader2,
  MailCheck,
  Monitor,
  Moon,
  Sun,
} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {useTheme} from '../contexts/ThemeContext';
import {useToast} from '../contexts/ToastContext';
import {
  evaluatePasswordStrength,
  validateConfirmPassword,
  validateEmail,
} from '../lib/validation';
import {PasswordStrengthMeter} from '../components/PasswordStrengthMeter';

export type AuthMode = 'login' | 'signup' | 'forgot';

export function AuthPage({mode}: {mode: AuthMode}) {
  const navigate = useNavigate();
  const {signIn, signUp, resendConfirmation, requestPasswordReset} = useAuth();
  const {preference, cycleTheme} = useTheme();
  const {addToast} = useToast();

  useEffect(() => {
    const prefix =
      mode === 'signup' ? 'Create account' : mode === 'forgot' ? 'Reset password' : 'Sign in';
    document.title = `${prefix} — Bizora`;
  }, [mode]);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [resetSentTo, setResetSentTo] = useState<string | null>(null);

  const validateForm = (): boolean => {
    const nextErrors: Record<string, string> = {};

    const emailErr = validateEmail(email);
    if (emailErr) nextErrors.email = emailErr;

    if (mode === 'signup') {
      if (!fullName.trim() || fullName.trim().length < 2) {
        nextErrors.fullName = 'Full name must be at least 2 characters.';
      }
      const strength = evaluatePasswordStrength(password);
      if (!strength.isValid) {
        nextErrors.password =
          'Password must be 8+ characters and include uppercase, lowercase, and a number.';
      }
      const confirmErr = validateConfirmPassword(password, confirmPassword);
      if (confirmErr) nextErrors.confirmPassword = confirmErr;
    }

    if (mode === 'login') {
      if (!password) nextErrors.password = 'Password is required.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!validateForm()) return;

    setSubmitting(true);

    if (mode === 'login') {
      const {error} = await signIn({email, password});
      setSubmitting(false);
      if (error) {
        setFormError(error);
        addToast({type: 'error', title: 'Sign in failed', description: error});
        return;
      }
      addToast({type: 'success', title: 'Signed in successfully'});
      navigate('/dashboard', {replace: true});
      return;
    }

    if (mode === 'signup') {
      const {emailConfirmationRequired, error} = await signUp({
        email,
        password,
        fullName,
      });
      setSubmitting(false);

      if (error) {
        setFormError(error);
        addToast({type: 'error', title: 'Sign up failed', description: error});
        return;
      }

      if (emailConfirmationRequired) {
        setConfirmationEmail(email.trim());
        addToast({
          type: 'info',
          title: 'Confirm your email',
          description: 'Check your inbox to verify your account before signing in.',
        });
        return;
      }

      addToast({type: 'success', title: 'Account created'});
      navigate('/onboarding', {replace: true});
      return;
    }

    // mode === 'forgot'
    const {error} = await requestPasswordReset(email);
    setSubmitting(false);
    if (error) {
      setFormError(error);
      addToast({type: 'error', title: 'Reset request failed', description: error});
      return;
    }
    setResetSentTo(email.trim());
    addToast({
      type: 'success',
      title: 'Recovery link sent',
      description: 'Check your email for password reset instructions.',
    });
  };

  const handleResendConfirmation = async () => {
    if (!confirmationEmail) return;
    setResending(true);
    const {error} = await resendConfirmation(confirmationEmail);
    setResending(false);
    if (error) {
      addToast({type: 'error', title: 'Could not resend email', description: error});
    } else {
      addToast({
        type: 'success',
        title: 'Confirmation email resent',
        description: `Sent to ${confirmationEmail}`,
      });
    }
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
            between multiple businesses with isolated ledgers and role-verified access.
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
            {confirmationEmail ? (
              <div className="space-y-5">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
                  <MailCheck className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                    Confirm your email address
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    We sent a verification link to{' '}
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {confirmationEmail}
                    </span>
                    . Open the link in your inbox to activate your account, then sign in.
                  </p>
                </div>
                <div className="flex flex-col gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleResendConfirmation}
                    disabled={resending}
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    {resending && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>Resend confirmation email</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmationEmail(null);
                      navigate('/login');
                    }}
                    className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                  >
                    Back to sign in
                  </button>
                </div>
              </div>
            ) : resetSentTo ? (
              <div className="space-y-5">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                  <MailCheck className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                    Check your inbox
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    If an account exists for{' '}
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {resetSentTo}
                    </span>
                    , we have sent a password recovery link.
                  </p>
                </div>
                <Link
                  to="/login"
                  onClick={() => setResetSentTo(null)}
                  className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-indigo-700"
                >
                  Return to sign in
                </Link>
              </div>
            ) : (
              <>
                <div className="mb-6">
                  {mode === 'forgot' && (
                    <Link
                      to="/login"
                      className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>Back to sign in</span>
                    </Link>
                  )}
                  <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                    {mode === 'login' && 'Sign in to Bizora'}
                    {mode === 'signup' && 'Create your owner account'}
                    {mode === 'forgot' && 'Reset your password'}
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    {mode === 'login' && 'Access your businesses and financial overview.'}
                    {mode === 'signup' && 'Set up your profile and first business workspace.'}
                    {mode === 'forgot' &&
                      'Enter your account email and we will send a recovery link.'}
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

                <form onSubmit={handleSubmit} noValidate className="space-y-4">
                  {mode === 'signup' && (
                    <div>
                      <label
                        htmlFor="auth-full-name"
                        className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                      >
                        Full name
                      </label>
                      <input
                        id="auth-full-name"
                        type="text"
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => {
                          setFullName(e.target.value);
                          setErrors((prev) => ({...prev, fullName: ''}));
                        }}
                        placeholder="Aarav Sharma"
                        aria-invalid={Boolean(errors.fullName)}
                        className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-2 focus:outline-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                      {errors.fullName && (
                        <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                          {errors.fullName}
                        </p>
                      )}
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="auth-email"
                      className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                    >
                      Email address
                    </label>
                    <input
                      id="auth-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setErrors((prev) => ({...prev, email: ''}));
                      }}
                      placeholder="owner@company.com"
                      aria-invalid={Boolean(errors.email)}
                      className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-2 focus:outline-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                    {errors.email && (
                      <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                        {errors.email}
                      </p>
                    )}
                  </div>

                  {mode !== 'forgot' && (
                    <div>
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="auth-password"
                          className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                        >
                          Password
                        </label>
                        {mode === 'login' && (
                          <Link
                            to="/forgot-password"
                            className="text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300"
                          >
                            Forgot password?
                          </Link>
                        )}
                      </div>
                      <div className="relative mt-1.5">
                        <input
                          id="auth-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            setErrors((prev) => ({...prev, password: ''}));
                          }}
                          placeholder="••••••••"
                          aria-invalid={Boolean(errors.password)}
                          className="min-h-11 w-full rounded-lg border border-slate-200 bg-white py-2 pr-11 pl-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-2 focus:outline-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                      {errors.password && (
                        <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                          {errors.password}
                        </p>
                      )}
                      {mode === 'signup' && password.length > 0 && (
                        <PasswordStrengthMeter password={password} />
                      )}
                    </div>
                  )}

                  {mode === 'signup' && (
                    <div>
                      <label
                        htmlFor="auth-confirm-password"
                        className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                      >
                        Confirm password
                      </label>
                      <input
                        id="auth-confirm-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value);
                          setErrors((prev) => ({...prev, confirmPassword: ''}));
                        }}
                        placeholder="••••••••"
                        aria-invalid={Boolean(errors.confirmPassword)}
                        className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-2 focus:outline-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                      {errors.confirmPassword && (
                        <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                          {errors.confirmPassword}
                        </p>
                      )}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="mt-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60"
                  >
                    {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>
                      {mode === 'login' && 'Sign in'}
                      {mode === 'signup' && 'Create account'}
                      {mode === 'forgot' && 'Send recovery link'}
                    </span>
                  </button>
                </form>

                {mode !== 'forgot' && (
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
                )}
              </>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
