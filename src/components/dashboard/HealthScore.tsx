import {Link} from 'react-router-dom';
import type {BusinessHealthAssessment} from '../../lib/dashboardMetrics';

export function HealthScore({assessment}: {assessment: BusinessHealthAssessment}) {
  const score = assessment.score ?? 0;
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = assessment.hasData
    ? circumference - (Math.min(100, Math.max(0, score)) / 100) * circumference
    : circumference;

  const ringColor = !assessment.hasData
    ? 'rgba(159, 184, 174, 0.35)'
    : score >= 80
      ? '#84E01A'
      : score >= 55
        ? '#F5B301'
        : '#FF5C7A';

  return (
    <div className="bizora-card bizora-card-hover flex h-full flex-col justify-between p-5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-semibold text-[var(--text)]">
            Business Health Score
          </h3>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            {assessment.statusLabel}
          </p>
        </div>
      </div>

      <div className="my-4 flex items-center gap-4">
        <div className="relative h-24 w-24 shrink-0">
          <svg viewBox="0 0 96 96" className="h-full w-full -rotate-90">
            <circle
              cx="48"
              cy="48"
              r={radius}
              fill="none"
              stroke="var(--border)"
              strokeWidth="8"
            />
            <circle
              cx="48"
              cy="48"
              r={radius}
              fill="none"
              stroke={ringColor}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className="transition-all duration-500"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-display text-xl font-bold text-[var(--text)] tabular-nums">
              {assessment.hasData ? score : '—'}
            </span>
            {assessment.hasData && (
              <span className="text-[10px] font-medium text-[var(--text-muted)]">
                / 100
              </span>
            )}
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="text-xs leading-relaxed text-[var(--text-muted)]">
            {assessment.summary}
          </p>
          {assessment.factors.length > 0 && (
            <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1 text-[11px] text-[var(--text)]">
              {assessment.factors.map((f) => (
                <span key={f.label} className="tabular-nums">
                  <span className="text-[var(--text-muted)]">{f.label}: </span>
                  <span className="font-semibold">{f.value}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {!assessment.hasData && (
        <Link
          to="/products"
          className="bizora-btn-secondary inline-flex min-h-8 items-center justify-center border-[var(--accent-border)] px-3 py-1.5 text-xs font-semibold text-[#0B3B2E] hover:bg-[var(--accent)] hover:text-[var(--accent-ink)] dark:text-[var(--accent)]"
        >
          Add First Product
        </Link>
      )}
    </div>
  );
}
