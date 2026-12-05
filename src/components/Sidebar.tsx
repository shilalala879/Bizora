import {Link, NavLink} from 'react-router-dom';
import {
  BarChart3,
  Boxes,
  Briefcase,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  LayoutDashboard,
  Package,
  Receipt,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Truck,
  UserCheck,
  Users,
} from 'lucide-react';
import type {EnabledModules} from '../types/database';
import {BizoraLogo} from './BizoraLogo';

export function Sidebar({
  enabledModules,
  isOnIntelligence,
  intelligenceLinkState,
  onNavigate,
}: {
  enabledModules?: EnabledModules | null;
  isOnIntelligence: boolean;
  intelligenceLinkState: unknown;
  onNavigate?: () => void;
}) {
  const navLinkClass = ({isActive}: {isActive: boolean}) =>
    `flex min-h-9 items-center gap-2.5 rounded-full px-3 py-2 text-[13px] font-medium whitespace-nowrap transition-colors ${
      isActive
        ? 'bg-[var(--accent)] font-semibold text-[var(--accent-ink)] shadow-2xs'
        : 'text-[var(--text-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--text)]'
    }`;

  return (
    <div className="flex h-full flex-col justify-between bg-transparent">
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex h-16 shrink-0 items-center border-b border-[var(--border)] px-4">
          <Link to="/dashboard" onClick={onNavigate}>
            <BizoraLogo size="md" />
          </Link>
        </div>

        <nav
          aria-label="Primary navigation"
          className="bizora-thin-scroll flex-1 space-y-1 overflow-y-auto px-3 py-4"
        >
          <NavLink to="/dashboard" onClick={onNavigate} className={navLinkClass}>
            <LayoutDashboard className="h-4 w-4 shrink-0" />
            <span>Dashboard</span>
          </NavLink>

          <NavLink to="/products" onClick={onNavigate} className={navLinkClass}>
            <Package className="h-4 w-4 shrink-0" />
            <span>Products</span>
          </NavLink>

          <NavLink to="/inventory" onClick={onNavigate} className={navLinkClass}>
            <Boxes className="h-4 w-4 shrink-0" />
            <span>Inventory</span>
          </NavLink>

          <NavLink to="/sales" end onClick={onNavigate} className={navLinkClass}>
            <ShoppingBag className="h-4 w-4 shrink-0" />
            <span>Sales</span>
          </NavLink>

          <NavLink to="/purchases" onClick={onNavigate} className={navLinkClass}>
            <ShoppingCart className="h-4 w-4 shrink-0" />
            <span>Purchases</span>
          </NavLink>

          <NavLink to="/customers" onClick={onNavigate} className={navLinkClass}>
            <Users className="h-4 w-4 shrink-0" />
            <span>Customers</span>
          </NavLink>

          <NavLink to="/suppliers" onClick={onNavigate} className={navLinkClass}>
            <Truck className="h-4 w-4 shrink-0" />
            <span>Suppliers</span>
          </NavLink>

          {(enabledModules?.expenses ?? true) && (
            <NavLink to="/expenses" onClick={onNavigate} className={navLinkClass}>
              <Receipt className="h-4 w-4 shrink-0" />
              <span>Expenses</span>
            </NavLink>
          )}

          <NavLink to="/sales/new" onClick={onNavigate} className={navLinkClass}>
            <FileText className="h-4 w-4 shrink-0" />
            <span>Invoices</span>
          </NavLink>

          <NavLink to="/reports" onClick={onNavigate} className={navLinkClass}>
            <BarChart3 className="h-4 w-4 shrink-0" />
            <span>Reports</span>
          </NavLink>

          <NavLink
            to="/intelligence"
            replace={isOnIntelligence}
            state={intelligenceLinkState}
            onClick={onNavigate}
            className={navLinkClass}
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            <span className="truncate">Bizora Intelligence</span>
          </NavLink>

          {enabledModules?.services && (
            <NavLink to="/services" onClick={onNavigate} className={navLinkClass}>
              <Briefcase className="h-4 w-4 shrink-0" />
              <span>Services</span>
            </NavLink>
          )}

          {(enabledModules?.staff ?? true) && (
            <NavLink to="/staff" onClick={onNavigate} className={navLinkClass}>
              <UserCheck className="h-4 w-4 shrink-0" />
              <span>Staff &amp; Payroll</span>
            </NavLink>
          )}

          {enabledModules?.gst_reports && (
            <NavLink to="/gst-reports" onClick={onNavigate} className={navLinkClass}>
              <FileSpreadsheet className="h-4 w-4 shrink-0" />
              <span>GST Reports</span>
            </NavLink>
          )}

          <NavLink to="/categories" onClick={onNavigate} className={navLinkClass}>
            <FolderKanban className="h-4 w-4 shrink-0" />
            <span>Categories</span>
          </NavLink>

          <NavLink to="/settings" onClick={onNavigate} className={navLinkClass}>
            <Settings className="h-4 w-4 shrink-0" />
            <span>Settings</span>
          </NavLink>
        </nav>
      </div>

      {/* Bottom Dark Green Promo Card */}
      <div className="shrink-0 p-3">
        <div className="relative overflow-hidden rounded-2xl border border-[var(--border)] bg-gradient-to-b from-[#0F4A39] to-[#082A20] p-3.5 text-white shadow-sm">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-6 -right-6 h-20 w-20 rounded-full bg-[#84E01A]/15 blur-xl"
          />
          <p className="relative text-xs font-medium leading-snug text-[#CFE0D8]">
            Analyze your business, gain control.
          </p>
          <Link
            to="/intelligence"
            replace={isOnIntelligence}
            state={intelligenceLinkState}
            onClick={onNavigate}
            className="bizora-btn-primary relative mt-3 inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>Ask Bizora AI</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
