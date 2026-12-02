import type {DateRangePreset, DateRangeValue} from '../types/database';

function toISODate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDisplayDate(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export const DATE_PRESETS: readonly {value: DateRangePreset; label: string}[] = [
  {value: 'today', label: 'Today'},
  {value: 'this_week', label: 'This week'},
  {value: 'this_month', label: 'This month'},
  {value: 'last_month', label: 'Last month'},
  {value: 'this_year', label: 'This year'},
  {value: 'custom', label: 'Custom range'},
] as const;

export function getDateRangeForPreset(
  preset: DateRangePreset,
  customStart?: string,
  customEnd?: string,
  referenceDate: Date = new Date()
): DateRangeValue {
  const today = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );

  switch (preset) {
    case 'today': {
      const iso = toISODate(today);
      return {
        preset,
        startDate: iso,
        endDate: iso,
        label: `Today (${formatDisplayDate(iso)})`,
      };
    }

    case 'this_week': {
      // Monday as start of week
      const dayOfWeek = today.getDay();
      const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
      const start = new Date(today);
      start.setDate(today.getDate() + diffToMonday);
      const startIso = toISODate(start);
      const endIso = toISODate(today);
      return {
        preset,
        startDate: startIso,
        endDate: endIso,
        label: `${formatDisplayDate(startIso)} – ${formatDisplayDate(endIso)}`,
      };
    }

    case 'this_month': {
      const start = new Date(today.getFullYear(), today.getMonth(), 1);
      const startIso = toISODate(start);
      const endIso = toISODate(today);
      return {
        preset,
        startDate: startIso,
        endDate: endIso,
        label: `${formatDisplayDate(startIso)} – ${formatDisplayDate(endIso)}`,
      };
    }

    case 'last_month': {
      const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const end = new Date(today.getFullYear(), today.getMonth(), 0);
      const startIso = toISODate(start);
      const endIso = toISODate(end);
      return {
        preset,
        startDate: startIso,
        endDate: endIso,
        label: `${formatDisplayDate(startIso)} – ${formatDisplayDate(endIso)}`,
      };
    }

    case 'this_year': {
      const start = new Date(today.getFullYear(), 0, 1);
      const startIso = toISODate(start);
      const endIso = toISODate(today);
      return {
        preset,
        startDate: startIso,
        endDate: endIso,
        label: `${formatDisplayDate(startIso)} – ${formatDisplayDate(endIso)}`,
      };
    }

    case 'custom': {
      const fallback = toISODate(today);
      const startIso = customStart || fallback;
      const endIso = customEnd && customEnd >= startIso ? customEnd : startIso;
      return {
        preset,
        startDate: startIso,
        endDate: endIso,
        label: `${formatDisplayDate(startIso)} – ${formatDisplayDate(endIso)}`,
      };
    }
  }
}
