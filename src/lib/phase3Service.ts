import {
  collection,
  doc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore';
import Decimal from 'decimal.js';
import {
  clampString,
  db,
  handleFirestoreError,
  OperationType,
  sanitizeOptionalString,
} from './firebase';
import {getFinancialYearLabel} from './businessConfig';
import {
  computeDocumentTotals,
  computeProportionalReturnLine,
  computeRemainingBalance,
  derivePaymentStatus,
  roundMoney,
  roundQty,
  toDecimal,
  validatePaymentAgainstRemaining,
} from './financeMath';
import {computeWacOnReceipt} from './inventoryMath';
import {evaluateStockAlertTransition} from './stockAlertMath';
import {triggerStockNotificationsInBackground} from './notificationService';
import type {
  AuditAction,
  AuditEntityType,
  Business,
  BusinessSettings,
  CounterDocType,
  Customer,
  DiscountType,
  PaymentMethod,
  Product,
  Purchase,
  PurchaseItem,
  PurchaseRefundMethod,
  PurchaseRestockChoice,
  Sale,
  SaleItem,
  SaleRefundMethod,
  SaleRestockChoice,
  StockAlertState,
  Supplier,
} from '../types/database';

function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildCounterDocId(
  businessId: string,
  docType: CounterDocType,
  fyLabel: string
): string {
  return `${businessId}__${docType}__${fyLabel.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
}

function formatSequenceNumber(prefix: string, fyLabel: string, seq: number): string {
  return `${prefix}-${fyLabel}-${String(seq).padStart(4, '0')}`;
}

// ============================================================================
// Customers CRUD
// ============================================================================

export interface SaveCustomerInput {
  id?: string;
  businessId: string;
  ownerId: string;
  customerCode: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  stateCode: string | null;
  gstin: string | null;
  existingCustomers: Customer[];
}

export async function saveCustomer(
  input: SaveCustomerInput
): Promise<{id: string; error: string | null}> {
  const code = clampString(input.customerCode.toUpperCase(), 40);
  const name = clampString(input.name, 120);
  if (!code) return {id: '', error: 'Customer code is required.'};
  if (!name) return {id: '', error: 'Customer name is required.'};

  const dup = input.existingCustomers.find(
    (c) =>
      c.business_id === input.businessId &&
      c.id !== input.id &&
      c.customer_code.trim().toUpperCase() === code
  );
  if (dup) {
    return {id: '', error: `Customer code "${code}" is already used in this business.`};
  }

  const gstin = input.gstin ? clampString(input.gstin.toUpperCase(), 15) : null;
  if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gstin)) {
    return {id: '', error: 'GSTIN must be 15 valid characters (e.g., 27AAPFU0939F1ZV).'};
  }

  const customerId = input.id ?? crypto.randomUUID();
  const ref = doc(db, 'customers', customerId);

  try {
    if (input.id) {
      await updateDoc(ref, {
        customer_code: code,
        name,
        phone: sanitizeOptionalString(input.phone, 32),
        email: sanitizeOptionalString(input.email, 254),
        address: sanitizeOptionalString(input.address, 300),
        state_code: sanitizeOptionalString(input.stateCode, 10),
        gstin,
        updated_at: serverTimestamp(),
      });
    } else {
      const batch = writeBatch(db);
      batch.set(ref, {
        id: customerId,
        business_id: input.businessId,
        owner_id: input.ownerId,
        customer_code: code,
        name,
        phone: sanitizeOptionalString(input.phone, 32),
        email: sanitizeOptionalString(input.email, 254),
        address: sanitizeOptionalString(input.address, 300),
        state_code: sanitizeOptionalString(input.stateCode, 10),
        gstin,
        archived_at: null,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
      await batch.commit();
    }
    return {id: customerId, error: null};
  } catch (err) {
    handleFirestoreError(
      err,
      input.id ? OperationType.UPDATE : OperationType.CREATE,
      `customers/${customerId}`
    );
    return {id: '', error: 'Failed to save customer.'};
  }
}

export async function toggleCustomerArchive(
  customer: Customer,
  archive: boolean
): Promise<{error: string | null}> {
  try {
    await updateDoc(doc(db, 'customers', customer.id), {
      archived_at: archive ? serverTimestamp() : null,
      updated_at: serverTimestamp(),
    });
    return {error: null};
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `customers/${customer.id}`);
    return {error: 'Failed to update customer archive status.'};
  }
}

// ============================================================================
// Suppliers CRUD
// ============================================================================

export interface SaveSupplierInput {
  id?: string;
  businessId: string;
  ownerId: string;
  supplierCode: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  stateCode: string | null;
  gstin: string | null;
  existingSuppliers: Supplier[];
}

export async function saveSupplier(
  input: SaveSupplierInput
): Promise<{id: string; error: string | null}> {
  const code = clampString(input.supplierCode.toUpperCase(), 40);
  const name = clampString(input.name, 120);
  if (!code) return {id: '', error: 'Supplier code is required.'};
  if (!name) return {id: '', error: 'Supplier name is required.'};

  const dup = input.existingSuppliers.find(
    (s) =>
      s.business_id === input.businessId &&
      s.id !== input.id &&
      s.supplier_code.trim().toUpperCase() === code
  );
  if (dup) {
    return {id: '', error: `Supplier code "${code}" is already used in this business.`};
  }

  const gstin = input.gstin ? clampString(input.gstin.toUpperCase(), 15) : null;
  if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gstin)) {
    return {id: '', error: 'GSTIN must be 15 valid characters (e.g., 27AAPFU0939F1ZV).'};
  }

  const supplierId = input.id ?? crypto.randomUUID();
  const ref = doc(db, 'suppliers', supplierId);

  try {
    if (input.id) {
      await updateDoc(ref, {
        supplier_code: code,
        name,
        phone: sanitizeOptionalString(input.phone, 32),
        email: sanitizeOptionalString(input.email, 254),
        address: sanitizeOptionalString(input.address, 300),
        state_code: sanitizeOptionalString(input.stateCode, 10),
        gstin,
        updated_at: serverTimestamp(),
      });
    } else {
      const batch = writeBatch(db);
      batch.set(ref, {
        id: supplierId,
        business_id: input.businessId,
        owner_id: input.ownerId,
        supplier_code: code,
        name,
        phone: sanitizeOptionalString(input.phone, 32),
        email: sanitizeOptionalString(input.email, 254),
        address: sanitizeOptionalString(input.address, 300),
        state_code: sanitizeOptionalString(input.stateCode, 10),
        gstin,
        archived_at: null,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
      await batch.commit();
    }
    return {id: supplierId, error: null};
  } catch (err) {
    handleFirestoreError(
      err,
      input.id ? OperationType.UPDATE : OperationType.CREATE,
      `suppliers/${supplierId}`
    );
    return {id: '', error: 'Failed to save supplier.'};
  }
}

export async function toggleSupplierArchive(
  supplier: Supplier,
  archive: boolean
): Promise<{error: string | null}> {
  try {
    await updateDoc(doc(db, 'suppliers', supplier.id), {
      archived_at: archive ? serverTimestamp() : null,
      updated_at: serverTimestamp(),
    });
    return {error: null};
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `suppliers/${supplier.id}`);
    return {error: 'Failed to update supplier archive status.'};
  }
}

// ============================================================================
// Sales Draft, Confirm (Atomic Stock + Counter), Cancel
// ============================================================================

export interface SaleDraftLineInput {
  id?: string;
  item_type: 'product' | 'service';
  product_id: string | null;
  service_id: string | null;
  description: string;
  unit: string;
  quantity: number;
  unit_price: number;
  unit_cost: number;
  discount_type: DiscountType;
  discount_value: number;
  tax_rate: number;
  tax_inclusive: boolean;
}

export interface SaveSaleDraftInput {
  saleId?: string;
  business: Business;
  ownerId: string;
  customer: Customer | null;
  saleDate: string;
  invoiceDiscountType: DiscountType;
  invoiceDiscountValue: number;
  notes: string | null;
  lines: SaleDraftLineInput[];
  existingItems?: SaleItem[];
}

export async function saveSaleDraft(
  input: SaveSaleDraftInput
): Promise<{saleId: string; error: string | null}> {
  if (input.lines.length === 0) {
    return {saleId: '', error: 'Add at least one product or service line item.'};
  }
  for (const l of input.lines) {
    if (l.quantity <= 0) {
      return {saleId: '', error: `Quantity must be greater than 0 for "${l.description}".`};
    }
    if (l.unit_price < 0) {
      return {saleId: '', error: `Price cannot be negative for "${l.description}".`};
    }
  }

  const computed = computeDocumentTotals({
    lines: input.lines.map((l) => ({
      quantity: l.quantity,
      unit_price: l.unit_price,
      discount_type: l.discount_type,
      discount_value: l.discount_value,
      tax_rate: l.tax_rate,
      tax_inclusive: l.tax_inclusive,
    })),
    gstRegistered: input.business.gst_registered,
    businessStateCode: input.business.state_code,
    partyStateCode: input.customer?.state_code ?? null,
    invoiceDiscountType: input.invoiceDiscountType,
    invoiceDiscountValue: input.invoiceDiscountValue,
  });

  const saleId = input.saleId ?? crypto.randomUUID();
  const saleRef = doc(db, 'sales', saleId);
  const batch = writeBatch(db);

  const saleHeaderFields = {
    customer_id: input.customer ? input.customer.id : null,
    customer_name: clampString(input.customer?.name || 'Walk-in Customer', 120),
    customer_state_code: input.customer?.state_code ?? null,
    customer_gstin: input.customer?.gstin ?? null,
    sale_date: input.saleDate,
    gst_applied: computed.gst_applied,
    tax_mode: computed.tax_mode,
    invoice_discount_type: input.invoiceDiscountType,
    invoice_discount_value: roundMoney(input.invoiceDiscountValue),
    subtotal: computed.subtotal,
    discount_total: computed.discount_total,
    tax_total: computed.tax_total,
    cgst_total: computed.cgst_total,
    sgst_total: computed.sgst_total,
    igst_total: computed.igst_total,
    grand_total: computed.grand_total,
    notes: sanitizeOptionalString(input.notes, 500),
    updated_at: serverTimestamp(),
  };

  if (input.saleId) {
    batch.update(saleRef, saleHeaderFields);
  } else {
    batch.set(saleRef, {
      id: saleId,
      business_id: input.business.id,
      owner_id: input.ownerId,
      invoice_number: null,
      fy_label: null,
      status: 'draft',
      payment_status: 'unpaid',
      amount_paid: 0,
      credited_refund_total: 0,
      confirmed_at: null,
      cancelled_at: null,
      created_by: input.ownerId,
      created_at: serverTimestamp(),
      ...saleHeaderFields,
    });
  }

  const retainedIds = new Set<string>();
  input.lines.forEach((line, idx) => {
    const calc = computed.lines[idx];
    const itemId = line.id ?? crypto.randomUUID();
    retainedIds.add(itemId);
    const itemRef = doc(db, 'sale_items', itemId);
    const commonItemFields = {
      item_type: line.item_type,
      product_id: line.item_type === 'product' ? line.product_id : null,
      service_id: line.item_type === 'service' ? line.service_id : null,
      description: clampString(line.description, 200),
      unit: clampString(line.unit || 'pcs', 32),
      quantity: calc.quantity,
      unit_price: calc.unit_price,
      unit_cost: roundMoney(line.unit_cost),
      discount_type: calc.discount_type,
      discount_value: calc.discount_value,
      line_discount: calc.line_discount,
      allocated_invoice_discount: calc.allocated_invoice_discount,
      taxable_amount: calc.taxable_amount,
      tax_rate: calc.tax_rate,
      tax_inclusive: calc.tax_inclusive,
      tax_amount: calc.tax_amount,
      cgst_amount: calc.cgst_amount,
      sgst_amount: calc.sgst_amount,
      igst_amount: calc.igst_amount,
      line_total: calc.line_total,
      returned_quantity: 0,
      updated_at: serverTimestamp(),
    };

    if (line.id && input.existingItems?.some((ei) => ei.id === line.id)) {
      batch.update(itemRef, commonItemFields);
    } else {
      batch.set(itemRef, {
        id: itemId,
        business_id: input.business.id,
        owner_id: input.ownerId,
        sale_id: saleId,
        created_at: serverTimestamp(),
        ...commonItemFields,
      });
    }
  });

  if (input.existingItems) {
    for (const oldItem of input.existingItems) {
      if (!retainedIds.has(oldItem.id)) {
        batch.delete(doc(db, 'sale_items', oldItem.id));
      }
    }
  }

  try {
    await batch.commit();
    return {saleId, error: null};
  } catch (err) {
    handleFirestoreError(
      err,
      input.saleId ? OperationType.UPDATE : OperationType.CREATE,
      `sales/${saleId}`
    );
    return {saleId: '', error: 'Failed to save sale draft.'};
  }
}

export interface ConfirmSaleInput {
  saleId: string;
  business: Business;
  settings: BusinessSettings | null;
  ownerId: string;
  actorName: string | null;
  initialPayment?: {
    amount: number;
    method: PaymentMethod;
    paymentDate: string;
    referenceNo?: string | null;
    notes?: string | null;
  } | null;
}

export async function confirmSale(
  input: ConfirmSaleInput
): Promise<{invoiceNumber: string | null; error: string | null}> {
  const prefix = (input.settings?.default_invoice_prefix || 'INV').trim().toUpperCase() || 'INV';
  const allowNegative = Boolean(input.settings?.allow_negative_stock);

  // Fetch sale_items for this sale first (scoped by owner_id for security rule compliance)
  const itemsSnap = await getDocs(
    query(collection(db, 'sale_items'), where('owner_id', '==', input.ownerId))
  );
  const saleItems: SaleItem[] = itemsSnap.docs
    .map((d) => d.data() as SaleItem)
    .filter((i) => i.sale_id === input.saleId && i.business_id === input.business.id);

  if (saleItems.length === 0) {
    return {invoiceNumber: null, error: 'Cannot confirm a sale with no line items.'};
  }

  try {
    const invoiceNumber = await runTransaction(db, async (tx) => {
      // 1. ALL READS FIRST
      const saleRef = doc(db, 'sales', input.saleId);
      const saleSnap = await tx.get(saleRef);
      if (!saleSnap.exists()) throw new Error('Sale not found.');
      const sale = saleSnap.data() as Sale;
      if (sale.status !== 'draft') {
        throw new Error('Only draft sales can be confirmed.');
      }

      const fyLabel = getFinancialYearLabel(sale.sale_date, input.business.financial_year_start_month);
      const counterId = buildCounterDocId(input.business.id, 'sale', fyLabel);
      const counterRef = doc(db, 'invoice_counters', counterId);
      const counterSnap = await tx.get(counterRef);

      // Recompute totals from persisted sale_items (never trust unverified totals)
      const recomputed = computeDocumentTotals({
        lines: saleItems.map((l) => ({
          quantity: l.quantity,
          unit_price: l.unit_price,
          discount_type: l.discount_type,
          discount_value: l.discount_value,
          tax_rate: l.tax_rate,
          tax_inclusive: l.tax_inclusive,
        })),
        gstRegistered: input.business.gst_registered,
        businessStateCode: input.business.state_code,
        partyStateCode: sale.customer_state_code,
        invoiceDiscountType: sale.invoice_discount_type,
        invoiceDiscountValue: sale.invoice_discount_value,
      });

      if (input.initialPayment && input.initialPayment.amount > 0) {
        const payErr = validatePaymentAgainstRemaining({
          amount: input.initialPayment.amount,
          remainingBalance: recomputed.grand_total,
          allowOverpaymentAsCredit: false,
        });
        if (payErr) throw new Error(payErr);
      }

      // Aggregate product quantities per distinct product_id (satisfies getAfter last_movement_id rule)
      const productNeeds = new Map<string, {qty: Decimal; unitCost: number}>();
      for (const item of saleItems) {
        if (item.item_type === 'product' && item.product_id) {
          const prev = productNeeds.get(item.product_id);
          const nextQty = (prev?.qty ?? new Decimal(0)).plus(toDecimal(item.quantity));
          productNeeds.set(item.product_id, {
            qty: nextQty,
            unitCost: item.unit_cost,
          });
        }
      }

      const productStates: Array<{
        productId: string;
        ref: DocumentReference;
        currentStock: number;
        avgCost: number;
        deductQty: number;
        name: string;
        productCode: string;
        unit: string;
        threshold: number;
        alertState?: StockAlertState;
      }> = [];

      for (const [productId, need] of productNeeds.entries()) {
        const prodRef = doc(db, 'products', productId);
        const prodSnap = await tx.get(prodRef);
        if (!prodSnap.exists()) {
          throw new Error('Referenced product no longer exists.');
        }
        const prod = prodSnap.data() as Product;
        if (prod.archived_at !== null) {
          throw new Error(`Product "${prod.name}" is archived and cannot be sold.`);
        }
        const deductQty = roundQty(need.qty);
        const nextStock = roundQty(toDecimal(prod.current_stock).minus(toDecimal(deductQty)));
        if (!allowNegative && nextStock < 0) {
          throw new Error(
            `Insufficient stock for "${prod.name}": available ${prod.current_stock}, requested ${deductQty}.`
          );
        }
        productStates.push({
          productId,
          ref: prodRef,
          currentStock: prod.current_stock,
          avgCost: prod.avg_cost,
          deductQty,
          name: prod.name,
          productCode: prod.product_code || 'SKU',
          unit: prod.unit || 'pcs',
          threshold: typeof prod.low_stock_threshold === 'number' ? prod.low_stock_threshold : 0,
          alertState: prod.alert_state,
        });
      }

      // 2. ALL WRITES AFTER READS
      const nextSeq = counterSnap.exists()
        ? Number((counterSnap.data() as {last_seq: number}).last_seq) + 1
        : 1;
      const generatedInvoiceNo = formatSequenceNumber(prefix, fyLabel, nextSeq);

      if (counterSnap.exists()) {
        tx.update(counterRef, {
          last_seq: nextSeq,
          updated_at: serverTimestamp(),
        });
      } else {
        tx.set(counterRef, {
          id: counterId,
          business_id: input.business.id,
          owner_id: input.ownerId,
          doc_type: 'sale',
          fy_label: fyLabel,
          last_seq: nextSeq,
          updated_at: serverTimestamp(),
        });
      }

      const createdNotificationIds: string[] = [];

      // Deduct stock per distinct product
      for (const ps of productStates) {
        const movementId = crypto.randomUUID();
        const nextStock = roundQty(toDecimal(ps.currentStock).minus(toDecimal(ps.deductQty)));
        const movRef = doc(db, 'inventory_movements', movementId);
        const transition = evaluateStockAlertTransition({
          prevStock: ps.currentStock,
          newStock: nextStock,
          threshold: ps.threshold,
          prevAlertState: ps.alertState,
        });
        const cleanName = clampString(ps.name, 120) || 'Product';
        const cleanCode = clampString(ps.productCode, 40) || 'SKU';
        const cleanUnit = clampString(ps.unit, 32) || 'pcs';

        tx.update(ps.ref, {
          current_stock: nextStock,
          avg_cost: ps.avgCost,
          last_movement_id: movementId,
          alert_state: transition.nextAlertState,
          updated_at: serverTimestamp(),
        });

        tx.set(movRef, {
          id: movementId,
          business_id: input.business.id,
          owner_id: input.ownerId,
          product_id: ps.productId,
          product_name: cleanName,
          unit: cleanUnit,
          movement_type: 'sale',
          quantity_change: -ps.deductQty,
          quantity_in: 0,
          quantity_out: ps.deductQty,
          balance_after: nextStock,
          unit_cost: roundMoney(ps.avgCost),
          total_value: roundMoney(ps.deductQty * roundMoney(ps.avgCost)),
          party_name: sanitizeOptionalString(sale.customer_name, 120),
          reference_type: 'sale',
          reference_id: input.saleId,
          reason: `Sale confirmed: ${generatedInvoiceNo}`,
          batch_no: null,
          expiry_date: null,
          created_by: input.ownerId,
          created_by_name: sanitizeOptionalString(input.actorName, 120),
          created_at: serverTimestamp(),
        });

        if (transition.trigger !== null) {
          const notificationId = `alert_${movementId}`;
          createdNotificationIds.push(notificationId);
          tx.set(doc(db, 'stock_notifications', notificationId), {
            id: notificationId,
            business_id: input.business.id,
            owner_id: input.ownerId,
            product_id: ps.productId,
            product_name: cleanName,
            product_code: cleanCode,
            unit: cleanUnit,
            movement_id: movementId,
            notification_type: transition.trigger,
            recipient_email: null,
            current_stock: nextStock,
            threshold: roundQty(ps.threshold),
            status: 'pending',
            sent_at: null,
            error_message: null,
            read_at: null,
            created_at: serverTimestamp(),
            updated_at: serverTimestamp(),
          });
        }
      }

      const initialAmt = input.initialPayment && input.initialPayment.amount > 0
        ? roundMoney(input.initialPayment.amount)
        : 0;
      const payStatus = derivePaymentStatus(recomputed.grand_total, initialAmt, 0);

      tx.update(saleRef, {
        status: 'confirmed',
        invoice_number: generatedInvoiceNo,
        fy_label: fyLabel,
        confirmed_at: serverTimestamp(),
        gst_applied: recomputed.gst_applied,
        tax_mode: recomputed.tax_mode,
        subtotal: recomputed.subtotal,
        discount_total: recomputed.discount_total,
        tax_total: recomputed.tax_total,
        cgst_total: recomputed.cgst_total,
        sgst_total: recomputed.sgst_total,
        igst_total: recomputed.igst_total,
        grand_total: recomputed.grand_total,
        amount_paid: initialAmt,
        payment_status: payStatus,
        updated_at: serverTimestamp(),
      });

      if (initialAmt > 0 && input.initialPayment) {
        const paymentId = crypto.randomUUID();
        tx.set(doc(db, 'payments', paymentId), {
          id: paymentId,
          business_id: input.business.id,
          owner_id: input.ownerId,
          direction: 'received',
          party_type: 'customer',
          party_id: sale.customer_id,
          party_name: sale.customer_name,
          sale_id: input.saleId,
          purchase_id: null,
          is_refund: false,
          is_advance_or_credit: false,
          amount: initialAmt,
          payment_date: input.initialPayment.paymentDate || sale.sale_date,
          method: input.initialPayment.method,
          reference_no: sanitizeOptionalString(input.initialPayment.referenceNo ?? null, 80),
          notes: sanitizeOptionalString(
            input.initialPayment.notes ?? `Payment at confirmation (${generatedInvoiceNo})`,
            300
          ),
          created_by: input.ownerId,
          created_at: serverTimestamp(),
        });
      }

      const auditId = crypto.randomUUID();
      tx.set(doc(db, 'audit_logs', auditId), {
        id: auditId,
        business_id: input.business.id,
        owner_id: input.ownerId,
        entity_type: 'sale' as AuditEntityType,
        entity_id: input.saleId,
        action: 'confirm' as AuditAction,
        old_status: 'draft',
        new_status: 'confirmed',
        summary: `Confirmed sale ${generatedInvoiceNo} (${recomputed.grand_total.toFixed(2)})`,
        actor_id: input.ownerId,
        created_at: serverTimestamp(),
      });

      return {generatedInvoiceNo, createdNotificationIds};
    });

    triggerStockNotificationsInBackground(
      input.business.id,
      invoiceNumber.createdNotificationIds
    );

    return {invoiceNumber: invoiceNumber.generatedInvoiceNo, error: null};
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission')) {
      return {invoiceNumber: null, error: err.message};
    }
    handleFirestoreError(err, OperationType.UPDATE, `sales/${input.saleId}`);
    return {invoiceNumber: null, error: 'Failed to confirm sale.'};
  }
}

export interface CancelSaleInput {
  saleId: string;
  businessId: string;
  ownerId: string;
  actorName: string | null;
  reason: string;
  paymentResolution?:
    | {
        mode: 'refund';
        method: PaymentMethod;
        referenceNo?: string | null;
        paymentDate?: string;
      }
    | {
        mode: 'credit_reallocate';
      };
}

export async function cancelSale(input: CancelSaleInput): Promise<{error: string | null}> {
  const [itemsSnap, returnsSnap] = await Promise.all([
    getDocs(query(collection(db, 'sale_items'), where('owner_id', '==', input.ownerId))),
    getDocs(query(collection(db, 'sale_returns'), where('owner_id', '==', input.ownerId))),
  ]);

  const saleItems: SaleItem[] = itemsSnap.docs
    .map((d) => d.data() as SaleItem)
    .filter((i) => i.sale_id === input.saleId && i.business_id === input.businessId);
  const hasReturns = returnsSnap.docs.some(
    (d) => (d.data() as {sale_id: string}).sale_id === input.saleId
  );

  if (hasReturns) {
    return {
      error: 'Cannot cancel a sale that already has customer returns. Process any remaining credit via returns.',
    };
  }

  try {
    await runTransaction(db, async (tx) => {
      const saleRef = doc(db, 'sales', input.saleId);
      const saleSnap = await tx.get(saleRef);
      if (!saleSnap.exists()) throw new Error('Sale not found.');
      const sale = saleSnap.data() as Sale;
      if (sale.status === 'cancelled') throw new Error('Sale is already cancelled.');

      if (sale.status === 'confirmed' && sale.amount_paid > 0) {
        if (!input.paymentResolution) {
          throw new Error(
            'This sale has recorded payments. Choose whether to issue a refund or reallocate to customer credit.'
          );
        }
        if (input.paymentResolution.mode === 'credit_reallocate' && !sale.customer_id) {
          throw new Error('Walk-in sales cannot keep credit on account; select Refund instead.');
        }
      }

      const productReversals = new Map<string, Decimal>();
      if (sale.status === 'confirmed') {
        for (const item of saleItems) {
          if (item.item_type === 'product' && item.product_id) {
            const prev = productReversals.get(item.product_id) ?? new Decimal(0);
            productReversals.set(item.product_id, prev.plus(toDecimal(item.quantity)));
          }
        }
      }

      const productStates: Array<{
        productId: string;
        ref: DocumentReference;
        currentStock: number;
        avgCost: number;
        addQty: number;
        name: string;
        unit: string;
        threshold: number;
        alertState?: StockAlertState;
      }> = [];

      for (const [productId, qtyDec] of productReversals.entries()) {
        const prodRef = doc(db, 'products', productId);
        const prodSnap = await tx.get(prodRef);
        if (!prodSnap.exists()) throw new Error('Referenced product missing.');
        const prod = prodSnap.data() as Product;
        productStates.push({
          productId,
          ref: prodRef,
          currentStock: prod.current_stock,
          avgCost: prod.avg_cost,
          addQty: roundQty(qtyDec),
          name: prod.name,
          unit: prod.unit || 'pcs',
          threshold: typeof prod.low_stock_threshold === 'number' ? prod.low_stock_threshold : 0,
          alertState: prod.alert_state,
        });
      }

      // WRITES
      for (const ps of productStates) {
        const movementId = crypto.randomUUID();
        const nextStock = roundQty(toDecimal(ps.currentStock).plus(toDecimal(ps.addQty)));
        const transition = evaluateStockAlertTransition({
          prevStock: ps.currentStock,
          newStock: nextStock,
          threshold: ps.threshold,
          prevAlertState: ps.alertState,
        });
        tx.update(ps.ref, {
          current_stock: nextStock,
          avg_cost: ps.avgCost,
          last_movement_id: movementId,
          alert_state: transition.nextAlertState,
          updated_at: serverTimestamp(),
        });
        tx.set(doc(db, 'inventory_movements', movementId), {
          id: movementId,
          business_id: input.businessId,
          owner_id: input.ownerId,
          product_id: ps.productId,
          product_name: clampString(ps.name, 120) || 'Product',
          unit: clampString(ps.unit, 32) || 'pcs',
          movement_type: 'correction',
          quantity_change: ps.addQty,
          quantity_in: ps.addQty,
          quantity_out: 0,
          balance_after: nextStock,
          unit_cost: roundMoney(ps.avgCost),
          total_value: roundMoney(ps.addQty * roundMoney(ps.avgCost)),
          party_name: sanitizeOptionalString(sale.customer_name, 120),
          reference_type: 'sale_cancellation',
          reference_id: input.saleId,
          reason: clampString(
            `Sale cancelled (${sale.invoice_number ?? sale.id}): ${input.reason || 'Cancelled'}`,
            240
          ),
          batch_no: null,
          expiry_date: null,
          created_by: input.ownerId,
          created_by_name: sanitizeOptionalString(input.actorName, 120),
          created_at: serverTimestamp(),
        });
      }

      let nextAmountPaid = sale.amount_paid;
      let nextPaymentStatus = sale.payment_status;

      if (sale.status === 'confirmed' && sale.amount_paid > 0 && input.paymentResolution) {
        if (input.paymentResolution.mode === 'refund') {
          const refundPayId = crypto.randomUUID();
          tx.set(doc(db, 'payments', refundPayId), {
            id: refundPayId,
            business_id: input.businessId,
            owner_id: input.ownerId,
            direction: 'paid',
            party_type: 'customer',
            party_id: sale.customer_id,
            party_name: sale.customer_name,
            sale_id: input.saleId,
            purchase_id: null,
            is_refund: true,
            is_advance_or_credit: false,
            amount: roundMoney(sale.amount_paid),
            payment_date: input.paymentResolution.paymentDate || getTodayIsoDate(),
            method: input.paymentResolution.method,
            reference_no: sanitizeOptionalString(input.paymentResolution.referenceNo ?? null, 80),
            notes: `Refund on cancelled sale ${sale.invoice_number ?? sale.id}`,
            created_by: input.ownerId,
            created_at: serverTimestamp(),
          });
          nextAmountPaid = 0;
          nextPaymentStatus = 'unpaid';

          const refundAuditId = crypto.randomUUID();
          tx.set(doc(db, 'audit_logs', refundAuditId), {
            id: refundAuditId,
            business_id: input.businessId,
            owner_id: input.ownerId,
            entity_type: 'sale',
            entity_id: input.saleId,
            action: 'refund',
            old_status: 'confirmed',
            new_status: 'cancelled',
            summary: `Refunded ${sale.amount_paid.toFixed(2)} for cancelled sale ${sale.invoice_number ?? ''}`,
            actor_id: input.ownerId,
            created_at: serverTimestamp(),
          });
        } else {
          const creditAuditId = crypto.randomUUID();
          tx.set(doc(db, 'audit_logs', creditAuditId), {
            id: creditAuditId,
            business_id: input.businessId,
            owner_id: input.ownerId,
            entity_type: 'sale',
            entity_id: input.saleId,
            action: 'credit_reallocate',
            old_status: 'confirmed',
            new_status: 'cancelled',
            summary: `Reallocated ${sale.amount_paid.toFixed(2)} to customer credit for ${sale.customer_name}`,
            actor_id: input.ownerId,
            created_at: serverTimestamp(),
          });
        }
      }

      tx.update(saleRef, {
        status: 'cancelled',
        cancelled_at: serverTimestamp(),
        amount_paid: nextAmountPaid,
        payment_status: nextPaymentStatus,
        updated_at: serverTimestamp(),
      });

      const auditId = crypto.randomUUID();
      tx.set(doc(db, 'audit_logs', auditId), {
        id: auditId,
        business_id: input.businessId,
        owner_id: input.ownerId,
        entity_type: 'sale',
        entity_id: input.saleId,
        action: 'cancel',
        old_status: sale.status,
        new_status: 'cancelled',
        summary: clampString(
          `Cancelled ${sale.status} sale ${sale.invoice_number ?? ''}: ${input.reason || 'No reason'}`,
          240
        ),
        actor_id: input.ownerId,
        created_at: serverTimestamp(),
      });
    });

    return {error: null};
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission')) {
      return {error: err.message};
    }
    handleFirestoreError(err, OperationType.UPDATE, `sales/${input.saleId}`);
    return {error: 'Failed to cancel sale.'};
  }
}

// ============================================================================
// Purchases Draft, Ordered, Partial/Full Receive (WAC + Stock), Cancel
// ============================================================================

export interface PurchaseDraftLineInput {
  id?: string;
  product_id: string;
  description: string;
  unit: string;
  quantity: number;
  unit_cost: number;
  discount_type: DiscountType;
  discount_value: number;
  tax_rate: number;
  tax_inclusive: boolean;
  batch_no: string | null;
  expiry_date: string | null;
}

export interface SavePurchaseDraftInput {
  purchaseId?: string;
  business: Business;
  ownerId: string;
  supplier: Supplier;
  supplierInvoiceNo: string | null;
  purchaseDate: string;
  invoiceDiscountType: DiscountType;
  invoiceDiscountValue: number;
  notes: string | null;
  lines: PurchaseDraftLineInput[];
  existingItems?: PurchaseItem[];
}

export async function savePurchaseDraft(
  input: SavePurchaseDraftInput
): Promise<{purchaseId: string; error: string | null}> {
  if (input.lines.length === 0) {
    return {purchaseId: '', error: 'Add at least one product line item.'};
  }
  for (const l of input.lines) {
    if (l.quantity <= 0) {
      return {purchaseId: '', error: `Quantity must be greater than 0 for "${l.description}".`};
    }
    if (l.unit_cost < 0) {
      return {purchaseId: '', error: `Cost cannot be negative for "${l.description}".`};
    }
  }

  const computed = computeDocumentTotals({
    lines: input.lines.map((l) => ({
      quantity: l.quantity,
      unit_price: l.unit_cost,
      discount_type: l.discount_type,
      discount_value: l.discount_value,
      tax_rate: l.tax_rate,
      tax_inclusive: l.tax_inclusive,
    })),
    gstRegistered: input.business.gst_registered,
    businessStateCode: input.business.state_code,
    partyStateCode: input.supplier.state_code,
    invoiceDiscountType: input.invoiceDiscountType,
    invoiceDiscountValue: input.invoiceDiscountValue,
  });

  const purchaseId = input.purchaseId ?? crypto.randomUUID();
  const purchaseRef = doc(db, 'purchases', purchaseId);
  const batch = writeBatch(db);

  const headerFields = {
    supplier_id: input.supplier.id,
    supplier_name: clampString(input.supplier.name, 120),
    supplier_state_code: input.supplier.state_code ?? null,
    supplier_gstin: input.supplier.gstin ?? null,
    supplier_invoice_no: sanitizeOptionalString(input.supplierInvoiceNo, 64),
    purchase_date: input.purchaseDate,
    gst_applied: computed.gst_applied,
    tax_mode: computed.tax_mode,
    invoice_discount_type: input.invoiceDiscountType,
    invoice_discount_value: roundMoney(input.invoiceDiscountValue),
    subtotal: computed.subtotal,
    discount_total: computed.discount_total,
    tax_total: computed.tax_total,
    cgst_total: computed.cgst_total,
    sgst_total: computed.sgst_total,
    igst_total: computed.igst_total,
    grand_total: computed.grand_total,
    notes: sanitizeOptionalString(input.notes, 500),
    updated_at: serverTimestamp(),
  };

  if (input.purchaseId) {
    batch.update(purchaseRef, headerFields);
  } else {
    batch.set(purchaseRef, {
      id: purchaseId,
      business_id: input.business.id,
      owner_id: input.ownerId,
      purchase_number: null,
      fy_label: null,
      status: 'draft',
      payment_status: 'unpaid',
      amount_paid: 0,
      credited_refund_total: 0,
      ordered_at: null,
      received_at: null,
      cancelled_at: null,
      created_by: input.ownerId,
      created_at: serverTimestamp(),
      ...headerFields,
    });
  }

  const retainedIds = new Set<string>();
  input.lines.forEach((line, idx) => {
    const calc = computed.lines[idx];
    const itemId = line.id ?? crypto.randomUUID();
    retainedIds.add(itemId);
    const itemRef = doc(db, 'purchase_items', itemId);
    const commonItemFields = {
      product_id: line.product_id,
      description: clampString(line.description, 200),
      unit: clampString(line.unit || 'pcs', 32),
      quantity: calc.quantity,
      received_quantity: 0,
      returned_quantity: 0,
      unit_cost: calc.unit_price,
      discount_type: calc.discount_type,
      discount_value: calc.discount_value,
      line_discount: calc.line_discount,
      allocated_invoice_discount: calc.allocated_invoice_discount,
      taxable_amount: calc.taxable_amount,
      tax_rate: calc.tax_rate,
      tax_inclusive: calc.tax_inclusive,
      tax_amount: calc.tax_amount,
      cgst_amount: calc.cgst_amount,
      sgst_amount: calc.sgst_amount,
      igst_amount: calc.igst_amount,
      line_total: calc.line_total,
      batch_no: sanitizeOptionalString(line.batch_no, 64),
      expiry_date: line.expiry_date || null,
      updated_at: serverTimestamp(),
    };

    if (line.id && input.existingItems?.some((ei) => ei.id === line.id)) {
      batch.update(itemRef, commonItemFields);
    } else {
      batch.set(itemRef, {
        id: itemId,
        business_id: input.business.id,
        owner_id: input.ownerId,
        purchase_id: purchaseId,
        created_at: serverTimestamp(),
        ...commonItemFields,
      });
    }
  });

  if (input.existingItems) {
    for (const oldItem of input.existingItems) {
      if (!retainedIds.has(oldItem.id)) {
        batch.delete(doc(db, 'purchase_items', oldItem.id));
      }
    }
  }

  try {
    await batch.commit();
    return {purchaseId, error: null};
  } catch (err) {
    handleFirestoreError(
      err,
      input.purchaseId ? OperationType.UPDATE : OperationType.CREATE,
      `purchases/${purchaseId}`
    );
    return {purchaseId: '', error: 'Failed to save purchase draft.'};
  }
}

export async function markPurchaseOrdered(params: {
  purchaseId: string;
  business: Business;
  ownerId: string;
}): Promise<{purchaseNumber: string | null; error: string | null}> {
  try {
    const purchaseNumber = await runTransaction(db, async (tx) => {
      const purchaseRef = doc(db, 'purchases', params.purchaseId);
      const snap = await tx.get(purchaseRef);
      if (!snap.exists()) throw new Error('Purchase not found.');
      const purchase = snap.data() as Purchase;
      if (purchase.status !== 'draft') {
        throw new Error('Only draft purchases can be marked as ordered.');
      }

      const fyLabel = getFinancialYearLabel(
        purchase.purchase_date,
        params.business.financial_year_start_month
      );
      const counterId = buildCounterDocId(params.business.id, 'purchase', fyLabel);
      const counterRef = doc(db, 'invoice_counters', counterId);
      const counterSnap = await tx.get(counterRef);

      const nextSeq = counterSnap.exists()
        ? Number((counterSnap.data() as {last_seq: number}).last_seq) + 1
        : 1;
      const poNumber = formatSequenceNumber('PO', fyLabel, nextSeq);

      if (counterSnap.exists()) {
        tx.update(counterRef, {last_seq: nextSeq, updated_at: serverTimestamp()});
      } else {
        tx.set(counterRef, {
          id: counterId,
          business_id: params.business.id,
          owner_id: params.ownerId,
          doc_type: 'purchase',
          fy_label: fyLabel,
          last_seq: nextSeq,
          updated_at: serverTimestamp(),
        });
      }

      tx.update(purchaseRef, {
        status: 'ordered',
        purchase_number: poNumber,
        fy_label: fyLabel,
        ordered_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });

      const auditId = crypto.randomUUID();
      tx.set(doc(db, 'audit_logs', auditId), {
        id: auditId,
        business_id: params.business.id,
        owner_id: params.ownerId,
        entity_type: 'purchase',
        entity_id: params.purchaseId,
        action: 'confirm',
        old_status: 'draft',
        new_status: 'ordered',
        summary: `Marked purchase ${poNumber} as ordered (no stock received yet)`,
        actor_id: params.ownerId,
        created_at: serverTimestamp(),
      });

      return poNumber;
    });

    return {purchaseNumber, error: null};
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission')) {
      return {purchaseNumber: null, error: err.message};
    }
    handleFirestoreError(err, OperationType.UPDATE, `purchases/${params.purchaseId}`);
    return {purchaseNumber: null, error: 'Failed to mark purchase as ordered.'};
  }
}

export interface ReceivePurchaseLineInput {
  purchaseItemId: string;
  receiveQty: number;
  batchNo?: string | null;
  expiryDate?: string | null;
}

export async function receivePurchase(params: {
  purchaseId: string;
  business: Business;
  ownerId: string;
  actorName: string | null;
  supplierInvoiceNo?: string | null;
  lines: ReceivePurchaseLineInput[];
}): Promise<{error: string | null}> {
  const positiveLines = params.lines.filter((l) => l.receiveQty > 0);
  if (positiveLines.length === 0) {
    return {error: 'Enter a received quantity greater than 0 for at least one line.'};
  }

  const itemsSnap = await getDocs(
    query(collection(db, 'purchase_items'), where('owner_id', '==', params.ownerId))
  );
  const purchaseItems: PurchaseItem[] = itemsSnap.docs
    .map((d) => d.data() as PurchaseItem)
    .filter((i) => i.purchase_id === params.purchaseId && i.business_id === params.business.id);

  if (purchaseItems.length === 0) {
    return {error: 'No purchase line items found.'};
  }

  try {
    await runTransaction(db, async (tx) => {
      // 1. READS
      const purchaseRef = doc(db, 'purchases', params.purchaseId);
      const purchaseSnap = await tx.get(purchaseRef);
      if (!purchaseSnap.exists()) throw new Error('Purchase not found.');
      const purchase = purchaseSnap.data() as Purchase;
      if (
        purchase.status !== 'draft' &&
        purchase.status !== 'ordered' &&
        purchase.status !== 'partially_received'
      ) {
        throw new Error('This purchase cannot receive stock in its current state.');
      }

      const fyLabel =
        purchase.fy_label ??
        getFinancialYearLabel(purchase.purchase_date, params.business.financial_year_start_month);
      const counterId = buildCounterDocId(params.business.id, 'purchase', fyLabel);
      const counterRef = doc(db, 'invoice_counters', counterId);
      const counterSnap = purchase.purchase_number ? null : await tx.get(counterRef);

      const receiveMap = new Map<string, ReceivePurchaseLineInput>();
      for (const l of positiveLines) {
        receiveMap.set(l.purchaseItemId, l);
      }

      // Read all purchase item docs in tx for consistency
      const itemUpdates: Array<{
        item: PurchaseItem;
        ref: DocumentReference;
        receiveNow: number;
        newReceivedTotal: number;
        batchNo: string | null;
        expiryDate: string | null;
      }> = [];

      let allLinesFullyReceived = true;
      for (const existingItem of purchaseItems) {
        const itemRef = doc(db, 'purchase_items', existingItem.id);
        const itemSnap = await tx.get(itemRef);
        const latestItem = (itemSnap.exists() ? itemSnap.data() : existingItem) as PurchaseItem;
        const req = receiveMap.get(latestItem.id);
        const receiveNow = req ? roundQty(req.receiveQty) : 0;
        const remaining = roundQty(
          toDecimal(latestItem.quantity).minus(toDecimal(latestItem.received_quantity))
        );
        if (receiveNow > remaining) {
          throw new Error(
            `Cannot receive ${receiveNow} for "${latestItem.description}" — only ${remaining} remaining.`
          );
        }
        const newReceivedTotal = roundQty(
          toDecimal(latestItem.received_quantity).plus(toDecimal(receiveNow))
        );
        if (newReceivedTotal < latestItem.quantity) {
          allLinesFullyReceived = false;
        }
        if (receiveNow > 0) {
          itemUpdates.push({
            item: latestItem,
            ref: itemRef,
            receiveNow,
            newReceivedTotal,
            batchNo: req?.batchNo !== undefined ? sanitizeOptionalString(req.batchNo, 64) : latestItem.batch_no,
            expiryDate: req?.expiryDate !== undefined ? req.expiryDate || null : latestItem.expiry_date,
          });
        }
      }

      // Aggregate per distinct product_id so only 1 movement per product is created per tx
      const productAgg = new Map<
        string,
        {qty: Decimal; totalCost: Decimal; batchNo: string | null; expiryDate: string | null}
      >();
      for (const u of itemUpdates) {
        const effectiveUnitCost =
          u.item.quantity > 0
            ? toDecimal(u.item.taxable_amount).dividedBy(toDecimal(u.item.quantity))
            : toDecimal(u.item.unit_cost);
        const lineCost = effectiveUnitCost.times(toDecimal(u.receiveNow));
        const prev = productAgg.get(u.item.product_id);
        productAgg.set(u.item.product_id, {
          qty: (prev?.qty ?? new Decimal(0)).plus(toDecimal(u.receiveNow)),
          totalCost: (prev?.totalCost ?? new Decimal(0)).plus(lineCost),
          batchNo: u.batchNo ?? prev?.batchNo ?? null,
          expiryDate: u.expiryDate ?? prev?.expiryDate ?? null,
        });
      }

      const productStates: Array<{
        productId: string;
        ref: DocumentReference;
        currentStock: number;
        avgCost: number;
        addQty: number;
        unitCost: number;
        batchNo: string | null;
        expiryDate: string | null;
        name: string;
        unit: string;
        threshold: number;
        alertState?: StockAlertState;
      }> = [];

      for (const [productId, agg] of productAgg.entries()) {
        const prodRef = doc(db, 'products', productId);
        const prodSnap = await tx.get(prodRef);
        if (!prodSnap.exists()) throw new Error('Referenced product not found.');
        const prod = prodSnap.data() as Product;
        const addQty = roundQty(agg.qty);
        const unitCost =
          addQty > 0
            ? agg.totalCost.dividedBy(agg.qty).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber()
            : 0;
        productStates.push({
          productId,
          ref: prodRef,
          currentStock: prod.current_stock,
          avgCost: prod.avg_cost,
          addQty,
          unitCost,
          batchNo: agg.batchNo,
          expiryDate: agg.expiryDate,
          name: prod.name,
          unit: prod.unit || 'pcs',
          threshold: typeof prod.low_stock_threshold === 'number' ? prod.low_stock_threshold : 0,
          alertState: prod.alert_state,
        });
      }

      // 2. WRITES
      let poNumber = purchase.purchase_number;
      if (!poNumber && counterRef) {
        const nextSeq = counterSnap && counterSnap.exists()
          ? Number((counterSnap.data() as {last_seq: number}).last_seq) + 1
          : 1;
        poNumber = formatSequenceNumber('PO', fyLabel, nextSeq);
        if (counterSnap && counterSnap.exists()) {
          tx.update(counterRef, {last_seq: nextSeq, updated_at: serverTimestamp()});
        } else {
          tx.set(counterRef, {
            id: counterId,
            business_id: params.business.id,
            owner_id: params.ownerId,
            doc_type: 'purchase',
            fy_label: fyLabel,
            last_seq: nextSeq,
            updated_at: serverTimestamp(),
          });
        }
      }

      for (const u of itemUpdates) {
        tx.update(u.ref, {
          received_quantity: u.newReceivedTotal,
          batch_no: u.batchNo,
          expiry_date: u.expiryDate,
          updated_at: serverTimestamp(),
        });
      }

      for (const ps of productStates) {
        const movementId = crypto.randomUUID();
        const nextStock = roundQty(toDecimal(ps.currentStock).plus(toDecimal(ps.addQty)));
        const nextWac = computeWacOnReceipt(
          ps.currentStock,
          ps.avgCost,
          ps.addQty,
          ps.unitCost
        );
        const transition = evaluateStockAlertTransition({
          prevStock: ps.currentStock,
          newStock: nextStock,
          threshold: ps.threshold,
          prevAlertState: ps.alertState,
        });
        tx.update(ps.ref, {
          current_stock: nextStock,
          avg_cost: nextWac,
          last_movement_id: movementId,
          alert_state: transition.nextAlertState,
          updated_at: serverTimestamp(),
        });
        tx.set(doc(db, 'inventory_movements', movementId), {
          id: movementId,
          business_id: params.business.id,
          owner_id: params.ownerId,
          product_id: ps.productId,
          product_name: clampString(ps.name, 120) || 'Product',
          unit: clampString(ps.unit, 32) || 'pcs',
          movement_type: 'purchase_receipt',
          quantity_change: ps.addQty,
          quantity_in: ps.addQty,
          quantity_out: 0,
          balance_after: nextStock,
          unit_cost: roundMoney(ps.unitCost),
          total_value: roundMoney(ps.addQty * roundMoney(ps.unitCost)),
          party_name: sanitizeOptionalString(purchase.supplier_name, 120),
          reference_type: 'purchase',
          reference_id: params.purchaseId,
          reason: `Purchase receipt: ${poNumber}`,
          batch_no: ps.batchNo,
          expiry_date: ps.expiryDate,
          created_by: params.ownerId,
          created_by_name: sanitizeOptionalString(params.actorName, 120),
          created_at: serverTimestamp(),
        });
      }

      const nextStatus = allLinesFullyReceived ? 'received' : 'partially_received';
      tx.update(purchaseRef, {
        purchase_number: poNumber,
        fy_label: fyLabel,
        supplier_invoice_no:
          params.supplierInvoiceNo !== undefined
            ? sanitizeOptionalString(params.supplierInvoiceNo, 64)
            : purchase.supplier_invoice_no,
        status: nextStatus,
        ordered_at: purchase.ordered_at ? purchase.ordered_at : serverTimestamp(),
        received_at: allLinesFullyReceived ? serverTimestamp() : null,
        updated_at: serverTimestamp(),
      });

      const auditId = crypto.randomUUID();
      tx.set(doc(db, 'audit_logs', auditId), {
        id: auditId,
        business_id: params.business.id,
        owner_id: params.ownerId,
        entity_type: 'purchase',
        entity_id: params.purchaseId,
        action: 'receive',
        old_status: purchase.status,
        new_status: nextStatus,
        summary: `Received stock for ${poNumber} (${itemUpdates.length} line${itemUpdates.length === 1 ? '' : 's'})`,
        actor_id: params.ownerId,
        created_at: serverTimestamp(),
      });
    });

    return {error: null};
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission')) {
      return {error: err.message};
    }
    handleFirestoreError(err, OperationType.UPDATE, `purchases/${params.purchaseId}`);
    return {error: 'Failed to receive purchase stock.'};
  }
}

export async function cancelPurchase(params: {
  purchaseId: string;
  businessId: string;
  ownerId: string;
  reason: string;
}): Promise<{error: string | null}> {
  try {
    await runTransaction(db, async (tx) => {
      const purchaseRef = doc(db, 'purchases', params.purchaseId);
      const snap = await tx.get(purchaseRef);
      if (!snap.exists()) throw new Error('Purchase not found.');
      const purchase = snap.data() as Purchase;
      if (purchase.status !== 'draft' && purchase.status !== 'ordered') {
        throw new Error(
          'Cannot cancel a purchase once stock has been received. Use Purchase Return instead.'
        );
      }

      tx.update(purchaseRef, {
        status: 'cancelled',
        cancelled_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });

      const auditId = crypto.randomUUID();
      tx.set(doc(db, 'audit_logs', auditId), {
        id: auditId,
        business_id: params.businessId,
        owner_id: params.ownerId,
        entity_type: 'purchase',
        entity_id: params.purchaseId,
        action: 'cancel',
        old_status: purchase.status,
        new_status: 'cancelled',
        summary: clampString(
          `Cancelled purchase ${purchase.purchase_number ?? ''}: ${inputReason(params.reason)}`,
          240
        ),
        actor_id: params.ownerId,
        created_at: serverTimestamp(),
      });
    });
    return {error: null};
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission')) {
      return {error: err.message};
    }
    handleFirestoreError(err, OperationType.UPDATE, `purchases/${params.purchaseId}`);
    return {error: 'Failed to cancel purchase.'};
  }
}

function inputReason(r: string): string {
  return r.trim() || 'Cancelled by owner';
}

// ============================================================================
// Payments (Append-only, Overpayment Guard, Atomic Document Sync)
// ============================================================================

export interface RecordPaymentInput {
  businessId: string;
  ownerId: string;
  direction: 'received' | 'paid';
  partyType: 'customer' | 'supplier';
  partyId: string | null;
  partyName: string;
  saleId: string | null;
  purchaseId: string | null;
  amount: number;
  paymentDate: string;
  method: PaymentMethod;
  referenceNo?: string | null;
  notes?: string | null;
  allowOverpaymentAsCredit?: boolean;
}

export async function recordPayment(
  input: RecordPaymentInput
): Promise<{paymentId: string; error: string | null}> {
  const amt = roundMoney(input.amount);
  if (amt <= 0) {
    return {paymentId: '', error: 'Payment amount must be greater than zero.'};
  }

  try {
    const paymentId = crypto.randomUUID();
    await runTransaction(db, async (tx) => {
      let sale: Sale | null = null;
      let purchase: Purchase | null = null;
      const saleRef = input.saleId ? doc(db, 'sales', input.saleId) : null;
      const purchaseRef = input.purchaseId ? doc(db, 'purchases', input.purchaseId) : null;

      if (saleRef) {
        const snap = await tx.get(saleRef);
        if (!snap.exists()) throw new Error('Sale not found.');
        sale = snap.data() as Sale;
        if (sale.status !== 'confirmed') {
          throw new Error('Payments can only be recorded against confirmed sales.');
        }
        const remaining = computeRemainingBalance(
          sale.grand_total,
          sale.amount_paid,
          sale.credited_refund_total
        );
        const err = validatePaymentAgainstRemaining({
          amount: amt,
          remainingBalance: remaining,
          allowOverpaymentAsCredit: Boolean(input.allowOverpaymentAsCredit),
        });
        if (err) throw new Error(err);
      }

      if (purchaseRef) {
        const snap = await tx.get(purchaseRef);
        if (!snap.exists()) throw new Error('Purchase not found.');
        purchase = snap.data() as Purchase;
        if (
          purchase.status !== 'ordered' &&
          purchase.status !== 'partially_received' &&
          purchase.status !== 'received'
        ) {
          throw new Error('Payments can only be recorded against ordered or received purchases.');
        }
        const remaining = computeRemainingBalance(
          purchase.grand_total,
          purchase.amount_paid,
          purchase.credited_refund_total
        );
        const err = validatePaymentAgainstRemaining({
          amount: amt,
          remainingBalance: remaining,
          allowOverpaymentAsCredit: Boolean(input.allowOverpaymentAsCredit),
        });
        if (err) throw new Error(err);
      }

      // If overpayment was explicitly allowed as credit on a linked invoice, cap invoice amount_paid at remaining and put excess into an unallocated credit entry, OR record linked + credit cleanly
      if (sale && saleRef) {
        const remaining = computeRemainingBalance(
          sale.grand_total,
          sale.amount_paid,
          sale.credited_refund_total
        );
        const appliedToInvoice = input.allowOverpaymentAsCredit ? Math.min(amt, remaining) : amt;
        const excessCredit = roundMoney(toDecimal(amt).minus(toDecimal(appliedToInvoice)));
        const nextPaid = roundMoney(toDecimal(sale.amount_paid).plus(toDecimal(appliedToInvoice)));
        const nextStatus = derivePaymentStatus(
          sale.grand_total,
          nextPaid,
          sale.credited_refund_total
        );

        tx.update(saleRef, {
          amount_paid: nextPaid,
          payment_status: nextStatus,
          updated_at: serverTimestamp(),
        });

        if (appliedToInvoice > 0) {
          tx.set(doc(db, 'payments', paymentId), {
            id: paymentId,
            business_id: input.businessId,
            owner_id: input.ownerId,
            direction: input.direction,
            party_type: input.partyType,
            party_id: input.partyId,
            party_name: clampString(input.partyName, 120),
            sale_id: input.saleId,
            purchase_id: null,
            is_refund: false,
            is_advance_or_credit: false,
            amount: roundMoney(appliedToInvoice),
            payment_date: input.paymentDate,
            method: input.method,
            reference_no: sanitizeOptionalString(input.referenceNo ?? null, 80),
            notes: sanitizeOptionalString(input.notes ?? null, 300),
            created_by: input.ownerId,
            created_at: serverTimestamp(),
          });
        }

        if (excessCredit > 0) {
          const creditId = appliedToInvoice > 0 ? crypto.randomUUID() : paymentId;
          tx.set(doc(db, 'payments', creditId), {
            id: creditId,
            business_id: input.businessId,
            owner_id: input.ownerId,
            direction: input.direction,
            party_type: input.partyType,
            party_id: input.partyId,
            party_name: clampString(input.partyName, 120),
            sale_id: null,
            purchase_id: null,
            is_refund: false,
            is_advance_or_credit: true,
            amount: excessCredit,
            payment_date: input.paymentDate,
            method: input.method,
            reference_no: sanitizeOptionalString(input.referenceNo ?? null, 80),
            notes: sanitizeOptionalString(
              input.notes ?? `Customer credit / overpayment from ${sale.invoice_number ?? sale.id}`,
              300
            ),
            created_by: input.ownerId,
            created_at: serverTimestamp(),
          });
        }
      } else if (purchase && purchaseRef) {
        const remaining = computeRemainingBalance(
          purchase.grand_total,
          purchase.amount_paid,
          purchase.credited_refund_total
        );
        const appliedToBill = input.allowOverpaymentAsCredit ? Math.min(amt, remaining) : amt;
        const excessAdvance = roundMoney(toDecimal(amt).minus(toDecimal(appliedToBill)));
        const nextPaid = roundMoney(toDecimal(purchase.amount_paid).plus(toDecimal(appliedToBill)));
        const nextStatus = derivePaymentStatus(
          purchase.grand_total,
          nextPaid,
          purchase.credited_refund_total
        );

        tx.update(purchaseRef, {
          amount_paid: nextPaid,
          payment_status: nextStatus,
          updated_at: serverTimestamp(),
        });

        if (appliedToBill > 0) {
          tx.set(doc(db, 'payments', paymentId), {
            id: paymentId,
            business_id: input.businessId,
            owner_id: input.ownerId,
            direction: input.direction,
            party_type: input.partyType,
            party_id: input.partyId,
            party_name: clampString(input.partyName, 120),
            sale_id: null,
            purchase_id: input.purchaseId,
            is_refund: false,
            is_advance_or_credit: false,
            amount: roundMoney(appliedToBill),
            payment_date: input.paymentDate,
            method: input.method,
            reference_no: sanitizeOptionalString(input.referenceNo ?? null, 80),
            notes: sanitizeOptionalString(input.notes ?? null, 300),
            created_by: input.ownerId,
            created_at: serverTimestamp(),
          });
        }

        if (excessAdvance > 0) {
          const advId = appliedToBill > 0 ? crypto.randomUUID() : paymentId;
          tx.set(doc(db, 'payments', advId), {
            id: advId,
            business_id: input.businessId,
            owner_id: input.ownerId,
            direction: input.direction,
            party_type: input.partyType,
            party_id: input.partyId,
            party_name: clampString(input.partyName, 120),
            sale_id: null,
            purchase_id: null,
            is_refund: false,
            is_advance_or_credit: true,
            amount: excessAdvance,
            payment_date: input.paymentDate,
            method: input.method,
            reference_no: sanitizeOptionalString(input.referenceNo ?? null, 80),
            notes: sanitizeOptionalString(
              input.notes ?? `Supplier advance from ${purchase.purchase_number ?? purchase.id}`,
              300
            ),
            created_by: input.ownerId,
            created_at: serverTimestamp(),
          });
        }
      } else {
        // Standalone advance / credit payment
        tx.set(doc(db, 'payments', paymentId), {
          id: paymentId,
          business_id: input.businessId,
          owner_id: input.ownerId,
          direction: input.direction,
          party_type: input.partyType,
          party_id: input.partyId,
          party_name: clampString(input.partyName, 120),
          sale_id: null,
          purchase_id: null,
          is_refund: false,
          is_advance_or_credit: true,
          amount: amt,
          payment_date: input.paymentDate,
          method: input.method,
          reference_no: sanitizeOptionalString(input.referenceNo ?? null, 80),
          notes: sanitizeOptionalString(input.notes ?? null, 300),
          created_by: input.ownerId,
          created_at: serverTimestamp(),
        });
      }

      const auditId = crypto.randomUUID();
      tx.set(doc(db, 'audit_logs', auditId), {
        id: auditId,
        business_id: input.businessId,
        owner_id: input.ownerId,
        entity_type: input.saleId ? 'sale' : input.purchaseId ? 'purchase' : 'payment',
        entity_id: input.saleId ?? input.purchaseId ?? paymentId,
        action: 'payment',
        old_status: null,
        new_status: null,
        summary: `Recorded ${input.direction} payment of ${amt.toFixed(2)} (${input.method}) for ${input.partyName}`,
        actor_id: input.ownerId,
        created_at: serverTimestamp(),
      });
    });

    return {paymentId, error: null};
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission')) {
      return {paymentId: '', error: err.message};
    }
    handleFirestoreError(err, OperationType.CREATE, 'payments');
    return {paymentId: '', error: 'Failed to record payment.'};
  }
}

// ============================================================================
// Sale Returns & Purchase Returns (Append-only + Transactional Stock/Refund)
// ============================================================================

export interface CreateSaleReturnLineInput {
  saleItemId: string;
  quantity: number;
  restockChoice: SaleRestockChoice;
}

export async function createSaleReturn(params: {
  saleId: string;
  business: Business;
  ownerId: string;
  actorName: string | null;
  returnDate: string;
  refundMethod: SaleRefundMethod;
  reason: string;
  lines: CreateSaleReturnLineInput[];
}): Promise<{returnNumber: string | null; error: string | null}> {
  const activeLines = params.lines.filter((l) => l.quantity > 0);
  if (activeLines.length === 0) {
    return {returnNumber: null, error: 'Select at least one item quantity to return.'};
  }
  if (!params.reason.trim()) {
    return {returnNumber: null, error: 'Return reason is required.'};
  }

  try {
    const returnNumber = await runTransaction(db, async (tx) => {
      const saleRef = doc(db, 'sales', params.saleId);
      const saleSnap = await tx.get(saleRef);
      if (!saleSnap.exists()) throw new Error('Sale not found.');
      const sale = saleSnap.data() as Sale;
      if (sale.status !== 'confirmed') {
        throw new Error('Returns can only be processed for confirmed sales.');
      }

      const fyLabel = getFinancialYearLabel(
        params.returnDate,
        params.business.financial_year_start_month
      );
      const counterId = buildCounterDocId(params.business.id, 'sale_return', fyLabel);
      const counterRef = doc(db, 'invoice_counters', counterId);
      const counterSnap = await tx.get(counterRef);

      const resolvedLines: Array<{
        saleItem: SaleItem;
        ref: DocumentReference;
        returnQty: number;
        restockChoice: SaleRestockChoice;
        taxableRefund: number;
        taxRefund: number;
        totalRefund: number;
      }> = [];

      const restockByProduct = new Map<string, {qty: Decimal; unitCost: number}>();
      let subtotalDec = new Decimal(0);
      let taxDec = new Decimal(0);
      let totalDec = new Decimal(0);

      for (const req of activeLines) {
        const itemRef = doc(db, 'sale_items', req.saleItemId);
        const itemSnap = await tx.get(itemRef);
        if (!itemSnap.exists()) throw new Error('Sale item not found.');
        const saleItem = itemSnap.data() as SaleItem;
        if (saleItem.sale_id !== params.saleId) {
          throw new Error('Return item does not belong to this sale.');
        }

        const retQty = roundQty(req.quantity);
        const remainingReturnable = roundQty(
          toDecimal(saleItem.quantity).minus(toDecimal(saleItem.returned_quantity))
        );
        if (retQty > remainingReturnable) {
          throw new Error(
            `Cannot return ${retQty} of "${saleItem.description}" — only ${remainingReturnable} returnable.`
          );
        }

        const prop = computeProportionalReturnLine({
          originalQuantity: saleItem.quantity,
          returnQuantity: retQty,
          lineTaxableAmount: saleItem.taxable_amount,
          lineTaxAmount: saleItem.tax_amount,
          lineTotal: saleItem.line_total,
        });

        subtotalDec = subtotalDec.plus(toDecimal(prop.taxableRefund));
        taxDec = taxDec.plus(toDecimal(prop.taxRefund));
        totalDec = totalDec.plus(toDecimal(prop.totalRefund));

        const effectiveChoice: SaleRestockChoice =
          saleItem.item_type === 'product' ? req.restockChoice : 'none';

        if (saleItem.item_type === 'product' && saleItem.product_id && effectiveChoice === 'restock') {
          const prev = restockByProduct.get(saleItem.product_id);
          restockByProduct.set(saleItem.product_id, {
            qty: (prev?.qty ?? new Decimal(0)).plus(toDecimal(retQty)),
            unitCost: saleItem.unit_cost,
          });
        }

        resolvedLines.push({
          saleItem,
          ref: itemRef,
          returnQty: retQty,
          restockChoice: effectiveChoice,
          ...prop,
        });
      }

      const productStates: Array<{
        productId: string;
        ref: DocumentReference;
        currentStock: number;
        avgCost: number;
        addQty: number;
        name: string;
        unit: string;
        threshold: number;
        alertState?: StockAlertState;
      }> = [];

      for (const [productId, agg] of restockByProduct.entries()) {
        const prodRef = doc(db, 'products', productId);
        const prodSnap = await tx.get(prodRef);
        if (!prodSnap.exists()) throw new Error('Referenced product not found.');
        const prod = prodSnap.data() as Product;
        productStates.push({
          productId,
          ref: prodRef,
          currentStock: prod.current_stock,
          avgCost: prod.avg_cost,
          addQty: roundQty(agg.qty),
          name: prod.name,
          unit: prod.unit || 'pcs',
          threshold: typeof prod.low_stock_threshold === 'number' ? prod.low_stock_threshold : 0,
          alertState: prod.alert_state,
        });
      }

      // 2. WRITES
      const nextSeq = counterSnap.exists()
        ? Number((counterSnap.data() as {last_seq: number}).last_seq) + 1
        : 1;
      const genReturnNo = formatSequenceNumber('SR', fyLabel, nextSeq);

      if (counterSnap.exists()) {
        tx.update(counterRef, {last_seq: nextSeq, updated_at: serverTimestamp()});
      } else {
        tx.set(counterRef, {
          id: counterId,
          business_id: params.business.id,
          owner_id: params.ownerId,
          doc_type: 'sale_return',
          fy_label: fyLabel,
          last_seq: nextSeq,
          updated_at: serverTimestamp(),
        });
      }

      const returnId = crypto.randomUUID();
      const refundTotal = totalDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();

      tx.set(doc(db, 'sale_returns', returnId), {
        id: returnId,
        business_id: params.business.id,
        owner_id: params.ownerId,
        return_number: genReturnNo,
        sale_id: params.saleId,
        customer_id: sale.customer_id,
        customer_name: sale.customer_name,
        return_date: params.returnDate,
        subtotal: subtotalDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
        tax_total: taxDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
        refund_total: refundTotal,
        refund_method: params.refundMethod,
        reason: clampString(params.reason.trim(), 240),
        created_by: params.ownerId,
        created_at: serverTimestamp(),
      });

      for (const rl of resolvedLines) {
        const retItemId = crypto.randomUUID();
        tx.set(doc(db, 'sale_return_items', retItemId), {
          id: retItemId,
          business_id: params.business.id,
          owner_id: params.ownerId,
          sale_return_id: returnId,
          sale_item_id: rl.saleItem.id,
          item_type: rl.saleItem.item_type,
          product_id: rl.saleItem.product_id,
          service_id: rl.saleItem.service_id,
          description: rl.saleItem.description,
          quantity: rl.returnQty,
          unit_price: rl.saleItem.unit_price,
          tax_amount: rl.taxRefund,
          line_total: rl.totalRefund,
          restock_choice: rl.restockChoice,
          created_at: serverTimestamp(),
        });

        const nextReturnedQty = roundQty(
          toDecimal(rl.saleItem.returned_quantity).plus(toDecimal(rl.returnQty))
        );
        tx.update(rl.ref, {
          returned_quantity: nextReturnedQty,
          updated_at: serverTimestamp(),
        });
      }

      for (const ps of productStates) {
        const movementId = crypto.randomUUID();
        const nextStock = roundQty(toDecimal(ps.currentStock).plus(toDecimal(ps.addQty)));
        const transition = evaluateStockAlertTransition({
          prevStock: ps.currentStock,
          newStock: nextStock,
          threshold: ps.threshold,
          prevAlertState: ps.alertState,
        });
        tx.update(ps.ref, {
          current_stock: nextStock,
          avg_cost: ps.avgCost,
          last_movement_id: movementId,
          alert_state: transition.nextAlertState,
          updated_at: serverTimestamp(),
        });
        tx.set(doc(db, 'inventory_movements', movementId), {
          id: movementId,
          business_id: params.business.id,
          owner_id: params.ownerId,
          product_id: ps.productId,
          product_name: clampString(ps.name, 120) || 'Product',
          unit: clampString(ps.unit, 32) || 'pcs',
          movement_type: 'sale_return',
          quantity_change: ps.addQty,
          quantity_in: ps.addQty,
          quantity_out: 0,
          balance_after: nextStock,
          unit_cost: roundMoney(ps.avgCost),
          total_value: roundMoney(ps.addQty * roundMoney(ps.avgCost)),
          party_name: sanitizeOptionalString(sale.customer_name, 120),
          reference_type: 'sale_return',
          reference_id: returnId,
          reason: `Sale return ${genReturnNo}: ${clampString(params.reason.trim(), 160)}`,
          batch_no: null,
          expiry_date: null,
          created_by: params.ownerId,
          created_by_name: sanitizeOptionalString(params.actorName, 120),
          created_at: serverTimestamp(),
        });
      }

      // Refund or Credit Note accounting on sale
      let nextAmountPaid = sale.amount_paid;
      let nextCreditedRefund = sale.credited_refund_total;

      if (
        params.refundMethod !== 'none' &&
        params.refundMethod !== 'customer_credit' &&
        refundTotal > 0
      ) {
        const cashRefund = Math.min(refundTotal, sale.amount_paid);
        if (cashRefund > 0) {
          const payId = crypto.randomUUID();
          tx.set(doc(db, 'payments', payId), {
            id: payId,
            business_id: params.business.id,
            owner_id: params.ownerId,
            direction: 'paid',
            party_type: 'customer',
            party_id: sale.customer_id,
            party_name: sale.customer_name,
            sale_id: params.saleId,
            purchase_id: null,
            is_refund: true,
            is_advance_or_credit: false,
            amount: roundMoney(cashRefund),
            payment_date: params.returnDate,
            method: params.refundMethod,
            reference_no: genReturnNo,
            notes: `Cash refund for sale return ${genReturnNo}`,
            created_by: params.ownerId,
            created_at: serverTimestamp(),
          });
          nextAmountPaid = roundMoney(toDecimal(sale.amount_paid).minus(toDecimal(cashRefund)));
        }
        nextCreditedRefund = roundMoney(
          toDecimal(sale.credited_refund_total).plus(toDecimal(refundTotal))
        );
      } else {
        // Credit reduces invoice balance due
        nextCreditedRefund = roundMoney(
          toDecimal(sale.credited_refund_total).plus(toDecimal(refundTotal))
        );
      }

      const nextPayStatus = derivePaymentStatus(
        sale.grand_total,
        nextAmountPaid,
        nextCreditedRefund
      );

      tx.update(saleRef, {
        amount_paid: nextAmountPaid,
        credited_refund_total: nextCreditedRefund,
        payment_status: nextPayStatus,
        updated_at: serverTimestamp(),
      });

      const auditId = crypto.randomUUID();
      tx.set(doc(db, 'audit_logs', auditId), {
        id: auditId,
        business_id: params.business.id,
        owner_id: params.ownerId,
        entity_type: 'sale',
        entity_id: params.saleId,
        action: 'return',
        old_status: 'confirmed',
        new_status: 'confirmed',
        summary: `Processed sale return ${genReturnNo} (${refundTotal.toFixed(2)}, ${params.refundMethod})`,
        actor_id: params.ownerId,
        created_at: serverTimestamp(),
      });

      return genReturnNo;
    });

    return {returnNumber, error: null};
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission')) {
      return {returnNumber: null, error: err.message};
    }
    handleFirestoreError(err, OperationType.CREATE, 'sale_returns');
    return {returnNumber: null, error: 'Failed to process sale return.'};
  }
}

export interface CreatePurchaseReturnLineInput {
  purchaseItemId: string;
  quantity: number;
  restockChoice: PurchaseRestockChoice;
}

export async function createPurchaseReturn(params: {
  purchaseId: string;
  business: Business;
  settings: BusinessSettings | null;
  ownerId: string;
  actorName: string | null;
  returnDate: string;
  refundMethod: PurchaseRefundMethod;
  reason: string;
  lines: CreatePurchaseReturnLineInput[];
}): Promise<{returnNumber: string | null; error: string | null}> {
  const activeLines = params.lines.filter((l) => l.quantity > 0);
  if (activeLines.length === 0) {
    return {returnNumber: null, error: 'Select at least one received item quantity to return.'};
  }
  if (!params.reason.trim()) {
    return {returnNumber: null, error: 'Return reason is required.'};
  }
  const allowNegative = Boolean(params.settings?.allow_negative_stock);

  try {
    const returnNumber = await runTransaction(db, async (tx) => {
      const purchaseRef = doc(db, 'purchases', params.purchaseId);
      const purchaseSnap = await tx.get(purchaseRef);
      if (!purchaseSnap.exists()) throw new Error('Purchase not found.');
      const purchase = purchaseSnap.data() as Purchase;
      if (purchase.status !== 'partially_received' && purchase.status !== 'received') {
        throw new Error('Purchase returns can only be created after stock has been received.');
      }

      const fyLabel = getFinancialYearLabel(
        params.returnDate,
        params.business.financial_year_start_month
      );
      const counterId = buildCounterDocId(params.business.id, 'purchase_return', fyLabel);
      const counterRef = doc(db, 'invoice_counters', counterId);
      const counterSnap = await tx.get(counterRef);

      const resolvedLines: Array<{
        purchaseItem: PurchaseItem;
        ref: DocumentReference;
        returnQty: number;
        restockChoice: PurchaseRestockChoice;
        taxableRefund: number;
        taxRefund: number;
        totalRefund: number;
      }> = [];

      const deductByProduct = new Map<string, Decimal>();
      let subtotalDec = new Decimal(0);
      let taxDec = new Decimal(0);
      let totalDec = new Decimal(0);

      for (const req of activeLines) {
        const itemRef = doc(db, 'purchase_items', req.purchaseItemId);
        const itemSnap = await tx.get(itemRef);
        if (!itemSnap.exists()) throw new Error('Purchase item not found.');
        const purchaseItem = itemSnap.data() as PurchaseItem;
        if (purchaseItem.purchase_id !== params.purchaseId) {
          throw new Error('Return item does not belong to this purchase.');
        }

        const retQty = roundQty(req.quantity);
        const maxReturnable = roundQty(
          toDecimal(purchaseItem.received_quantity).minus(toDecimal(purchaseItem.returned_quantity))
        );
        if (retQty > maxReturnable) {
          throw new Error(
            `Cannot return ${retQty} of "${purchaseItem.description}" — only ${maxReturnable} received & returnable.`
          );
        }

        const prop = computeProportionalReturnLine({
          originalQuantity: purchaseItem.quantity,
          returnQuantity: retQty,
          lineTaxableAmount: purchaseItem.taxable_amount,
          lineTaxAmount: purchaseItem.tax_amount,
          lineTotal: purchaseItem.line_total,
        });

        subtotalDec = subtotalDec.plus(toDecimal(prop.taxableRefund));
        taxDec = taxDec.plus(toDecimal(prop.taxRefund));
        totalDec = totalDec.plus(toDecimal(prop.totalRefund));

        if (req.restockChoice === 'return_to_supplier') {
          const prev = deductByProduct.get(purchaseItem.product_id) ?? new Decimal(0);
          deductByProduct.set(purchaseItem.product_id, prev.plus(toDecimal(retQty)));
        }

        resolvedLines.push({
          purchaseItem,
          ref: itemRef,
          returnQty: retQty,
          restockChoice: req.restockChoice,
          ...prop,
        });
      }

      const productStates: Array<{
        productId: string;
        ref: DocumentReference;
        currentStock: number;
        avgCost: number;
        deductQty: number;
        name: string;
        productCode: string;
        unit: string;
        threshold: number;
        alertState?: StockAlertState;
      }> = [];

      for (const [productId, qtyDec] of deductByProduct.entries()) {
        const prodRef = doc(db, 'products', productId);
        const prodSnap = await tx.get(prodRef);
        if (!prodSnap.exists()) throw new Error('Referenced product not found.');
        const prod = prodSnap.data() as Product;
        const deductQty = roundQty(qtyDec);
        const nextStock = roundQty(toDecimal(prod.current_stock).minus(toDecimal(deductQty)));
        if (!allowNegative && nextStock < 0) {
          throw new Error(
            `Cannot return ${deductQty} of "${prod.name}" to supplier — only ${prod.current_stock} in stock.`
          );
        }
        productStates.push({
          productId,
          ref: prodRef,
          currentStock: prod.current_stock,
          avgCost: prod.avg_cost,
          deductQty,
          name: prod.name,
          productCode: prod.product_code || 'SKU',
          unit: prod.unit || 'pcs',
          threshold: typeof prod.low_stock_threshold === 'number' ? prod.low_stock_threshold : 0,
          alertState: prod.alert_state,
        });
      }

      // WRITES
      const nextSeq = counterSnap.exists()
        ? Number((counterSnap.data() as {last_seq: number}).last_seq) + 1
        : 1;
      const genReturnNo = formatSequenceNumber('PR', fyLabel, nextSeq);

      if (counterSnap.exists()) {
        tx.update(counterRef, {last_seq: nextSeq, updated_at: serverTimestamp()});
      } else {
        tx.set(counterRef, {
          id: counterId,
          business_id: params.business.id,
          owner_id: params.ownerId,
          doc_type: 'purchase_return',
          fy_label: fyLabel,
          last_seq: nextSeq,
          updated_at: serverTimestamp(),
        });
      }

      const returnId = crypto.randomUUID();
      const refundTotal = totalDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();

      tx.set(doc(db, 'purchase_returns', returnId), {
        id: returnId,
        business_id: params.business.id,
        owner_id: params.ownerId,
        return_number: genReturnNo,
        purchase_id: params.purchaseId,
        supplier_id: purchase.supplier_id,
        supplier_name: purchase.supplier_name,
        return_date: params.returnDate,
        subtotal: subtotalDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
        tax_total: taxDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
        refund_total: refundTotal,
        refund_method: params.refundMethod,
        reason: clampString(params.reason.trim(), 240),
        created_by: params.ownerId,
        created_at: serverTimestamp(),
      });

      for (const rl of resolvedLines) {
        const retItemId = crypto.randomUUID();
        tx.set(doc(db, 'purchase_return_items', retItemId), {
          id: retItemId,
          business_id: params.business.id,
          owner_id: params.ownerId,
          purchase_return_id: returnId,
          purchase_item_id: rl.purchaseItem.id,
          product_id: rl.purchaseItem.product_id,
          description: rl.purchaseItem.description,
          quantity: rl.returnQty,
          unit_cost: rl.purchaseItem.unit_cost,
          tax_amount: rl.taxRefund,
          line_total: rl.totalRefund,
          restock_choice: rl.restockChoice,
          created_at: serverTimestamp(),
        });
        tx.update(rl.ref, {
          returned_quantity: roundQty(
            toDecimal(rl.purchaseItem.returned_quantity).plus(toDecimal(rl.returnQty))
          ),
          updated_at: serverTimestamp(),
        });
      }

      const createdNotificationIds: string[] = [];

      for (const ps of productStates) {
        const movementId = crypto.randomUUID();
        const nextStock = roundQty(toDecimal(ps.currentStock).minus(toDecimal(ps.deductQty)));
        const transition = evaluateStockAlertTransition({
          prevStock: ps.currentStock,
          newStock: nextStock,
          threshold: ps.threshold,
          prevAlertState: ps.alertState,
        });
        const cleanName = clampString(ps.name, 120) || 'Product';
        const cleanCode = clampString(ps.productCode, 40) || 'SKU';
        const cleanUnit = clampString(ps.unit, 32) || 'pcs';

        tx.update(ps.ref, {
          current_stock: nextStock,
          avg_cost: ps.avgCost,
          last_movement_id: movementId,
          alert_state: transition.nextAlertState,
          updated_at: serverTimestamp(),
        });
        tx.set(doc(db, 'inventory_movements', movementId), {
          id: movementId,
          business_id: params.business.id,
          owner_id: params.ownerId,
          product_id: ps.productId,
          product_name: cleanName,
          unit: cleanUnit,
          movement_type: 'purchase_return',
          quantity_change: -ps.deductQty,
          quantity_in: 0,
          quantity_out: ps.deductQty,
          balance_after: nextStock,
          unit_cost: roundMoney(ps.avgCost),
          total_value: roundMoney(ps.deductQty * roundMoney(ps.avgCost)),
          party_name: sanitizeOptionalString(purchase.supplier_name, 120),
          reference_type: 'purchase_return',
          reference_id: returnId,
          reason: `Purchase return ${genReturnNo}: ${clampString(params.reason.trim(), 160)}`,
          batch_no: null,
          expiry_date: null,
          created_by: params.ownerId,
          created_by_name: sanitizeOptionalString(params.actorName, 120),
          created_at: serverTimestamp(),
        });

        if (transition.trigger !== null) {
          const notificationId = `alert_${movementId}`;
          createdNotificationIds.push(notificationId);
          tx.set(doc(db, 'stock_notifications', notificationId), {
            id: notificationId,
            business_id: params.business.id,
            owner_id: params.ownerId,
            product_id: ps.productId,
            product_name: cleanName,
            product_code: cleanCode,
            unit: cleanUnit,
            movement_id: movementId,
            notification_type: transition.trigger,
            recipient_email: null,
            current_stock: nextStock,
            threshold: roundQty(ps.threshold),
            status: 'pending',
            sent_at: null,
            error_message: null,
            read_at: null,
            created_at: serverTimestamp(),
            updated_at: serverTimestamp(),
          });
        }
      }

      let nextAmountPaid = purchase.amount_paid;
      const nextCreditedRefund = roundMoney(
        toDecimal(purchase.credited_refund_total).plus(toDecimal(refundTotal))
      );

      if (
        params.refundMethod !== 'none' &&
        params.refundMethod !== 'supplier_credit' &&
        refundTotal > 0
      ) {
        const cashReceivedBack = Math.min(refundTotal, purchase.amount_paid);
        if (cashReceivedBack > 0) {
          const payId = crypto.randomUUID();
          tx.set(doc(db, 'payments', payId), {
            id: payId,
            business_id: params.business.id,
            owner_id: params.ownerId,
            direction: 'received',
            party_type: 'supplier',
            party_id: purchase.supplier_id,
            party_name: purchase.supplier_name,
            sale_id: null,
            purchase_id: params.purchaseId,
            is_refund: true,
            is_advance_or_credit: false,
            amount: roundMoney(cashReceivedBack),
            payment_date: params.returnDate,
            method: params.refundMethod,
            reference_no: genReturnNo,
            notes: `Supplier refund for purchase return ${genReturnNo}`,
            created_by: params.ownerId,
            created_at: serverTimestamp(),
          });
          nextAmountPaid = roundMoney(
            toDecimal(purchase.amount_paid).minus(toDecimal(cashReceivedBack))
          );
        }
      }

      const nextPayStatus = derivePaymentStatus(
        purchase.grand_total,
        nextAmountPaid,
        nextCreditedRefund
      );

      tx.update(purchaseRef, {
        amount_paid: nextAmountPaid,
        credited_refund_total: nextCreditedRefund,
        payment_status: nextPayStatus,
        updated_at: serverTimestamp(),
      });

      const auditId = crypto.randomUUID();
      tx.set(doc(db, 'audit_logs', auditId), {
        id: auditId,
        business_id: params.business.id,
        owner_id: params.ownerId,
        entity_type: 'purchase',
        entity_id: params.purchaseId,
        action: 'return',
        old_status: purchase.status,
        new_status: purchase.status,
        summary: `Processed purchase return ${genReturnNo} (${refundTotal.toFixed(2)}, ${params.refundMethod})`,
        actor_id: params.ownerId,
        created_at: serverTimestamp(),
      });

      return {genReturnNo, createdNotificationIds};
    });

    triggerStockNotificationsInBackground(
      params.business.id,
      returnNumber.createdNotificationIds
    );

    return {returnNumber: returnNumber.genReturnNo, error: null};
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission')) {
      return {returnNumber: null, error: err.message};
    }
    handleFirestoreError(err, OperationType.CREATE, 'purchase_returns');
    return {returnNumber: null, error: 'Failed to process purchase return.'};
  }
}
