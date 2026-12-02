import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {supabase} from '../lib/supabase';
import type {
  Business,
  BusinessSettings,
  BusinessType,
  EnabledModules,
  SetupMode,
} from '../types/database';
import {useAuth} from './AuthContext';

export interface CreateBusinessInput {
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
  settings: {
    setup_mode: SetupMode;
    sells_physical_products: boolean;
    offers_services: boolean;
    has_employees: boolean;
    enabled_modules: EnabledModules;
    onboarding_answers: Record<string, unknown>;
    default_tax_enabled: boolean;
    default_invoice_prefix: string;
  };
}

interface BusinessContextValue {
  businesses: Business[];
  selectedBusiness: Business | null;
  selectedSettings: BusinessSettings | null;
  loading: boolean;
  error: string | null;
  selectBusiness: (businessId: string) => void;
  refreshBusinesses: () => Promise<void>;
  createBusiness: (
    input: CreateBusinessInput
  ) => Promise<{business: Business | null; error: string | null}>;
  updateBusiness: (
    businessId: string,
    updates: Partial<
      Pick<
        Business,
        | 'name'
        | 'business_type'
        | 'country'
        | 'currency'
        | 'currency_symbol'
        | 'phone'
        | 'email'
        | 'address'
        | 'gst_registered'
        | 'gstin'
        | 'financial_year_start_month'
      >
    >
  ) => Promise<{error: string | null}>;
  updateBusinessSettings: (
    businessId: string,
    updates: Partial<
      Pick<
        BusinessSettings,
        | 'sells_physical_products'
        | 'offers_services'
        | 'has_employees'
        | 'enabled_modules'
        | 'default_tax_enabled'
        | 'default_invoice_prefix'
      >
    >
  ) => Promise<{error: string | null}>;
  archiveBusiness: (businessId: string) => Promise<{error: string | null}>;
}

const BusinessContext = createContext<BusinessContextValue | null>(null);

function getSelectionStorageKey(userId: string): string {
  return `bizmate:selected_business:${userId}`;
}

