import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  clampString,
  db,
  handleFirestoreError,
  OperationType,
  sanitizeOptionalString,
  timestampToIso,
} from '../lib/firebase';
import type {
  Business,
  BusinessSettings,
  BusinessType,
  EnabledModules,
  SetupMode,
} from '../types/database';
import {DEFAULT_ENABLED_MODULES} from '../lib/businessConfig';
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
  state_code?: string | null;
  logo_url?: string | null;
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
        | 'state_code'
        | 'logo_url'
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
        | 'allow_negative_stock'
        | 'enable_barcode'
        | 'enable_expiry_tracking'
        | 'slow_moving_days'
        | 'dead_stock_days'
        | 'email_notifications_enabled'
        | 'notification_email_mode'
        | 'notification_email'
        | 'notification_email_verified'
        | 'notify_low_stock'
        | 'notify_out_of_stock'
      >
    >
  ) => Promise<{error: string | null}>;
  archiveBusiness: (businessId: string) => Promise<{error: string | null}>;
}

const BusinessContext = createContext<BusinessContextValue | null>(null);

function getSelectionStorageKey(userId: string): string {
  return `bizmate:selected_business:${userId}`;
}

function mapDocToBusiness(data: Record<string, unknown>, id: string): Business {
  return {
    id: typeof data.id === 'string' ? data.id : id,
    owner_id: typeof data.owner_id === 'string' ? data.owner_id : '',
    name: typeof data.name === 'string' ? data.name : '',
    business_type: data.business_type as BusinessType,
    country: typeof data.country === 'string' ? data.country : 'India',
    currency: typeof data.currency === 'string' ? data.currency : 'INR',
    currency_symbol: typeof data.currency_symbol === 'string' ? data.currency_symbol : '₹',
    phone: typeof data.phone === 'string' ? data.phone : null,
    email: typeof data.email === 'string' ? data.email : null,
    address: typeof data.address === 'string' ? data.address : null,
    state_code: typeof data.state_code === 'string' ? data.state_code : null,
    logo_url: typeof data.logo_url === 'string' ? data.logo_url : null,
    gst_registered: Boolean(data.gst_registered),
    gstin: typeof data.gstin === 'string' ? data.gstin : null,
    financial_year_start_month:
      typeof data.financial_year_start_month === 'number'
        ? data.financial_year_start_month
        : 4,
    archived_at: data.archived_at ? timestampToIso(data.archived_at) : null,
    created_at: timestampToIso(data.created_at),
    updated_at: timestampToIso(data.updated_at),
  };
}

