import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {collection, onSnapshot, query, where} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  timestampToIso,
} from '../lib/firebase';
import {useAuth} from './AuthContext';
import {useBusiness} from './BusinessContext';
import {computeCustomerOutstanding, computeSupplierPayable} from '../lib/financeMath';
import type {
  AuditAction,
  AuditEntityType,
  AuditLog,
  Customer,
  DiscountType,
  Payment,
  PaymentMethod,
  PaymentStatus,
  Purchase,
  PurchaseItem,
  PurchaseRefundMethod,
  PurchaseRestockChoice,
  PurchaseReturn,
  PurchaseReturnItem,
  PurchaseStatus,
  Sale,
  SaleItem,
  SaleRefundMethod,
  SaleRestockChoice,
  SaleReturn,
  SaleReturnItem,
  SaleStatus,
  Supplier,
  TaxMode,
} from '../types/database';

interface Phase3ContextValue {
  customers: Customer[];
  suppliers: Supplier[];
  sales: Sale[];
  saleItems: SaleItem[];
  purchases: Purchase[];
  purchaseItems: PurchaseItem[];
  payments: Payment[];
  saleReturns: SaleReturn[];
  saleReturnItems: SaleReturnItem[];
  purchaseReturns: PurchaseReturn[];
  purchaseReturnItems: PurchaseReturnItem[];
  auditLogs: AuditLog[];
  customerOutstandingById: Record<string, number>;
  supplierPayableById: Record<string, number>;
  loading: boolean;
  error: string | null;
}

const Phase3Context = createContext<Phase3ContextValue | null>(null);

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function optStr(v: unknown): string | null {
  return typeof v === 'string' ? v : null;
}

