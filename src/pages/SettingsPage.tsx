import {useEffect, useState, type FormEvent} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {Archive, Loader2, Monitor, Moon, Sun} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {useBusiness} from '../contexts/BusinessContext';
import {useTheme} from '../contexts/ThemeContext';
import {useToast} from '../contexts/ToastContext';
import {
  BUSINESS_TYPES,
  COUNTRIES,
  CURRENCIES,
  DEFAULT_ENABLED_MODULES,
  MODULE_CATALOG,
  MONTHS,
  getCurrencySymbol,
} from '../lib/businessConfig';
import {validateEmail, validateGSTIN, validatePhone} from '../lib/validation';
import {ConfirmDialog} from '../components/ConfirmDialog';
import type {BusinessType, EnabledModules, ThemePreference} from '../types/database';

export function SettingsPage() {
  const navigate = useNavigate();
  const {user, updateProfile} = useAuth();
  const {
    selectedBusiness,
    selectedSettings,
    updateBusiness,
    updateBusinessSettings,
    archiveBusiness,
  } = useBusiness();
  const {preference, setThemePreference} = useTheme();
  const {addToast} = useToast();

  // Business details state
  const [name, setName] = useState('');
  const [businessType, setBusinessType] = useState<BusinessType>('Retail');
  const [country, setCountry] = useState('India');
  const [currency, setCurrency] = useState('INR');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [financialYearStartMonth, setFinancialYearStartMonth] = useState<number>(4);
  const [gstRegistered, setGstRegistered] = useState(false);
  const [gstin, setGstin] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [savingBusiness, setSavingBusiness] = useState(false);

  // Business settings / modules state
  const [enabledModules, setEnabledModules] = useState<EnabledModules>(DEFAULT_ENABLED_MODULES);
  const [defaultTaxEnabled, setDefaultTaxEnabled] = useState(false);
  const [defaultInvoicePrefix, setDefaultInvoicePrefix] = useState('INV');
  const [savingModules, setSavingModules] = useState(false);

  // Archive dialog state
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);
  const [archiving, setArchiving] = useState(false);

  useEffect(() => {
    if (!selectedBusiness) return;
    setName(selectedBusiness.name);
    setBusinessType(selectedBusiness.business_type);
    setCountry(selectedBusiness.country);
    setCurrency(selectedBusiness.currency);
    setPhone(selectedBusiness.phone ?? '');
    setEmail(selectedBusiness.email ?? '');
    setAddress(selectedBusiness.address ?? '');
    setFinancialYearStartMonth(selectedBusiness.financial_year_start_month);
    setGstRegistered(selectedBusiness.gst_registered);
    setGstin(selectedBusiness.gstin ?? '');
    setErrors({});
  }, [selectedBusiness]);

  useEffect(() => {
    if (!selectedSettings) return;
    setEnabledModules(selectedSettings.enabled_modules ?? DEFAULT_ENABLED_MODULES);
    setDefaultTaxEnabled(selectedSettings.default_tax_enabled);
    setDefaultInvoicePrefix(selectedSettings.default_invoice_prefix || 'INV');
  }, [selectedSettings]);

  if (!selectedBusiness) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Select or create a business to manage settings.
        </p>
      </div>
    );
  }

  const handleSaveBusiness = async (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};

    if (!name.trim() || name.trim().length < 2) {
      nextErrors.name = 'Business name must be at least 2 characters.';
    }
    if (email.trim()) {
      const emailErr = validateEmail(email);
      if (emailErr) nextErrors.email = emailErr;
    }
    const phoneErr = validatePhone(phone);
    if (phoneErr) nextErrors.phone = phoneErr;

    const gstinErr = validateGSTIN(gstin, gstRegistered);
    if (gstinErr) nextErrors.gstin = gstinErr;

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSavingBusiness(true);
    const {error} = await updateBusiness(selectedBusiness.id, {
      name: name.trim(),
      business_type: businessType,
      country,
      currency,
      currency_symbol: getCurrencySymbol(currency),
      phone: phone.trim() || null,
      email: email.trim() || null,
      address: address.trim() || null,
      financial_year_start_month: financialYearStartMonth,
      gst_registered: gstRegistered,
      gstin: gstRegistered && gstin.trim() ? gstin.trim().toUpperCase() : null,
    });
    setSavingBusiness(false);

    if (error) {
      addToast({type: 'error', title: 'Could not save business profile', description: error});
      return;
    }

    addToast({type: 'success', title: 'Business settings saved'});
  };

  const handleSaveModules = async (e: FormEvent) => {
    e.preventDefault();
    setSavingModules(true);
    const {error} = await updateBusinessSettings(selectedBusiness.id, {
      enabled_modules: enabledModules,
      default_tax_enabled: defaultTaxEnabled,
      default_invoice_prefix: defaultInvoicePrefix.trim().toUpperCase() || 'INV',
    });
    setSavingModules(false);

    if (error) {
      addToast({type: 'error', title: 'Failed to update modules', description: error});
      return;
    }

    addToast({type: 'success', title: 'Enabled modules updated'});
  };

  const handleThemeChange = async (next: ThemePreference) => {
    setThemePreference(next);
    if (user) {
      await updateProfile({theme_preference: next});
    }
    addToast({type: 'info', title: `Theme set to ${next}`});
  };

  const handleArchiveBusiness = async () => {
    setArchiving(true);
    const archivedName = selectedBusiness.name;
    const {error} = await archiveBusiness(selectedBusiness.id);
    setArchiving(false);
    setArchiveConfirmOpen(false);

    if (error) {
      addToast({type: 'error', title: 'Archive failed', description: error});
      return;
    }

    addToast({
      type: 'success',
      title: `${archivedName} archived`,
      description: 'Historical records are preserved and hidden from active views.',
    });
    navigate('/dashboard', {replace: true});
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Workspace settings
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Configure {selectedBusiness.name}, currency, GST, active modules, and appearance.
          </p>
        </div>
        <Link
          to="/profile"
          className="inline-flex min-h-10 items-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          Manage owner profile
        </Link>
      </div>

      {/* Business Profile, Country, Currency & GST */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Business profile & regional defaults
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Update core business details, currency, and optional GST registration.
        </p>

        <form onSubmit={handleSaveBusiness} noValidate className="mt-6 space-y-5">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="settings-biz-name"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Business name
              </label>
              <input
                id="settings-biz-name"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setErrors((prev) => ({...prev, name: ''}));
                }}
                className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              {errors.name && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{errors.name}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="settings-biz-type"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Business type
              </label>
              <select
                id="settings-biz-type"
                value={businessType}
                onChange={(e) => setBusinessType(e.target.value as BusinessType)}
                className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {BUSINESS_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="settings-country"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Country
              </label>
              <select
                id="settings-country"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {COUNTRIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="settings-currency"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Currency
              </label>
              <select
                id="settings-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="settings-phone"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Phone
              </label>
              <input
                id="settings-phone"
                type="tel"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setErrors((prev) => ({...prev, phone: ''}));
                }}
                className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              {errors.phone && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{errors.phone}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="settings-email"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Business email
              </label>
              <input
                id="settings-email"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setErrors((prev) => ({...prev, email: ''}));
                }}
                className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              {errors.email && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{errors.email}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="settings-fy-month"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Financial year start month
              </label>
              <select
                id="settings-fy-month"
                value={financialYearStartMonth}
                onChange={(e) => setFinancialYearStartMonth(Number(e.target.value))}
                className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {MONTHS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="settings-address"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Address
              </label>
              <input
                id="settings-address"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          {/* GST Section */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex items-center justify-between gap-4">
              <div>
                <label
                  htmlFor="settings-gst-registered"
                  className="text-sm font-medium text-slate-900 dark:text-slate-100"
                >
                  GST registered
                </label>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Toggle on if this business is registered under GST.
                </p>
              </div>
              <input
                id="settings-gst-registered"
                type="checkbox"
                checked={gstRegistered}
                onChange={(e) => {
                  const next = e.target.checked;
                  setGstRegistered(next);
                  if (!next) setErrors((prev) => ({...prev, gstin: ''}));
                }}
                className="h-5 w-5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
              />
            </div>

            {gstRegistered && (
              <div className="mt-4">
                <label
                  htmlFor="settings-gstin"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  GSTIN (optional)
                </label>
                <input
                  id="settings-gstin"
                  type="text"
                  maxLength={15}
                  value={gstin}
                  onChange={(e) => {
                    setGstin(e.target.value.toUpperCase());
                    setErrors((prev) => ({...prev, gstin: ''}));
                  }}
                  placeholder="27AAPFU0939F1ZV"
                  className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 font-mono text-sm uppercase text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                {errors.gstin && (
                  <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{errors.gstin}</p>
                )}
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingBusiness}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {savingBusiness && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Save business profile</span>
            </button>
          </div>
        </form>
      </section>

      {/* Enabled Modules & Preferences */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Modules & invoice defaults
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Dashboard cards and navigation links update immediately from these settings.
        </p>

        <form onSubmit={handleSaveModules} className="mt-5 space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {MODULE_CATALOG.map((mod) => {
              const checked = enabledModules[mod.key];
              return (
                <label
                  key={mod.key}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                    checked
                      ? 'border-indigo-500 bg-indigo-50/40 dark:border-indigo-500/60 dark:bg-indigo-950/20'
                      : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950/40 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setEnabledModules((prev) => ({...prev, [mod.key]: !prev[mod.key]}))
                    }
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
                  />
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {mod.label}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {mod.description}
                    </p>
                  </div>
                </label>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4 dark:border-slate-800">
            <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={defaultTaxEnabled}
                onChange={(e) => setDefaultTaxEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
              />
              <span>Include tax line items by default</span>
            </label>

            <div className="flex items-center gap-2.5">
              <label
                htmlFor="settings-invoice-prefix"
                className="text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Invoice prefix
              </label>
              <input
                id="settings-invoice-prefix"
                type="text"
                maxLength={8}
                value={defaultInvoicePrefix}
                onChange={(e) => setDefaultInvoicePrefix(e.target.value.toUpperCase())}
                className="min-h-9 w-24 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs uppercase text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingModules}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {savingModules && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Save module preferences</span>
            </button>
          </div>
        </form>
      </section>

      {/* Theme Appearance */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Appearance</h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Choose light mode, dark mode, or automatically follow your system preference.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {(
            [
              {value: 'light', label: 'Light', icon: Sun},
              {value: 'dark', label: 'Dark', icon: Moon},
              {value: 'system', label: 'System', icon: Monitor},
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = preference === item.value;
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => void handleThemeChange(item.value)}
                className={`flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Archive Business */}
      <section className="rounded-xl border border-rose-200 bg-white p-6 dark:border-rose-900/50 dark:bg-slate-900">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Archive this business
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Soft-archives {selectedBusiness.name} by setting an archive timestamp. No data is
              permanently deleted, and the business is hidden from your active switcher.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setArchiveConfirmOpen(true)}
            className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300 dark:hover:bg-rose-900/60"
          >
            <Archive className="h-4 w-4" />
            <span>Archive business</span>
          </button>
        </div>
      </section>

      <ConfirmDialog
        open={archiveConfirmOpen}
        title={`Archive "${selectedBusiness.name}"?`}
        description="This business will be removed from your active workspace switcher and dashboard. All historical database records remain intact via soft archive."
        confirmLabel="Archive business"
        destructive
        loading={archiving}
        onConfirm={() => void handleArchiveBusiness()}
        onCancel={() => setArchiveConfirmOpen(false)}
      />
    </div>
  );
}
