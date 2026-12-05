import {useMemo, useRef, useState, type ReactNode} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {
  Building2,
  Check,
  ChevronDown,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import type {Business, ThemePreference} from '../types/database';

const QUICK_ROUTES = [
  {label: 'Dashboard', to: '/dashboard', keywords: 'overview home kpi cashflow'},
  {label: 'Products', to: '/products', keywords: 'sku catalog stock price'},
  {label: 'Inventory', to: '/inventory', keywords: 'stock ledger import export low stock'},
  {label: 'Sales', to: '/sales', keywords: 'invoices billing revenue'},
  {label: 'New Invoice / Sale', to: '/sales/new', keywords: 'create invoice bill'},
  {label: 'Purchases', to: '/purchases', keywords: 'purchase orders po suppliers'},
  {label: 'Customers', to: '/customers', keywords: 'receivables parties'},
  {label: 'Suppliers', to: '/suppliers', keywords: 'vendors payables'},
  {label: 'Expenses', to: '/expenses', keywords: 'bills costs rent'},
  {label: 'Reports', to: '/reports', keywords: 'profit loss p&l cashflow'},
  {label: 'GST Reports', to: '/gst-reports', keywords: 'tax gstr gst'},
  {label: 'Staff & Payroll', to: '/staff', keywords: 'employees attendance salary'},
  {label: 'Bizora Intelligence', to: '/intelligence', keywords: 'ai advisor chat gemini'},
  {label: 'Settings', to: '/settings', keywords: 'workspace modules notifications'},
] as const;

export function Topbar({
  pageTitle,
  onOpenMobileMenu,
  selectedBusiness,
  businesses,
  onSelectBusiness,
  switcherOpen,
  onToggleSwitcher,
  switcherRef,
  notificationSlot,
  preference,
  onCycleTheme,
  userMenuOpen,
  onToggleUserMenu,
  onCloseUserMenu,
  userMenuRef,
  ownerDisplayName,
  ownerEmail,
  avatarUrl,
  onSignOut,
  currentRoute,
}: {
  pageTitle: string;
  onOpenMobileMenu: () => void;
  selectedBusiness: Business | null;
  businesses: Business[];
  onSelectBusiness: (business: Business) => void;
  switcherOpen: boolean;
  onToggleSwitcher: () => void;
  switcherRef: React.RefObject<HTMLDivElement | null>;
  notificationSlot: ReactNode;
  preference: ThemePreference;
  onCycleTheme: () => void;
  userMenuOpen: boolean;
  onToggleUserMenu: () => void;
  onCloseUserMenu: () => void;
  userMenuRef: React.RefObject<HTMLDivElement | null>;
  ownerDisplayName: string;
  ownerEmail: string | null | undefined;
  avatarUrl: string | null | undefined;
  onSignOut: () => void;
  currentRoute: string;
}) {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const searchBlurTimeoutRef = useRef<number | null>(null);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return QUICK_ROUTES.filter(
      (item) =>
        item.label.toLowerCase().includes(q) || item.keywords.toLowerCase().includes(q)
    ).slice(0, 6);
  }, [searchQuery]);

  const handleJump = (to: string) => {
    setSearchQuery('');
    setSearchFocused(false);
    if (to === '/intelligence') {
      navigate(to, {state: {from: currentRoute}});
    } else {
      navigate(to);
    }
  };

  return (
    <header className="no-print bizora-shell-chrome sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-[var(--border)] px-4 sm:px-6">
      {/* Left: Hamburger + Page Title */}
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] transition-colors hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>

        <h1 className="truncate font-display text-lg font-semibold tracking-tight text-[var(--text)] sm:text-xl">
          {pageTitle}
        </h1>
      </div>

      {/* Right: Search pill + Business switcher + Notification bell + Theme + User profile */}
      <div className="flex items-center gap-2 sm:gap-3">
        {/* Pill Search Input */}
        <div className="relative hidden md:block">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (searchResults.length > 0) {
                handleJump(searchResults[0].to);
              }
            }}
          >
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-faint)]" />
            <input
              type="search"
              value={searchQuery}
              onFocus={() => {
                if (searchBlurTimeoutRef.current) {
                  window.clearTimeout(searchBlurTimeoutRef.current);
                }
                setSearchFocused(true);
              }}
              onBlur={() => {
                searchBlurTimeoutRef.current = window.setTimeout(() => {
                  setSearchFocused(false);
                }, 140);
              }}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search workspace…"
              aria-label="Search Bizora workspace"
              className="h-9 w-48 rounded-full border border-[var(--border-strong)] bg-[var(--surface-input)] pr-3.5 pl-9 text-xs text-[var(--text)] placeholder-[var(--text-faint)] transition-all focus:w-64 focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] focus:outline-none"
            />
          </form>

          {searchFocused && searchResults.length > 0 && (
            <div className="bizora-modal absolute right-0 mt-2 w-64 rounded-xl p-1.5">
              {searchResults.map((item) => (
                <button
                  key={item.to}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleJump(item.to);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium text-[var(--text)] transition-colors hover:bg-[var(--accent-soft)]"
                >
                  <span>{item.label}</span>
                  <span className="text-[10px] text-[var(--text-muted)]">Go →</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Business Switcher */}
        {selectedBusiness && (
          <div className="relative" ref={switcherRef}>
            <button
              type="button"
              onClick={onToggleSwitcher}
              aria-haspopup="listbox"
              aria-expanded={switcherOpen}
              className="inline-flex min-h-9 max-w-36 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] sm:max-w-48"
            >
              <Building2 className="h-3.5 w-3.5 shrink-0 text-[#0B3B2E] dark:text-[var(--accent)]" />
              <span className="truncate">{selectedBusiness.name}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
            </button>

            {switcherOpen && (
              <div
                role="listbox"
                aria-label="Switch business"
                className="bizora-modal absolute right-0 mt-2 w-72 rounded-2xl p-1.5"
              >
                <p className="px-2.5 py-1.5 text-xs font-medium text-[var(--text-muted)]">
                  Your businesses
                </p>
                <div className="bizora-thin-scroll max-h-64 space-y-0.5 overflow-y-auto">
                  {businesses.map((biz) => {
                    const active = biz.id === selectedBusiness.id;
                    return (
                      <button
                        key={biz.id}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => onSelectBusiness(biz)}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-sm transition-colors ${
                          active
                            ? 'bg-[var(--accent-soft)] text-[#0B3B2E] dark:text-[var(--accent)]'
                            : 'text-[var(--text)] hover:bg-[var(--surface)]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium">{biz.name}</p>
                          <p className="truncate text-xs text-[var(--text-muted)]">
                            {biz.business_type} · {biz.currency}
                          </p>
                        </div>
                        {active && <Check className="h-4 w-4 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-1.5 border-t border-[var(--border)] pt-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onToggleSwitcher();
                      navigate('/onboarding?mode=new');
                    }}
                    className="flex min-h-9 w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-[#0B3B2E] transition-colors hover:bg-[var(--accent-soft)] dark:text-[var(--accent)]"
                  >
                    <Plus className="h-4 w-4 shrink-0" />
                    <span>Add business</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Notification Bell */}
        {notificationSlot}

        {/* Theme Switch */}
        <button
          type="button"
          onClick={onCycleTheme}
          title={`Theme: ${preference}`}
          aria-label={`Theme: ${preference}. Click to switch.`}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] transition-colors hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)]"
        >
          {preference === 'light' && <Sun className="h-4 w-4" />}
          {preference === 'dark' && <Moon className="h-4 w-4" />}
          {preference === 'system' && <Monitor className="h-4 w-4" />}
        </button>

        {/* User Profile Pill */}
        <div className="relative" ref={userMenuRef}>
          <button
            type="button"
            onClick={onToggleUserMenu}
            aria-haspopup="menu"
            aria-expanded={userMenuOpen}
            className="inline-flex min-h-9 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] py-1 pr-2.5 pl-1.5 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)]"
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#0B3B2E] text-[11px] font-bold text-[#84E01A] ring-1 ring-[var(--accent-border)]">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={ownerDisplayName}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                ownerDisplayName.slice(0, 1).toUpperCase()
              )}
            </span>
            <span className="hidden max-w-28 truncate sm:inline">{ownerDisplayName}</span>
            <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          </button>

          {userMenuOpen && (
            <div
              role="menu"
              className="bizora-modal absolute right-0 mt-2 w-60 rounded-2xl p-1.5"
            >
              <div className="border-b border-[var(--border)] px-3 py-2">
                <p className="truncate text-sm font-semibold text-[var(--text)]">
                  {ownerDisplayName}
                </p>
                <p className="truncate text-xs text-[var(--text-muted)]">{ownerEmail}</p>
              </div>
              <div className="py-1">
                <Link
                  to="/profile"
                  role="menuitem"
                  onClick={onCloseUserMenu}
                  className="flex min-h-9 items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-[var(--text)] transition-colors hover:bg-[var(--accent-soft)]"
                >
                  <UserIcon className="h-4 w-4" />
                  <span>Owner profile</span>
                </Link>
                <Link
                  to="/settings"
                  role="menuitem"
                  onClick={onCloseUserMenu}
                  className="flex min-h-9 items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-[var(--text)] transition-colors hover:bg-[var(--accent-soft)]"
                >
                  <Settings className="h-4 w-4" />
                  <span>Business settings</span>
                </Link>
              </div>
              <div className="border-t border-[var(--border)] pt-1">
                <button
                  type="button"
                  role="menuitem"
                  onClick={onSignOut}
                  className="flex min-h-9 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-[var(--negative)] transition-colors hover:bg-rose-500/12"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Sign out</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
