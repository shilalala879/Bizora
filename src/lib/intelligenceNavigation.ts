export interface IntelligenceBackTarget {
  useHistoryBack: boolean;
  targetPath: string;
  label: string;
}

const EXCLUDED_ORIGIN_PREFIXES = [
  '/intelligence',
  '/login',
  '/signup',
  '/onboarding',
] as const;

const EXACT_ROUTE_LABELS: Record<string, string> = {
  '/': 'Back to Dashboard',
  '/dashboard': 'Back to Dashboard',
  '/products': 'Back to Products',
  '/inventory': 'Back to Inventory',
  '/services': 'Back to Services',
  '/categories': 'Back to Categories',
  '/sales': 'Back to Sales',
  '/sales/new': 'Back to New Sale',
  '/purchases': 'Back to Purchases',
  '/purchases/new': 'Back to New Purchase',
  '/customers': 'Back to Customers',
  '/suppliers': 'Back to Suppliers',
  '/expenses': 'Back to Expenses',
  '/staff': 'Back to Staff',
  '/reports': 'Back to Financial Reports',
  '/gst-reports': 'Back to GST Reports',
  '/settings': 'Back to Settings',
  '/profile': 'Back to Profile',
};

export function extractValidOriginPath(locationState: unknown): string | null {
  if (!locationState || typeof locationState !== 'object') return null;
  const candidate = (locationState as {from?: unknown}).from;
  if (typeof candidate !== 'string') return null;
  const trimmed = candidate.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;

  const pathname = trimmed.split(/[?#]/)[0] || '/';
  for (const excluded of EXCLUDED_ORIGIN_PREFIXES) {
    if (pathname === excluded || pathname.startsWith(`${excluded}/`)) {
      return null;
    }
  }
  return trimmed;
}

export function getBackLabelForPath(path: string | null | undefined): string {
  if (!path) return 'Back to Dashboard';
  const pathname = path.split(/[?#]/)[0] || '/';
  const exact = EXACT_ROUTE_LABELS[pathname];
  if (exact) return exact;

  if (pathname.startsWith('/products/')) return 'Back to Product';
  if (pathname.startsWith('/sales/') && pathname.endsWith('/edit')) return 'Back to Edit Sale';
  if (pathname.startsWith('/sales/')) return 'Back to Sale';
  if (pathname.startsWith('/purchases/') && pathname.endsWith('/edit')) {
    return 'Back to Edit Purchase';
  }
  if (pathname.startsWith('/purchases/')) return 'Back to Purchase';
  if (pathname.startsWith('/customers/')) return 'Back to Customer';
  if (pathname.startsWith('/suppliers/')) return 'Back to Supplier';

  return 'Back to Dashboard';
}

export function getBrowserHistoryIdx(): number | null {
  if (typeof window === 'undefined') return null;
  const state = window.history.state as {idx?: unknown} | null;
  return typeof state?.idx === 'number' && Number.isFinite(state.idx) ? state.idx : null;
}

export function resolveIntelligenceBackTarget(params: {
  locationState: unknown;
  historyIdx: number | null;
}): IntelligenceBackTarget {
  const originPath = extractValidOriginPath(params.locationState);
  const hasAppHistory = typeof params.historyIdx === 'number' && params.historyIdx > 0;

  if (originPath) {
    return {
      useHistoryBack: hasAppHistory,
      targetPath: originPath,
      label: getBackLabelForPath(originPath),
    };
  }

  return {
    useHistoryBack: false,
    targetPath: '/dashboard',
    label: 'Back to Dashboard',
  };
}
