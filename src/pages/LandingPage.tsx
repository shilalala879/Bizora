import {useEffect, useState, type FormEvent} from 'react';
import {Link} from 'react-router-dom';
import {
  ArrowUpRight,
  BellRing,
  Check,
  ChevronDown,
  FileText,
  Menu,
  Moon,
  Sparkles,
  Sun,
  TrendingUp,
  Receipt,
  Wallet,
  X,
} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {useTheme} from '../contexts/ThemeContext';
import {BizoraLogo} from '../components/BizoraLogo';
import {BalanceCard} from '../components/dashboard/BalanceCard';
import {MetricCard} from '../components/dashboard/MetricCard';
import {CashflowChart} from '../components/dashboard/CashflowChart';
import {DonutStatCard} from '../components/dashboard/DonutStatCard';
import type {DonutCategoryItem, MonthlyCashflowPoint} from '../lib/dashboardMetrics';

const PREVIEW_CASHFLOW_POINTS: MonthlyCashflowPoint[] = [
  {monthIndex: 0, month: 'Jan', income: 145000, expense: -62000, expenseAbs: 62000, net: 83000, isCurrentMonth: false},
  {monthIndex: 1, month: 'Feb', income: 168000, expense: -74000, expenseAbs: 74000, net: 94000, isCurrentMonth: false},
  {monthIndex: 2, month: 'Mar', income: 192000, expense: -81000, expenseAbs: 81000, net: 111000, isCurrentMonth: false},
  {monthIndex: 3, month: 'Apr', income: 158000, expense: -69000, expenseAbs: 69000, net: 89000, isCurrentMonth: false},
  {monthIndex: 4, month: 'May', income: 214000, expense: -92000, expenseAbs: 92000, net: 122000, isCurrentMonth: false},
  {monthIndex: 5, month: 'Jun', income: 248000, expense: -98000, expenseAbs: 98000, net: 150000, isCurrentMonth: false},
  {monthIndex: 6, month: 'Jul', income: 276000, expense: -104000, expenseAbs: 104000, net: 172000, isCurrentMonth: true},
  {monthIndex: 7, month: 'Aug', income: 195000, expense: -78000, expenseAbs: 78000, net: 117000, isCurrentMonth: false},
  {monthIndex: 8, month: 'Sep', income: 228000, expense: -86000, expenseAbs: 86000, net: 142000, isCurrentMonth: false},
  {monthIndex: 9, month: 'Oct', income: 262000, expense: -112000, expenseAbs: 112000, net: 150000, isCurrentMonth: false},
  {monthIndex: 10, month: 'Nov', income: 241000, expense: -95000, expenseAbs: 95000, net: 146000, isCurrentMonth: false},
  {monthIndex: 11, month: 'Dec', income: 294000, expense: -108000, expenseAbs: 108000, net: 186000, isCurrentMonth: false},
];

const PREVIEW_EXPENSE_ITEMS: DonutCategoryItem[] = [
  {name: 'Inventory Restock', amount: 48200, percent: 46, color: '#84E01A'},
  {name: 'Rent & Utilities', amount: 26400, percent: 25, color: '#1F4D40'},
  {name: 'Staff Payroll', amount: 18800, percent: 18, color: '#10B981'},
  {name: 'Logistics', amount: 11200, percent: 11, color: '#F5B301'},
];

const PREVIEW_INCOME_ITEMS: DonutCategoryItem[] = [
  {name: 'Retail Counter', amount: 162000, percent: 59, color: '#84E01A'},
  {name: 'Wholesale Orders', amount: 74000, percent: 27, color: '#1F4D40'},
  {name: 'Services', amount: 40000, percent: 14, color: '#10B981'},
];

const FEATURE_HIGHLIGHTS = [
  {
    icon: BellRing,
    title: 'Smart Inventory Alerts',
    description:
      'Set SKU thresholds once and trigger instant in-app and email alerts whenever stock runs low or hits zero.',
    bullets: ['Per-SKU minimum stock thresholds', 'Weighted Average Cost valuation', 'Instant soft-delete with Undo'],
  },
  {
    icon: Sparkles,
    title: 'AI Business Advisor',
    description:
      'Ask Bizora Intelligence plain-language questions backed directly by your confirmed sales, purchases, and expenses.',
    bullets: ['Profit margin & cashflow diagnostics', 'Slow-moving SKU & receivable review', 'Persistent chat across pages'],
  },
  {
    icon: FileText,
    title: 'Invoices and Payments',
    description:
      'Create GST-ready invoices, record partial or full settlements, and monitor receivables and supplier payables in ₹.',
    bullets: ['Indian Rupee (₹) grouping & GST summary', 'Returns & credit settlement ledger', 'Full P&L and cashflow reports'],
  },
] as const;

