import {useEffect, useState, type FormEvent} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {Eye, EyeOff, KeyRound, Loader2} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {useToast} from '../contexts/ToastContext';
import {supabase} from '../lib/supabase';
import {evaluatePasswordStrength, validateConfirmPassword} from '../lib/validation';
import {PasswordStrengthMeter} from '../components/PasswordStrengthMeter';

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const {session, loading, updatePassword, clearRecoveryMode} = useAuth();
  const {addToast} = useToast();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [exchangingToken, setExchangingToken] = useState(false);

  useEffect(() => {
    document.title = 'Set new password — Bizora';
  }, []);

  // Support PKCE ?code= recovery links if Supabase sends a code param
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    if (!code || !supabase) return;

    setExchangingToken(true);
    supabase.auth
      .exchangeCodeForSession(code)
      .then(({error}) => {
        if (error) {
          setFormError('Recovery link is invalid or expired. Please request a new reset email.');
        }
      })
      .finally(() => {
        setExchangingToken(false);
      });
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const nextErrors: Record<string, string> = {};
    const strength = evaluatePasswordStrength(password);
    if (!strength.isValid) {
      nextErrors.password =
        'Password must be 8+ characters and include uppercase, lowercase, and a number.';
    }
    const confirmErr = validateConfirmPassword(password, confirmPassword);
    if (confirmErr) nextErrors.confirmPassword = confirmErr;

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    const {error} = await updatePassword(password);
    setSubmitting(false);

    if (error) {
      setFormError(error);
      addToast({type: 'error', title: 'Password update failed', description: error});
      return;
    }

    clearRecoveryMode();
    addToast({
      type: 'success',
      title: 'Password updated',
      description: 'You can now continue to your workspace.',
    });
    navigate('/dashboard', {replace: true});
  };

  const isChecking = loading || exchangingToken;

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4 dark:border-slate-800 dark:bg-slate-900">
        <Link to="/login" className="font-display text-lg font-bold tracking-tight">
          Bizora
        </Link>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 items-center px-6 py-12">
        <div className="w-full rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-6 flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
            <KeyRound className="h-5 w-5" />
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Set a new password
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Choose a strong password for your Bizora owner account.
          </p>

          {isChecking ? (
            <div className="mt-6 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Verifying recovery session…</span>
            </div>
          ) : !session ? (
            <div className="mt-6 space-y-4">
              <div
                role="alert"
                className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200"
              >
                {formError ??
                  'No active recovery session was found. Your reset link may have expired.'}
              </div>
              <Link
                to="/forgot-password"
                className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                Request a new reset link
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
              {formError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200"
                >
                  {formError}
                </div>
              )}

              <div>
                <label
                  htmlFor="reset-password"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  New password
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="reset-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setErrors((prev) => ({...prev, password: ''}));
                    }}
                    placeholder="••••••••"
                    className="min-h-11 w-full rounded-lg border border-slate-200 bg-white py-2 pr-11 pl-3.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-2 focus:outline-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {errors.password && (
                  <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                    {errors.password}
                  </p>
                )}
                {password.length > 0 && <PasswordStrengthMeter password={password} />}
              </div>

              <div>
                <label
                  htmlFor="reset-confirm-password"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  Confirm new password
                </label>
                <input
                  id="reset-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    setErrors((prev) => ({...prev, confirmPassword: ''}));
                  }}
                  placeholder="••••••••"
                  className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-2 focus:outline-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                {errors.confirmPassword && (
                  <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                    {errors.confirmPassword}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Update password</span>
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