function mapDocToBusinessSettings(
  data: Record<string, unknown>,
  id: string
): BusinessSettings {
  const rawModules = (data.enabled_modules ?? {}) as Partial<EnabledModules>;
  const enabled_modules: EnabledModules = {
    sales: rawModules.sales ?? DEFAULT_ENABLED_MODULES.sales,
    expenses: rawModules.expenses ?? DEFAULT_ENABLED_MODULES.expenses,
    inventory: rawModules.inventory ?? DEFAULT_ENABLED_MODULES.inventory,
    services: rawModules.services ?? DEFAULT_ENABLED_MODULES.services,
    customers: rawModules.customers ?? DEFAULT_ENABLED_MODULES.customers,
    suppliers: rawModules.suppliers ?? DEFAULT_ENABLED_MODULES.suppliers,
    staff: rawModules.staff ?? DEFAULT_ENABLED_MODULES.staff,
    gst_reports: rawModules.gst_reports ?? DEFAULT_ENABLED_MODULES.gst_reports,
  };

  return {
    id: typeof data.id === 'string' ? data.id : id,
    business_id: typeof data.business_id === 'string' ? data.business_id : id,
    setup_mode: data.setup_mode === 'guided' ? 'guided' : 'manual',
    sells_physical_products: Boolean(data.sells_physical_products),
    offers_services: Boolean(data.offers_services),
    has_employees: Boolean(data.has_employees),
    enabled_modules,
    onboarding_answers:
      data.onboarding_answers && typeof data.onboarding_answers === 'object'
        ? (data.onboarding_answers as Record<string, unknown>)
        : {},
    default_tax_enabled: Boolean(data.default_tax_enabled),
    default_invoice_prefix:
      typeof data.default_invoice_prefix === 'string' ? data.default_invoice_prefix : 'INV',
    allow_negative_stock: Boolean(data.allow_negative_stock),
    enable_barcode: data.enable_barcode === undefined ? true : Boolean(data.enable_barcode),
    enable_expiry_tracking: Boolean(data.enable_expiry_tracking),
    slow_moving_days:
      typeof data.slow_moving_days === 'number' && data.slow_moving_days >= 1
        ? Math.trunc(data.slow_moving_days)
        : 30,
    dead_stock_days:
      typeof data.dead_stock_days === 'number' && data.dead_stock_days >= 1
        ? Math.trunc(data.dead_stock_days)
        : 90,
    email_notifications_enabled: Boolean(data.email_notifications_enabled),
    notification_email_mode:
      data.notification_email_mode === 'custom' ? 'custom' : 'owner',
    notification_email:
      typeof data.notification_email === 'string' ? data.notification_email : null,
    notification_email_verified: Boolean(data.notification_email_verified),
    notify_low_stock:
      data.notify_low_stock === undefined ? true : Boolean(data.notify_low_stock),
    notify_out_of_stock:
      data.notify_out_of_stock === undefined ? true : Boolean(data.notify_out_of_stock),
    created_at: timestampToIso(data.created_at),
    updated_at: timestampToIso(data.updated_at),
  };
}