const FAQ_ITEMS = [
  {
    q: 'Are financial figures calculated from my live business records?',
    a: 'Yes. Every dashboard KPI, chart, inventory valuation, and report inside your Bizora workspace is computed directly from your saved database records—never from hard-coded placeholders.',
  },
  {
    q: 'Does Bizora support Indian Rupees (₹) and optional GST?',
    a: 'Yes. Amounts use Indian numbering format (e.g. ₹4,32,568.00) by default, and GST registration, GSTIN validation, and GST reports can be toggled per business anytime.',
  },
  {
    q: 'Can I manage more than one business from a single owner account?',
    a: 'Yes. Each business workspace keeps isolated ledgers, products, invoices, staff, and module preferences, and you can switch workspaces from the top bar.',
  },
  {
    q: 'How do automated low-stock and out-of-stock notifications work?',
    a: 'Whenever a sale or stock adjustment drops a SKU to or below its configured threshold, Bizora records an in-app stock alert and optionally dispatches an email to your verified alert address.',
  },
] as const;

export function LandingPage() {
  const {user} = useAuth();
  const {resolvedTheme, setThemePreference} = useTheme();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactStatus, setContactStatus] = useState<{type: 'ok' | 'err'; text: string} | null>(null);

  useEffect(() => {
    document.title = 'Bizora — Take Control of Your Business';
  }, []);

  const handleContactSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmedEmail = contactEmail.trim();
    if (!contactName.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmedEmail) || !contactMessage.trim()) {
      setContactStatus({
        type: 'err',
        text: 'Please enter your name, a valid email address, and a brief note.',
      });
      return;
    }
    setContactStatus({
      type: 'ok',
      text: 'Note captured. Sign up above to launch your Bizora workspace immediately.',
    });
    setContactName('');
    setContactEmail('');
    setContactMessage('');
  };

  return (
    <div className="bizora-canvas min-h-screen text-[var(--text)]">
      {/* Dark Green Hero Container */}
      <div className="mx-auto max-w-[1440px] px-3 pt-3 sm:px-6 sm:pt-5">
        <section className="bizora-hero-surface relative overflow-hidden rounded-[28px] px-5 pt-5 pb-32 sm:px-10 sm:pt-7 sm:pb-44">
          <div aria-hidden="true" className="bizora-hero-grid pointer-events-none absolute inset-0 opacity-75" />
          <div aria-hidden="true" className="bizora-hero-streak pointer-events-none absolute inset-0" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 h-80 w-[640px] -translate-x-1/2 rounded-full bg-[#84E01A]/12 blur-[120px]"
          />

          {/* 3-Zone Top Navigation */}
          <header className="relative z-20 mx-auto flex max-w-6xl items-center justify-between gap-4">
            <Link to="/" className="shrink-0">
              <BizoraLogo tone="light" size="md" />
            </Link>

            <nav aria-label="Primary landing navigation" className="hidden items-center gap-7 md:flex">
              <a
                href="#features"
                className="text-sm font-medium whitespace-nowrap text-[#CFE0D8] transition-colors hover:text-[#84E01A]"
              >
                Features
              </a>
              <a
                href="#pricing"
                className="text-sm font-medium whitespace-nowrap text-[#CFE0D8] transition-colors hover:text-[#84E01A]"
              >
                Pricing
              </a>
              <a
                href="#contact"
                className="text-sm font-medium whitespace-nowrap text-[#CFE0D8] transition-colors hover:text-[#84E01A]"
              >
                Contact
              </a>
              <a
                href="#faq"
                className="text-sm font-medium whitespace-nowrap text-[#CFE0D8] transition-colors hover:text-[#84E01A]"
              >
                FAQ
              </a>
            </nav>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setThemePreference(resolvedTheme === 'dark' ? 'light' : 'dark')}
                aria-label="Toggle color theme"
                className="hidden h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-white/85 transition-colors hover:bg-white/15 sm:inline-flex"
              >
                {resolvedTheme === 'dark' ? (
                  <Sun className="h-4 w-4 text-[#84E01A]" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </button>

              {user ? (
                <Link
                  to="/dashboard"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#84E01A] px-4 py-2 text-sm font-semibold whitespace-nowrap text-[#0B3B2E] transition-colors hover:bg-[#9AF02B]"
                >
                  <span>Dashboard</span>
                  <ArrowUpRight className="h-4 w-4" />
                </Link>
              ) : (
                <>
                  <Link
                    to="/login"
                    className="hidden min-h-10 items-center rounded-lg border border-white/20 px-4 py-2 text-sm font-medium whitespace-nowrap text-white transition-colors hover:bg-white/10 sm:inline-flex"
                  >
                    Login
                  </Link>
                  <Link
                    to="/signup"
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#84E01A] px-4 py-2 text-sm font-semibold whitespace-nowrap text-[#0B3B2E] transition-colors hover:bg-[#9AF02B]"
                  >
                    <span>Sign Up</span>
                    <ArrowUpRight className="h-4 w-4" />
                  </Link>
                </>
              )}

              <button
                type="button"
                onClick={() => setMobileNavOpen((prev) => !prev)}
                aria-label="Toggle navigation menu"
                aria-expanded={mobileNavOpen}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/20 bg-white/10 text-white md:hidden"
              >
                {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
            </div>
          </header>

          {/* Mobile Drawer Menu */}
          {mobileNavOpen && (
            <div className="relative z-20 mt-4 rounded-2xl border border-white/15 bg-[#082A20]/95 p-4 backdrop-blur-md md:hidden">
              <div className="flex flex-col gap-2">
                {[
                  {label: 'Features', href: '#features'},
                  {label: 'Pricing', href: '#pricing'},
                  {label: 'Contact', href: '#contact'},
                  {label: 'FAQ', href: '#faq'},
                ].map((item) => (
                  <a
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileNavOpen(false)}
                    className="rounded-lg px-3 py-2 text-sm font-medium text-white hover:bg-white/10"
                  >
                    {item.label}
                  </a>
                ))}
                {!user && (
                  <Link
                    to="/login"
                    onClick={() => setMobileNavOpen(false)}
                    className="mt-1 rounded-lg border border-white/20 px-3 py-2 text-center text-sm font-medium text-white"
                  >
                    Login
                  </Link>
                )}
              </div>
            </div>
          )}

          {/* Hero Copy & CTAs */}
          <div className="relative z-10 mx-auto mt-12 max-w-3xl text-center sm:mt-16">
            <h1 className="font-display text-4xl leading-[1.06] font-medium tracking-[-0.03em] text-white sm:text-6xl lg:text-[72px]">
              Take Control of
              <br />
              Your <span className="text-[#84E01A]">Business</span>
            </h1>

            <p className="mx-auto mt-5 max-w-xl text-sm leading-relaxed text-[#CFE0D8] sm:text-base">
              Track revenue, inventory, expenses, GST, and cashflow in one intelligent workspace
              built for modern Indian business owners.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                to={user ? '/dashboard' : '/signup'}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#84E01A] px-6 py-2.5 text-sm font-semibold text-[#0B3B2E] transition-colors hover:bg-[#9AF02B]"
              >
                <span>{user ? 'Open Dashboard' : 'Get Started'}</span>
                <ArrowUpRight className="h-4 w-4" />
              </Link>
              <a
                href="#features"
                className="inline-flex min-h-11 items-center rounded-lg border border-white/30 bg-white/5 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/15"
              >
                Learn More
              </a>
            </div>
          </div>
        </section>

        {/* Overlapping Dashboard Preview Card */}
        <div className="relative z-20 mx-auto -mt-24 max-w-6xl px-1 sm:-mt-32 sm:px-4">
          <div className="relative overflow-hidden rounded-3xl border border-[var(--border-strong)] bg-[var(--bg-from)] p-3 shadow-[0_24px_70px_rgba(8,42,32,0.22)] sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent)]" />
                <span className="text-xs font-semibold text-[var(--text)]">
                  Interactive Workspace Preview
                </span>
              </div>
              <span className="text-[11px] font-medium text-[var(--text-muted)]">
                Illustrative ₹ preview data · Real workspace syncs live from your records
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <BalanceCard
                businessName="Kaveri Traders"
                cashBalance={432568}
                inventoryValuation={194200}
                currencySymbol="₹"
                financialYearLabel="FY starts April"
                invoiceCount={48}
              />
              <MetricCard
                title="Total Revenue"
                value="₹2,76,000.00"
                changePercent={11.3}
                comparisonText="Last month ₹2,48,000.00"
                icon={TrendingUp}
              />
              <MetricCard
                title="Total Expenses"
                value="₹1,04,000.00"
                changePercent={6.1}
                invertTrendColor
                comparisonText="Last month ₹98,000.00"
                icon={Receipt}
              />
              <MetricCard
                title="Net Profit"
                value="₹1,72,000.00"
                changePercent={14.7}
                comparisonText="Last month ₹1,50,000.00"
                icon={Wallet}
              />
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <CashflowChart
                  selectedYear={2026}
                  availableYears={[2026]}
                  points={PREVIEW_CASHFLOW_POINTS}
                  totalBalance={1562000}
                  hasAnyData
                  currencySymbol="₹"
                  previewMode
                />
              </div>
              <div>
                <DonutStatCard
                  range="this_month"
                  incomeTotal={276000}
                  incomeItems={PREVIEW_INCOME_ITEMS}
                  expenseTotal={104600}
                  expenseItems={PREVIEW_EXPENSE_ITEMS}
                  currencySymbol="₹"
                  previewMode
                />
              </div>
            </div>

            {/* Soft bottom fade into canvas */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[var(--bg-from)] via-[var(--bg-from)]/75 to-transparent"
            />
          </div>
        </div>
      </div>

      {/* Features Section */}
      <section id="features" className="mx-auto max-w-6xl px-6 py-20 sm:py-24">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="font-display text-3xl font-semibold tracking-tight text-[var(--text)] sm:text-4xl">
            Start your smarter business journey.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[var(--text-muted)] sm:text-base">
            Discover solutions that empower your decisions — without spreadsheets or stitched-together apps.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
          {FEATURE_HIGHLIGHTS.map((feature) => {
            const Icon = feature.icon;
            return (
              <article
                key={feature.title}
                className="bizora-card bizora-card-hover flex flex-col justify-between p-6"
              >
                <div>
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#0B3B2E] text-[var(--accent)]">
                    <Icon className="h-5 w-5" />
                  </span>
                  <h3 className="mt-5 font-display text-lg font-semibold text-[var(--text)]">
                    {feature.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
                    {feature.description}
                  </p>
                </div>

                <ul className="mt-5 space-y-2 border-t border-[var(--border)] pt-4 text-xs text-[var(--text-soft)]">
                  {feature.bullets.map((bullet) => (
                    <li key={bullet} className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 shrink-0 text-[var(--positive)]" />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
      </section>

      {/* Pricing Section */}
      <section id="pricing" className="border-y border-[var(--border)] bg-[var(--surface-subtle)] py-20">
        <div className="mx-auto max-w-5xl px-6">
          <div className="mx-auto max-w-xl text-center">
            <h2 className="font-display text-3xl font-semibold tracking-tight text-[var(--text)]">
              Simple workspace plans
            </h2>
            <p className="mt-2 text-sm text-[var(--text-muted)]">
              Launch with full multi-business accounting, inventory thresholds, and AI advisory included.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="bizora-card p-7">
              <p className="text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                Starter Workspace
              </p>
              <p className="mt-3 font-display text-3xl font-bold text-[var(--text)] tabular-nums">
                ₹0 <span className="text-sm font-normal text-[var(--text-muted)]">/ month</span>
              </p>
              <p className="mt-2 text-sm text-[var(--text-muted)]">
                Built for solo owners, freelancers, and new shops establishing clean books.
              </p>
              <ul className="mt-6 space-y-2.5 text-sm text-[var(--text-soft)]">
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-[var(--positive)]" />
                  <span>Guided or manual module setup</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-[var(--positive)]" />
                  <span>Sales, Purchases, Expenses &amp; WAC Inventory</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-[var(--positive)]" />
                  <span>Real-time P&amp;L and GST summary</span>
                </li>
              </ul>
              <Link
                to={user ? '/dashboard' : '/signup'}
                className="bizora-btn-secondary mt-7 inline-flex min-h-11 w-full items-center justify-center px-4 py-2.5 text-sm font-semibold"
              >
                {user ? 'Go to Dashboard' : 'Start Free Workspace'}
              </Link>
            </div>

            <div className="bizora-hero-surface rounded-2xl p-7 text-white">
              <p className="text-xs font-semibold tracking-wider text-[var(--accent)] uppercase">
                Growth &amp; Intelligence
              </p>
              <p className="mt-3 font-display text-3xl font-bold tabular-nums">
                Included <span className="text-sm font-normal text-[#CFE0D8]">in Early Access</span>
              </p>
              <p className="mt-2 text-sm text-[#CFE0D8]">
                Full multi-business ledger isolation, automated stock emails, and Bizora Intelligence.
              </p>
              <ul className="mt-6 space-y-2.5 text-sm">
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-[var(--accent)]" />
                  <span>Unlimited businesses under one owner account</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-[var(--accent)]" />
                  <span>Automated low-stock &amp; zero-stock email alerts</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-[var(--accent)]" />
                  <span>Bizora Intelligence live AI business advisor</span>
                </li>
              </ul>
              <Link
                to={user ? '/dashboard' : '/signup'}
                className="bizora-btn-primary mt-7 inline-flex min-h-11 w-full items-center justify-center gap-1.5 px-4 py-2.5 text-sm"
              >
                <span>{user ? 'Open Workspace' : 'Create Account'}</span>
                <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ + Contact */}
      <section id="faq" className="mx-auto max-w-6xl px-6 py-20">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <h2 className="font-display text-2xl font-semibold tracking-tight text-[var(--text)] sm:text-3xl">
              Frequently asked questions
            </h2>
            <p className="mt-2 text-sm text-[var(--text-muted)]">
              Everything you need to know about onboarding and data accuracy.
            </p>

            <div className="mt-6 space-y-3">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div
                    key={item.q}
                    className="bizora-card overflow-hidden"
                  >
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-[var(--text)]"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform ${
                          isOpen ? 'rotate-180 text-[var(--accent-ink)] dark:text-[var(--accent)]' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="border-t border-[var(--border)] px-5 py-3.5 text-sm leading-relaxed text-[var(--text-muted)]">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div id="contact" className="lg:col-span-5">
            <div className="bizora-panel p-6">
              <h2 className="font-display text-xl font-semibold text-[var(--text)]">
                Have a question before starting?
              </h2>
              <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                Tell us about your business workflow or go straight into onboarding.
              </p>

              <form onSubmit={handleContactSubmit} className="mt-5 space-y-3.5" noValidate>
                <div>
                  <label htmlFor="landing-name" className="block text-xs font-medium text-[var(--text-soft)]">
                    Your name
                  </label>
                  <input
                    id="landing-name"
                    type="text"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Aarav Mehta"
                    className="bizora-input mt-1 min-h-10 w-full px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="landing-email" className="block text-xs font-medium text-[var(--text-soft)]">
                    Email address
                  </label>
                  <input
                    id="landing-email"
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="owner@company.in"
                    className="bizora-input mt-1 min-h-10 w-full px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="landing-msg" className="block text-xs font-medium text-[var(--text-soft)]">
                    Message
                  </label>
                  <textarea
                    id="landing-msg"
                    rows={3}
                    value={contactMessage}
                    onChange={(e) => setContactMessage(e.target.value)}
                    placeholder="Retail store with 2 warehouses and GST billing..."
                    className="bizora-input mt-1 w-full px-3 py-2 text-sm"
                  />
                </div>

                {contactStatus && (
                  <p
                    role="status"
                    className={`rounded-lg px-3 py-2 text-xs font-medium ${
                      contactStatus.type === 'ok'
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)] dark:text-[var(--accent)]'
                        : 'bg-rose-500/15 text-[var(--negative)]'
                    }`}
                  >
                    {contactStatus.text}
                  </p>
                )}

                <button
                  type="submit"
                  className="bizora-btn-primary inline-flex min-h-10 w-full items-center justify-center px-4 py-2 text-sm"
                >
                  Send Inquiry
                </button>
              </form>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-[var(--border)] py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 sm:flex-row">
          <BizoraLogo tone="auto" size="sm" />
          <p className="text-xs text-[var(--text-muted)]">
            Your Business. Understood. Your Growth. Guided. · © {new Date().getFullYear()} Bizora
          </p>
          <div className="flex items-center gap-4 text-xs font-medium text-[var(--text-muted)]">
            <a href="#features" className="hover:text-[var(--accent-ink)] dark:hover:text-[var(--accent)]">
              Features
            </a>
            <Link to="/login" className="hover:text-[var(--accent-ink)] dark:hover:text-[var(--accent)]">
              Login
            </Link>
            <Link to="/signup" className="hover:text-[var(--accent-ink)] dark:hover:text-[var(--accent)]">
              Sign Up
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
