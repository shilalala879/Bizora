export type BusinessType =
  | 'Retail'
  | 'Wholesale'
  | 'Manufacturing'
  | 'Restaurant and Food Business'
  | 'Online Store / E-commerce'
  | 'Service-Based Business'
  | 'Freelancing'
  | 'Home-Based Business'
  | 'Small Business'
  | 'Other';

export type ThemePreference = 'light' | 'dark' | 'system';

export type SetupMode = 'guided' | 'manual';

export interface EnabledModules {
  sales: boolean;
  expenses: boolean;
  inventory: boolean;
  services: boolean;
  customers: boolean;
  suppliers: boolean;
  staff: boolean;
  gst_reports: boolean;
}

export interface GuidedOnboardingAnswers {
  businessType: BusinessType;
  sellsPhysicalProducts: boolean;
  offersServices: boolean;
  hasEmployees: boolean;
  gstRegistered: boolean;
}

export interface Profile {
  id: string;
  email: string | null;
  full_name: string | null;
  phone: string | null;
  avatar_url: string | null;
  theme_preference: ThemePreference;
  created_at: string;
  updated_at: string;
}

export interface Business {
  id: string;
  owner_id: string;
  name: string;
  business_type: BusinessType;
  country: string;
  currency: string;
  currency_symbol: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  gst_registered: boolean;
  gstin: string | null;
  financial_year_start_month: number;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BusinessSettings {
  id: string;
  business_id: string;
  setup_mode: SetupMode;
  sells_physical_products: boolean;
  offers_services: boolean;
  has_employees: boolean;
  enabled_modules: EnabledModules;
  onboarding_answers: Record<string, unknown>;
  default_tax_enabled: boolean;
  default_invoice_prefix: string;
  created_at: string;
  updated_at: string;
}

export type DateRangePreset =
  | 'today'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'custom';

export interface DateRangeValue {
  preset: DateRangePreset;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  label: string;
}
