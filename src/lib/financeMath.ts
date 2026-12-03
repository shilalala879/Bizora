import Decimal from 'decimal.js';
import type {
  DiscountType,
  Payment,
  PaymentStatus,
  Purchase,
  PurchaseReturn,
  Sale,
  SaleReturn,
  TaxMode,
} from '../types/database';

/**
 * Bizora Phase 3 Financial & Tax Engine
 * ---------------------------------------------------------------------------
 * Precision & Rounding Rule (Single Documented Rule):
 * - All intermediate arithmetic uses Decimal.js with precision 28 and
 *   ROUND_HALF_UP (commercial half-up rounding).
 * - Money is rounded half-up to 2 decimal places PER LINE, then summed into
 *   document totals (subtotal, discount_total, tax_total, cgst_total,
 *   sgst_total, igst_total, grand_total).
 * - Quantities are rounded half-up to 3 decimal places.
 *
 * Line Calculation Order:
 * 1. gross = qty * unit_price
 * 2. line_discount:
 *    - 'percent': roundMoney(gross * (discount_value / 100))
 *    - 'fixed': min(roundMoney(discount_value), gross)
 *    - 'none': 0
 * 3. net_after_line_discount = max(0, gross - line_discount)
 * 4. Optional invoice-level discount allocated proportionally across positive
 *    lines by their net_after_line_discount share, with exact penny adjustment
 *    on the last positive line so sum(allocated_invoice_discount) equals the
 *    total invoice discount.
 * 5. net_after_all_discounts = max(0, net_after_line_discount - allocated_invoice_discount)
 * 6. Tax (only if gst_registered === true; otherwise tax_rate = 0, tax = 0):
 *    - tax_inclusive === true:
 *        taxable_amount = roundMoney(net_after_all_discounts / (1 + tax_rate / 100))
 *        tax_amount = roundMoney(net_after_all_discounts - taxable_amount)
 *        line_total = net_after_all_discounts
 *    - tax_inclusive === false:
 *        taxable_amount = net_after_all_discounts
 *        tax_amount = roundMoney(taxable_amount * (tax_rate / 100))
 *        line_total = roundMoney(taxable_amount + tax_amount)
 * 7. GST Split:
 *    - 'intra_state': cgst = roundMoney(tax_amount / 2), sgst = tax_amount - cgst, igst = 0
 *    - 'inter_state': igst = tax_amount, cgst = 0, sgst = 0
 *    - 'unknown_state': cgst = 0, sgst = 0, igst = 0 (tax_amount kept; UI alerts user to confirm states)
 *    - 'none': tax_amount = 0, cgst = 0, sgst = 0, igst = 0
 */

Decimal.set({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
});

export function toDecimal(value: number | string | Decimal): Decimal {
  if (value instanceof Decimal) return value;
  const num = typeof value === 'string' ? value.trim() : value;
  if (num === '' || num === null || num === undefined || Number.isNaN(Number(num))) {
    return new Decimal(0);
  }
  return new Decimal(num);
}

export function roundMoney(value: number | string | Decimal): number {
  return toDecimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}

export function roundQty(value: number | string | Decimal): number {
  return toDecimal(value).toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toNumber();
}

