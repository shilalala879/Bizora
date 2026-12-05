import {getStateLabel} from '../lib/businessConfig';
import {computeRemainingBalance, formatMoney, roundMoney} from '../lib/financeMath';
import type {Business, Sale, SaleItem} from '../types/database';

interface PrintableInvoiceProps {
  business: Business;
  sale: Sale;
  items: SaleItem[];
}

export function PrintableInvoice({business, sale, items}: PrintableInvoiceProps) {
  const sym = business.currency_symbol;
  const remaining = computeRemainingBalance(
    sale.grand_total,
    sale.amount_paid,
    sale.credited_refund_total
  );

  return (
    <div className="rounded-2xl border border-[#E6EAE8] bg-white p-6 text-[#0F1F1A] shadow-xs sm:p-8 dark:border-[var(--border-strong)] print:border-0 print:p-0 print:shadow-none">
      {/* Header */}
      <div className="flex flex-col justify-between gap-6 border-b border-[#E6EAE8] pb-6 sm:flex-row">
        <div className="flex items-start gap-4">
          {business.logo_url && (
            <img
              src={business.logo_url}
              alt={`${business.name} logo`}
              className="h-14 w-14 rounded-xl border border-[#E6EAE8] object-contain p-1"
            />
          )}
          <div>
            <h2 className="text-xl font-bold tracking-tight text-[#0F1F1A]">{business.name}</h2>
            {business.address && (
              <p className="mt-1 max-w-md text-xs text-[#5F7169]">{business.address}</p>
            )}
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-[#5F7169]">
              {business.state_code && <span>State: {getStateLabel(business.state_code)}</span>}
              {business.phone && <span>Phone: {business.phone}</span>}
              {business.email && <span>{business.email}</span>}
            </div>
            {business.gst_registered && business.gstin && (
              <p className="mt-1 font-mono text-xs font-medium text-[#31453E]">
                GSTIN: {business.gstin}
              </p>
            )}
          </div>
        </div>

        <div className="text-left sm:text-right">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0B3B2E]">
            {sale.gst_applied ? 'Tax Invoice' : 'Invoice / Bill of Supply'}
          </p>
          <p className="mt-1 font-mono text-lg font-bold text-[#0F1F1A]">
            {sale.invoice_number ?? 'DRAFT ESTIMATE'}
          </p>
          <p className="mt-1 text-xs text-[#5F7169]">
            Date: <span className="font-medium text-[#0F1F1A]">{sale.sale_date}</span>
          </p>
          <p className="mt-0.5 text-xs text-[#5F7169]">
            Status: <span className="font-semibold uppercase text-[#0F1F1A]">{sale.status}</span>
          </p>
        </div>
      </div>

      {/* Bill To */}
      <div className="grid grid-cols-1 gap-4 border-b border-[#E6EAE8] py-4 sm:grid-cols-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5F7169]">
            Bill To
          </p>
          <p className="mt-1 text-sm font-semibold text-[#0F1F1A]">{sale.customer_name}</p>
          {sale.customer_state_code && (
            <p className="text-xs text-[#5F7169]">
              State: {getStateLabel(sale.customer_state_code)}
            </p>
          )}
          {sale.gst_applied && sale.customer_gstin && (
            <p className="mt-0.5 font-mono text-xs text-[#31453E]">
              GSTIN: {sale.customer_gstin}
            </p>
          )}
        </div>
        <div className="sm:text-right">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5F7169]">
            Payment Summary
          </p>
          <p className="mt-1 text-xs text-[#5F7169]">
            Payment Status:{' '}
            <span className="font-semibold uppercase text-[#0F1F1A]">{sale.payment_status}</span>
          </p>
          <p className="mt-0.5 font-mono text-xs text-[#5F7169]">
            Balance Due:{' '}
            <span className="font-semibold text-[#0F1F1A]">{formatMoney(remaining, sym)}</span>
          </p>
        </div>
      </div>

      {/* Unknown state notice when GST enabled */}
      {sale.gst_applied && sale.tax_mode === 'unknown_state' && (
        <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Business or customer state code is not set. Total GST is shown below without CGST/SGST vs
          IGST split — set state codes in Settings and Customer profile to split automatically.
        </div>
      )}

      {/* Line Items */}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#E6EAE8] bg-[#F8FAF9] text-[#5F7169]">
              <th className="px-3 py-2.5 font-semibold">Item</th>
              <th className="px-2 py-2.5 text-right font-semibold">Qty</th>
              <th className="px-2 py-2.5 text-right font-semibold">Rate</th>
              <th className="px-2 py-2.5 text-right font-semibold">Disc</th>
              <th className="px-2 py-2.5 text-right font-semibold">Taxable</th>
              {sale.gst_applied && <th className="px-2 py-2.5 text-right font-semibold">GST</th>}
              <th className="px-3 py-2.5 text-right font-semibold">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6EAE8]">
            {items.map((item) => {
              const totalDisc = roundMoney(item.line_discount + item.allocated_invoice_discount);
              return (
                <tr key={item.id}>
                  <td className="px-3 py-2.5">
                    <p className="font-medium text-[#0F1F1A]">{item.description}</p>
                    <p className="text-[11px] uppercase text-[#5F7169]">{item.item_type}</p>
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums text-[#31453E]">
                    {item.quantity} {item.unit}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums text-[#31453E]">
                    {formatMoney(item.unit_price, sym)}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums text-[#5F7169]">
                    {totalDisc > 0 ? formatMoney(totalDisc, sym) : '—'}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums text-[#31453E]">
                    {formatMoney(item.taxable_amount, sym)}
                  </td>
                  {sale.gst_applied && (
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums text-[#31453E]">
                      {formatMoney(item.tax_amount, sym)}
                      <span className="block text-[10px] text-[#5F7169]">
                        {item.tax_rate}% {item.tax_inclusive ? '(incl)' : '(excl)'}
                      </span>
                    </td>
                  )}
                  <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-[#0F1F1A]">
                    {formatMoney(item.line_total, sym)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Totals */}
      <div className="mt-6 flex flex-col justify-between gap-6 border-t border-[#E6EAE8] pt-5 sm:flex-row">
        <div className="max-w-sm space-y-2 text-xs text-[#5F7169]">
          {sale.notes && (
            <div>
              <p className="font-semibold text-[#31453E]">Notes</p>
              <p className="mt-0.5 whitespace-pre-wrap">{sale.notes}</p>
            </div>
          )}
          {!sale.gst_applied && (
            <p className="italic text-[#5F7169]">
              Non-GST Bill of Supply. Confirm statutory wording with your accountant.
            </p>
          )}
          <p className="text-[11px] text-[#6B7C75]">
            Totals rounded half-up to 2 decimal places per line. Generated by Bizora.
          </p>
        </div>

        <div className="w-full max-w-xs space-y-1.5 text-xs">
          <div className="flex justify-between text-[#5F7169]">
            <span>Subtotal (Excl. Tax)</span>
            <span className="font-mono tabular-nums">{formatMoney(sale.subtotal, sym)}</span>
          </div>
          {sale.discount_total > 0 && (
            <div className="flex justify-between text-[#5F7169]">
              <span>Discounts</span>
              <span className="font-mono tabular-nums text-emerald-700">
                -{formatMoney(sale.discount_total, sym)}
              </span>
            </div>
          )}
          {sale.gst_applied && sale.tax_mode === 'intra_state' && (
            <>
              <div className="flex justify-between text-[#5F7169]">
                <span>CGST</span>
                <span className="font-mono tabular-nums">{formatMoney(sale.cgst_total, sym)}</span>
              </div>
              <div className="flex justify-between text-[#5F7169]">
                <span>SGST</span>
                <span className="font-mono tabular-nums">{formatMoney(sale.sgst_total, sym)}</span>
              </div>
            </>
          )}
          {sale.gst_applied && sale.tax_mode === 'inter_state' && (
            <div className="flex justify-between text-[#5F7169]">
              <span>IGST</span>
              <span className="font-mono tabular-nums">{formatMoney(sale.igst_total, sym)}</span>
            </div>
          )}
          {sale.gst_applied && sale.tax_mode === 'unknown_state' && (
            <div className="flex justify-between text-[#5F7169]">
              <span>Total GST</span>
              <span className="font-mono tabular-nums">{formatMoney(sale.tax_total, sym)}</span>
            </div>
          )}
          <div className="flex justify-between border-t border-[#E6EAE8] pt-2 text-sm font-bold text-[#0F1F1A]">
            <span>Grand Total</span>
            <span className="font-mono tabular-nums">{formatMoney(sale.grand_total, sym)}</span>
          </div>
          <div className="flex justify-between text-[#5F7169]">
            <span>Paid</span>
            <span className="font-mono tabular-nums">{formatMoney(sale.amount_paid, sym)}</span>
          </div>
          {sale.credited_refund_total > 0 && (
            <div className="flex justify-between text-[#5F7169]">
              <span>Return Credits</span>
              <span className="font-mono tabular-nums">
                {formatMoney(sale.credited_refund_total, sym)}
              </span>
            </div>
          )}
          <div className="flex justify-between border-t border-[#E6EAE8] pt-1.5 font-semibold text-[#0F1F1A]">
            <span>Balance Due</span>
            <span className="font-mono tabular-nums">{formatMoney(remaining, sym)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