export function BusinessProvider({children}: {children: ReactNode}) {
  const {user} = useAuth();
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [settingsByBusinessId, setSettingsByBusinessId] = useState<
    Record<string, BusinessSettings>
  >({});
  const [selectedBusinessId, setSelectedBusinessId] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadBusinesses = useCallback(async () => {
    if (!supabase || !user) {
      setBusinesses([]);
      setSettingsByBusinessId({});
      setSelectedBusinessId(null);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    const {data: bizRows, error: bizErr} = await supabase
      .from('businesses')
      .select('*')
      .eq('owner_id', user.id)
      .is('archived_at', null)
      .order('created_at', {ascending: true});

    if (bizErr) {
      setError(bizErr.message);
      setLoading(false);
      return;
    }

    // Defensive client check alongside Postgres RLS
    const ownedActive = ((bizRows ?? []) as Business[]).filter(
      (b) => b.owner_id === user.id && b.archived_at === null
    );
    setBusinesses(ownedActive);

    if (ownedActive.length === 0) {
      setSettingsByBusinessId({});
      setSelectedBusinessId(null);
      try {
        localStorage.removeItem(getSelectionStorageKey(user.id));
      } catch {
        // Ignore
      }
      setLoading(false);
      return;
    }

    const businessIds = ownedActive.map((b) => b.id);
    const {data: settingsRows, error: settingsErr} = await supabase
      .from('business_settings')
      .select('*')
      .in('business_id', businessIds);

    if (settingsErr) {
      setError(settingsErr.message);
    } else {
      const map: Record<string, BusinessSettings> = {};
      for (const row of (settingsRows ?? []) as BusinessSettings[]) {
        map[row.business_id] = row;
      }
      setSettingsByBusinessId(map);
    }

    // Verify stored business ID belongs to authenticated user & is active
    let verifiedId: string | null = null;
    try {
      const storedId = localStorage.getItem(getSelectionStorageKey(user.id));
      if (storedId && ownedActive.some((b) => b.id === storedId)) {
        verifiedId = storedId;
      }
    } catch {
      // Ignore
    }

    if (!verifiedId) {
      verifiedId = ownedActive[0].id;
      try {
        localStorage.setItem(getSelectionStorageKey(user.id), verifiedId);
      } catch {
        // Ignore
      }
    }

    setSelectedBusinessId(verifiedId);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    void loadBusinesses();
  }, [loadBusinesses]);

  const selectBusiness = useCallback(
    (businessId: string) => {
      if (!user) return;
      // Never trust an arbitrary id; verify it belongs to owned active businesses
      const target = businesses.find((b) => b.id === businessId && b.owner_id === user.id);
      if (!target) return;

      setSelectedBusinessId(target.id);
      try {
        localStorage.setItem(getSelectionStorageKey(user.id), target.id);
      } catch {
        // Ignore
      }
    },
    [businesses, user]
  );

  const createBusiness = useCallback(
    async (input: CreateBusinessInput) => {
      if (!supabase || !user) {
        return {business: null, error: 'You must be signed in to create a business.'};
      }

      // Notice: owner_id is intentionally omitted so Postgres defaults it from auth.uid()
      const {data: createdBiz, error: bizErr} = await supabase
        .from('businesses')
        .insert({
          name: input.name.trim(),
          business_type: input.business_type,
          country: input.country,
          currency: input.currency,
          currency_symbol: input.currency_symbol,
          phone: input.phone?.trim() || null,
          email: input.email?.trim() || null,
          address: input.address?.trim() || null,
          gst_registered: input.gst_registered,
          gstin: input.gst_registered && input.gstin ? input.gstin.trim().toUpperCase() : null,
          financial_year_start_month: input.financial_year_start_month,
        })
        .select('*')
        .single();

      if (bizErr || !createdBiz) {
        return {
          business: null,
          error: bizErr?.message ?? 'Failed to create business.',
        };
      }

      const typedBiz = createdBiz as Business;

      const {data: createdSettings, error: settingsErr} = await supabase
        .from('business_settings')
        .insert({
          business_id: typedBiz.id,
          setup_mode: input.settings.setup_mode,
          sells_physical_products: input.settings.sells_physical_products,
          offers_services: input.settings.offers_services,
          has_employees: input.settings.has_employees,
          enabled_modules: input.settings.enabled_modules,
          onboarding_answers: input.settings.onboarding_answers,
          default_tax_enabled: input.settings.default_tax_enabled,
          default_invoice_prefix: input.settings.default_invoice_prefix || 'INV',
        })
        .select('*')
        .single();

      if (settingsErr || !createdSettings) {
        return {
          business: null,
          error: settingsErr?.message ?? 'Business created but settings failed to initialize.',
        };
      }

      const typedSettings = createdSettings as BusinessSettings;
      setBusinesses((prev) => [...prev, typedBiz]);
      setSettingsByBusinessId((prev) => ({
        ...prev,
        [typedBiz.id]: typedSettings,
      }));
      setSelectedBusinessId(typedBiz.id);
      try {
        localStorage.setItem(getSelectionStorageKey(user.id), typedBiz.id);
      } catch {
        // Ignore
      }

      return {business: typedBiz, error: null};
    },
    [user]
  );

  const updateBusiness = useCallback(
    async (
      businessId: string,
      updates: Partial<
        Pick<
          Business,
          | 'name'
          | 'business_type'
          | 'country'
          | 'currency'
          | 'currency_symbol'
          | 'phone'
          | 'email'
          | 'address'
          | 'gst_registered'
          | 'gstin'
          | 'financial_year_start_month'
        >
      >
    ) => {
      if (!supabase || !user) return {error: 'You must be signed in.'};
      const owned = businesses.find((b) => b.id === businessId && b.owner_id === user.id);
      if (!owned) return {error: 'Business not found or access denied.'};

      const {data, error: err} = await supabase
        .from('businesses')
        .update(updates)
        .eq('id', businessId)
        .eq('owner_id', user.id)
        .select('*')
        .single();

      if (err || !data) {
        return {error: err?.message ?? 'Failed to update business.'};
      }

      const updated = data as Business;
      setBusinesses((prev) => prev.map((b) => (b.id === businessId ? updated : b)));
      return {error: null};
    },
    [businesses, user]
  );

  const updateBusinessSettings = useCallback(
    async (
      businessId: string,
      updates: Partial<
        Pick<
          BusinessSettings,
          | 'sells_physical_products'
          | 'offers_services'
          | 'has_employees'
          | 'enabled_modules'
          | 'default_tax_enabled'
          | 'default_invoice_prefix'
        >
      >
    ) => {
      if (!supabase || !user) return {error: 'You must be signed in.'};
      const owned = businesses.find((b) => b.id === businessId && b.owner_id === user.id);
      if (!owned) return {error: 'Business not found or access denied.'};

      const {data, error: err} = await supabase
        .from('business_settings')
        .update(updates)
        .eq('business_id', businessId)
        .select('*')
        .single();

      if (err || !data) {
        return {error: err?.message ?? 'Failed to update business settings.'};
      }

      const updated = data as BusinessSettings;
      setSettingsByBusinessId((prev) => ({...prev, [businessId]: updated}));
      return {error: null};
    },
    [businesses, user]
  );

  const archiveBusiness = useCallback(
    async (businessId: string) => {
      if (!supabase || !user) return {error: 'You must be signed in.'};
      const owned = businesses.find((b) => b.id === businessId && b.owner_id === user.id);
      if (!owned) return {error: 'Business not found or access denied.'};

      const archivedAt = new Date().toISOString();
      const {error: err} = await supabase
        .from('businesses')
        .update({archived_at: archivedAt})
        .eq('id', businessId)
        .eq('owner_id', user.id);

      if (err) return {error: err.message};

      const remaining = businesses.filter((b) => b.id !== businessId);
      setBusinesses(remaining);
      setSettingsByBusinessId((prev) => {
        const next = {...prev};
        delete next[businessId];
        return next;
      });

      const nextSelectedId = remaining.length > 0 ? remaining[0].id : null;
      setSelectedBusinessId(nextSelectedId);
      try {
        if (nextSelectedId) {
          localStorage.setItem(getSelectionStorageKey(user.id), nextSelectedId);
        } else {
          localStorage.removeItem(getSelectionStorageKey(user.id));
        }
      } catch {
        // Ignore
      }

      return {error: null};
    },
    [businesses, user]
  );

  const selectedBusiness = useMemo(
    () => businesses.find((b) => b.id === selectedBusinessId) ?? null,
    [businesses, selectedBusinessId]
  );

  const selectedSettings = useMemo(
    () => (selectedBusiness ? settingsByBusinessId[selectedBusiness.id] ?? null : null),
    [selectedBusiness, settingsByBusinessId]
  );

  return (
    <BusinessContext.Provider
      value={{
        businesses,
        selectedBusiness,
        selectedSettings,
        loading,
        error,
        selectBusiness,
        refreshBusinesses: loadBusinesses,
        createBusiness,
        updateBusiness,
        updateBusinessSettings,
        archiveBusiness,
      }}
    >
      {children}
    </BusinessContext.Provider>
  );
}

export function useBusiness() {
  const ctx = useContext(BusinessContext);
  if (!ctx) throw new Error('useBusiness must be used within BusinessProvider');
  return ctx;
}
