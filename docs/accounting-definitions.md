# Bizora Accounting Definitions & Financial Reporting Rules

Every dashboard KPI, Profit & Loss report, GST summary, Cash Flow summary, and ledger balance across **Bizora** follows one canonical set of accounting definitions. All arithmetic uses `decimal.js` with `ROUND_HALF_UP` (2 decimal places for money, 3 decimal places for quantities).

## 1. Revenue (Accrual Basis)
- **Definition**: Confirmed sales, excluding tax, net of line and invoice-level discounts and net of customer sale returns, grouped by invoice date (`sales.sale_date`) and return date (`sale_returns.return_date`).
- **Formula**:
  $$\text{Revenue} = \sum_{\text{status}=\text{'confirmed'}} \text{sales.subtotal} - \sum \text{sale\_returns.subtotal}$$
- **Exclusions**: Draft sales, cancelled sales, GST/output tax (`tax_total`), and unlinked cash advances are never counted as revenue.

## 2. Cash Received (Cash Basis)
- **Definition**: Actual cash, UPI, bank, card, or cheque payments received from customers in the selected period by payment date (`payments.payment_date`), net of cash refunds paid back to customers.
- **Formula**:
  $$\text{Cash Received} = \sum_{\substack{\text{party\_type}=\text{'customer'} \\ \text{direction}=\text{'received'} \\ \text{is\_refund}=\text{false}}} \text{payments.amount} - \sum_{\substack{\text{party\_type}=\text{'customer'} \\ \text{direction}=\text{'paid'} \\ \text{is\_refund}=\text{true}}} \text{payments.amount}$$
- **Strict Rule**: Cash received is **never** mixed with accrual revenue.

## 3. Outstanding Customer Balance (Accounts Receivable)
- **Definition**: Point-in-time total invoiced amount (including tax) on confirmed sales minus recorded payments applied to invoices, credited returns (`credited_refund_total`), and unallocated customer advances/credits (including unrefunded payments retained as customer credit on cancelled sales).
- **Per-Invoice Formula**:
  $$\text{Invoice Balance} = \max(0,\; \text{grand\_total} - \text{credited\_refund\_total} - \text{amount\_paid})$$
- **Per-Customer Formula**:
  $$\text{Customer Balance} = \sum_{\text{confirmed}} \text{Invoice Balance} - \text{Unallocated Customer Credits}$$

## 4. Cost of Goods Sold (COGS)
- **Definition**: Sum of the stored `unit_cost` snapshot on sold line items (`sale_items.unit_cost * sale_items.quantity`) for confirmed sales in the period (by `sale_date`), minus the cost of **restocked** customer returns (`sale_return_items.quantity * linked_sale_item.unit_cost`) where `restock_choice == 'restock'` in the period (by `return_date`).
- **Critical Invariant**: Always uses the historical `sale_items.unit_cost` snapshot captured at the time of sale—**never** the product's current `avg_cost` or `purchase_price`. Returns marked `'damaged'` or `'none'` do not reduce COGS.

## 5. Gross Profit
- **Definition**: Accrual Revenue minus Cost of Goods Sold (COGS).
- **Formula**:
  $$\text{Gross Profit} = \text{Revenue} - \text{COGS}$$

## 6. Operating Expenses (Including Salaries)
- **Definition**: Non-archived recorded operating expenses in the period by `expenses.expense_date`, using the pre-tax expense base (`expenses.amount`) so input GST credits do not distort operating profitability.
- **Payroll Integration**: When a salary record (`salary_records`) is marked paid, an atomic transaction creates a single linked expense entry (`is_salary_expense = true`, `salary_record_id = salary.id`, category `'Salaries & Wages'`). Operating expenses therefore include all paid salaries once and only once (no double counting). Draft/unpaid salary runs remain separate pending payroll obligations until paid.
- **Inventory Purchases Note**: Inventory purchases increase inventory asset value (`products.current_stock * products.avg_cost`) and affect profit only through COGS when sold, not as operating expenses.

## 7. Net Profit (Operating Profit)
- **Definition**: Gross Profit minus Operating Expenses.
- **Formula**:
  $$\text{Net Profit} = \text{Gross Profit} - \text{Operating Expenses}$$

## 8. GST Summary (When GST Registered)
- **Output GST**: Sum of `tax_total` (`cgst_total`, `sgst_total`, `igst_total`) on confirmed sales in the period minus `sale_returns.tax_total` in the period.
- **Input GST**: Sum of `tax_total` on received/partially-received purchases in the period minus `purchase_returns.tax_total`, plus any `expenses.tax_amount` recorded on GST-eligible expense bills in the period.
- **Net GST Position**: $\text{Output GST} - \text{Input GST}$ (positive = net GST payable; negative = net input tax credit).