export function addMoney(a: number | string | Decimal, b: number | string | Decimal): number {
  return toDecimal(a).plus(toDecimal(b)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}

export function subMoney(a: number | string | Decimal, b: number | string | Decimal): number {
  return toDecimal(a).minus(toDecimal(b)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}

export function resolveTaxMode(
  gstRegistered: boolean,
  businessStateCode: string | null | undefined,
  partyStateCode: string | null | undefined
): TaxMode {
  if (!gstRegistered) return 'none';
  const biz = (businessStateCode || '').trim();
  const party = (partyStateCode || '').trim();
  if (!biz || !party) return 'unknown_state';
  return biz === party ? 'intra_state' : 'inter_state';
}

export interface DocumentLineInput {
  quantity: number;
  unit_price: number;
  discount_type: DiscountType;
  discount_value: number;
  tax_rate: number;
  tax_inclusive: boolean;
}

export interface ComputedDocumentLine {
  quantity: number;
  unit_price: number;
  gross_amount: number;
  discount_type: DiscountType;
  discount_value: number;
  line_discount: number;
  allocated_invoice_discount: number;
  taxable_amount: number;
  tax_rate: number;
  tax_inclusive: boolean;
  tax_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  line_total: number;
}

export interface ComputedDocumentTotals {
  gst_applied: boolean;
  tax_mode: TaxMode;
  lines: ComputedDocumentLine[];
  subtotal: number;
  discount_total: number;
  tax_total: number;
  cgst_total: number;
  sgst_total: number;
  igst_total: number;
  grand_total: number;
}

export function computeDocumentTotals(params: {
  lines: DocumentLineInput[];
  gstRegistered: boolean;
  businessStateCode?: string | null;
  partyStateCode?: string | null;
  invoiceDiscountType: DiscountType;
  invoiceDiscountValue: number;
}): ComputedDocumentTotals {
  const taxMode = resolveTaxMode(
    params.gstRegistered,
    params.businessStateCode,
    params.partyStateCode
  );

  // Step 1-3: Gross and line-level discounts
  const preliminary = params.lines.map((line) => {
    const qty = toDecimal(Math.max(0, line.quantity)).toDecimalPlaces(3, Decimal.ROUND_HALF_UP);
    const unitPrice = toDecimal(Math.max(0, line.unit_price)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const gross = qty.times(unitPrice).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const discVal = toDecimal(Math.max(0, line.discount_value));

    let lineDiscount = new Decimal(0);
    if (line.discount_type === 'percent') {
      const clampedPct = Decimal.min(new Decimal(100), discVal);
      lineDiscount = gross.times(clampedPct).dividedBy(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    } else if (line.discount_type === 'fixed') {
      lineDiscount = Decimal.min(gross, discVal.toDecimalPlaces(2, Decimal.ROUND_HALF_UP));
    }

    const netAfterLine = Decimal.max(new Decimal(0), gross.minus(lineDiscount));
    const effectiveRate = params.gstRegistered
      ? toDecimal(Math.min(100, Math.max(0, line.tax_rate))).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      : new Decimal(0);

    return {
      qty,
      unitPrice,
      gross,
      discount_type: line.discount_type,
      discount_value: discVal.toDecimalPlaces(2, Decimal.ROUND_HALF_UP),
      lineDiscount,
      netAfterLine,
      tax_rate: effectiveRate,
      tax_inclusive: params.gstRegistered ? line.tax_inclusive : false,
    };
  });

  // Step 4: Invoice-level discount allocated proportionally
  const sumNetAfterLine = preliminary.reduce((acc, item) => acc.plus(item.netAfterLine), new Decimal(0));
  const invDiscVal = toDecimal(Math.max(0, params.invoiceDiscountValue));
  let totalInvDiscount = new Decimal(0);
  if (sumNetAfterLine.gt(0)) {
    if (params.invoiceDiscountType === 'percent') {
      const clampedPct = Decimal.min(new Decimal(100), invDiscVal);
      totalInvDiscount = sumNetAfterLine
        .times(clampedPct)
        .dividedBy(100)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    } else if (params.invoiceDiscountType === 'fixed') {
      totalInvDiscount = Decimal.min(
        sumNetAfterLine,
        invDiscVal.toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      );
    }
  }

  const positiveIndices: number[] = [];
  preliminary.forEach((item, idx) => {
    if (item.netAfterLine.gt(0)) positiveIndices.push(idx);
  });

  const allocations: Decimal[] = preliminary.map(() => new Decimal(0));
  if (totalInvDiscount.gt(0) && positiveIndices.length > 0 && sumNetAfterLine.gt(0)) {
    let allocatedSoFar = new Decimal(0);
    for (let i = 0; i < positiveIndices.length; i++) {
      const idx = positiveIndices[i];
      if (i === positiveIndices.length - 1) {
        const remainder = totalInvDiscount.minus(allocatedSoFar);
        allocations[idx] = Decimal.min(
          preliminary[idx].netAfterLine,
          Decimal.max(new Decimal(0), remainder)
        );
      } else {
        const share = totalInvDiscount
          .times(preliminary[idx].netAfterLine)
          .dividedBy(sumNetAfterLine)
          .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        const clamped = Decimal.min(preliminary[idx].netAfterLine, share);
        allocations[idx] = clamped;
        allocatedSoFar = allocatedSoFar.plus(clamped);
      }
    }
  }

  // Step 5-7: Line taxable, tax extraction/addition, and GST split
  let subtotalDec = new Decimal(0);
  let discountTotalDec = new Decimal(0);
  let taxTotalDec = new Decimal(0);
  let cgstTotalDec = new Decimal(0);
  let sgstTotalDec = new Decimal(0);
  let igstTotalDec = new Decimal(0);
  let grandTotalDec = new Decimal(0);

  const computedLines: ComputedDocumentLine[] = preliminary.map((item, idx) => {
    const allocInvDisc = allocations[idx];
    const netAfterAll = Decimal.max(new Decimal(0), item.netAfterLine.minus(allocInvDisc));

    let taxableDec = netAfterAll;
    let taxDec = new Decimal(0);
    let lineTotalDec = netAfterAll;

    if (params.gstRegistered && item.tax_rate.gt(0)) {
      if (item.tax_inclusive) {
        const divisor = new Decimal(1).plus(item.tax_rate.dividedBy(100));
        taxableDec = netAfterAll.dividedBy(divisor).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        taxDec = netAfterAll.minus(taxableDec).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        lineTotalDec = netAfterAll;
      } else {
        taxableDec = netAfterAll;
        taxDec = taxableDec
          .times(item.tax_rate)
          .dividedBy(100)
          .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        lineTotalDec = taxableDec.plus(taxDec).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      }
    }

    let cgstDec = new Decimal(0);
    let sgstDec = new Decimal(0);
    let igstDec = new Decimal(0);

    if (taxMode === 'intra_state' && taxDec.gt(0)) {
      cgstDec = taxDec.dividedBy(2).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      sgstDec = taxDec.minus(cgstDec).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    } else if (taxMode === 'inter_state' && taxDec.gt(0)) {
      igstDec = taxDec;
    }

    subtotalDec = subtotalDec.plus(taxableDec);
    discountTotalDec = discountTotalDec.plus(item.lineDiscount).plus(allocInvDisc);
    taxTotalDec = taxTotalDec.plus(taxDec);
    cgstTotalDec = cgstTotalDec.plus(cgstDec);
    sgstTotalDec = sgstTotalDec.plus(sgstDec);
    igstTotalDec = igstTotalDec.plus(igstDec);
    grandTotalDec = grandTotalDec.plus(lineTotalDec);

    return {
      quantity: item.qty.toNumber(),
      unit_price: item.unitPrice.toNumber(),
      gross_amount: item.gross.toNumber(),
      discount_type: item.discount_type,
      discount_value: item.discount_value.toNumber(),
      line_discount: item.lineDiscount.toNumber(),
      allocated_invoice_discount: allocInvDisc.toNumber(),
      taxable_amount: taxableDec.toNumber(),
      tax_rate: item.tax_rate.toNumber(),
      tax_inclusive: item.tax_inclusive,
      tax_amount: taxDec.toNumber(),
      cgst_amount: cgstDec.toNumber(),
      sgst_amount: sgstDec.toNumber(),
      igst_amount: igstDec.toNumber(),
      line_total: lineTotalDec.toNumber(),
    };
  });

  return {
    gst_applied: params.gstRegistered,
    tax_mode: taxMode,
    lines: computedLines,
    subtotal: subtotalDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    discount_total: discountTotalDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    tax_total: taxTotalDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    cgst_total: cgstTotalDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    sgst_total: sgstTotalDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    igst_total: igstTotalDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    grand_total: grandTotalDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
  };
}

/**
 * Computes proportional refund breakdown for a returned quantity of a sale/purchase line.
 */
export function computeProportionalReturnLine(params: {
  originalQuantity: number;
  returnQuantity: number;
  lineTaxableAmount: number;
  lineTaxAmount: number;
  lineTotal: number;
}): {
  taxableRefund: number;
  taxRefund: number;
  totalRefund: number;
} {
  const origQty = toDecimal(params.originalQuantity);
  const retQty = toDecimal(params.returnQuantity);
  if (origQty.lte(0) || retQty.lte(0)) {
    return {taxableRefund: 0, taxRefund: 0, totalRefund: 0};
  }
  const ratio = Decimal.min(new Decimal(1), retQty.dividedBy(origQty));
  const totalRefund = toDecimal(params.lineTotal)
    .times(ratio)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const taxRefund = toDecimal(params.lineTaxAmount)
    .times(ratio)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const taxableRefund = Decimal.max(
    new Decimal(0),
    totalRefund.minus(taxRefund).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
  );
  return {
    taxableRefund: taxableRefund.toNumber(),
    taxRefund: taxRefund.toNumber(),
    totalRefund: totalRefund.toNumber(),
  };
}

export function derivePaymentStatus(
  grandTotal: number,
  amountPaid: number,
  creditedRefundTotal = 0
): PaymentStatus {
  const effectiveBalance = Decimal.max(
    new Decimal(0),
    toDecimal(grandTotal).minus(toDecimal(creditedRefundTotal))
  ).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const paid = toDecimal(amountPaid).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  if (effectiveBalance.lte(0) && paid.gte(0)) return 'paid';
  if (paid.lte(0)) return 'unpaid';
  if (paid.gte(effectiveBalance)) return 'paid';
  return 'partial';
}

export function computeRemainingBalance(
  grandTotal: number,
  amountPaid: number,
  creditedRefundTotal = 0
): number {
  const remaining = toDecimal(grandTotal)
    .minus(toDecimal(creditedRefundTotal))
    .minus(toDecimal(amountPaid));
  return Decimal.max(new Decimal(0), remaining)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
    .toNumber();
}

export function validatePaymentAgainstRemaining(params: {
  amount: number;
  remainingBalance: number;
  allowOverpaymentAsCredit: boolean;
}): string | null {
  const amt = toDecimal(params.amount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const rem = toDecimal(params.remainingBalance).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  if (amt.lte(0)) {
    return 'Payment amount must be greater than zero.';
  }
  if (!params.allowOverpaymentAsCredit && amt.gt(rem)) {
    return `Payment (${amt.toFixed(2)}) exceeds remaining balance (${rem.toFixed(2)}). Enable advance/credit option if intentional.`;
  }
  return null;
}

/**
 * Customer derived outstanding receivable:
 * Sum of confirmed sales remaining balances minus unallocated customer credits/advances.
 */
export function computeCustomerOutstanding(params: {
  customerId: string;
  sales: Sale[];
  payments: Payment[];
}): number {
  const customerSales = params.sales.filter(
    (s) => s.customer_id === params.customerId && s.status === 'confirmed'
  );
  const invoiceDue = customerSales.reduce((acc, s) => {
    const rem = computeRemainingBalance(s.grand_total, s.amount_paid, s.credited_refund_total);
    return acc.plus(toDecimal(rem));
  }, new Decimal(0));

  // Unallocated advance/credit receipts for customer (not tied to a specific sale)
  const unallocatedCredits = params.payments
    .filter(
      (p) =>
        p.party_type === 'customer' &&
        p.party_id === params.customerId &&
        !p.sale_id &&
        p.is_advance_or_credit
    )
    .reduce((acc, p) => {
      return p.direction === 'received'
        ? acc.plus(toDecimal(p.amount))
        : acc.minus(toDecimal(p.amount));
    }, new Decimal(0));

  // Unrefunded payments retained on cancelled sales as customer credit
  const cancelledSaleCredits = params.sales
    .filter((s) => s.customer_id === params.customerId && s.status === 'cancelled' && s.amount_paid > 0)
    .reduce((acc, s) => acc.plus(toDecimal(s.amount_paid)), new Decimal(0));

  const totalCredits = Decimal.max(new Decimal(0), unallocatedCredits).plus(cancelledSaleCredits);

  return invoiceDue
    .minus(totalCredits)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
    .toNumber();
}

/**
 * Supplier derived pending payable:
 * Sum of active received/ordered purchases remaining balances minus unallocated supplier advances.
 */
export function computeSupplierPayable(params: {
  supplierId: string;
  purchases: Purchase[];
  payments: Payment[];
}): number {
  const supplierPurchases = params.purchases.filter(
    (p) =>
      p.supplier_id === params.supplierId &&
      (p.status === 'ordered' || p.status === 'partially_received' || p.status === 'received')
  );
  const billDue = supplierPurchases.reduce((acc, p) => {
    const rem = computeRemainingBalance(p.grand_total, p.amount_paid, p.credited_refund_total);
    return acc.plus(toDecimal(rem));
  }, new Decimal(0));

  const unallocatedAdvances = params.payments
    .filter(
      (p) =>
        p.party_type === 'supplier' &&
        p.party_id === params.supplierId &&
        !p.purchase_id &&
        p.is_advance_or_credit
    )
    .reduce((acc, p) => {
      return p.direction === 'paid'
        ? acc.plus(toDecimal(p.amount))
        : acc.minus(toDecimal(p.amount));
    }, new Decimal(0));

  return billDue
    .minus(Decimal.max(new Decimal(0), unallocatedAdvances))
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
    .toNumber();
}

/**
 * Dashboard KPI derivation:
 * - Revenue = confirmed sales subtotal (excluding tax), net of sale returns' subtotal
 * - Cash Received = net customer cash receipts (received minus refunds) in period
 */
export function computeDashboardSalesKpis(params: {
  sales: Sale[];
  saleReturns: SaleReturn[];
  payments: Payment[];
  purchases: Purchase[];
  purchaseReturns: PurchaseReturn[];
  startDate: string;
  endDate: string;
}) {
  const inRange = (d: string) => d >= params.startDate && d <= params.endDate;

  const confirmedSalesInPeriod = params.sales.filter(
    (s) => s.status === 'confirmed' && inRange(s.sale_date)
  );
  const returnsInPeriod = params.saleReturns.filter((r) => inRange(r.return_date));

  const grossExclTax = confirmedSalesInPeriod.reduce(
    (acc, s) => acc.plus(toDecimal(s.subtotal)),
    new Decimal(0)
  );
  const returnsExclTax = returnsInPeriod.reduce(
    (acc, r) => acc.plus(toDecimal(r.subtotal)),
    new Decimal(0)
  );
  const netRevenueExclTax = Decimal.max(new Decimal(0), grossExclTax.minus(returnsExclTax));

  const cashReceivedInPeriod = params.payments
    .filter((p) => p.party_type === 'customer' && inRange(p.payment_date))
    .reduce((acc, p) => {
      if (p.direction === 'received' && !p.is_refund) return acc.plus(toDecimal(p.amount));
      if (p.direction === 'paid' && p.is_refund) return acc.minus(toDecimal(p.amount));
      return acc;
    }, new Decimal(0));

  // Total open customer receivables across all confirmed sales (point-in-time balance)
  const totalCustomerOutstanding = params.sales
    .filter((s) => s.status === 'confirmed')
    .reduce(
      (acc, s) =>
        acc.plus(toDecimal(computeRemainingBalance(s.grand_total, s.amount_paid, s.credited_refund_total))),
      new Decimal(0)
    );

  // Total open supplier payables across ordered/received purchases (point-in-time balance)
  const totalSupplierPayable = params.purchases
    .filter(
      (p) =>
        p.status === 'ordered' || p.status === 'partially_received' || p.status === 'received'
    )
    .reduce(
      (acc, p) =>
        acc.plus(toDecimal(computeRemainingBalance(p.grand_total, p.amount_paid, p.credited_refund_total))),
      new Decimal(0)
    );

  // Also keep track of purchase returns total if needed for future summaries
  const purchaseReturnsValue = params.purchaseReturns
    .filter((r) => inRange(r.return_date))
    .reduce((acc, r) => acc.plus(toDecimal(r.subtotal)), new Decimal(0));

  return {
    revenueExclTax: netRevenueExclTax.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    cashReceived: Decimal.max(new Decimal(0), cashReceivedInPeriod)
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      .toNumber(),
    salesCount: confirmedSalesInPeriod.length,
    outstandingReceivables: totalCustomerOutstanding.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    pendingPayables: totalSupplierPayable.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    purchaseReturnsExclTax: purchaseReturnsValue.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
  };
}

export function formatMoney(amount: number, symbol = '₹'): string {
  const num = roundMoney(amount);
  const absFormatted = Math.abs(num).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return num < 0 ? `-${symbol}${absFormatted}` : `${symbol}${absFormatted}`;
}