function num(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function mapCustomer(d: Record<string, unknown>, id: string): Customer {
  return {
    id: str(d.id, id),
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    customer_code: str(d.customer_code),
    name: str(d.name),
    phone: optStr(d.phone),
    email: optStr(d.email),
    address: optStr(d.address),
    state_code: optStr(d.state_code),
    gstin: optStr(d.gstin),
    archived_at: d.archived_at ? timestampToIso(d.archived_at) : null,
    created_at: timestampToIso(d.created_at),
    updated_at: timestampToIso(d.updated_at),
  };
}

function mapSupplier(d: Record<string, unknown>, id: string): Supplier {
  return {
    id: str(d.id, id),
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    supplier_code: str(d.supplier_code),
    name: str(d.name),
    phone: optStr(d.phone),
    email: optStr(d.email),
    address: optStr(d.address),
    state_code: optStr(d.state_code),
    gstin: optStr(d.gstin),
    archived_at: d.archived_at ? timestampToIso(d.archived_at) : null,
    created_at: timestampToIso(d.created_at),
    updated_at: timestampToIso(d.updated_at),
  };
}

function mapSale(d: Record<string, unknown>, id: string): Sale {
  return {
    id: str(d.id, id),
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    invoice_number: optStr(d.invoice_number),
    fy_label: optStr(d.fy_label),
    customer_id: optStr(d.customer_id),
    customer_name: str(d.customer_name, 'Walk-in Customer'),
    customer_state_code: optStr(d.customer_state_code),
    customer_gstin: optStr(d.customer_gstin),
    sale_date: str(d.sale_date),
    status: (d.status as SaleStatus) ?? 'draft',
    payment_status: (d.payment_status as PaymentStatus) ?? 'unpaid',
    gst_applied: Boolean(d.gst_applied),
    tax_mode: (d.tax_mode as TaxMode) ?? 'none',
    invoice_discount_type: (d.invoice_discount_type as DiscountType) ?? 'none',
    invoice_discount_value: num(d.invoice_discount_value),
    subtotal: num(d.subtotal),
    discount_total: num(d.discount_total),
    tax_total: num(d.tax_total),
    cgst_total: num(d.cgst_total),
    sgst_total: num(d.sgst_total),
    igst_total: num(d.igst_total),
    grand_total: num(d.grand_total),
    amount_paid: num(d.amount_paid),
    credited_refund_total: num(d.credited_refund_total),
    notes: optStr(d.notes),
    confirmed_at: d.confirmed_at ? timestampToIso(d.confirmed_at) : null,
    cancelled_at: d.cancelled_at ? timestampToIso(d.cancelled_at) : null,
    created_by: str(d.created_by),
    created_at: timestampToIso(d.created_at),
    updated_at: timestampToIso(d.updated_at),
  };
}

function mapSaleItem(d: Record<string, unknown>, id: string): SaleItem {
  return {
    id: str(d.id, id),
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    sale_id: str(d.sale_id),
    item_type: d.item_type === 'service' ? 'service' : 'product',
    product_id: optStr(d.product_id),
    service_id: optStr(d.service_id),
    description: str(d.description),
    unit: str(d.unit, 'pcs'),
    quantity: num(d.quantity),
    unit_price: num(d.unit_price),
    unit_cost: num(d.unit_cost),
    discount_type: (d.discount_type as DiscountType) ?? 'none',
    discount_value: num(d.discount_value),
    line_discount: num(d.line_discount),
    allocated_invoice_discount: num(d.allocated_invoice_discount),
    taxable_amount: num(d.taxable_amount),
    tax_rate: num(d.tax_rate),
    tax_inclusive: Boolean(d.tax_inclusive),
    tax_amount: num(d.tax_amount),
    cgst_amount: num(d.cgst_amount),
    sgst_amount: num(d.sgst_amount),
    igst_amount: num(d.igst_amount),
    line_total: num(d.line_total),
    returned_quantity: num(d.returned_quantity),
    created_at: timestampToIso(d.created_at),
    updated_at: timestampToIso(d.updated_at),
  };
}

function mapPurchase(d: Record<string, unknown>, id: string): Purchase {
  return {
    id: str(d.id, id),
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    purchase_number: optStr(d.purchase_number),
    fy_label: optStr(d.fy_label),
    supplier_id: str(d.supplier_id),
    supplier_name: str(d.supplier_name),
    supplier_state_code: optStr(d.supplier_state_code),
    supplier_gstin: optStr(d.supplier_gstin),
    supplier_invoice_no: optStr(d.supplier_invoice_no),
    purchase_date: str(d.purchase_date),
    status: (d.status as PurchaseStatus) ?? 'draft',
    payment_status: (d.payment_status as PaymentStatus) ?? 'unpaid',
    gst_applied: Boolean(d.gst_applied),
    tax_mode: (d.tax_mode as TaxMode) ?? 'none',
    invoice_discount_type: (d.invoice_discount_type as DiscountType) ?? 'none',
    invoice_discount_value: num(d.invoice_discount_value),
    subtotal: num(d.subtotal),
    discount_total: num(d.discount_total),
    tax_total: num(d.tax_total),
    cgst_total: num(d.cgst_total),
    sgst_total: num(d.sgst_total),
    igst_total: num(d.igst_total),
    grand_total: num(d.grand_total),
    amount_paid: num(d.amount_paid),
    credited_refund_total: num(d.credited_refund_total),
    notes: optStr(d.notes),
    ordered_at: d.ordered_at ? timestampToIso(d.ordered_at) : null,
    received_at: d.received_at ? timestampToIso(d.received_at) : null,
    cancelled_at: d.cancelled_at ? timestampToIso(d.cancelled_at) : null,
    created_by: str(d.created_by),
    created_at: timestampToIso(d.created_at),
    updated_at: timestampToIso(d.updated_at),
  };
}

function mapPurchaseItem(d: Record<string, unknown>, id: string): PurchaseItem {
  return {
    id: str(d.id, id),
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    purchase_id: str(d.purchase_id),
    product_id: str(d.product_id),
    description: str(d.description),
    unit: str(d.unit, 'pcs'),
    quantity: num(d.quantity),
    received_quantity: num(d.received_quantity),
    returned_quantity: num(d.returned_quantity),
    unit_cost: num(d.unit_cost),
    discount_type: (d.discount_type as DiscountType) ?? 'none',
    discount_value: num(d.discount_value),
    line_discount: num(d.line_discount),
    allocated_invoice_discount: num(d.allocated_invoice_discount),
    taxable_amount: num(d.taxable_amount),
    tax_rate: num(d.tax_rate),
    tax_inclusive: Boolean(d.tax_inclusive),
    tax_amount: num(d.tax_amount),
    cgst_amount: num(d.cgst_amount),
    sgst_amount: num(d.sgst_amount),
    igst_amount: num(d.igst_amount),
    line_total: num(d.line_total),
    batch_no: optStr(d.batch_no),
    expiry_date: optStr(d.expiry_date),
    created_at: timestampToIso(d.created_at),
    updated_at: timestampToIso(d.updated_at),
  };
}

function mapPayment(d: Record<string, unknown>, id: string): Payment {
  return {
    id: str(d.id, id),
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    direction: d.direction === 'paid' ? 'paid' : 'received',
    party_type: d.party_type === 'supplier' ? 'supplier' : 'customer',
    party_id: optStr(d.party_id),
    party_name: str(d.party_name),
    sale_id: optStr(d.sale_id),
    purchase_id: optStr(d.purchase_id),
    is_refund: Boolean(d.is_refund),
    is_advance_or_credit: Boolean(d.is_advance_or_credit),
    amount: num(d.amount),
    payment_date: str(d.payment_date),
    method: (d.method as PaymentMethod) ?? 'cash',
    reference_no: optStr(d.reference_no),
    notes: optStr(d.notes),
    created_by: str(d.created_by),
    created_at: timestampToIso(d.created_at),
  };
}

function mapSaleReturn(d: Record<string, unknown>, id: string): SaleReturn {
  return {
    id: str(d.id, id),
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    return_number: str(d.return_number),
    sale_id: str(d.sale_id),
    customer_id: optStr(d.customer_id),
    customer_name: str(d.customer_name),
    return_date: str(d.return_date),
    subtotal: num(d.subtotal),
    tax_total: num(d.tax_total),
    refund_total: num(d.refund_total),
    refund_method: (d.refund_method as SaleRefundMethod) ?? 'none',
    reason: str(d.reason),
    created_by: str(d.created_by),
    created_at: timestampToIso(d.created_at),
  };
}

function mapSaleReturnItem(d: Record<string, unknown>, id: string): SaleReturnItem {
  return {
    id: str(d.id, id),
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    sale_return_id: str(d.sale_return_id),
    sale_item_id: str(d.sale_item_id),
    item_type: d.item_type === 'service' ? 'service' : 'product',
    product_id: optStr(d.product_id),
    service_id: optStr(d.service_id),
    description: str(d.description),
    quantity: num(d.quantity),
    unit_price: num(d.unit_price),
    tax_amount: num(d.tax_amount),
    line_total: num(d.line_total),
    restock_choice: (d.restock_choice as SaleRestockChoice) ?? 'none',
    created_at: timestampToIso(d.created_at),
  };
}

function mapPurchaseReturn(d: Record<string, unknown>, id: string): PurchaseReturn {
  return {
    id: str(d.id, id),
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    return_number: str(d.return_number),
    purchase_id: str(d.purchase_id),
    supplier_id: str(d.supplier_id),
    supplier_name: str(d.supplier_name),
    return_date: str(d.return_date),
    subtotal: num(d.subtotal),
    tax_total: num(d.tax_total),
    refund_total: num(d.refund_total),
    refund_method: (d.refund_method as PurchaseRefundMethod) ?? 'none',
    reason: str(d.reason),
    created_by: str(d.created_by),
    created_at: timestampToIso(d.created_at),
  };
}

function mapPurchaseReturnItem(d: Record<string, unknown>, id: string): PurchaseReturnItem {
  return {
    id: str(d.id, id),
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    purchase_return_id: str(d.purchase_return_id),
    purchase_item_id: str(d.purchase_item_id),
    product_id: str(d.product_id),
    description: str(d.description),
    quantity: num(d.quantity),
    unit_cost: num(d.unit_cost),
    tax_amount: num(d.tax_amount),
    line_total: num(d.line_total),
    restock_choice: (d.restock_choice as PurchaseRestockChoice) ?? 'none',
    created_at: timestampToIso(d.created_at),
  };
}

function mapAuditLog(d: Record<string, unknown>, id: string): AuditLog {
  return {
    id: str(d.id, id),
    business_id: str(d.business_id),
    owner_id: str(d.owner_id),
    entity_type: (d.entity_type as AuditEntityType) ?? 'sale',
    entity_id: str(d.entity_id),
    action: (d.action as AuditAction) ?? 'confirm',
    old_status: optStr(d.old_status),
    new_status: optStr(d.new_status),
    summary: str(d.summary),
    actor_id: str(d.actor_id),
    created_at: timestampToIso(d.created_at),
  };
}

export function Phase3Provider({children}: {children: ReactNode}) {
  const {user, isAuthReady} = useAuth();
  const {selectedBusiness} = useBusiness();

  const [allCustomers, setAllCustomers] = useState<Customer[]>([]);
  const [allSuppliers, setAllSuppliers] = useState<Supplier[]>([]);
  const [allSales, setAllSales] = useState<Sale[]>([]);
  const [allSaleItems, setAllSaleItems] = useState<SaleItem[]>([]);
  const [allPurchases, setAllPurchases] = useState<Purchase[]>([]);
  const [allPurchaseItems, setAllPurchaseItems] = useState<PurchaseItem[]>([]);
  const [allPayments, setAllPayments] = useState<Payment[]>([]);
  const [allSaleReturns, setAllSaleReturns] = useState<SaleReturn[]>([]);
  const [allSaleReturnItems, setAllSaleReturnItems] = useState<SaleReturnItem[]>([]);
  const [allPurchaseReturns, setAllPurchaseReturns] = useState<PurchaseReturn[]>([]);
  const [allPurchaseReturnItems, setAllPurchaseReturnItems] = useState<PurchaseReturnItem[]>([]);
  const [allAuditLogs, setAllAuditLogs] = useState<AuditLog[]>([]);
  const [loadedCount, setLoadedCount] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthReady || !user) {
      setAllCustomers([]);
      setAllSuppliers([]);
      setAllSales([]);
      setAllSaleItems([]);
      setAllPurchases([]);
      setAllPurchaseItems([]);
      setAllPayments([]);
      setAllSaleReturns([]);
      setAllSaleReturnItems([]);
      setAllPurchaseReturns([]);
      setAllPurchaseReturnItems([]);
      setAllAuditLogs([]);
      setLoadedCount(isAuthReady ? 12 : 0);
      setError(null);
      return;
    }

    setError(null);
    const seen = new Set<string>();
    const markLoaded = (key: string) => {
      seen.add(key);
      setLoadedCount(seen.size);
    };

    const subscribe = <T,>(
      colName: string,
      mapper: (data: Record<string, unknown>, id: string) => T,
      setter: (items: T[]) => void,
      sorter?: (a: T, b: T) => number
    ) => {
      const q = query(collection(db, colName), where('owner_id', '==', user.uid));
      return onSnapshot(
        q,
        (snap) => {
          const items = snap.docs.map((d) => mapper(d.data() as Record<string, unknown>, d.id));
          if (sorter) items.sort(sorter);
          setter(items);
          markLoaded(colName);
        },
        (err) => {
          setError(err.message);
          markLoaded(colName);
          handleFirestoreError(err, OperationType.LIST, colName);
        }
      );
    };

    const unsubs = [
      subscribe('customers', mapCustomer, setAllCustomers, (a, b) => a.name.localeCompare(b.name)),
      subscribe('suppliers', mapSupplier, setAllSuppliers, (a, b) => a.name.localeCompare(b.name)),
      subscribe('sales', mapSale, setAllSales, (a, b) => b.created_at.localeCompare(a.created_at)),
      subscribe('sale_items', mapSaleItem, setAllSaleItems),
      subscribe('purchases', mapPurchase, setAllPurchases, (a, b) =>
        b.created_at.localeCompare(a.created_at)
      ),
      subscribe('purchase_items', mapPurchaseItem, setAllPurchaseItems),
      subscribe('payments', mapPayment, setAllPayments, (a, b) =>
        b.created_at.localeCompare(a.created_at)
      ),
      subscribe('sale_returns', mapSaleReturn, setAllSaleReturns, (a, b) =>
        b.created_at.localeCompare(a.created_at)
      ),
      subscribe('sale_return_items', mapSaleReturnItem, setAllSaleReturnItems),
      subscribe('purchase_returns', mapPurchaseReturn, setAllPurchaseReturns, (a, b) =>
        b.created_at.localeCompare(a.created_at)
      ),
      subscribe('purchase_return_items', mapPurchaseReturnItem, setAllPurchaseReturnItems),
      subscribe('audit_logs', mapAuditLog, setAllAuditLogs, (a, b) =>
        b.created_at.localeCompare(a.created_at)
      ),
    ];

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [user, isAuthReady]);

  const bizId = selectedBusiness?.id ?? null;

  const customers = useMemo(
    () => (bizId ? allCustomers.filter((x) => x.business_id === bizId) : []),
    [allCustomers, bizId]
  );
  const suppliers = useMemo(
    () => (bizId ? allSuppliers.filter((x) => x.business_id === bizId) : []),
    [allSuppliers, bizId]
  );
  const sales = useMemo(
    () => (bizId ? allSales.filter((x) => x.business_id === bizId) : []),
    [allSales, bizId]
  );
  const saleItems = useMemo(
    () => (bizId ? allSaleItems.filter((x) => x.business_id === bizId) : []),
    [allSaleItems, bizId]
  );
  const purchases = useMemo(
    () => (bizId ? allPurchases.filter((x) => x.business_id === bizId) : []),
    [allPurchases, bizId]
  );
  const purchaseItems = useMemo(
    () => (bizId ? allPurchaseItems.filter((x) => x.business_id === bizId) : []),
    [allPurchaseItems, bizId]
  );
  const payments = useMemo(
    () => (bizId ? allPayments.filter((x) => x.business_id === bizId) : []),
    [allPayments, bizId]
  );
  const saleReturns = useMemo(
    () => (bizId ? allSaleReturns.filter((x) => x.business_id === bizId) : []),
    [allSaleReturns, bizId]
  );
  const saleReturnItems = useMemo(
    () => (bizId ? allSaleReturnItems.filter((x) => x.business_id === bizId) : []),
    [allSaleReturnItems, bizId]
  );
  const purchaseReturns = useMemo(
    () => (bizId ? allPurchaseReturns.filter((x) => x.business_id === bizId) : []),
    [allPurchaseReturns, bizId]
  );
  const purchaseReturnItems = useMemo(
    () => (bizId ? allPurchaseReturnItems.filter((x) => x.business_id === bizId) : []),
    [allPurchaseReturnItems, bizId]
  );
  const auditLogs = useMemo(
    () => (bizId ? allAuditLogs.filter((x) => x.business_id === bizId) : []),
    [allAuditLogs, bizId]
  );

  const customerOutstandingById = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of customers) {
      map[c.id] = computeCustomerOutstanding({
        customerId: c.id,
        sales,
        payments,
      });
    }
    return map;
  }, [customers, sales, payments]);

  const supplierPayableById = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of suppliers) {
      map[s.id] = computeSupplierPayable({
        supplierId: s.id,
        purchases,
        payments,
      });
    }
    return map;
  }, [suppliers, purchases, payments]);

  return (
    <Phase3Context.Provider
      value={{
        customers,
        suppliers,
        sales,
        saleItems,
        purchases,
        purchaseItems,
        payments,
        saleReturns,
        saleReturnItems,
        purchaseReturns,
        purchaseReturnItems,
        auditLogs,
        customerOutstandingById,
        supplierPayableById,
        loading: loadedCount < 12,
        error,
      }}
    >
      {children}
    </Phase3Context.Provider>
  );
}

export function usePhase3() {
  const ctx = useContext(Phase3Context);
  if (!ctx) throw new Error('usePhase3 must be used within Phase3Provider');
  return ctx;
}
