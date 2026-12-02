import {Database, KeyRound, ShieldCheck, Sun, Moon, Monitor} from 'lucide-react';
import {useTheme} from '../contexts/ThemeContext';

export function SetupRequiredPage() {
  const {preference, cycleTheme} = useTheme();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4 dark:border-slate-800 dark:bg-slate-900">
        <span className="font-display text-lg font-bold tracking-tight">Bizora</span>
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

      <main className="mx-auto max-w-3xl px-6 py-16">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3 text-amber-600 dark:text-amber-400">
            <Database className="h-6 w-6 shrink-0" />
            <span className="text-sm font-medium">Supabase connection not yet configured</span>
          </div>

          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Connect your Supabase project to launch Bizora
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Bizora uses real Supabase Authentication, PostgreSQL Row Level Security, and Storage
            for avatars. Add your public Supabase environment variables and run the Phase 1 SQL
            migration to enable sign-up, onboarding, and multi-business switching.
          </p>

          <div className="mt-8 space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <KeyRound className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <span>1. Set environment variables</span>
              </div>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                Configure these variables in your environment or AI Studio Secrets panel (see{' '}
                <code className="font-mono text-slate-800 dark:text-slate-200">.env.example</code>):
              </p>
              <pre className="mt-3 overflow-x-auto rounded-lg border border-slate-200 bg-white p-3 font-mono text-xs text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
{`VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-public-anon-key`}
              </pre>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <span>2. Apply the idempotent Phase 1 migration</span>
              </div>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                Run{' '}
                <code className="font-mono text-slate-800 dark:text-slate-200">
                  supabase/migrations/001_phase1_init.sql
                </code>{' '}
                in your Supabase SQL Editor to provision{' '}
                <code className="font-mono">profiles</code>,{' '}
                <code className="font-mono">businesses</code>,{' '}
                <code className="font-mono">business_settings</code>, triggers, RLS policies, and
                the <code className="font-mono">avatars</code> bucket.
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
