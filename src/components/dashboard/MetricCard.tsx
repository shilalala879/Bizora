import {ArrowDownRight, ArrowUpRight, type LucideIcon} from 'lucide-react';

export function MetricCard({
  title,
  value,
  changePercent,
  invertTrendColor = false,
  comparisonText,
  icon: Icon,
  className = '',
}: {
  title: string;
  value: string;
  changePercent?: number | null;
  invertTrendColor?: boolean;
  comparisonText: string;
  icon?: LucideIcon;
  className?: string;
}) {
  const hasChange = typeof changePercent === 'number' && Number.isFinite(changePercent);
  const isUp = hasChange ? changePercent >= 0 : true;
  // For expenses, an increase is red (negative impact) unless invertTrendColor is false
  const isPositiveStyle = invertTrendColor ? !isUp : isUp;

  return (
    <div
      className={`bizora-card bizora-card-hover flex min-h-[156px] flex-col justify-between p-5 ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-[var(--text-muted)]">{title}</p>
        {Icon && (
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] text-[#0B3B2E] dark:text-[var(--accent)]">
            <Icon className="h-4 w-4" />
          </span>
        )}
      </div>

      <div className="mt-3">
        <p className="font-display text-2xl font-semibold tracking-tight text-[var(--text)] tabular-nums sm:text-[26px]">
          {value}
        </p>

        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          {hasChange && (
            <span
              className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                isPositiveStyle
                  ? 'bg-[var(--accent-soft)] text-[#0B3B2E] dark:text-[var(--positive)]'
                  : 'bg-rose-500/15 text-rose-700 dark:text-[var(--negative)]'
              }`}
            >
              {isUp ? (
                <ArrowUpRight className="h-3 w-3 shrink-0" />
              ) : (
                <ArrowDownRight className="h-3 w-3 shrink-0" />
              )}
              <span>{Math.abs(changePercent)}%</span>
            </span>
          )}
          <p className="truncate text-xs text-[var(--text-muted)]">{comparisonText}</p>
        </div>
      </div>
    </div>
  );
}
