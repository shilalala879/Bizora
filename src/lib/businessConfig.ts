import type {
  BusinessType,
  EnabledModules,
  GuidedOnboardingAnswers,
} from '../types/database';

export const BUSINESS_TYPES: readonly BusinessType[] = [
  'Retail',
  'Wholesale',
  'Manufacturing',
  'Restaurant and Food Business',
  'Online Store / E-commerce',
  'Service-Based Business',
  'Freelancing',
  'Home-Based Business',
  'Small Business',
  'Other',
] as const;

export interface CurrencyOption {
  code: string;
  symbol: string;
  label: string;
}

export const CURRENCIES: readonly CurrencyOption[] = [
  {code: 'INR', symbol: '₹', label: 'Indian Rupee (INR ₹)'},
  {code: 'USD', symbol: '$', label: 'US Dollar (USD $)'},
  {code: 'EUR', symbol: '€', label: 'Euro (EUR €)'},
  {code: 'GBP', symbol: '£', label: 'British Pound (GBP £)'},
  {code: 'AED', symbol: 'د.إ', label: 'UAE Dirham (AED د.إ)'},
  {code: 'SGD', symbol: 'S$', label: 'Singapore Dollar (SGD S$)'},
  {code: 'AUD', symbol: 'A$', label: 'Australian Dollar (AUD A$)'},
  {code: 'CAD', symbol: 'C$', label: 'Canadian Dollar (CAD C$)'},
] as const;

export const COUNTRIES: readonly string[] = [
  'India',
  'United States',
  'United Kingdom',
  'United Arab Emirates',
  'Singapore',
  'Australia',
  'Canada',
  'Germany',
  'Other',
] as const;

export const MONTHS: readonly {value: number; label: string}[] = [
  {value: 1, label: 'January'},
  {value: 2, label: 'February'},
  {value: 3, label: 'March'},
  {value: 4, label: 'April'},
  {value: 5, label: 'May'},
  {value: 6, label: 'June'},
  {value: 7, label: 'July'},
  {value: 8, label: 'August'},
  {value: 9, label: 'September'},
  {value: 10, label: 'October'},
  {value: 11, label: 'November'},
  {value: 12, label: 'December'},
] as const;

export const DEFAULT_ENABLED_MODULES: EnabledModules = {
  sales: true,
  expenses: true,
  inventory: false,
  services: false,
  customers: true,
  suppliers: false,
  staff: false,
  gst_reports: false,
};

export interface ModuleMetadata {
  key: keyof EnabledModules;
  label: string;
  description: string;
}

export const MODULE_CATALOG: readonly ModuleMetadata[] = [
  {
    key: 'sales',
    label: 'Sales & Invoicing',
    description: 'Track revenue, invoices, and customer payments.',
  },
  {
    key: 'expenses',
    label: 'Expenses & Bills',
    description: 'Record operating expenses, vendor bills, and payouts.',
  },
  {
    key: 'inventory',
    label: 'Inventory & Stock',
    description: 'Manage product SKUs, stock valuation, and low-stock alerts.',
  },
  {
    key: 'services',
    label: 'Services & Bookings',
    description: 'Manage service catalog, billable jobs, and engagements.',
  },
  {
    key: 'customers',
    label: 'Customers',
    description: 'Directory of buyers, balances, and payment history.',
  },
  {
    key: 'suppliers',
    label: 'Suppliers',
    description: 'Track purchase vendors, payables, and restock orders.',
  },
  {
    key: 'staff',
    label: 'Staff & Payroll',
    description: 'Manage team members, attendance, and payroll runs.',
  },
  {
    key: 'gst_reports',
    label: 'GST & Tax Reports',
    description: 'Tax summaries, GSTIN invoice compliance, and filing prep.',
  },
] as const;

export function deriveModulesFromGuidedAnswers(
  answers: GuidedOnboardingAnswers
): EnabledModules {
  const isProductHeavy =
    answers.sellsPhysicalProducts ||
    answers.businessType === 'Retail' ||
    answers.businessType === 'Wholesale' ||
    answers.businessType === 'Manufacturing' ||
    answers.businessType === 'Online Store / E-commerce';

  const isServiceHeavy =
    answers.offersServices ||
    answers.businessType === 'Service-Based Business' ||
    answers.businessType === 'Freelancing';

  const needsSuppliers =
    answers.sellsPhysicalProducts ||
    answers.businessType === 'Wholesale' ||
    answers.businessType === 'Manufacturing' ||
    answers.businessType === 'Restaurant and Food Business';

  return {
    sales: true,
    expenses: true,
    inventory: isProductHeavy,
    services: isServiceHeavy,
    customers: true,
    suppliers: needsSuppliers,
    staff: answers.hasEmployees,
    gst_reports: answers.gstRegistered,
  };
}

export function getCurrencySymbol(code: string): string {
  return CURRENCIES.find((c) => c.code === code)?.symbol ?? '₹';
}

export function formatCurrencyZero(symbol: string): string {
  return `${symbol}0.00`;
}
