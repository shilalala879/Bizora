import {Link} from 'react-router-dom';
import {
  FileText,
  PackagePlus,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  UserPlus,
} from 'lucide-react';

const ACTIONS = [
  {label: 'Add Product', to: '/products', icon: PackagePlus},
  {label: 'Record Sale', to: '/sales/new', icon: ShoppingBag},
  {label: 'Add Expense', to: '/expenses', icon: Receipt},
  {label: 'Add Purchase', to: '/purchases/new', icon: ShoppingCart},
  {label: 'Add Customer', to: '/customers', icon: UserPlus},
  {label: 'Generate Invoice', to: '/sales/new', icon: FileText},
] as const;

export function QuickActions() {
  return (
    <section
      aria-label="Quick Action Centre"
      className="bizora-card p-5"
    >
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="font-display text-sm font-semibold text-[var(--text)]">
            Quick Action Centre
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Jump straight into your daily billing, stock, and ledger workflows.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {ACTIONS.map((action) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.label}
                to={action.to}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-[#0B3B2E] transition-colors hover:bg-[var(--accent)] hover:text-[var(--accent-ink)] dark:text-[var(--accent)] dark:hover:text-[var(--accent-ink)]"
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{action.label}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
