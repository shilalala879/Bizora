import {useEffect, useState, type FormEvent} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Loader2,
  Mail,
  Monitor,
  Moon,
  RefreshCw,
  Send,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {useBusiness} from '../contexts/BusinessContext';
import {useInventory} from '../contexts/InventoryContext';
import {useTheme} from '../contexts/ThemeContext';
import {useToast} from '../contexts/ToastContext';
import {
  BUSINESS_TYPES,
  COUNTRIES,
  CURRENCIES,
  DEFAULT_ENABLED_MODULES,
  INDIAN_STATES,
  MODULE_CATALOG,
  MONTHS,
  extractStateCodeFromGstin,
  getCurrencySymbol,
} from '../lib/businessConfig';
import {formatDateTimeIST, formatQuantity} from '../lib/inventoryMath';
import {sanitizeProductImageUrl} from '../lib/inventoryService';
import {
  confirmNotificationEmailVerification,
  dispatchStockNotificationEmail,
  getNotificationServiceHealth,
  requestNotificationEmailVerification,
  sendTestStockNotificationEmail,
} from '../lib/notificationService';
import {isBasicValidEmail} from '../lib/stockAlertMath';
import {validateEmail, validateGSTIN, validatePhone} from '../lib/validation';
import {ConfirmDialog} from '../components/ConfirmDialog';
import type {
  BusinessType,
  EnabledModules,
  NotificationEmailMode,
  ThemePreference,
} from '../types/database';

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
  const {notifications} = useInventory();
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
  const [stateCode, setStateCode] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [savingBusiness, setSavingBusiness] = useState(false);

  // Business settings / modules state
  const [enabledModules, setEnabledModules] = useState<EnabledModules>(DEFAULT_ENABLED_MODULES);
  const [defaultTaxEnabled, setDefaultTaxEnabled] = useState(false);
  const [defaultInvoicePrefix, setDefaultInvoicePrefix] = useState('INV');
  const [savingModules, setSavingModules] = useState(false);

  // Inventory & catalog policies state (Phase 2)
  const [allowNegativeStock, setAllowNegativeStock] = useState(false);
  const [enableBarcode, setEnableBarcode] = useState(true);
  const [enableExpiryTracking, setEnableExpiryTracking] = useState(false);
  const [slowMovingDays, setSlowMovingDays] = useState('30');
  const [deadStockDays, setDeadStockDays] = useState('90');
  const [inventorySettingsError, setInventorySettingsError] = useState<string | null>(null);
  const [savingInventorySettings, setSavingInventorySettings] = useState(false);

  // Email notifications state
  const [emailNotifEnabled, setEmailNotifEnabled] = useState(false);
  const [notifEmailMode, setNotifEmailMode] = useState<NotificationEmailMode>('owner');
  const [customNotifEmail, setCustomNotifEmail] = useState('');
  const [customNotifVerified, setCustomNotifVerified] = useState(false);
  const [notifyLowStock, setNotifyLowStock] = useState(true);
  const [notifyOutOfStock, setNotifyOutOfStock] = useState(true);
  const [verificationCodeInput, setVerificationCodeInput] = useState('');
  const [verificationChallengeToken, setVerificationChallengeToken] = useState<string | null>(
    null
  );
  const [sendingVerification, setSendingVerification] = useState(false);
  const [confirmingVerification, setConfirmingVerification] = useState(false);
  const [savingNotifSettings, setSavingNotifSettings] = useState(false);
  const [sendingTestEmail, setSendingTestEmail] = useState(false);
  const [retryingNotifId, setRetryingNotifId] = useState<string | null>(null);
  const [notifError, setNotifError] = useState<string | null>(null);
  const [testEmailStatus, setTestEmailStatus] = useState<string | null>(null);
  const [emailProviderConfigured, setEmailProviderConfigured] = useState<boolean | null>(null);

  // Archive dialog state
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);
  const [archiving, setArchiving] = useState(false);

  useEffect(() => {
    void getNotificationServiceHealth()
      .then((res) => setEmailProviderConfigured(res.emailConfigured))
      .catch(() => setEmailProviderConfigured(false));
  }, []);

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
    setStateCode(selectedBusiness.state_code ?? '');
    setLogoUrl(selectedBusiness.logo_url ?? '');
    setErrors({});
  }, [selectedBusiness]);

  useEffect(() => {
    if (!selectedSettings) return;
    setEnabledModules(selectedSettings.enabled_modules ?? DEFAULT_ENABLED_MODULES);
    setDefaultTaxEnabled(selectedSettings.default_tax_enabled);
    setDefaultInvoicePrefix(selectedSettings.default_invoice_prefix || 'INV');
    setAllowNegativeStock(Boolean(selectedSettings.allow_negative_stock));
    setEnableBarcode(selectedSettings.enable_barcode !== false);
    setEnableExpiryTracking(Boolean(selectedSettings.enable_expiry_tracking));
    setSlowMovingDays(String(selectedSettings.slow_moving_days ?? 30));
    setDeadStockDays(String(selectedSettings.dead_stock_days ?? 90));
    setInventorySettingsError(null);

    setEmailNotifEnabled(Boolean(selectedSettings.email_notifications_enabled));
    setNotifEmailMode(
      selectedSettings.notification_email_mode === 'custom' ? 'custom' : 'owner'
    );
    setCustomNotifEmail(selectedSettings.notification_email ?? '');
    setCustomNotifVerified(Boolean(selectedSettings.notification_email_verified));
    setNotifyLowStock(selectedSettings.notify_low_stock !== false);
    setNotifyOutOfStock(selectedSettings.notify_out_of_stock !== false);
    setVerificationChallengeToken(null);
    setVerificationCodeInput('');
    setNotifError(null);
    setTestEmailStatus(null);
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
    if (logoUrl.trim() && !sanitizeProductImageUrl(logoUrl)) {
      nextErrors.logoUrl = 'Enter a valid https:// or http:// URL for the business logo.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const resolvedStateCode =
      stateCode.trim() ||
      (gstRegistered && gstin.trim() ? extractStateCodeFromGstin(gstin) ?? '' : '');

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
      state_code: resolvedStateCode || null,
      logo_url: logoUrl.trim() ? sanitizeProductImageUrl(logoUrl) : null,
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

  const handleSaveInventorySettings = async (e: FormEvent) => {
    e.preventDefault();
    setInventorySettingsError(null);
    const slowDays = Math.trunc(Number(slowMovingDays));
    const deadDays = Math.trunc(Number(deadStockDays));

    if (!Number.isFinite(slowDays) || slowDays < 1 || slowDays > 3650) {
      setInventorySettingsError('Slow-moving threshold must be between 1 and 3650 days.');
      return;
    }
    if (!Number.isFinite(deadDays) || deadDays < slowDays || deadDays > 3650) {
      setInventorySettingsError(
        'Dead-stock threshold must be greater than or equal to slow-moving days (max 3650).'
      );
      return;
    }

    setSavingInventorySettings(true);
    const {error} = await updateBusinessSettings(selectedBusiness.id, {
      allow_negative_stock: allowNegativeStock,
      enable_barcode: enableBarcode,
      enable_expiry_tracking: enableExpiryTracking,
      slow_moving_days: slowDays,
      dead_stock_days: deadDays,
    });
    setSavingInventorySettings(false);

    if (error) {
      addToast({type: 'error', title: 'Failed to save inventory policies', description: error});
      return;
    }

    addToast({type: 'success', title: 'Inventory & catalog settings saved'});
  };

  const normalizedCustomEmail = customNotifEmail.trim().toLowerCase();
  const savedVerifiedEmail = (selectedSettings?.notification_email ?? '').trim().toLowerCase();
  const isCustomEmailVerifiedNow =
    customNotifVerified &&
    normalizedCustomEmail.length > 0 &&
    normalizedCustomEmail === savedVerifiedEmail;

  const isEffectiveRecipientVerified =
    notifEmailMode === 'owner'
      ? Boolean(user?.email && user.emailVerified)
      : isCustomEmailVerifiedNow;

  const handleRequestVerificationCode = async () => {
    setNotifError(null);
    if (!isBasicValidEmail(normalizedCustomEmail)) {
      setNotifError('Enter a valid custom email address before requesting verification.');
      return;
    }
    setSendingVerification(true);
    try {
      const result = await requestNotificationEmailVerification({
        businessId: selectedBusiness.id,
        email: normalizedCustomEmail,
      });
      setVerificationChallengeToken(result.challengeToken);
      setVerificationCodeInput('');
      addToast({
        type: 'success',
        title: 'Verification code sent',
        description: `Enter the 6-digit code sent to ${result.recipientEmail}.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to send verification code.';
      setNotifError(msg);
      addToast({type: 'error', title: 'Verification send failed', description: msg});
    } finally {
      setSendingVerification(false);
    }
  };

  const handleConfirmVerificationCode = async () => {
    setNotifError(null);
    if (!verificationChallengeToken) {
      setNotifError('Request a verification code first.');
      return;
    }
    if (!/^\d{6}$/.test(verificationCodeInput.trim())) {
      setNotifError('Enter the 6-digit verification code from your inbox.');
      return;
    }
    setConfirmingVerification(true);
    try {
      const res = await confirmNotificationEmailVerification({
        businessId: selectedBusiness.id,
        email: normalizedCustomEmail,
        code: verificationCodeInput.trim(),
        challengeToken: verificationChallengeToken,
      });
      if (res.verified) {
        setCustomNotifVerified(true);
        setVerificationChallengeToken(null);
        setVerificationCodeInput('');
        addToast({
          type: 'success',
          title: 'Notification email verified',
          description: `${res.email} is verified for ${selectedBusiness.name}.`,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Code verification failed.';
      setNotifError(msg);
      addToast({type: 'error', title: 'Verification failed', description: msg});
    } finally {
      setConfirmingVerification(false);
    }
  };

  const handleSaveNotificationSettings = async (e: FormEvent) => {
    e.preventDefault();
    setNotifError(null);

    if (notifEmailMode === 'custom') {
      if (!isBasicValidEmail(normalizedCustomEmail)) {
        setNotifError('Enter a valid custom notification email address.');
        return;
      }
      if (emailNotifEnabled && !isCustomEmailVerifiedNow) {
        setNotifError(
          'Verify your custom notification email address with the 6-digit code before enabling email alerts.'
        );
        return;
      }
    } else if (emailNotifEnabled && (!user?.email || !user.emailVerified)) {
      setNotifError('Owner account email must be verified before enabling email alerts.');
      return;
    }

    setSavingNotifSettings(true);
    const {error} = await updateBusinessSettings(selectedBusiness.id, {
      email_notifications_enabled: emailNotifEnabled,
      notification_email_mode: notifEmailMode,
      notification_email:
        notifEmailMode === 'custom' ? normalizedCustomEmail || null : null,
      notification_email_verified:
        notifEmailMode === 'custom' ? isCustomEmailVerifiedNow : false,
      notify_low_stock: notifyLowStock,
      notify_out_of_stock: notifyOutOfStock,
    });
    setSavingNotifSettings(false);

    if (error) {
      setNotifError(error);
      addToast({type: 'error', title: 'Could not save notification settings', description: error});
      return;
    }

    addToast({type: 'success', title: 'Stock email notification settings saved'});
  };

  const handleSendTestEmail = async () => {
    setNotifError(null);
    setTestEmailStatus(null);
    if (!isEffectiveRecipientVerified) {
      setNotifError('Verify the selected recipient email address before sending a test email.');
      return;
    }

    // Save current notification preferences first if owner mode or verified custom mode matches
    if (
      selectedSettings?.notification_email_mode !== notifEmailMode ||
      (notifEmailMode === 'custom' &&
        (selectedSettings?.notification_email ?? '').toLowerCase() !== normalizedCustomEmail)
    ) {
      await updateBusinessSettings(selectedBusiness.id, {
        notification_email_mode: notifEmailMode,
        notification_email:
          notifEmailMode === 'custom' ? normalizedCustomEmail || null : null,
        notification_email_verified:
          notifEmailMode === 'custom' ? isCustomEmailVerifiedNow : false,
      });
    }

    setSendingTestEmail(true);
    try {
      const res = await sendTestStockNotificationEmail({businessId: selectedBusiness.id});
      const msg = `Test email delivered to ${res.recipientEmail} at ${formatDateTimeIST(res.sentAt)}${res.providerMessageId ? ` (ID: ${res.providerMessageId})` : ''}.`;
      setTestEmailStatus(msg);
      addToast({
        type: 'success',
        title: 'Test email delivered',
        description: `Sent to ${res.recipientEmail}`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Test email delivery failed.';
      setNotifError(msg);
      addToast({type: 'error', title: 'Test email failed', description: msg});
    } finally {
      setSendingTestEmail(false);
    }
  };

  const handleRetryNotification = async (notificationId: string) => {
    setRetryingNotifId(notificationId);
    try {
      const res = await dispatchStockNotificationEmail({
        businessId: selectedBusiness.id,
        notificationId,
      });
      if (res.status === 'sent') {
        addToast({
          type: 'success',
          title: 'Alert email delivered',
          description: res.recipientEmail ? `Sent to ${res.recipientEmail}` : undefined,
        });
      } else if (res.status === 'skipped') {
        addToast({
          type: 'info',
          title: 'Alert skipped',
          description: res.reason ?? undefined,
        });
      } else {
        addToast({
          type: 'error',
          title: 'Email delivery failed',
          description: res.error ?? undefined,
        });
      }
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Retry failed',
        description: err instanceof Error ? err.message : 'Unable to resend email.',
      });
    } finally {
      setRetryingNotifId(null);
    }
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

            <div>
              <label
                htmlFor="settings-state-code"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                State (for GST split)
              </label>
              <select
                id="settings-state-code"
                value={stateCode}
                onChange={(e) => setStateCode(e.target.value)}
                className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="">Not set</option>
                {INDIAN_STATES.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="settings-logo-url"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Invoice logo URL (optional)
              </label>
              <input
                id="settings-logo-url"
                type="url"
                maxLength={500}
                value={logoUrl}
                onChange={(e) => {
                  setLogoUrl(e.target.value);
                  setErrors((prev) => ({...prev, logoUrl: ''}));
                }}
                placeholder="https://example.com/logo.png"
                className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              {errors.logoUrl && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{errors.logoUrl}</p>
              )}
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
                    const upper = e.target.value.toUpperCase();
                    setGstin(upper);
                    setErrors((prev) => ({...prev, gstin: ''}));
                    if (!stateCode) {
                      const extracted = extractStateCodeFromGstin(upper);
                      if (extracted) setStateCode(extracted);
                    }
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

      {/* Inventory & Catalog Policies */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Inventory & catalog policies
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Control stock guardrails, optional barcode & batch expiry fields, and slow/dead-stock reporting windows.
        </p>

        <form onSubmit={handleSaveInventorySettings} className="mt-5 space-y-4">
          <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Allow negative stock
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Off by default. When enabled, stock reductions and sales can take product balances below zero.
              </p>
            </div>
            <input
              type="checkbox"
              checked={allowNegativeStock}
              onChange={(e) => setAllowNegativeStock(e.target.checked)}
              className="mt-0.5 h-5 w-5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
            />
          </label>

          <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Enable product barcodes
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Show barcode fields and barcode search on Products.
              </p>
            </div>
            <input
              type="checkbox"
              checked={enableBarcode}
              onChange={(e) => setEnableBarcode(e.target.checked)}
              className="mt-0.5 h-5 w-5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
            />
          </label>

          <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Enable batch & expiry tracking by default
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Surface batch numbers and expiry dates for new products and stock receipts.
              </p>
            </div>
            <input
              type="checkbox"
              checked={enableExpiryTracking}
              onChange={(e) => setEnableExpiryTracking(e.target.checked)}
              className="mt-0.5 h-5 w-5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
            />
          </label>

          <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
            <div>
              <label
                htmlFor="settings-slow-days"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Slow-moving stock threshold (days)
              </label>
              <input
                id="settings-slow-days"
                type="number"
                min={1}
                max={3650}
                value={slowMovingDays}
                onChange={(e) => setSlowMovingDays(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="settings-dead-days"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Dead-stock threshold (days)
              </label>
              <input
                id="settings-dead-days"
                type="number"
                min={1}
                max={3650}
                value={deadStockDays}
                onChange={(e) => setDeadStockDays(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          {inventorySettingsError && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              {inventorySettingsError}
            </p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingInventorySettings}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {savingInventorySettings && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Save inventory policies</span>
            </button>
          </div>
        </form>
      </section>

      {/* Automated Stock Email Notifications */}
      <section
        id="email-notifications"
        className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Email notifications
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Automatically notify the business owner when {selectedBusiness.name} products fall
              to or below their low-stock threshold or reach zero stock.
            </p>
          </div>
          {emailProviderConfigured === false && (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>Email delivery not configured</span>
            </span>
          )}
        </div>

        <form onSubmit={handleSaveNotificationSettings} className="mt-5 space-y-5">
          {/* Master Enable Toggle */}
          <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Enable automated stock email alerts
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Sends state-transition emails for saved inventory movements, sales, and purchase
                returns without duplicate spamming.
              </p>
            </div>
            <input
              type="checkbox"
              checked={emailNotifEnabled}
              onChange={(e) => {
                setEmailNotifEnabled(e.target.checked);
                setNotifError(null);
              }}
              className="mt-0.5 h-5 w-5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
            />
          </label>

          {/* Recipient Email Selection */}
          <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              Notification recipient email
            </p>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                  notifEmailMode === 'owner'
                    ? 'border-indigo-500 bg-indigo-50/40 dark:border-indigo-500/60 dark:bg-indigo-950/20'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <input
                  type="radio"
                  name="notif-email-mode"
                  checked={notifEmailMode === 'owner'}
                  onChange={() => {
                    setNotifEmailMode('owner');
                    setNotifError(null);
                  }}
                  className="mt-0.5 h-4 w-4 text-indigo-600 focus:ring-indigo-600"
                />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Owner account email
                  </p>
                  <p className="mt-0.5 truncate font-mono text-xs text-slate-600 dark:text-slate-400">
                    {user?.email ?? 'Not available'}
                  </p>
                  {user?.emailVerified && (
                    <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>Verified account email</span>
                    </span>
                  )}
                </div>
              </label>

              <label
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                  notifEmailMode === 'custom'
                    ? 'border-indigo-500 bg-indigo-50/40 dark:border-indigo-500/60 dark:bg-indigo-950/20'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <input
                  type="radio"
                  name="notif-email-mode"
                  checked={notifEmailMode === 'custom'}
                  onChange={() => {
                    setNotifEmailMode('custom');
                    setNotifError(null);
                  }}
                  className="mt-0.5 h-4 w-4 text-indigo-600 focus:ring-indigo-600"
                />
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Custom notification email
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Requires 6-digit inbox verification before alerts can be enabled.
                  </p>
                </div>
              </label>
            </div>

            {notifEmailMode === 'custom' && (
              <div className="space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                  <div className="flex-1">
                    <label
                      htmlFor="settings-notif-custom-email"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Custom recipient email address
                    </label>
                    <input
                      id="settings-notif-custom-email"
                      type="email"
                      maxLength={254}
                      value={customNotifEmail}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCustomNotifEmail(val);
                        setNotifError(null);
                        if (val.trim().toLowerCase() !== savedVerifiedEmail) {
                          setCustomNotifVerified(false);
                        } else {
                          setCustomNotifVerified(
                            Boolean(selectedSettings?.notification_email_verified)
                          );
                        }
                      }}
                      placeholder="alerts@yourbusiness.com"
                      className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={sendingVerification || isCustomEmailVerifiedNow}
                    onClick={() => void handleRequestVerificationCode()}
                    className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                  >
                    {sendingVerification ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Mail className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {isCustomEmailVerifiedNow ? 'Verified' : 'Send verification code'}
                    </span>
                  </button>
                </div>

                {isCustomEmailVerifiedNow ? (
                  <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>{normalizedCustomEmail} is verified and ready for alerts.</span>
                  </p>
                ) : (
                  verificationChallengeToken && (
                    <div className="flex flex-col gap-2 rounded-lg border border-indigo-200 bg-indigo-50/50 p-3 sm:flex-row sm:items-end dark:border-indigo-900/60 dark:bg-indigo-950/30">
                      <div className="flex-1">
                        <label
                          htmlFor="settings-notif-otp"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Enter 6-digit verification code sent to {normalizedCustomEmail}
                        </label>
                        <input
                          id="settings-notif-otp"
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={verificationCodeInput}
                          onChange={(e) =>
                            setVerificationCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                          }
                          placeholder="123456"
                          className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm tracking-widest text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={confirmingVerification}
                        onClick={() => void handleConfirmVerificationCode()}
                        className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                      >
                        {confirmingVerification && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        <span>Verify email</span>
                      </button>
                    </div>
                  )
                )}
              </div>
            )}
          </div>

          {/* Separate Low-Stock & Out-of-Stock Alert Toggles */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Low-stock email alerts
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Alert once when stock reaches or drops below threshold (&gt; 0).
                </p>
              </div>
              <input
                type="checkbox"
                checked={notifyLowStock}
                onChange={(e) => setNotifyLowStock(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
              />
            </label>

            <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Out-of-stock email alerts
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  High-priority alert when available stock reaches zero.
                </p>
              </div>
              <input
                type="checkbox"
                checked={notifyOutOfStock}
                onChange={(e) => setNotifyOutOfStock(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
              />
            </label>
          </div>

          {notifError && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              {notifError}
            </p>
          )}

          {testEmailStatus && (
            <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
              {testEmailStatus}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              disabled={sendingTestEmail || !isEffectiveRecipientVerified}
              onClick={() => void handleSendTestEmail()}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              {sendingTestEmail ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>Send Test Email</span>
            </button>

            <button
              type="submit"
              disabled={savingNotifSettings}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {savingNotifSettings && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Save notification settings</span>
            </button>
          </div>
        </form>

        {/* Recent Alert Delivery Outbox */}
        <div className="mt-6 border-t border-slate-200 pt-5 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Recent stock alert delivery log
          </h3>
          {notifications.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              No low-stock or out-of-stock alerts have been triggered for {selectedBusiness.name}{' '}
              yet.
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                    <th className="px-3.5 py-2.5 font-medium">Alert time (IST)</th>
                    <th className="px-3.5 py-2.5 font-medium">Product</th>
                    <th className="px-3.5 py-2.5 font-medium">Type</th>
                    <th className="px-3.5 py-2.5 font-medium">Recipient</th>
                    <th className="px-3.5 py-2.5 font-medium">Status</th>
                    <th className="px-3.5 py-2.5 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {notifications.slice(0, 10).map((n) => (
                    <tr key={n.id}>
                      <td className="px-3.5 py-2.5 font-mono whitespace-nowrap text-slate-600 dark:text-slate-400">
                        {formatDateTimeIST(n.created_at)}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <Link
                          to={`/products/${n.product_id}`}
                          className="font-medium text-slate-900 hover:text-indigo-600 dark:text-slate-100 dark:hover:text-indigo-400"
                        >
                          {n.product_name}
                        </Link>
                        <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {formatQuantity(n.current_stock)} {n.unit} / thr{' '}
                          {formatQuantity(n.threshold)} {n.unit}
                        </p>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                            n.notification_type === 'out_of_stock'
                              ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300'
                              : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300'
                          }`}
                        >
                          {n.notification_type === 'out_of_stock' ? 'OUT OF STOCK' : 'LOW STOCK'}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-slate-600 dark:text-slate-300">
                        {n.recipient_email ?? '—'}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold capitalize ${
                            n.status === 'sent'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : n.status === 'failed'
                                ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300'
                                : 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {n.status}
                        </span>
                        {n.error_message && (
                          <p className="mt-0.5 max-w-xs truncate text-[11px] text-slate-500 dark:text-slate-400" title={n.error_message}>
                            {n.error_message}
                          </p>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        {(n.status === 'failed' || n.status === 'pending') && (
                          <button
                            type="button"
                            disabled={retryingNotifId === n.id}
                            onClick={() => void handleRetryNotification(n.id)}
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-indigo-600 hover:bg-indigo-50 disabled:opacity-50 dark:border-slate-700 dark:text-indigo-400 dark:hover:bg-indigo-950/40"
                          >
                            {retryingNotifId === n.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <RefreshCw className="h-3 w-3" />
                            )}
                            <span>Retry</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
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
