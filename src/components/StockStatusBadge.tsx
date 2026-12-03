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
      <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
        ARCHIVED
      </span>
    );
  }

  const label = getStockStatusBadgeLabel(status);
  const toneClasses =
    status === 'out'
      ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300'
      : status === 'low'
        ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300'
        : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300';

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold tracking-wide ${toneClasses}`}
    >
      {label}
    </span>
  );
}
