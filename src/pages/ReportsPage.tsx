import {useMemo, useState} from 'react';
import {Link} from 'react-router-dom';
import {
  Calendar,
  Download,
  FileSpreadsheet,
  Printer,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {useBusiness} from '../contexts/BusinessContext';
import {usePhase3} from '../contexts/Phase3Context';
import {usePhase4} from '../contexts/Phase4Context';
import {DATE_PRESETS, getDateRangeForPreset} from '../lib/dateRange';
import {formatMoney, roundMoney} from '../lib/financeMath';
import {
  computeCashFlowReport,
  computeGstSummaryReport,
  computeProfitAndLossReport,
} from '../lib/phase4Math';
import {downloadFinancialReportPdf} from '../lib/reportPdf';
import type {DateRangePreset} from '../types/database';

type ReportTab = 'pnl' | 'cashflow' | 'gst';

export function ReportsPage({initialTab = 'pnl'}: {initialTab?: ReportTab}) {
  const {selectedBusiness} = useBusiness();
  const {sales, saleItems, saleReturns, saleReturnItems, purchases, purchaseReturns, payments} =
    usePhase3();
  const {expenses, salaryRecords} = usePhase4();

  const [tab, setTab] = useState<ReportTab>(initialTab);
  const [preset, setPreset] = useState<DateRangePreset>('this_month');
  const [customStart, setCustomStart] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [customEnd, setCustomEnd] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;
  });

  const dateRange = useMemo(
    () => getDateRangeForPreset(preset, customStart, customEnd),
    [preset, customStart, customEnd]
  );

  const pnl = useMemo(
    () =>
      computeProfitAndLossReport({
        sales,
        saleItems,
        saleReturns,
        saleReturnItems,
        expenses,
        salaryRecords,
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
      }),
    [sales, saleItems, saleReturns, saleReturnItems, expenses, salaryRecords, dateRange]
  );

  const cashFlow = useMemo(
    () =>
      computeCashFlowReport({
        payments,
        expenses,
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
      }),
    [payments, expenses, dateRange]
  );

  const gst = useMemo(
    () =>
      computeGstSummaryReport({
        sales,
        saleReturns,
        purchases,
        purchaseReturns,
        expenses,
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
      }),
    [sales, saleReturns, purchases, purchaseReturns, expenses, dateRange]
  );

  if (!selectedBusiness) return null;
  const symbol = selectedBusiness.currency_symbol || '₹';

  const handleExportCsv = () => {
    const rows: string[][] = [
      ['Bizora Financial Report', selectedBusiness.name],
      ['Period', `${dateRange.label} (${dateRange.startDate} to ${dateRange.endDate})`],
      [],
      ['PROFIT & LOSS (ACCRUAL)', 'Amount'],
      ['Confirmed Sales (Excl. Tax)', roundMoney(pnl.grossSalesExclTax).toFixed(2)],
      ['Less: Sale Returns (Excl. Tax)', roundMoney(pnl.saleReturnsExclTax).toFixed(2)],
      ['Net Revenue', roundMoney(pnl.netRevenue).toFixed(2)],
      ['Cost of Goods Sold (Historical Snapshot)', roundMoney(pnl.cogs).toFixed(2)],
      ['Gross Profit', roundMoney(pnl.grossProfit).toFixed(2)],
      ['Operating Expenses (incl. Paid Salaries)', roundMoney(pnl.operatingExpenses).toFixed(2)],
      ['Net Operating Profit', roundMoney(pnl.netProfit).toFixed(2)],
      [],
      ['CASH FLOW (CASH BASIS)', 'Amount'],
      ['Customer Receipts', roundMoney(cashFlow.customerReceipts).toFixed(2)],
      ['Supplier Refunds Received', roundMoney(cashFlow.supplierRefundsReceived).toFixed(2)],
      ['Supplier Payments', roundMoney(cashFlow.supplierPayments).toFixed(2)],
      ['Customer Refunds Paid', roundMoney(cashFlow.customerRefundsPaid).toFixed(2)],
      ['Paid Operating Expenses', roundMoney(cashFlow.paidOperatingExpenses).toFixed(2)],
      ['Net Cash Flow', roundMoney(cashFlow.netCashFlow).toFixed(2)],
      [],
      ['GST SUMMARY', 'Amount'],
      ['Net Output GST', roundMoney(gst.netOutputGst).toFixed(2)],
      ['Net Input GST', roundMoney(gst.netInputGst).toFixed(2)],
      ['Net GST Position (+ Payable / - Credit)', roundMoney(gst.netGstPosition).toFixed(2)],
    ];

    const csv = rows
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bizora-financial-summary-${dateRange.startDate}-to-${dateRange.endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="no-print flex flex-col gap-4 border-b border-[var(--border)] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">
            Financial & GST Reports
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Profit & Loss, Cash Flow, and GST tax summaries derived from verified ledgers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="bizora-btn-secondary inline-flex min-h-10 items-center gap-2 px-3.5 py-2 text-xs font-medium"
          >
            <Download className="h-4 w-4" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() =>
              downloadFinancialReportPdf({
                business: selectedBusiness,
                dateRange,
                pnl,
                cashFlow,
                gst,
              })
            }
            className="bizora-btn-secondary inline-flex min-h-10 items-center gap-2 px-3.5 py-2 text-xs font-medium"
          >
            <Download className="h-4 w-4" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="bizora-btn-primary inline-flex min-h-10 items-center gap-2 px-3.5 py-2 text-xs"
          >
            <Printer className="h-4 w-4" />
            <span>Print</span>
          </button>
        </div>
      </div>

      {/* Period Picker & Report Tabs */}
      <div className="no-print flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div
          role="tablist"
          aria-label="Report sections"
          className="bizora-card inline-flex flex-wrap gap-1 p-1"
        >
          {(
            [
              {id: 'pnl', label: 'Profit & Loss', icon: TrendingUp},
              {id: 'cashflow', label: 'Cash Flow', icon: Wallet},
              {id: 'gst', label: 'GST Summary', icon: FileSpreadsheet},
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={`inline-flex min-h-9 items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[var(--accent)] font-semibold text-[var(--accent-ink)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--text)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="bizora-card flex flex-wrap items-center gap-1 p-1">
            {DATE_PRESETS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => setPreset(item.value)}
                className={`min-h-8 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  preset === item.value
                    ? 'bg-[var(--accent)] font-semibold text-[var(--accent-ink)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--text)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          {preset === 'custom' && (
            <div className="flex items-center gap-1.5 text-xs">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="bizora-input min-h-9 px-2.5 font-mono text-xs"
              />
              <input
                type="date"
                value={customEnd}
                min={customStart}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="bizora-input min-h-9 px-2.5 font-mono text-xs"
              />
            </div>
          )}
        </div>
      </div>

      {/* Printable Header */}
      <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
        <span>
          {selectedBusiness.name} · {dateRange.label}
        </span>
        <span className="flex items-center gap-1.5 font-mono tabular-nums">
          <Calendar className="h-3.5 w-3.5" />
          {dateRange.startDate} to {dateRange.endDate}
        </span>
      </div>

      {/* TAB 1: PROFIT & LOSS */}
      {tab === 'pnl' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryTile
              label="Net Revenue (Excl. Tax)"
              value={formatMoney(pnl.netRevenue, symbol)}
              hint={`${pnl.confirmedSalesCount} confirmed sales`}
            />
            <SummaryTile
              label="Cost of Goods Sold"
              value={formatMoney(pnl.cogs, symbol)}
              hint="Historical unit cost snapshot"
            />
            <SummaryTile
              label="Gross Profit"
              value={formatMoney(pnl.grossProfit, symbol)}
              hint={pnl.grossMarginPercent !== null ? `${pnl.grossMarginPercent}% margin` : '—'}
            />
            <SummaryTile
              label="Net Operating Profit"
              value={formatMoney(pnl.netProfit, symbol)}
              hint={pnl.netMarginPercent !== null ? `${pnl.netMarginPercent}% net margin` : '—'}
              tone={pnl.netProfit >= 0 ? 'positive' : 'negative'}
            />
          </div>

          <section className="bizora-panel p-6">
            <h2 className="text-base font-semibold text-[var(--text)]">
              Income Statement (Accrual Basis)
            </h2>
            <div className="mt-4 divide-y divide-[var(--divider-row)] text-sm">
              <LineRow
                label="Confirmed Sales (Excl. Tax)"
                value={formatMoney(pnl.grossSalesExclTax, symbol)}
              />
              <LineRow
                label="Less: Sale Returns (Excl. Tax)"
                value={`-${formatMoney(pnl.saleReturnsExclTax, symbol)}`}
              />
              <LineRow
                label="Net Revenue"
                value={formatMoney(pnl.netRevenue, symbol)}
                bold
              />
              <LineRow
                label="Gross Cost of Sold Items"
                value={`-${formatMoney(pnl.grossCogs, symbol)}`}
              />
              <LineRow
                label="Add Back: Restocked Return Inventory Cost"
                value={formatMoney(pnl.restockedCogsRecovery, symbol)}
              />
              <LineRow
                label="Gross Profit"
                value={formatMoney(pnl.grossProfit, symbol)}
                bold
              />
              <LineRow
                label="Less: Operating Expenses (Non-Salary)"
                value={`-${formatMoney(pnl.nonSalaryExpenses, symbol)}`}
              />
              <LineRow
                label="Less: Paid Salaries & Wages"
                value={`-${formatMoney(pnl.salaryExpenses, symbol)}`}
              />
              <LineRow
                label="Net Operating Profit"
                value={formatMoney(pnl.netProfit, symbol)}
                bold
                highlight
              />
            </div>

            {pnl.expenseBreakdown.length > 0 && (
              <div className="mt-6 border-t border-[var(--border)] pt-5">
                <h3 className="text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                  Expense Category Detail
                </h3>
                <div className="mt-3 divide-y divide-[var(--divider-row)] text-xs">
                  {pnl.expenseBreakdown.map((cat) => (
                    <div key={cat.categoryName} className="flex items-center justify-between py-2">
                      <span className="text-[var(--text-soft)]">
                        {cat.categoryName} ({cat.count})
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-[var(--text)]">
                        {formatMoney(cat.amount, symbol)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <p className="mt-5 text-xs text-[var(--text-muted)]">
              Note: Inventory purchases increase inventory asset value and affect profit only
              through Cost of Goods Sold when items are sold. Pending unpaid salary drafts:{' '}
              <span className="font-mono">{formatMoney(pnl.pendingDraftPayroll, symbol)}</span>.
            </p>
          </section>
        </div>
      )}

      {/* TAB 2: CASH FLOW */}
      {tab === 'cashflow' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <SummaryTile
              label="Total Cash Inflows"
              value={formatMoney(cashFlow.totalInflows, symbol)}
              hint="Customer receipts & supplier refunds"
              tone="positive"
            />
            <SummaryTile
              label="Total Cash Outflows"
              value={formatMoney(cashFlow.totalOutflows, symbol)}
              hint="Supplier payments, refunds & paid expenses"
              tone="negative"
            />
            <SummaryTile
              label="Net Cash Flow"
              value={formatMoney(cashFlow.netCashFlow, symbol)}
              hint="Strictly cash basis (by payment date)"
              tone={cashFlow.netCashFlow >= 0 ? 'positive' : 'negative'}
            />
          </div>

          <section className="bizora-panel p-6">
            <h2 className="text-base font-semibold text-[var(--text)]">
              Cash Flow Breakdown
            </h2>
            <div className="mt-4 divide-y divide-[var(--divider-row)] text-sm">
              <LineRow
                label="Customer Receipts"
                value={formatMoney(cashFlow.customerReceipts, symbol)}
              />
              <LineRow
                label="Supplier Refunds Received"
                value={formatMoney(cashFlow.supplierRefundsReceived, symbol)}
              />
              <LineRow
                label="Total Cash Inflows"
                value={formatMoney(cashFlow.totalInflows, symbol)}
                bold
              />
              <LineRow
                label="Less: Supplier Payments"
                value={`-${formatMoney(cashFlow.supplierPayments, symbol)}`}
              />
              <LineRow
                label="Less: Customer Refunds Paid"
                value={`-${formatMoney(cashFlow.customerRefundsPaid, symbol)}`}
              />
              <LineRow
                label={`Less: Paid Operating Expenses (incl. ${formatMoney(cashFlow.paidSalariesIncluded, symbol)} Salaries)`}
                value={`-${formatMoney(cashFlow.paidOperatingExpenses, symbol)}`}
              />
              <LineRow
                label="Net Cash Flow"
                value={formatMoney(cashFlow.netCashFlow, symbol)}
                bold
                highlight
              />
            </div>

            {cashFlow.byMethod.length > 0 && (
              <div className="mt-6 border-t border-[var(--border)] pt-5">
                <h3 className="text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                  By Payment Method
                </h3>
                <div className="bizora-thin-scroll mt-3 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        <th className="px-2 py-2 font-medium">Method</th>
                        <th className="px-2 py-2 text-right font-medium">Inflows</th>
                        <th className="px-2 py-2 text-right font-medium">Outflows</th>
                        <th className="px-2 py-2 text-right font-medium">Net</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--divider-row)]">
                      {cashFlow.byMethod.map((row) => (
                        <tr key={row.method} className="transition-colors hover:bg-[var(--accent-soft)]">
                          <td className="px-2 py-2.5 capitalize text-[var(--text-soft)]">
                            {row.method.replace('_', ' ')}
                          </td>
                          <td className="px-2 py-2.5 text-right font-mono tabular-nums text-[var(--positive)]">
                            {formatMoney(row.inflows, symbol)}
                          </td>
                          <td className="px-2 py-2.5 text-right font-mono tabular-nums text-[var(--negative)]">
                            {formatMoney(row.outflows, symbol)}
                          </td>
                          <td className="px-2 py-2.5 text-right font-mono font-semibold tabular-nums text-[var(--text)]">
                            {formatMoney(row.net, symbol)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: GST SUMMARY */}
      {tab === 'gst' && (
        <div className="space-y-6">
          {!selectedBusiness.gst_registered && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-5 py-4 text-xs text-amber-800 dark:text-[#FFD266]">
              GST registration is currently turned off in{' '}
              <Link to="/settings" className="font-semibold underline">
                Workspace Settings
              </Link>
              . Tax totals on sales/purchases remain zero unless GST is enabled.
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <SummaryTile
              label="Net Output GST"
              value={formatMoney(gst.netOutputGst, symbol)}
              hint={`On ${formatMoney(gst.taxableSalesTotal, symbol)} taxable sales`}
            />
            <SummaryTile
              label="Net Input GST Credit"
              value={formatMoney(gst.netInputGst, symbol)}
              hint={`Purchases + ${formatMoney(gst.inputExpenseTax, symbol)} expense tax`}
            />
            <SummaryTile
              label={gst.netGstPosition >= 0 ? 'Net GST Payable' : 'Net Input Tax Credit'}
              value={formatMoney(Math.abs(gst.netGstPosition), symbol)}
              hint="Output GST minus Input GST"
              tone={gst.netGstPosition >= 0 ? 'negative' : 'positive'}
            />
          </div>

          <section className="bizora-panel p-6">
            <h2 className="text-base font-semibold text-[var(--text)]">
              GST Breakdown
            </h2>
            <div className="mt-4 divide-y divide-[var(--divider-row)] text-sm">
              <LineRow
                label="Output GST — Gross on Confirmed Sales (CGST / SGST / IGST)"
                value={formatMoney(gst.outputTaxGross, symbol)}
              />
              <LineRow
                label={`   CGST: ${formatMoney(gst.outputCgst, symbol)} · SGST: ${formatMoney(gst.outputSgst, symbol)} · IGST: ${formatMoney(gst.outputIgst, symbol)}`}
                value=""
              />
              <LineRow
                label="Less: Sale Return Tax Reversed"
                value={`-${formatMoney(gst.saleReturnTax, symbol)}`}
              />
              <LineRow
                label="Net Output GST"
                value={formatMoney(gst.netOutputGst, symbol)}
                bold
              />
              <LineRow
                label="Input GST — Received Purchases (CGST / SGST / IGST)"
                value={formatMoney(gst.inputPurchaseTaxGross, symbol)}
              />
              <LineRow
                label="Less: Purchase Return Tax Reversed"
                value={`-${formatMoney(gst.purchaseReturnTax, symbol)}`}
              />
              <LineRow
                label="Add: Input GST on Expense Bills"
                value={formatMoney(gst.inputExpenseTax, symbol)}
              />
              <LineRow
                label="Net Input GST Credit"
                value={formatMoney(gst.netInputGst, symbol)}
                bold
              />
              <LineRow
                label={gst.netGstPosition >= 0 ? 'Net GST Payable' : 'Excess Input Tax Credit'}
                value={formatMoney(Math.abs(gst.netGstPosition), symbol)}
                bold
                highlight
              />
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function SummaryTile({
  label,
  value,
  hint,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  hint: string;
  tone?: 'neutral' | 'positive' | 'negative';
}) {
  const color =
    tone === 'positive'
      ? 'text-[var(--positive)]'
      : tone === 'negative'
        ? 'text-[var(--negative)]'
        : 'text-[var(--text)]';
  return (
    <div className="bizora-card bizora-card-hover p-5">
      <p className="text-xs font-medium text-[var(--text-muted)]">{label}</p>
      <p className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${color}`}>{value}</p>
      <p className="mt-1 text-xs text-[var(--text-muted)]">{hint}</p>
    </div>
  );
}

function LineRow({
  label,
  value,
  bold = false,
  highlight = false,
}: {
  label: string;
  value: string;
  bold?: boolean;
  highlight?: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-between py-2.5 ${
        highlight ? 'rounded-lg bg-[var(--surface-subtle)] px-2.5 font-semibold' : ''
      }`}
    >
      <span className={bold ? 'font-semibold text-[var(--text)]' : 'text-[var(--text-soft)]'}>
        {label}
      </span>
      {value && (
        <span className={`font-mono tabular-nums ${bold ? 'font-semibold text-[var(--text)]' : 'text-[var(--text-soft)]'}`}>
          {value}
        </span>
      )}
    </div>
  );
}
