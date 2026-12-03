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

export interface StateCodeOption {
  code: string;
  name: string;
}

export const INDIAN_STATES: readonly StateCodeOption[] = [
  {code: '01', name: 'Jammu & Kashmir'},
  {code: '02', name: 'Himachal Pradesh'},
  {code: '03', name: 'Punjab'},
  {code: '04', name: 'Chandigarh'},
  {code: '05', name: 'Uttarakhand'},
  {code: '06', name: 'Haryana'},
  {code: '07', name: 'Delhi'},
  {code: '08', name: 'Rajasthan'},
  {code: '09', name: 'Uttar Pradesh'},
  {code: '10', name: 'Bihar'},
  {code: '11', name: 'Sikkim'},
  {code: '12', name: 'Arunachal Pradesh'},
  {code: '13', name: 'Nagaland'},
  {code: '14', name: 'Manipur'},
  {code: '15', name: 'Mizoram'},
  {code: '16', name: 'Tripura'},
  {code: '17', name: 'Meghalaya'},
  {code: '18', name: 'Assam'},
  {code: '19', name: 'West Bengal'},
  {code: '20', name: 'Jharkhand'},
  {code: '21', name: 'Odisha'},
  {code: '22', name: 'Chhattisgarh'},
  {code: '23', name: 'Madhya Pradesh'},
  {code: '24', name: 'Gujarat'},
  {code: '26', name: 'Dadra & Nagar Haveli and Daman & Diu'},
  {code: '27', name: 'Maharashtra'},
  {code: '29', name: 'Karnataka'},
  {code: '30', name: 'Goa'},
  {code: '31', name: 'Lakshadweep'},
  {code: '32', name: 'Kerala'},
  {code: '33', name: 'Tamil Nadu'},
  {code: '34', name: 'Puducherry'},
  {code: '35', name: 'Andaman & Nicobar Islands'},
  {code: '36', name: 'Telangana'},
  {code: '37', name: 'Andhra Pradesh'},
  {code: '38', name: 'Ladakh'},
] as const;

export function extractStateCodeFromGstin(gstin: string | null | undefined): string | null {
  if (!gstin) return null;
  const trimmed = gstin.trim().toUpperCase();
  if (/^[0-9]{2}/.test(trimmed)) {
    const code = trimmed.slice(0, 2);
    return INDIAN_STATES.some((s) => s.code === code) ? code : null;
  }
  return null;
}

export function getStateLabel(code: string | null | undefined): string {
  if (!code) return 'Not set';
  const match = INDIAN_STATES.find((s) => s.code === code);
  return match ? `${match.code} - ${match.name}` : code;
}

/**
 * Computes financial year label from YYYY-MM-DD date and business FY start month (1..12).
 * Example: April start (4), 2026-05-10 -> "2026-27"; 2026-02-10 -> "2025-26".
 * Example: January start (1), 2026-05-10 -> "2026".
 */
export function getFinancialYearLabel(dateStr: string, fyStartMonth: number): string {
  const parts = dateStr.split('-');
  const year = Number(parts[0]) || new Date().getFullYear();
  const month = Number(parts[1]) || 1;
  const startMonth = Math.min(12, Math.max(1, fyStartMonth || 4));
  const fyStartYear = month < startMonth ? year - 1 : year;
  if (startMonth === 1) {
    return String(fyStartYear);
  }
  const nextYearShort = String((fyStartYear + 1) % 100).padStart(2, '0');
  return `${fyStartYear}-${nextYearShort}`;
}

