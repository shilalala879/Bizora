import {Link, useLocation} from 'react-router-dom';
import {ArrowUpRight, Sparkles} from 'lucide-react';
import {formatMoney} from '../../lib/inventoryMath';

export function InsightCard({
  businessName,
  currencySymbol = '₹',
  netRevenue,
  operatingExpenses,
  lowStockCount,
  outOfStockCount,
  outstandingReceivables,
  confirmedSalesCount,
}: {
  businessName: string;
  currencySymbol?: string;
  netRevenue: number;
  operatingExpenses: number;
  lowStockCount: number;
  outOfStockCount: number;
  outstandingReceivables: number;
  confirmedSalesCount: number;
}) {
  const location = useLocation();

  const hasAnySignal =
    confirmedSalesCount > 0 ||
    operatingExpenses > 0 ||
    lowStockCount > 0 ||
    outOfStockCount > 0 ||
    outstandingReceivables > 0;

  let headline = `Ready to analyze ${businessName}`;
  let detail =
    'Add your first products, sales invoices, or expenses so Bizora Intelligence can surface live operational insights.';

  if (outOfStockCount > 0) {
    headline = `${outOfStockCount} ${outOfStockCount === 1 ? 'SKU is' : 'SKUs are'} out of stock`;
    detail =
      lowStockCount > 0
        ? `Plus ${lowStockCount} more ${lowStockCount === 1 ? 'item' : 'items'} at or below low-stock threshold. Restocking prevents lost confirmed sales.`
        : 'Replenish zero-stock items from Inventory or create a Purchase Order to avoid missed orders.';
  } else if (outstandingReceivables > 0 && netRevenue > 0) {
    headline = `${formatMoney(outstandingReceivables, currencySymbol)} pending in receivables`;
    detail = `Confirmed net revenue is ${formatMoney(netRevenue, currencySymbol)} across ${confirmedSalesCount} ${confirmedSalesCount === 1 ? 'invoice' : 'invoices'}. Follow up on unpaid balances to boost cashflow.`;
  } else if (confirmedSalesCount > 0) {
    const netDiff = netRevenue - operatingExpenses;
    headline =
      netDiff >= 0
        ? `Operating surplus of ${formatMoney(netDiff, currencySymbol)} this period`
        : `Expenses exceed revenue by ${formatMoney(Math.abs(netDiff), currencySymbol)}`;
    detail = `Based on ${confirmedSalesCount} confirmed ${confirmedSalesCount === 1 ? 'sale' : 'sales'} and ${formatMoney(operatingExpenses, currencySymbol)} in logged expenses.`;
  } else if (operatingExpenses > 0) {
    headline = `${formatMoney(operatingExpenses, currencySymbol)} logged in expenses`;
    detail = 'Record confirmed sales invoices to compare operating margins in real time.';
  }

  return (
    <div className="bizora-card-hover rounded-2xl bg-gradient-to-br from-[#84E01A]/75 via-[#1F4D40]/55 to-[#84E01A]/40 p-[1px] shadow-[var(--bizora-shadow-soft)]">
      <div className="flex h-full flex-col justify-between rounded-[15px] bg-white p-5 backdrop-blur-md dark:bg-[#082A20]/90">
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B3B2E] dark:text-[var(--accent)]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>AI Insight of the Day</span>
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">
              {hasAnySignal ? 'Live records' : 'Standby'}
            </span>
          </div>

          <h3 className="mt-3 font-display text-base font-semibold tracking-tight text-[var(--text)]">
            {headline}
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-muted)]">
            {detail}
          </p>
        </div>

        <div className="mt-4 pt-2">
          <Link
            to="/intelligence"
            state={{from: `${location.pathname}${location.search}${location.hash}`}}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B3B2E] hover:underline dark:text-[var(--accent)]"
          >
            <span>Open Bizora Intelligence</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
