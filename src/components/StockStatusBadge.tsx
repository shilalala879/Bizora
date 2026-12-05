import type {StockStatus} from '../lib/inventoryMath';
import {getStockStatusBadgeLabel} from '../lib/stockAlertMath';

export function StockStatusBadge({
  status,
  archived = false,
}: {
  status: StockStatus;
  archived?: boolean;
}) {
  if (archived) {
    return (
      <span className="inline-flex items-center rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-semibold tracking-wide text-[var(--text-muted)]">
        ARCHIVED
      </span>
    );
  }

  const label = getStockStatusBadgeLabel(status);
  const toneClasses =
    status === 'out'
      ? 'border-rose-500/35 bg-rose-500/15 text-rose-700 shadow-[0_0_12px_-3px_rgba(255,92,122,0.38)] dark:text-[#FF5C7A] dark:shadow-[0_0_14px_-3px_rgba(255,92,122,0.45)]'
      : status === 'low'
        ? 'border-amber-500/40 bg-amber-500/15 text-amber-800 shadow-[0_0_12px_-3px_rgba(245,179,1,0.36)] dark:text-[#F5B301] dark:shadow-[0_0_14px_-3px_rgba(245,179,1,0.42)]'
        : 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[#0B3B2E] dark:text-[var(--accent)]';

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold tracking-wide ${toneClasses}`}
    >
      {label}
    </span>
  );
}