export function BusinessProvider({children}: {children: ReactNode}) {
  const {user, isAuthReady} = useAuth();
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [settingsByBusinessId, setSettingsByBusinessId] = useState<
    Record<string, BusinessSettings>
  >({});
  const [selectedBusinessId, setSelectedBusinessId] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthReady) {
      setLoading(true);
      return;
    }

    if (!user) {
      setBusinesses([]);
      setSettingsByBusinessId({});
      setSelectedBusinessId(null);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    const bizQuery = query(
      collection(db, 'businesses'),
      where('owner_id', '==', user.uid)
    );
    const settingsQuery = query(
      collection(db, 'business_settings'),
      where('owner_id', '==', user.uid)
    );

    const unsubBiz = onSnapshot(
      bizQuery,
      (snapshot) => {
        const ownedActive = snapshot.docs
          .map((d) => mapDocToBusiness(d.data() as Record<string, unknown>, d.id))
          .filter((b) => b.owner_id === user.uid && b.archived_at === null)
          .sort((a, b) => a.created_at.localeCompare(b.created_at));

        setBusinesses(ownedActive);

        if (ownedActive.length === 0) {
          setSelectedBusinessId(null);
          try {
            localStorage.removeItem(getSelectionStorageKey(user.uid));
          } catch {
            // Ignore
          }
        } else {
          setSelectedBusinessId((currentId) => {
            if (currentId && ownedActive.some((b) => b.id === currentId)) {
              return currentId;
            }
            let verifiedId: string | null = null;
            try {
              const storedId = localStorage.getItem(getSelectionStorageKey(user.uid));
              if (storedId && ownedActive.some((b) => b.id === storedId)) {
                verifiedId = storedId;
              }
            } catch {
              // Ignore
            }
            if (!verifiedId) {
              verifiedId = ownedActive[0].id;
              try {
                localStorage.setItem(getSelectionStorageKey(user.uid), verifiedId);
              } catch {
                // Ignore
              }
            }
            return verifiedId;
          });
        }

        setLoading(false);
      },
      (err) => {
        setLoading(false);
        setError(err.message);
        handleFirestoreError(err, OperationType.LIST, 'businesses');
      }
    );

    const unsubSettings = onSnapshot(
      settingsQuery,
      (snapshot) => {
        const map: Record<string, BusinessSettings> = {};
        for (const d of snapshot.docs) {
          const mapped = mapDocToBusinessSettings(
            d.data() as Record<string, unknown>,
            d.id
          );
          map[mapped.business_id] = mapped;
        }
        setSettingsByBusinessId(map);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'business_settings');
      }
    );

    return () => {
      unsubBiz();
      unsubSettings();
    };
  }, [user, isAuthReady]);

  const refreshBusinesses = useCallback(async () => {
    // Real-time onSnapshot listeners keep state synchronized automatically
  }, []);

  const selectBusiness = useCallback(
    (businessId: string) => {
      if (!user) return;
      const target = businesses.find(
        (b) => b.id === businessId && b.owner_id === user.uid
      );
      if (!target) return;

      setSelectedBusinessId(target.id);
      try {
        localStorage.setItem(getSelectionStorageKey(user.uid), target.id);
      } catch {
        // Ignore
      }
    },
    [businesses, user]
  );

  const createBusiness = useCallback(
    async (input: CreateBusinessInput) => {
      if (!user) {
        return {business: null, error: 'You must be signed in to create a business.'};
      }

      const businessId = crypto.randomUUID();
      const bizRef = doc(db, 'businesses', businessId);
      const settingsRef = doc(db, 'business_settings', businessId);

      const safeGstin =
        input.gst_registered && input.gstin
          ? clampString(input.gstin.toUpperCase(), 15)
          : null;

      const businessPayload = {
        id: businessId,
        owner_id: user.uid,
        name: clampString(input.name, 120),
        business_type: input.business_type,
        country: clampString(input.country, 80),
        currency: clampString(input.currency, 10),
        currency_symbol: clampString(input.currency_symbol, 8),
        phone: sanitizeOptionalString(input.phone, 32),
        email: sanitizeOptionalString(input.email, 254),
        address: sanitizeOptionalString(input.address, 300),
        state_code: sanitizeOptionalString(input.state_code ?? null, 10),
        logo_url: sanitizeOptionalString(input.logo_url ?? null, 500),
        gst_registered: Boolean(input.gst_registered),
        gstin: safeGstin,
        financial_year_start_month: Math.min(
          12,
          Math.max(1, Math.trunc(input.financial_year_start_month))
        ),
        archived_at: null,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      };

      const settingsPayload = {
        id: businessId,
        business_id: businessId,
        owner_id: user.uid,
        setup_mode: input.settings.setup_mode,
        sells_physical_products: Boolean(input.settings.sells_physical_products),
        offers_services: Boolean(input.settings.offers_services),
        has_employees: Boolean(input.settings.has_employees),
        enabled_modules: {
          sales: Boolean(input.settings.enabled_modules.sales),
          expenses: Boolean(input.settings.enabled_modules.expenses),
          inventory: Boolean(input.settings.enabled_modules.inventory),
          services: Boolean(input.settings.enabled_modules.services),
          customers: Boolean(input.settings.enabled_modules.customers),
          suppliers: Boolean(input.settings.enabled_modules.suppliers),
          staff: Boolean(input.settings.enabled_modules.staff),
          gst_reports: Boolean(input.settings.enabled_modules.gst_reports),
        },
        onboarding_answers: input.settings.onboarding_answers ?? {},
        default_tax_enabled: Boolean(input.settings.default_tax_enabled),
        default_invoice_prefix: clampString(
          (input.settings.default_invoice_prefix || 'INV').toUpperCase(),
          12
        ),
        allow_negative_stock: false,
        enable_barcode: true,
        enable_expiry_tracking: false,
        slow_moving_days: 30,
        dead_stock_days: 90,
        email_notifications_enabled: false,
        notification_email_mode: 'owner',
        notification_email: null,
        notification_email_verified: false,
        notify_low_stock: true,
        notify_out_of_stock: true,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      };

      const batch = writeBatch(db);
      batch.set(bizRef, businessPayload);
      batch.set(settingsRef, settingsPayload);

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `businesses/${businessId}`);
      }

      const nowIso = new Date().toISOString();
      const createdBusiness: Business = {
        ...businessPayload,
        archived_at: null,
        created_at: nowIso,
        updated_at: nowIso,
      };

      setSelectedBusinessId(businessId);
      try {
        localStorage.setItem(getSelectionStorageKey(user.uid), businessId);
      } catch {
        // Ignore
      }

      return {business: createdBusiness, error: null};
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
          | 'state_code'
          | 'logo_url'
          | 'gst_registered'
          | 'gstin'
          | 'financial_year_start_month'
        >
      >
    ) => {
      if (!user) return {error: 'You must be signed in.'};
      const owned = businesses.find(
        (b) => b.id === businessId && b.owner_id === user.uid
      );
      if (!owned) return {error: 'Business not found or access denied.'};

      const payload: Record<string, unknown> = {
        updated_at: serverTimestamp(),
      };

      if (updates.name !== undefined) payload.name = clampString(updates.name, 120);
      if (updates.business_type !== undefined) payload.business_type = updates.business_type;
      if (updates.country !== undefined) payload.country = clampString(updates.country, 80);
      if (updates.currency !== undefined) payload.currency = clampString(updates.currency, 10);
      if (updates.currency_symbol !== undefined) {
        payload.currency_symbol = clampString(updates.currency_symbol, 8);
      }
      if (updates.phone !== undefined) payload.phone = sanitizeOptionalString(updates.phone, 32);
      if (updates.email !== undefined) payload.email = sanitizeOptionalString(updates.email, 254);
      if (updates.address !== undefined) {
        payload.address = sanitizeOptionalString(updates.address, 300);
      }
      if (updates.state_code !== undefined) {
        payload.state_code = sanitizeOptionalString(updates.state_code, 10);
      }
      if (updates.logo_url !== undefined) {
        payload.logo_url = sanitizeOptionalString(updates.logo_url, 500);
      }
      if (updates.gst_registered !== undefined) {
        payload.gst_registered = Boolean(updates.gst_registered);
      }
      if (updates.gstin !== undefined) {
        payload.gstin = updates.gstin ? clampString(updates.gstin.toUpperCase(), 15) : null;
      }
      if (updates.financial_year_start_month !== undefined) {
        payload.financial_year_start_month = Math.min(
          12,
          Math.max(1, Math.trunc(updates.financial_year_start_month))
        );
      }

      try {
        await updateDoc(doc(db, 'businesses', businessId), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}`);
      }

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
          | 'allow_negative_stock'
          | 'enable_barcode'
          | 'enable_expiry_tracking'
          | 'slow_moving_days'
          | 'dead_stock_days'
          | 'email_notifications_enabled'
          | 'notification_email_mode'
          | 'notification_email'
          | 'notification_email_verified'
          | 'notify_low_stock'
          | 'notify_out_of_stock'
        >
      >
    ) => {
      if (!user) return {error: 'You must be signed in.'};
      const owned = businesses.find(
        (b) => b.id === businessId && b.owner_id === user.uid
      );
      if (!owned) return {error: 'Business not found or access denied.'};

      const existing = settingsByBusinessId[businessId];
      const payload: Record<string, unknown> = {
        allow_negative_stock:
          updates.allow_negative_stock !== undefined
            ? Boolean(updates.allow_negative_stock)
            : Boolean(existing?.allow_negative_stock ?? false),
        enable_barcode:
          updates.enable_barcode !== undefined
            ? Boolean(updates.enable_barcode)
            : Boolean(existing?.enable_barcode ?? true),
        enable_expiry_tracking:
          updates.enable_expiry_tracking !== undefined
            ? Boolean(updates.enable_expiry_tracking)
            : Boolean(existing?.enable_expiry_tracking ?? false),
        slow_moving_days: Math.min(
          3650,
          Math.max(
            1,
            Math.trunc(updates.slow_moving_days ?? existing?.slow_moving_days ?? 30)
          )
        ),
        dead_stock_days: Math.min(
          3650,
          Math.max(
            1,
            Math.trunc(updates.dead_stock_days ?? existing?.dead_stock_days ?? 90)
          )
        ),
        updated_at: serverTimestamp(),
      };

      if (updates.sells_physical_products !== undefined) {
        payload.sells_physical_products = Boolean(updates.sells_physical_products);
      }
      if (updates.offers_services !== undefined) {
        payload.offers_services = Boolean(updates.offers_services);
      }
      if (updates.has_employees !== undefined) {
        payload.has_employees = Boolean(updates.has_employees);
      }
      if (updates.enabled_modules !== undefined) {
        payload.enabled_modules = {
          sales: Boolean(updates.enabled_modules.sales),
          expenses: Boolean(updates.enabled_modules.expenses),
          inventory: Boolean(updates.enabled_modules.inventory),
          services: Boolean(updates.enabled_modules.services),
          customers: Boolean(updates.enabled_modules.customers),
          suppliers: Boolean(updates.enabled_modules.suppliers),
          staff: Boolean(updates.enabled_modules.staff),
          gst_reports: Boolean(updates.enabled_modules.gst_reports),
        };
      }
      if (updates.default_tax_enabled !== undefined) {
        payload.default_tax_enabled = Boolean(updates.default_tax_enabled);
      }
      if (updates.default_invoice_prefix !== undefined) {
        payload.default_invoice_prefix = clampString(
          (updates.default_invoice_prefix || 'INV').toUpperCase(),
          12
        );
      }
      if (updates.email_notifications_enabled !== undefined) {
        payload.email_notifications_enabled = Boolean(updates.email_notifications_enabled);
      }
      if (updates.notification_email_mode !== undefined) {
        payload.notification_email_mode =
          updates.notification_email_mode === 'custom' ? 'custom' : 'owner';
      }
      if (updates.notification_email !== undefined) {
        payload.notification_email = updates.notification_email
          ? clampString(updates.notification_email.trim().toLowerCase(), 254)
          : null;
      }
      if (updates.notification_email_verified !== undefined) {
        payload.notification_email_verified = Boolean(updates.notification_email_verified);
      }
      if (updates.notify_low_stock !== undefined) {
        payload.notify_low_stock = Boolean(updates.notify_low_stock);
      }
      if (updates.notify_out_of_stock !== undefined) {
        payload.notify_out_of_stock = Boolean(updates.notify_out_of_stock);
      }

      try {
        await updateDoc(doc(db, 'business_settings', businessId), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `business_settings/${businessId}`);
      }

      return {error: null};
    },
    [businesses, settingsByBusinessId, user]
  );

  const archiveBusiness = useCallback(
    async (businessId: string) => {
      if (!user) return {error: 'You must be signed in.'};
      const owned = businesses.find(
        (b) => b.id === businessId && b.owner_id === user.uid
      );
      if (!owned) return {error: 'Business not found or access denied.'};

      try {
        await updateDoc(doc(db, 'businesses', businessId), {
          archived_at: serverTimestamp(),
          updated_at: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}`);
      }

      const remaining = businesses.filter((b) => b.id !== businessId);
      const nextSelectedId = remaining.length > 0 ? remaining[0].id : null;
      setSelectedBusinessId(nextSelectedId);
      try {
        if (nextSelectedId) {
          localStorage.setItem(getSelectionStorageKey(user.uid), nextSelectedId);
        } else {
          localStorage.removeItem(getSelectionStorageKey(user.uid));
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
        refreshBusinesses,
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
