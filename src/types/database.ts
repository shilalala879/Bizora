export type BusinessType =
  | 'Retail'
  | 'Wholesale'
  | 'Manufacturing'
  | 'Restaurant and Food Business'
  | 'Online Store / E-commerce'
  | 'Service-Based Business'
  | 'Freelancing'
  | 'Home-Based Business'
  | 'Small Business'
  | 'Other';

export type ThemePreference = 'light' | 'dark' | 'system';

export type SetupMode = 'guided' | 'manual';

export interface EnabledModules {
  sales: boolean;
  expenses: boolean;
  inventory: boolean;
  services: boolean;
  customers: boolean;
  suppliers: boolean;
  staff: boolean;
  gst_reports: boolean;
}

export interface GuidedOnboardingAnswers {
  businessType: BusinessType;
  sellsPhysicalProducts: boolean;
  offersServices: boolean;
  hasEmployees: boolean;
  gstRegistered: boolean;
}

export interface Profile {
  id: string;
  email: string | null;
  full_name: string | null;
  phone: string | null;
  avatar_url: string | null;
  theme_preference: ThemePreference;
  created_at: string;
  updated_at: string;
}

export interface Business {
  id: string;
  owner_id: string;
  name: string;
  business_type: BusinessType;
  country: string;
  currency: string;
  currency_symbol: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  state_code?: string | null;
  logo_url?: string | null;
  gst_registered: boolean;
  gstin: string | null;
  financial_year_start_month: number;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export type NotificationEmailMode = 'owner' | 'custom';

export interface BusinessSettings {
  id: string;
  business_id: string;
  setup_mode: SetupMode;
  sells_physical_products: boolean;
  offers_services: boolean;
  has_employees: boolean;
  enabled_modules: EnabledModules;
  onboarding_answers: Record<string, unknown>;
  default_tax_enabled: boolean;
  default_invoice_prefix: string;
  allow_negative_stock: boolean;
  enable_barcode: boolean;
  enable_expiry_tracking: boolean;
  slow_moving_days: number;
  dead_stock_days: number;
  email_notifications_enabled?: boolean;
  notification_email_mode?: NotificationEmailMode;
  notification_email?: string | null;
  notification_email_verified?: boolean;
  notify_low_stock?: boolean;
  notify_out_of_stock?: boolean;
  created_at: string;
  updated_at: string;
}

export type CategoryType = 'product' | 'service' | 'expense';

export interface Category {
  id: string;
  business_id: string;
  owner_id: string;
  name: string;
  type: CategoryType;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export type StockAlertState = 'ok' | 'low' | 'out';

export interface Product {
  id: string;
  business_id: string;
  owner_id: string;
  product_code: string;
  name: string;
  description: string | null;
  category_id: string | null;
  purchase_price: number;
  selling_price: number;
  avg_cost: number;
  current_stock: number;
  last_movement_id: string | null;
  alert_state?: StockAlertState;
  unit: string;
  barcode: string | null;
  image_path: string | null;
  tax_rate: number;
  tax_inclusive: boolean;
  low_stock_threshold: number;
  expiry_tracked: boolean;
  supplier_id: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Service {
  id: string;
  business_id: string;
  owner_id: string;
  name: string;
  description: string | null;
  category_id: string | null;
  cost: number;
  selling_price: number;
  tax_rate: number;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export type MovementType =
  | 'opening'
  | 'stock_import'
  | 'stock_export'
  | 'purchase_receipt'
  | 'sale'
  | 'sale_return'
  | 'purchase_return'
  | 'adjustment_increase'
  | 'adjustment_decrease'
  | 'damaged'
  | 'correction';

export interface InventoryMovement {
  id: string;
  business_id: string;
  owner_id: string;
  product_id: string;
  product_name?: string | null;
  unit?: string | null;
  movement_type: MovementType;
  quantity_change: number;
  quantity_in?: number;
  quantity_out?: number;
  balance_after?: number | null;
  unit_cost: number;
  total_value?: number;
  party_name?: string | null;
  reference_type: string | null;
  reference_id: string | null;
  reason: string;
  batch_no: string | null;
  expiry_date: string | null;
  created_by: string;
  created_by_name: string | null;
  created_at: string;
}

export type DateRangePreset =
  | 'today'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'custom';

export interface DateRangeValue {
  preset: DateRangePreset;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  label: string;
}

// ============================================================================
// Phase 3: Customers, Suppliers, Sales, Purchases, Payments, Returns & Audit
// ============================================================================

export type DiscountType = 'none' | 'percent' | 'fixed';
export type TaxMode = 'intra_state' | 'inter_state' | 'none' | 'unknown_state';
export type PaymentStatus = 'unpaid' | 'partial' | 'paid';
export type PaymentMethod = 'cash' | 'upi' | 'bank_transfer' | 'card' | 'cheque' | 'other';
export type CounterDocType = 'sale' | 'purchase' | 'sale_return' | 'purchase_return';

export interface Customer {
  id: string;
  business_id: string;
  owner_id: string;
  customer_code: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  state_code: string | null;
  gstin: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Supplier {
  id: string;
  business_id: string;
  owner_id: string;
  supplier_code: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  state_code: string | null;
  gstin: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface InvoiceCounter {
  id: string;
  business_id: string;
  owner_id: string;
  doc_type: CounterDocType;
  fy_label: string;
  last_seq: number;
  updated_at: string;
}

export type SaleStatus = 'draft' | 'confirmed' | 'cancelled';

export interface Sale {
  id: string;
  business_id: string;
  owner_id: string;
  invoice_number: string | null;
  fy_label: string | null;
  customer_id: string | null;
  customer_name: string;
  customer_state_code: string | null;
  customer_gstin: string | null;
  sale_date: string; // YYYY-MM-DD
  status: SaleStatus;
  payment_status: PaymentStatus;
  gst_applied: boolean;
  tax_mode: TaxMode;
  invoice_discount_type: DiscountType;
  invoice_discount_value: number;
  subtotal: number;
  discount_total: number;
  tax_total: number;
  cgst_total: number;
  sgst_total: number;
  igst_total: number;
  grand_total: number;
  amount_paid: number;
  credited_refund_total: number;
  notes: string | null;
  confirmed_at: string | null;
  cancelled_at: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface SaleItem {
  id: string;
  business_id: string;
  owner_id: string;
  sale_id: string;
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
  returned_quantity: number;
  created_at: string;
  updated_at: string;
}

export type PurchaseStatus =
  | 'draft'
  | 'ordered'
  | 'partially_received'
  | 'received'
  | 'cancelled';

export interface Purchase {
  id: string;
  business_id: string;
  owner_id: string;
  purchase_number: string | null;
  fy_label: string | null;
  supplier_id: string;
  supplier_name: string;
  supplier_state_code: string | null;
  supplier_gstin: string | null;
  supplier_invoice_no: string | null;
  purchase_date: string; // YYYY-MM-DD
  status: PurchaseStatus;
  payment_status: PaymentStatus;
  gst_applied: boolean;
  tax_mode: TaxMode;
  invoice_discount_type: DiscountType;
  invoice_discount_value: number;
  subtotal: number;
  discount_total: number;
  tax_total: number;
  cgst_total: number;
  sgst_total: number;
  igst_total: number;
  grand_total: number;
  amount_paid: number;
  credited_refund_total: number;
  notes: string | null;
  ordered_at: string | null;
  received_at: string | null;
  cancelled_at: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface PurchaseItem {
  id: string;
  business_id: string;
  owner_id: string;
  purchase_id: string;
  product_id: string;
  description: string;
  unit: string;
  quantity: number;
  received_quantity: number;
  returned_quantity: number;
  unit_cost: number;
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
  batch_no: string | null;
  expiry_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface Payment {
  id: string;
  business_id: string;
  owner_id: string;
  direction: 'received' | 'paid';
  party_type: 'customer' | 'supplier';
  party_id: string | null;
  party_name: string;
  sale_id: string | null;
  purchase_id: string | null;
  is_refund: boolean;
  is_advance_or_credit: boolean;
  amount: number;
  payment_date: string; // YYYY-MM-DD
  method: PaymentMethod;
  reference_no: string | null;
  notes: string | null;
  created_by: string;
  created_at: string;
}

export type SaleRestockChoice = 'restock' | 'damaged' | 'none';
export type SaleRefundMethod = PaymentMethod | 'customer_credit' | 'none';

export interface SaleReturn {
  id: string;
  business_id: string;
  owner_id: string;
  return_number: string;
  sale_id: string;
  customer_id: string | null;
  customer_name: string;
  return_date: string;
  subtotal: number;
  tax_total: number;
  refund_total: number;
  refund_method: SaleRefundMethod;
  reason: string;
  created_by: string;
  created_at: string;
}

export interface SaleReturnItem {
  id: string;
  business_id: string;
  owner_id: string;
  sale_return_id: string;
  sale_item_id: string;
  item_type: 'product' | 'service';
  product_id: string | null;
  service_id: string | null;
  description: string;
  quantity: number;
  unit_price: number;
  tax_amount: number;
  line_total: number;
  restock_choice: SaleRestockChoice;
  created_at: string;
}

export type PurchaseRestockChoice = 'return_to_supplier' | 'none';
export type PurchaseRefundMethod = PaymentMethod | 'supplier_credit' | 'none';

export interface PurchaseReturn {
  id: string;
  business_id: string;
  owner_id: string;
  return_number: string;
  purchase_id: string;
  supplier_id: string;
  supplier_name: string;
  return_date: string;
  subtotal: number;
  tax_total: number;
  refund_total: number;
  refund_method: PurchaseRefundMethod;
  reason: string;
  created_by: string;
  created_at: string;
}

export interface PurchaseReturnItem {
  id: string;
  business_id: string;
  owner_id: string;
  purchase_return_id: string;
  purchase_item_id: string;
  product_id: string;
  description: string;
  quantity: number;
  unit_cost: number;
  tax_amount: number;
  line_total: number;
  restock_choice: PurchaseRestockChoice;
  created_at: string;
}

export type AuditEntityType =
  | 'sale'
  | 'purchase'
  | 'payment'
  | 'sale_return'
  | 'purchase_return'
  | 'expense'
  | 'employee'
  | 'salary_record';
export type AuditAction =
  | 'confirm'
  | 'cancel'
  | 'receive'
  | 'return'
  | 'refund'
  | 'payment'
  | 'credit_reallocate'
  | 'create'
  | 'update'
  | 'archive'
  | 'salary_paid';

export interface AuditLog {
  id: string;
  business_id: string;
  owner_id: string;
  entity_type: AuditEntityType;
  entity_id: string;
  action: AuditAction;
  old_status: string | null;
  new_status: string | null;
  summary: string;
  actor_id: string;
  created_at: string;
}

// ============================================================================
// Phase 4: Expenses, Employees, Attendance, Payroll & Financial Reporting
// ============================================================================

export type ExpensePaymentStatus = 'paid' | 'unpaid';

export interface Expense {
  id: string;
  business_id: string;
  owner_id: string;
  expense_date: string; // YYYY-MM-DD
  category_id: string | null;
  category_name: string;
  description: string;
  vendor_name: string | null;
  amount: number; // pre-tax operating expense base
  tax_amount: number; // optional input GST on expense bill
  total_amount: number; // amount + tax_amount
  payment_method: PaymentMethod;
  payment_status: ExpensePaymentStatus;
  reference_no: string | null;
  is_salary_expense: boolean;
  salary_record_id: string | null;
  notes: string | null;
  archived_at: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export type PayType = 'monthly' | 'daily' | 'hourly';
export type EmployeeStatus = 'active' | 'inactive';

export interface Employee {
  id: string;
  business_id: string;
  owner_id: string;
  employee_code: string;
  full_name: string;
  role_title: string;
  phone: string | null;
  email: string | null;
  join_date: string; // YYYY-MM-DD
  pay_type: PayType;
  base_pay_rate: number;
  payment_method: PaymentMethod;
  bank_or_upi_note: string | null;
  status: EmployeeStatus;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export type AttendanceStatus =
  | 'present'
  | 'half_day'
  | 'absent'
  | 'paid_leave'
  | 'unpaid_leave';

export interface AttendanceRecord {
  id: string;
  business_id: string;
  owner_id: string;
  employee_id: string;
  work_date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  hours_worked: number;
  notes: string | null;
  marked_by: string;
  created_at: string;
  updated_at: string;
}

export type SalaryStatus = 'draft' | 'paid' | 'cancelled';

export interface SalaryRecord {
  id: string;
  business_id: string;
  owner_id: string;
  employee_id: string;
  employee_name: string;
  pay_month: string; // YYYY-MM
  pay_type: PayType;
  working_days: number;
  present_days: number;
  half_days: number;
  paid_leave_days: number;
  unpaid_leave_days: number;
  absent_days: number;
  hours_worked: number;
  base_amount: number;
  bonus_amount: number;
  deductions_amount: number;
  net_salary: number;
  status: SalaryStatus;
  paid_date: string | null; // YYYY-MM-DD
  payment_method: PaymentMethod;
  expense_id: string | null;
  notes: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}
// ============================================================================
// Phase 6: Automated Low-Stock & Out-of-Stock Email & In-App Notifications
// ============================================================================

export type StockNotificationType = 'low_stock' | 'out_of_stock';
export type StockNotificationStatus = 'pending' | 'sent' | 'failed' | 'skipped';

export interface StockNotification {
  id: string;
  business_id: string;
  owner_id: string;
  product_id: string;
  product_name: string;
  product_code: string;
  unit: string;
  movement_id: string | null;
  notification_type: StockNotificationType;
  recipient_email: string | null;
  current_stock: number;
  threshold: number;
  status: StockNotificationStatus;
  sent_at: string | null;
  error_message: string | null;
  read_at: string | null;
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
}
