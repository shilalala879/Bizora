import {useEffect, useRef, useState, type ReactNode} from 'react';
import {Link, useLocation, useNavigate} from 'react-router-dom';
import {Bell, CheckCheck, Trash2, X} from 'lucide-react';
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
import {resolveSceneVariant} from './AuroraBackground';
import {Sidebar} from './Sidebar';
import {Topbar} from './Topbar';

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
        ? 'Settings'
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
                    ? 'New Invoice'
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
                                            ? 'Reports'
                                            : location.pathname === '/gst-reports'
                                              ? 'GST reports'
                                              : location.pathname === '/intelligence'
                                                ? 'Bizora Intelligence'
                                                : 'Dashboard';

  useEffect(() => {
    document.title = `${pageTitle} — Bizora`;
  }, [pageTitle]);

  const ownerDisplayName =
    profile?.full_name?.trim() || user?.email?.split('@')[0] || 'Owner';

  const isOnIntelligence = location.pathname === '/intelligence';
  const currentRoute = `${location.pathname}${location.search}${location.hash}`;
  const intelligenceLinkState = isOnIntelligence ? location.state : {from: currentRoute};
  const sceneVariant = resolveSceneVariant(location.pathname);

  const notificationSlot = selectedBusiness ? (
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
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] transition-colors hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)]"
      >
        <Bell className="h-4 w-4" />
        {visibleUnreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#FF5C7A] ring-2 ring-white dark:ring-[#082A20]"
          />
        )}
      </button>

      {notifOpen && (
        <div
          role="region"
          aria-label="In-app stock notification centre"
          className="bizora-modal absolute right-0 mt-2 w-80 overflow-hidden rounded-2xl sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
            <div>
              <p className="text-sm font-semibold text-[var(--text)]">Stock alerts</p>
              <p className="text-[11px] text-[var(--text-muted)]">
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
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[#0B3B2E] transition-colors hover:bg-[var(--accent-soft)] dark:text-[var(--accent)]"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  <span>Mark all read</span>
                </button>
              )}
            </div>
          </div>

          {visibleNotifications.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
              No low-stock or out-of-stock notifications yet.
            </div>
          ) : (
            <div className="bizora-thin-scroll max-h-80 divide-y divide-[var(--divider-row)] overflow-y-auto">
              {visibleNotifications.slice(0, 20).map((item) => {
                const isUnread = item.read_at === null;
                const isOut = item.notification_type === 'out_of_stock';
                return (
                  <div
                    key={item.id}
                    className={`group flex w-full items-start gap-1 pr-2 transition-colors hover:bg-[var(--accent-soft)] ${
                      isUnread ? 'bg-[rgba(132,224,26,0.08)]' : ''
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
                      className="flex min-w-0 flex-1 items-start gap-3 py-3 pl-4 pr-1 text-left"
                    >
                      <span
                        className={`mt-1.5 h-2 w-2 shrink-0 rounded-sm ${
                          isUnread
                            ? isOut
                              ? 'bg-[#FF5C7A]'
                              : 'bg-[#F5B301]'
                            : 'bg-[var(--border-strong)]'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-flex rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${
                              isOut
                                ? 'border-rose-500/35 bg-rose-500/15 text-rose-700 dark:text-[#FF5C7A]'
                                : 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-[#F5B301]'
                            }`}
                          >
                            {isOut ? 'OUT OF STOCK' : 'LOW STOCK'}
                          </span>
                          <span className="text-[10px] text-[var(--text-muted)] capitalize">
                            Email: {item.status}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-xs font-semibold text-[var(--text)]">
                          {item.product_name}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                          Qty: {formatQuantity(item.current_stock)} {item.unit} · Threshold{' '}
                          {formatQuantity(item.threshold)} {item.unit}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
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
                      className="mt-2.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] opacity-100 transition-opacity hover:bg-rose-500/15 hover:text-[var(--negative)] focus-visible:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="border-t border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2.5 text-right">
            <Link
              to="/settings"
              onClick={() => setNotifOpen(false)}
              className="text-xs font-semibold text-[#0B3B2E] hover:underline dark:text-[var(--accent)]"
            >
              Notification settings &amp; delivery log →
            </Link>
          </div>
        </div>
      )}
    </div>
  ) : null;

  return (
    <div className="bizora-canvas relative isolate flex min-h-screen text-[var(--text)]">
      {/* Unified Forest Green & Lime Backdrop + Subtle Grid Overlay */}
      <div
        aria-hidden="true"
        className={`no-print pointer-events-none fixed inset-0 -z-10 bizora-app-backdrop bizora-app-backdrop--${sceneVariant}`}
      >
        <div className="bizora-app-grid absolute inset-0 opacity-0 dark:opacity-100" />
      </div>

      {/* Desktop Sidebar (~212px) */}
      <aside className="no-print bizora-shell-chrome hidden w-[212px] shrink-0 border-r border-[var(--border)] lg:block">
        <div className="sticky top-0 h-screen">
          <Sidebar
            enabledModules={enabledModules}
            isOnIntelligence={isOnIntelligence}
            intelligenceLinkState={intelligenceLinkState}
          />
        </div>
      </aside>

      {/* Mobile Slide-In Drawer */}
      {mobileDrawerOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="bizora-modal-backdrop fixed inset-0"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <aside className="relative z-10 flex w-64 max-w-[85vw] flex-col border-r border-[var(--border-strong)] bg-white dark:bg-[#082A20]/95 backdrop-blur-xl">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-3.5 right-3 z-10 rounded-lg p-2 text-[var(--text-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--text)]"
            >
              <X className="h-5 w-5" />
            </button>
            <Sidebar
              enabledModules={enabledModules}
              isOnIntelligence={isOnIntelligence}
              intelligenceLinkState={intelligenceLinkState}
              onNavigate={() => setMobileDrawerOpen(false)}
            />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          pageTitle={pageTitle}
          onOpenMobileMenu={() => setMobileDrawerOpen(true)}
          selectedBusiness={selectedBusiness}
          businesses={businesses}
          onSelectBusiness={(biz) => {
            selectBusiness(biz.id);
            setSwitcherOpen(false);
            addToast({type: 'info', title: `Switched to ${biz.name}`});
          }}
          switcherOpen={switcherOpen}
          onToggleSwitcher={() => {
            setSwitcherOpen((prev) => !prev);
            setUserMenuOpen(false);
            setNotifOpen(false);
          }}
          switcherRef={switcherRef}
          notificationSlot={notificationSlot}
          preference={preference}
          onCycleTheme={() => void handleCycleTheme()}
          userMenuOpen={userMenuOpen}
          onToggleUserMenu={() => {
            setUserMenuOpen((prev) => !prev);
            setSwitcherOpen(false);
            setNotifOpen(false);
          }}
          onCloseUserMenu={() => setUserMenuOpen(false)}
          userMenuRef={userMenuRef}
          ownerDisplayName={ownerDisplayName}
          ownerEmail={user?.email}
          avatarUrl={profile?.avatar_url}
          onSignOut={() => void handleSignOut()}
          currentRoute={currentRoute}
        />

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-7">{children}</main>
      </div>
    </div>
  );
}
