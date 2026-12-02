import {Check, Circle} from 'lucide-react';
import {evaluatePasswordStrength} from '../lib/validation';

export function PasswordStrengthMeter({password}: {password: string}) {
  const result = evaluatePasswordStrength(password);
  const barColors = [
    'bg-slate-200 dark:bg-slate-800',
    'bg-rose-500',
    'bg-amber-500',
    'bg-sky-500',
    'bg-emerald-600',
  ];

  const labelTone =
    result.score <= 1
      ? 'text-rose-600 dark:text-rose-400'
      : result.score === 2
        ? 'text-amber-600 dark:text-amber-400'
        : result.score === 3
          ? 'text-sky-600 dark:text-sky-400'
          : 'text-emerald-600 dark:text-emerald-400';

  const items = [
    {ok: result.checks.minLength, text: 'At least 8 characters'},
    {ok: result.checks.hasUppercase && result.checks.hasLowercase, text: 'Upper and lowercase letters'},
    {ok: result.checks.hasNumber, text: 'At least one number'},
    {ok: result.checks.hasSpecial, text: 'Special character (recommended)'},
  ];

  return (
    <div className="mt-2.5 space-y-2" aria-live="polite">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-500 dark:text-slate-400">Password strength</span>
        <span className={`font-medium ${labelTone}`}>{result.label}</span>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {[1, 2, 3, 4].map((step) => (
          <div
            key={step}
            className={`h-1.5 rounded-full transition-colors ${
              result.score >= step
                ? barColors[result.score]
                : 'bg-slate-200 dark:bg-slate-800'
            }`}
          />
        ))}
      </div>
      <ul className="grid grid-cols-1 gap-1 pt-1 sm:grid-cols-2">
        {items.map((item) => (
          <li
            key={item.text}
            className={`flex items-center gap-1.5 text-xs ${
              item.ok
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {item.ok ? (
              <Check className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <Circle className="h-3 w-3 shrink-0 opacity-60" />
            )}
            <span>{item.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
