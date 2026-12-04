import {useEffect, useRef, useState, type ReactNode} from 'react';
import {Link, NavLink, useLocation, useNavigate} from 'react-router-dom';
import {
  BarChart3,
  Bell,
  Boxes,
  Briefcase,
  Building2,
  Check,
  CheckCheck,
  ChevronDown,
  FileSpreadsheet,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Package,
  Plus,
  Receipt,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Sun,
  Trash2,
  Truck,
  User as UserIcon,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {useBusiness} from '../contexts/BusinessContext';
import {useInventory} from '../contexts/InventoryContext';
import {useTheme} from '../contexts/ThemeContext';
import {useToast} from '../contexts/ToastContext';
import {formatDateTimeIST, formatQuantity} from '../lib/inventoryMath';
import {
  markAllStockNotificationsRead,
  markStockNotificationRead,
  restoreStockNotification,
  softDeleteStockNotification,
} from '../lib/notificationService';
import type {StockNotification} from '../types/database';

export function AppShell({children}: {children: ReactNode}) {
  const location = useLocation();
  const navigate = useNavigate();
  const {user, profile, signOut, updateProfile} = useAuth();
  const {businesses, selectedBusiness, selectedSettings, selectBusiness} = useBusiness();
  const {notifications} = useInventory();
  const {preference, setThemePreference} = useTheme();
  const {addToast} = useToast();

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [optimisticDeletedIds, setOptimisticDeletedIds] = useState<string[]>([]);
  const [optimisticRestoredIds, setOptimisticRestoredIds] = useState<string[]>([]);

  const switcherRef = useRef<HTMLDivElement | null>(null);
  const notifRef = useRef<HTMLDivElement | null>(null);
  const userMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMobileDrawerOpen(false);
    setNotifOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    setOptimisticDeletedIds([]);
    setOptimisticRestoredIds([]);
  }, [selectedBusiness?.id]);

  useEffect(() => {
    setOptimisticDeletedIds((prev) =>
      prev.filter((id) => !notifications.some((n) => n.id === id && Boolean(n.deleted_at)))
    );
    setOptimisticRestoredIds((prev) =>
      prev.filter((id) => !notifications.some((n) => n.id === id && !n.deleted_at))
    );
  }, [notifications]);

  const visibleNotifications = notifications.filter(
    (n) =>
      (optimisticRestoredIds.includes(n.id) || !n.deleted_at) &&
      !optimisticDeletedIds.includes(n.id)
  );
  const visibleUnreadCount = visibleNotifications.filter((n) => n.read_at === null).length;

  const handleUndoDeleteNotification = async (notificationId: string) => {
    setOptimisticDeletedIds((prev) => prev.filter((id) => id !== notificationId));
    setOptimisticRestoredIds((prev) =>
      prev.includes(notificationId) ? prev : [...prev, notificationId]
    );
    try {
      await restoreStockNotification(notificationId);
    } catch {
      setOptimisticRestoredIds((prev) => prev.filter((id) => id !== notificationId));
      addToast({
        type: 'error',
        title: 'Could not restore notification',
        description: 'Please try again.',
      });
    }
  };

  const handleDeleteNotification = async (item: StockNotification) => {
    setOptimisticRestoredIds((prev) => prev.filter((id) => id !== item.id));
    setOptimisticDeletedIds((prev) => (prev.includes(item.id) ? prev : [...prev, item.id]));
    try {
      await softDeleteStockNotification(item.id);
      addToast({
        type: 'info',
        title: 'Notification deleted',
        description: item.product_name,
        durationMs: 5000,
        actionLabel: 'Undo',
        onAction: () => {
          void handleUndoDeleteNotification(item.id);
        },
      });
    } catch {
      setOptimisticDeletedIds((prev) => prev.filter((id) => id !== item.id));
      addToast({
        type: 'error',
        title: 'Could not delete notification',
        description: 'Please try again.',
      });
    }
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(e.target as Node)) {
        setSwitcherOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSwitcherOpen(false);
        setNotifOpen(false);
        setUserMenuOpen(false);
        setMobileDrawerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  const enabledModules = selectedSettings?.enabled_modules;

  const handleCycleTheme = async () => {
    const next =
      preference === 'light' ? 'dark' : preference === 'dark' ? 'system' : 'light';
    setThemePreference(next);
    if (user) {
      await updateProfile({theme_preference: next});
    }
  };

  const handleSignOut = async () => {
    const {error} = await signOut();
    if (error) {
      addToast({type: 'error', title: 'Sign out failed', description: error});
      return;
    }
    navigate('/login', {replace: true});
  };

  const pageTitle =
    location.pathname === '/profile'
      ? 'Owner profile'
      : location.pathname === '/settings'
        ? 'Workspace settings'
        : location.pathname === '/categories'
          ? 'Categories'
          : location.pathname === '/products'
            ? 'Products'
            : location.pathname.startsWith('/products/')
              ? 'Product details'
              : location.pathname === '/services'
                ? 'Services'
                : location.pathname === '/inventory'
                  ? 'Inventory'
                  : location.pathname === '/sales/new'
                    ? 'New sale'
                    : location.pathname.startsWith('/sales/')
                      ? 'Sale invoice'
                      : location.pathname === '/sales'
                        ? 'Sales'
                        : location.pathname === '/purchases/new'
                          ? 'New purchase order'
                          : location.pathname.startsWith('/purchases/')
                            ? 'Purchase order'
                            : location.pathname === '/purchases'
                              ? 'Purchases'
                              : location.pathname.startsWith('/customers/')
                                ? 'Customer ledger'
                                : location.pathname === '/customers'
                                  ? 'Customers'
                                  : location.pathname.startsWith('/suppliers/')
                                    ? 'Supplier ledger'
                                    : location.pathname === '/suppliers'
                                      ? 'Suppliers'
                                      : location.pathname === '/expenses'
                                        ? 'Expenses'
                                        : location.pathname === '/staff'
                                          ? 'Staff & payroll'
                                          : location.pathname === '/reports'
                                            ? 'Financial reports'
                                            : location.pathname === '/gst-reports'
                                              ? 'GST reports'
                                              : location.pathname === '/intelligence'
                                                ? 'Bizora Intelligence'
                                                : 'Overview';

  useEffect(() => {
    document.title = `${pageTitle} — Bizora`;
  }, [pageTitle]);

  const ownerDisplayName =
    profile?.full_name?.trim() || user?.email?.split('@')[0] || 'Owner';

  const renderNavContent = () => (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center border-b border-slate-200 px-5 dark:border-slate-800">
        <Link
          to="/dashboard"
          className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100"
        >
          Bizora
        </Link>
      </div>

      <nav aria-label="Primary navigation" className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
        <div className="space-y-1">
          <NavLink
            to="/dashboard"
            className={({isActive}) =>
              `flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
              }`
            }
          >
            <LayoutDashboard className="h-4 w-4 shrink-0" />
            <span>Overview</span>
          </NavLink>
          <NavLink
            to="/intelligence"
            className={({isActive}) =>
              `flex min-h-10 items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-gradient-to-r from-[#0f172a] via-indigo-800 to-blue-700 text-white shadow-xs dark:from-indigo-600 dark:to-cyan-600'
                  : 'border border-indigo-200/70 bg-indigo-50/50 text-indigo-700 hover:bg-indigo-100/70 dark:border-indigo-900/60 dark:bg-indigo-950/30 dark:text-cyan-300 dark:hover:bg-indigo-950/60'
              }`
            }
          >
            <span className="flex items-center gap-3">
              <Sparkles className="h-4 w-4 shrink-0" />
              <span>Bizora Intelligence</span>
            </span>
          </NavLink>
        </div>

        <div className="space-y-1">
          <p className="px-3 pb-1 text-xs font-medium text-slate-500 dark:text-slate-400">
            Catalog & stock
          </p>
          <NavLink
            to="/products"
            className={({isActive}) =>
              `flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
              }`
            }
          >
            <Package className="h-4 w-4 shrink-0" />
            <span>Products</span>
          </NavLink>
          <NavLink
            to="/inventory"
            className={({isActive}) =>
              `flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
              }`
            }
          >
            <Boxes className="h-4 w-4 shrink-0" />
            <span>Inventory</span>
          </NavLink>
          {enabledModules?.services && (
            <NavLink
              to="/services"
              className={({isActive}) =>
                `flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
                }`
              }
            >
              <Briefcase className="h-4 w-4 shrink-0" />
              <span>Services</span>
            </NavLink>
          )}
          <NavLink
            to="/categories"
            className={({isActive}) =>
              `flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
              }`
            }
          >
            <FolderKanban className="h-4 w-4 shrink-0" />
            <span>Categories</span>
          </NavLink>
        </div>

        <div className="space-y-1">
          <p className="px-3 pb-1 text-xs font-medium text-slate-500 dark:text-slate-400">
            Transactions & parties
          </p>
          <NavLink
            to="/sales"
            className={({isActive}) =>
              `flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
              }`
            }
          >
            <ShoppingBag className="h-4 w-4 shrink-0" />
            <span>Sales</span>
          </NavLink>
          <NavLink
            to="/purchases"
            className={({isActive}) =>
              `flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
              }`
            }
          >
            <ShoppingCart className="h-4 w-4 shrink-0" />
            <span>Purchases</span>
          </NavLink>
          <NavLink
            to="/customers"
            className={({isActive}) =>
              `flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
              }`
            }
          >
            <Users className="h-4 w-4 shrink-0" />
            <span>Customers</span>
          </NavLink>
          <NavLink
            to="/suppliers"
            className={({isActive}) =>
              `flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
              }`
            }
          >
            <Truck className="h-4 w-4 shrink-0" />
            <span>Suppliers</span>
          </NavLink>
        </div>

        <div className="space-y-1">
          <p className="px-3 pb-1 text-xs font-medium text-slate-500 dark:text-slate-400">
            Finance, HR &amp; reports
          </p>
          {(enabledModules?.expenses ?? true) && (
            <NavLink
              to="/expenses"
              className={({isActive}) =>
                `flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
                }`
              }
            >
              <Receipt className="h-4 w-4 shrink-0" />
              <span>Expenses</span>
            </NavLink>
          )}
          {(enabledModules?.staff ?? true) && (
            <NavLink
              to="/staff"
              className={({isActive}) =>
                `flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
                }`
              }
            >
              <UserCheck className="h-4 w-4 shrink-0" />
              <span>Staff &amp; Payroll</span>
            </NavLink>
          )}
          <NavLink
            to="/reports"
            className={({isActive}) =>
              `flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
              }`
            }
          >
            <BarChart3 className="h-4 w-4 shrink-0" />
            <span>Financial Reports</span>
          </NavLink>
          {enabledModules?.gst_reports && (
            <NavLink
              to="/gst-reports"
              className={({isActive}) =>
                `flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
                }`
              }
            >
              <FileSpreadsheet className="h-4 w-4 shrink-0" />
              <span>GST Reports</span>
            </NavLink>
          )}
        </div>

        <div className="space-y-1 border-t border-slate-200 pt-4 dark:border-slate-800">
          <NavLink
            to="/settings"
            className={({isActive}) =>
              `flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
              }`
            }
          >
            <Settings className="h-4 w-4 shrink-0" />
            <span>Settings</span>
          </NavLink>
          <NavLink
            to="/profile"
            className={({isActive}) =>
              `flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
              }`
            }
          >
            <UserIcon className="h-4 w-4 shrink-0" />
            <span>Profile</span>
          </NavLink>
        </div>
      </nav>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop & Tablet Sidebar */}
      <aside className="no-print hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:block dark:border-slate-800 dark:bg-slate-900">
        {renderNavContent()}
      </aside>

      {/* Mobile & Tablet Drawer */}
      {mobileDrawerOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-3.5 right-3 rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
            {renderNavContent()}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 lg:hidden dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="hidden items-center gap-2 text-sm sm:flex">
              <span className="text-slate-500 dark:text-slate-400">
                {selectedBusiness?.name ?? 'Workspace'}
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                /
              </span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {pageTitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            {selectedBusiness && location.pathname !== '/intelligence' && (
              <Link
                to="/intelligence"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/80 px-2.5 py-2 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 dark:border-indigo-800/70 dark:bg-indigo-950/50 dark:text-cyan-300 dark:hover:bg-indigo-950"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden md:inline">Ask AI</span>
              </Link>
            )}
            {/* Business Switcher */}
            {selectedBusiness && (
              <div className="relative" ref={switcherRef}>
                <button
                  type="button"
                  onClick={() => {
                    setSwitcherOpen((prev) => !prev);
                    setUserMenuOpen(false);
                  }}
                  aria-haspopup="listbox"
                  aria-expanded={switcherOpen}
                  className="inline-flex min-h-10 max-w-44 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 sm:max-w-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                >
                  <Building2 className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                  <span className="truncate">{selectedBusiness.name}</span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                </button>

                {switcherOpen && (
                  <div
                    role="listbox"
                    aria-label="Switch business"
                    className="absolute right-0 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-800 dark:bg-slate-900"
                  >
                    <p className="px-2.5 py-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                      Your businesses
                    </p>
                    <div className="max-h-64 space-y-0.5 overflow-y-auto">
                      {businesses.map((biz) => {
                        const active = biz.id === selectedBusiness.id;
                        return (
                          <button
                            key={biz.id}
                            type="button"
                            role="option"
                            aria-selected={active}
                            onClick={() => {
                              selectBusiness(biz.id);
                              setSwitcherOpen(false);
                              addToast({
                                type: 'info',
                                title: `Switched to ${biz.name}`,
                              });
                            }}
                            className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${
                              active
                                ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                                : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="truncate font-medium">{biz.name}</p>
                              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                                {biz.business_type} · {biz.currency}
                              </p>
                            </div>
                            {active && <Check className="h-4 w-4 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                    <div className="mt-1.5 border-t border-slate-200 pt-1.5 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setSwitcherOpen(false);
                          navigate('/onboarding?mode=new');
                        }}
                        className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-indigo-600 transition-colors hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/40"
                      >
                        <Plus className="h-4 w-4 shrink-0" />
                        <span>Add business</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Notification Centre */}
            {selectedBusiness && (
              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen((prev) => !prev);
                    setSwitcherOpen(false);
                    setUserMenuOpen(false);
                  }}
                  aria-haspopup="dialog"
                  aria-expanded={notifOpen}
                  aria-label={
                    visibleUnreadCount > 0
                      ? `Stock notifications (${visibleUnreadCount} unread)`
                      : 'Stock notifications'
                  }
                  className="relative inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Bell className="h-4 w-4" />
                  {visibleUnreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 inline-flex min-h-4 min-w-4 items-center justify-center rounded-md bg-rose-600 px-1 text-[10px] font-bold text-white">
                      {visibleUnreadCount > 99 ? '99+' : visibleUnreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div
                    role="region"
                    aria-label="In-app stock notification centre"
                    className="absolute right-0 mt-2 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg sm:w-96 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          Stock alerts
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {visibleUnreadCount > 0
                            ? `${visibleUnreadCount} unread for ${selectedBusiness.name}`
                            : `All caught up for ${selectedBusiness.name}`}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {visibleUnreadCount > 0 && (
                          <button
                            type="button"
                            onClick={() => void markAllStockNotificationsRead(visibleNotifications)}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/40"
                          >
                            <CheckCheck className="h-3.5 w-3.5" />
                            <span>Mark all read</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {visibleNotifications.length === 0 ? (
                      <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                        No low-stock or out-of-stock notifications yet.
                      </div>
                    ) : (
                      <div className="max-h-80 divide-y divide-slate-200 overflow-y-auto dark:divide-slate-800">
                        {visibleNotifications.slice(0, 20).map((item) => {
                          const isUnread = item.read_at === null;
                          const isOut = item.notification_type === 'out_of_stock';
                          return (
                            <div
                              key={item.id}
                              className={`group flex w-full items-start gap-1 pr-2 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60 ${
                                isUnread ? 'bg-indigo-50/40 dark:bg-indigo-950/20' : ''
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  if (isUnread) {
                                    void markStockNotificationRead(item.id);
                                  }
                                  setNotifOpen(false);
                                  navigate(`/products/${item.product_id}`);
                                }}
                                className="flex min-w-0 flex-1 items-start gap-3 py-3 pl-4 pr-1 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600"
                              >
                                <span
                                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-sm ${
                                    isUnread
                                      ? isOut
                                        ? 'bg-rose-600'
                                        : 'bg-amber-500'
                                      : 'bg-slate-300 dark:bg-slate-700'
                                  }`}
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <span
                                      className={`inline-flex rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${
                                        isOut
                                          ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300'
                                          : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300'
                                      }`}
                                    >
                                      {isOut ? 'OUT OF STOCK' : 'LOW STOCK'}
                                    </span>
                                    <span className="text-[10px] text-slate-500 capitalize dark:text-slate-400">
                                      Email: {item.status}
                                    </span>
                                  </div>
                                  <p className="mt-1 truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                                    {item.product_name}
                                  </p>
                                  <p className="mt-0.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                                    Qty: {formatQuantity(item.current_stock)} {item.unit} · Threshold{' '}
                                    {formatQuantity(item.threshold)} {item.unit}
                                  </p>
                                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                    {formatDateTimeIST(item.created_at)}
                                  </p>
                                </div>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleDeleteNotification(item);
                                }}
                                aria-label="Delete notification"
                                title="Delete notification"
                                className="mt-2.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 opacity-100 transition-opacity hover:bg-slate-200/70 hover:text-rose-600 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-rose-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-right dark:border-slate-800 dark:bg-slate-950/60">
                      <Link
                        to="/settings"
                        onClick={() => setNotifOpen(false)}
                        className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                      >
                        Notification settings &amp; delivery log →
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Theme toggle */}
            <button
              type="button"
              onClick={() => void handleCycleTheme()}
              title={`Theme: ${preference}`}
              aria-label={`Theme: ${preference}. Click to switch.`}
              className="inline-flex min-h-10 min-w-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {preference === 'light' && <Sun className="h-4 w-4" />}
              {preference === 'dark' && <Moon className="h-4 w-4" />}
              {preference === 'system' && <Monitor className="h-4 w-4" />}
              <span className="hidden capitalize md:inline">{preference}</span>
            </button>

            {/* User menu */}
            <div className="relative" ref={userMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen((prev) => !prev);
                  setSwitcherOpen(false);
                  setNotifOpen(false);
                }}
                aria-haspopup="menu"
                aria-expanded={userMenuOpen}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-indigo-600 text-[11px] font-semibold text-white">
                  {profile?.avatar_url ? (
                    <img
                      src={profile.avatar_url}
                      alt={ownerDisplayName}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    ownerDisplayName.slice(0, 1).toUpperCase()
                  )}
                </span>
                <span className="hidden max-w-28 truncate sm:inline">{ownerDisplayName}</span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>

              {userMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-60 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="border-b border-slate-200 px-3 py-2 dark:border-slate-800">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {ownerDisplayName}
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {user?.email}
                    </p>
                  </div>
                  <div className="py-1">
                    <Link
                      to="/profile"
                      role="menuitem"
                      onClick={() => setUserMenuOpen(false)}
                      className="flex min-h-9 items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <UserIcon className="h-4 w-4" />
                      <span>Owner profile</span>
                    </Link>
                    <Link
                      to="/settings"
                      role="menuitem"
                      onClick={() => setUserMenuOpen(false)}
                      className="flex min-h-9 items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Settings className="h-4 w-4" />
                      <span>Business settings</span>
                    </Link>
                  </div>
                  <div className="border-t border-slate-200 pt-1 dark:border-slate-800">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void handleSignOut()}
                      className="flex min-h-9 w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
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

        {/* Main Content */}
        <main className="flex-1 px-4 py-6 pb-24 sm:px-6 lg:px-8 lg:pb-10">{children}</main>

        {/* Mobile Bottom Navigation */}
        <nav
          aria-label="Mobile bottom navigation"
          className="no-print fixed right-0 bottom-0 left-0 z-30 grid h-16 grid-cols-5 border-t border-slate-200 bg-white lg:hidden dark:border-slate-800 dark:bg-slate-900"
        >
          <NavLink
            to="/dashboard"
            className={({isActive}) =>
              `flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                isActive
                  ? 'text-indigo-600 dark:text-indigo-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`
            }
          >
            <LayoutDashboard className="h-5 w-5" />
            <span>Overview</span>
          </NavLink>
          <NavLink
            to="/sales"
            className={({isActive}) =>
              `flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                isActive
                  ? 'text-indigo-600 dark:text-indigo-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`
            }
          >
            <ShoppingBag className="h-5 w-5" />
            <span>Sales</span>
          </NavLink>
          <NavLink
            to="/purchases"
            className={({isActive}) =>
              `flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                isActive
                  ? 'text-indigo-600 dark:text-indigo-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`
            }
          >
            <ShoppingCart className="h-5 w-5" />
            <span>Purchases</span>
          </NavLink>
          <NavLink
            to="/products"
            className={({isActive}) =>
              `flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                isActive
                  ? 'text-indigo-600 dark:text-indigo-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`
            }
          >
            <Package className="h-5 w-5" />
            <span>Products</span>
          </NavLink>
          <NavLink
            to="/settings"
            className={({isActive}) =>
              `flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                isActive
                  ? 'text-indigo-600 dark:text-indigo-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`
            }
          >
            <Settings className="h-5 w-5" />
            <span>Settings</span>
          </NavLink>
        </nav>
      </div>
    </div>
  );
}
