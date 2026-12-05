import {useEffect, useState, type FormEvent} from 'react';
import {Link, useNavigate, useSearchParams} from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  Loader2,
  Sliders,
} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {useBusiness} from '../contexts/BusinessContext';
import {useToast} from '../contexts/ToastContext';
import {
  BUSINESS_TYPES,
  COUNTRIES,
  CURRENCIES,
  DEFAULT_ENABLED_MODULES,
  MODULE_CATALOG,
  MONTHS,
  deriveModulesFromGuidedAnswers,
  getCurrencySymbol,
} from '../lib/businessConfig';
import {validateEmail, validateGSTIN, validatePhone} from '../lib/validation';
import {BizoraLogo} from '../components/BizoraLogo';
import type {BusinessType, EnabledModules, SetupMode} from '../types/database';

export function OnboardingPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isAddingAnother = searchParams.get('mode') === 'new';

  useEffect(() => {
    document.title = `${isAddingAnother ? 'Add business' : 'Business onboarding'} — Bizora`;
  }, [isAddingAnother]);

  const {user, signOut} = useAuth();
  const {businesses, createBusiness} = useBusiness();
  const {addToast} = useToast();

  const [setupMode, setSetupMode] = useState<SetupMode | null>(null);
  const [guidedStep, setGuidedStep] = useState<1 | 2>(1);

  // Guided answers
  const [businessType, setBusinessType] = useState<BusinessType>('Retail');
  const [sellsPhysicalProducts, setSellsPhysicalProducts] = useState<boolean>(true);
  const [offersServices, setOffersServices] = useState<boolean>(false);
  const [hasEmployees, setHasEmployees] = useState<boolean>(false);
  const [gstRegistered, setGstRegistered] = useState<boolean>(false);

  // Core business fields
  const [name, setName] = useState('');
  const [country, setCountry] = useState('India');
  const [currency, setCurrency] = useState('INR');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(user?.email ?? '');
  const [address, setAddress] = useState('');
  const [gstin, setGstin] = useState('');
  const [financialYearStartMonth, setFinancialYearStartMonth] = useState<number>(4);

  // Manual setup module preferences
  const [manualModules, setManualModules] = useState<EnabledModules>(DEFAULT_ENABLED_MODULES);
  const [defaultTaxEnabled, setDefaultTaxEnabled] = useState<boolean>(false);
  const [defaultInvoicePrefix, setDefaultInvoicePrefix] = useState<string>('INV');

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const guidedModules = deriveModulesFromGuidedAnswers({
    businessType,
    sellsPhysicalProducts,
    offersServices,
    hasEmployees,
    gstRegistered,
  });

  const activeModules = setupMode === 'guided' ? guidedModules : manualModules;

  const validateDetails = (): boolean => {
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
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!setupMode) return;
    if (!validateDetails()) return;

    setSubmitting(true);
    const currencySymbol = getCurrencySymbol(currency);

    const {business, error} = await createBusiness({
      name,
      business_type: businessType,
      country,
      currency,
      currency_symbol: currencySymbol,
      phone: phone.trim() || null,
      email: email.trim() || null,
      address: address.trim() || null,
      gst_registered: gstRegistered,
      gstin: gstRegistered && gstin.trim() ? gstin.trim().toUpperCase() : null,
      financial_year_start_month: financialYearStartMonth,
      settings: {
        setup_mode: setupMode,
        sells_physical_products: sellsPhysicalProducts,
        offers_services: offersServices,
        has_employees: hasEmployees,
        enabled_modules: activeModules,
        onboarding_answers:
          setupMode === 'guided'
            ? {
                businessType,
                sellsPhysicalProducts,
                offersServices,
                hasEmployees,
                gstRegistered,
              }
            : {},
        default_tax_enabled: setupMode === 'guided' ? gstRegistered : defaultTaxEnabled,
        default_invoice_prefix: defaultInvoicePrefix.trim().toUpperCase() || 'INV',
      },
    });

    setSubmitting(false);

    if (error || !business) {
      addToast({
        type: 'error',
        title: 'Could not create business',
        description: error ?? 'Please try again.',
      });
      return;
    }

    addToast({
      type: 'success',
      title: `${business.name} is ready`,
      description: 'Your workspace and module preferences have been saved.',
    });
    navigate('/dashboard', {replace: true});
  };

  const toggleManualModule = (key: keyof EnabledModules) => {
    setManualModules((prev) => ({...prev, [key]: !prev[key]}));
  };

  return (
    <div className="bizora-canvas min-h-screen text-[var(--text)]">
      <header className="bizora-shell-chrome flex items-center justify-between border-b border-[var(--border)] px-6 py-4">
        <div className="flex items-center gap-4">
          <BizoraLogo tone="auto" size="md" />
          <span aria-hidden="true" className="text-[var(--border-strong)]">
            /
          </span>
          <span className="text-sm font-medium text-[var(--text-muted)]">
            {isAddingAnother || businesses.length > 0 ? 'Add new business' : 'Business onboarding'}
          </span>
        </div>

        <div className="flex items-center gap-3">
          {businesses.length > 0 && (
            <Link
              to="/dashboard"
              className="bizora-btn-secondary inline-flex min-h-10 items-center gap-1.5 px-3.5 py-2 text-xs font-medium"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to dashboard</span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => void signOut()}
            className="min-h-10 rounded-lg px-3 py-2 text-xs font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
          >
            Sign out
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-10">
        {!setupMode ? (
          <div className="space-y-8">
            <div className="max-w-2xl">
              <h1 className="font-display text-3xl font-bold tracking-tight text-[var(--text)]">
                Set up your business workspace
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
                Choose how you want to configure your business. Both paths save your preferences in
                your business settings and can be adjusted anytime.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  setSetupMode('guided');
                  setGuidedStep(1);
                }}
                className="bizora-card bizora-card-hover flex flex-col items-start p-6 text-left"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0B3B2E] text-[var(--accent)]">
                  <Compass className="h-5 w-5" />
                </div>
                <h2 className="mt-5 font-display text-lg font-semibold text-[var(--text)]">
                  Guided setup
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-muted)]">
                  Answer 5 quick questions about what you sell, your team, and tax registration.
                  Bizora configures your active modules automatically.
                </p>
                <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent-ink)] dark:text-[var(--accent)]">
                  <span>Start guided setup</span>
                  <ArrowRight className="h-4 w-4" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSetupMode('manual')}
                className="bizora-card bizora-card-hover flex flex-col items-start p-6 text-left"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--accent-ink)] dark:text-[var(--accent)]">
                  <Sliders className="h-5 w-5" />
                </div>
                <h2 className="mt-5 font-display text-lg font-semibold text-[var(--text)]">
                  Manual setup
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-muted)]">
                  Enter your business profile details directly and hand-pick every module and
                  invoice default yourself.
                </p>
                <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent-ink)] dark:text-[var(--accent)]">
                  <span>Configure manually</span>
                  <ArrowRight className="h-4 w-4" />
                </span>
              </button>
            </div>
          </div>
        ) : setupMode === 'guided' && guidedStep === 1 ? (
          <div className="bizora-panel p-6 sm:p-8">
            <div className="flex items-center justify-between gap-4 border-b border-[var(--border)] pb-5">
              <div>
                <p className="text-xs font-semibold text-[var(--accent-ink)] dark:text-[var(--accent)]">
                  Guided setup · Step 1 of 2
                </p>
                <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[var(--text)]">
                  Tell us how your business operates
                </h1>
              </div>
              <button
                type="button"
                onClick={() => setSetupMode(null)}
                className="bizora-btn-secondary min-h-10 px-3 py-2 text-xs font-medium"
              >
                Change path
              </button>
            </div>

            <div className="mt-6 space-y-6">
              <div>
                <label
                  htmlFor="guided-business-type"
                  className="block text-sm font-medium text-[var(--text-soft)]"
                >
                  What type of business is this?
                </label>
                <select
                  id="guided-business-type"
                  value={businessType}
                  onChange={(e) => setBusinessType(e.target.value as BusinessType)}
                  className="bizora-input mt-2 min-h-11 w-full px-3.5 py-2 text-sm"
                >
                  {BUSINESS_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <YesNoQuestion
                  label="Do you sell physical products?"
                  hint="Enables inventory valuation and supplier tracking."
                  value={sellsPhysicalProducts}
                  onChange={setSellsPhysicalProducts}
                />
                <YesNoQuestion
                  label="Do you offer services?"
                  hint="Enables service catalog and engagement tracking."
                  value={offersServices}
                  onChange={setOffersServices}
                />
                <YesNoQuestion
                  label="Do you have employees?"
                  hint="Enables team and payroll modules."
                  value={hasEmployees}
                  onChange={setHasEmployees}
                />
                <YesNoQuestion
                  label="Are you GST registered?"
                  hint="Optional — enables GSTIN fields and GST reports."
                  value={gstRegistered}
                  onChange={setGstRegistered}
                />
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
                <p className="text-xs font-semibold text-[var(--text-soft)]">
                  Modules that will be enabled in your settings
                </p>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-[var(--text-muted)]">
                  {MODULE_CATALOG.filter((m) => guidedModules[m.key]).map((m) => (
                    <span key={m.key} className="inline-flex items-center gap-1.5">
                      <Check className="h-3.5 w-3.5 text-[var(--positive)]" />
                      <span>{m.label}</span>
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setGuidedStep(2)}
                  className="bizora-btn-primary inline-flex min-h-11 items-center gap-2 px-5 py-2.5 text-sm"
                >
                  <span>Continue to business details</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            noValidate
            className="bizora-panel p-6 sm:p-8"
          >
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-5">
              <div>
                <p className="text-xs font-semibold text-[var(--accent-ink)] dark:text-[var(--accent)]">
                  {setupMode === 'guided' ? 'Guided setup · Step 2 of 2' : 'Manual setup'}
                </p>
                <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[var(--text)]">
                  Business details &amp; preferences
                </h1>
              </div>

              <div className="flex items-center gap-2">
                {setupMode === 'guided' && (
                  <button
                    type="button"
                    onClick={() => setGuidedStep(1)}
                    className="bizora-btn-secondary min-h-10 px-3 py-2 text-xs font-medium"
                  >
                    Back to questions
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSetupMode(null)}
                  className="bizora-btn-secondary min-h-10 px-3 py-2 text-xs font-medium"
                >
                  Change path
                </button>
              </div>
            </div>

            <div className="mt-6 space-y-6">
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="biz-name"
                    className="block text-sm font-medium text-[var(--text-soft)]"
                  >
                    Business name
                  </label>
                  <input
                    id="biz-name"
                    type="text"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setErrors((prev) => ({...prev, name: ''}));
                    }}
                    placeholder="Kaveri Traders"
                    className="bizora-input mt-1.5 min-h-11 w-full px-3.5 py-2 text-sm"
                  />
                  {errors.name && (
                    <p className="mt-1 text-xs text-[var(--negative)]">
                      {errors.name}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="biz-type"
                    className="block text-sm font-medium text-[var(--text-soft)]"
                  >
                    Business type
                  </label>
                  <select
                    id="biz-type"
                    value={businessType}
                    onChange={(e) => setBusinessType(e.target.value as BusinessType)}
                    className="bizora-input mt-1.5 min-h-11 w-full px-3.5 py-2 text-sm"
                  >
                    {BUSINESS_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="biz-country"
                    className="block text-sm font-medium text-[var(--text-soft)]"
                  >
                    Country
                  </label>
                  <select
                    id="biz-country"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="bizora-input mt-1.5 min-h-11 w-full px-3.5 py-2 text-sm"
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
                    htmlFor="biz-currency"
                    className="block text-sm font-medium text-[var(--text-soft)]"
                  >
                    Currency
                  </label>
                  <select
                    id="biz-currency"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="bizora-input mt-1.5 min-h-11 w-full px-3.5 py-2 text-sm"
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
                    htmlFor="biz-phone"
                    className="block text-sm font-medium text-[var(--text-soft)]"
                  >
                    Business phone
                  </label>
                  <input
                    id="biz-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      setErrors((prev) => ({...prev, phone: ''}));
                    }}
                    placeholder="+91 98765 43210"
                    className="bizora-input mt-1.5 min-h-11 w-full px-3.5 py-2 text-sm"
                  />
                  {errors.phone && (
                    <p className="mt-1 text-xs text-[var(--negative)]">
                      {errors.phone}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="biz-email"
                    className="block text-sm font-medium text-[var(--text-soft)]"
                  >
                    Business email
                  </label>
                  <input
                    id="biz-email"
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setErrors((prev) => ({...prev, email: ''}));
                    }}
                    placeholder="billing@business.com"
                    className="bizora-input mt-1.5 min-h-11 w-full px-3.5 py-2 text-sm"
                  />
                  {errors.email && (
                    <p className="mt-1 text-xs text-[var(--negative)]">
                      {errors.email}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="biz-fy-month"
                    className="block text-sm font-medium text-[var(--text-soft)]"
                  >
                    Financial year start month
                  </label>
                  <select
                    id="biz-fy-month"
                    value={financialYearStartMonth}
                    onChange={(e) => setFinancialYearStartMonth(Number(e.target.value))}
                    className="bizora-input mt-1.5 min-h-11 w-full px-3.5 py-2 text-sm"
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
                    htmlFor="biz-address"
                    className="block text-sm font-medium text-[var(--text-soft)]"
                  >
                    Business address
                  </label>
                  <input
                    id="biz-address"
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Street, City, State, Postal Code"
                    className="bizora-input mt-1.5 min-h-11 w-full px-3.5 py-2 text-sm"
                  />
                </div>
              </div>

              {/* GST Configuration */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <label
                      htmlFor="biz-gst-toggle"
                      className="text-sm font-medium text-[var(--text)]"
                    >
                      GST registered
                    </label>
                    <p className="text-xs text-[var(--text-muted)]">
                      Enable only if this business holds a valid GST registration.
                    </p>
                  </div>
                  <input
                    id="biz-gst-toggle"
                    type="checkbox"
                    checked={gstRegistered}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setGstRegistered(next);
                      if (setupMode === 'manual') {
                        setManualModules((prev) => ({...prev, gst_reports: next}));
                      }
                      if (!next) {
                        setErrors((prev) => ({...prev, gstin: ''}));
                      }
                    }}
                    className="h-5 w-5 rounded border-[var(--border-strong)] accent-[var(--accent-ink)] dark:accent-[var(--accent)]"
                  />
                </div>

                {gstRegistered && (
                  <div className="mt-4">
                    <label
                      htmlFor="biz-gstin"
                      className="block text-sm font-medium text-[var(--text-soft)]"
                    >
                      GSTIN (optional)
                    </label>
                    <input
                      id="biz-gstin"
                      type="text"
                      maxLength={15}
                      value={gstin}
                      onChange={(e) => {
                        setGstin(e.target.value.toUpperCase());
                        setErrors((prev) => ({...prev, gstin: ''}));
                      }}
                      placeholder="27AAPFU0939F1ZV"
                      className="bizora-input mt-1.5 min-h-11 w-full px-3.5 py-2 font-mono text-sm uppercase"
                    />
                    {errors.gstin && (
                      <p className="mt-1 text-xs text-[var(--negative)]">
                        {errors.gstin}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Manual setup module picker */}
              {setupMode === 'manual' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h2 className="text-sm font-semibold text-[var(--text)]">
                        Module preferences
                      </h2>
                      <p className="text-xs text-[var(--text-muted)]">
                        Choose which modules appear in your navigation and dashboard.
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <label
                        htmlFor="manual-invoice-prefix"
                        className="text-xs font-medium text-[var(--text-soft)]"
                      >
                        Invoice prefix
                      </label>
                      <input
                        id="manual-invoice-prefix"
                        type="text"
                        maxLength={8}
                        value={defaultInvoicePrefix}
                        onChange={(e) => setDefaultInvoicePrefix(e.target.value.toUpperCase())}
                        className="bizora-input min-h-9 w-24 px-2.5 py-1 font-mono text-xs uppercase"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {MODULE_CATALOG.map((mod) => {
                      const checked = manualModules[mod.key];
                      return (
                        <label
                          key={mod.key}
                          className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                            checked
                              ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
                              : 'border-[var(--border)] bg-[var(--surface-subtle)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleManualModule(mod.key)}
                            className="mt-0.5 h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--accent-ink)] dark:accent-[var(--accent)]"
                          />
                          <div>
                            <p className="text-sm font-medium text-[var(--text)]">
                              {mod.label}
                            </p>
                            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                              {mod.description}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>

                  <label className="flex items-center gap-2.5 text-sm text-[var(--text)]">
                    <input
                      type="checkbox"
                      checked={defaultTaxEnabled}
                      onChange={(e) => setDefaultTaxEnabled(e.target.checked)}
                      className="h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--accent-ink)] dark:accent-[var(--accent)]"
                    />
                    <span>Enable default tax line items on new invoices</span>
                  </label>
                </div>
              )}

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="bizora-btn-primary inline-flex min-h-11 items-center gap-2 px-6 py-2.5 text-sm disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>Create business workspace</span>
                </button>
              </div>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}

function YesNoQuestion({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
      <p className="text-sm font-medium text-[var(--text)]">{label}</p>
      <p className="mt-0.5 text-xs text-[var(--text-muted)]">{hint}</p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => onChange(true)}
          className={`min-h-9 flex-1 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
            value
              ? 'border-[var(--accent-ink)] bg-[var(--accent-ink)] text-[var(--accent)] dark:border-[var(--accent)] dark:bg-[var(--accent)] dark:text-[var(--accent-ink)]'
              : 'bizora-btn-secondary'
          }`}
        >
          Yes
        </button>
        <button
          type="button"
          onClick={() => onChange(false)}
          className={`min-h-9 flex-1 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
            !value
              ? 'border-[var(--accent-ink)] bg-[var(--accent-ink)] text-[var(--accent)] dark:border-[var(--accent)] dark:bg-[var(--accent)] dark:text-[var(--accent-ink)]'
              : 'bizora-btn-secondary'
          }`}
        >
          No
        </button>
      </div>
    </div>
  );
}
