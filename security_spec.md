# Bizora Firestore Security Specification (Phase 1 & Phase 2)

## 1. Data Invariants

### Phase 1 Collections
1. **Owner Profile Isolation (`/profiles/{userId}`)**: Only an email-verified authenticated user where `request.auth.uid == userId` may `get`, `create`, or `update` their profile. Blanket `list` queries are disabled. `id`, `email`, and `created_at` are immutable after creation; `updated_at` must equal `request.time`.
2. **Business Ownership & Atomicity (`/businesses/{businessId}`)**: A business can only be created when `owner_id == request.auth.uid`, `archived_at == null`, and its paired `/business_settings/{businessId}` document is written atomically in the same batch (`getAfter`). `owner_id`, `id`, and `created_at` are immutable; once `archived_at` is set (`archived_at == request.time`), the document is terminally locked from further edits. Hard deletes are forbidden (`allow delete: if false`).
3. **Business Settings Master Gate (`/business_settings/{businessId}`)**: `business_settings` shares `businessId`, requires `owner_id == request.auth.uid`, checks `getAfter` on atomic creation, and checks parent `/businesses/{businessId}` ownership and active (`archived_at == null`) state via `get()` on `get` and `update`. Phase 2 policy fields (`allow_negative_stock`, `enable_barcode`, `enable_expiry_tracking`, `slow_moving_days`, `dead_stock_days`) are strictly typed and bounded (`1..3650` days).
4. **Verified Identity & Strict Field Schemas**: All reads/writes require `request.auth != null && request.auth.token.email_verified == true`. Every string has `.size()` bounds, every ID matches `^[a-zA-Z0-9_-]+$`, and `keys().hasAll` + `keys().hasOnly` + `affectedKeys().hasOnly` block shadow/ghost fields.

### Phase 2 Collections
5. **Typed Categories (`/categories/{categoryId}`)**: Scoped to `business_id` and `owner_id == request.auth.uid`; parent business must exist and be active (`archived_at == null`) on create/update. Type (`product | service | expense`) is immutable after creation. Supports rename and archive/restore without deleting historical links.
6. **Products & Single-Source-of-Truth Stock (`/products/{productId}`)**:
   - Prices (`purchase_price`, `selling_price`, `avg_cost`, `low_stock_threshold`) are non-negative; `tax_rate` is bounded `0..100`.
   - On product creation, either `current_stock == 0 && avg_cost == 0 && last_movement_id == null`, OR `current_stock > 0` with an atomically paired `opening` entry in `/inventory_movements/{last_movement_id}` verified via `getAfter`.
   - Standard product edits (`Action 1`) CANNOT alter `current_stock`, `avg_cost`, or `last_movement_id`.
   - Stock updates (`Action 2`) can ONLY alter `current_stock`, `avg_cost`, `last_movement_id`, and `updated_at` when paired via `getAfter` with a newly created `/inventory_movements/{last_movement_id}` referencing the same product and business.
   - Negative `current_stock` is blocked unless `/business_settings/{business_id}` explicitly sets `allow_negative_stock == true`.
7. **Services (`/services/{serviceId}`)**: Scoped to active business owner, validates `cost >= 0`, `selling_price >= 0`, `tax_rate` `0..100`, supports archive/restore, and never creates inventory movements.
8. **Append-Only Inventory Movements (`/inventory_movements/{movementId}`)**:
   - `allow update: if false; allow delete: if false;` (strictly immutable ledger).
   - `quantity_change != 0`, `unit_cost >= 0`, `reason` required (`1..240` chars), `created_by == request.auth.uid`, `created_at == request.time`.
   - Every movement creation requires `getAfter` confirmation that `/products/{product_id}.last_movement_id == movementId` in the same atomic transaction/batch.

## 2. The "Dirty Dozen" Adversarial Payloads

### Phase 1
1. **Forged Owner ID on Business Create**: `{ "id": "biz-1", "owner_id": "other-uid", "name": "Hijack Co", ... }` -> **DENIED** (`owner_id != request.auth.uid`).
2. **Unverified Email Write**: Authenticated user with `email_verified: false` attempting `create` on `/profiles/{uid}` -> **DENIED**.
3. **Shadow / Privilege Escalation Field**: Creating `/profiles/{uid}` with extra field `{ "isAdmin": true }` or `{ "role": "superadmin" }` -> **DENIED** (`keys().hasOnly(...)`).
4. **Orphaned Business Without Settings**: Creating `/businesses/{id}` without batch-creating `/business_settings/{id}` -> **DENIED** (`getAfter` fails).
5. **Orphaned Settings Claiming Foreign Business**: Creating `/business_settings/{foreignBizId}` with `owner_id: request.auth.uid` -> **DENIED** (`getAfter` parent business owner mismatch).
6. **Client-Spoofed Timestamps**: Sending `created_at: "2020-01-01T00:00:00Z"` instead of `request.time` -> **DENIED**.
7. **ID Poisoning (Oversized / Malformed Doc ID)**: Writing `/businesses/../../../etc/passwd` or 500-char ID -> **DENIED** (`isValidId`).
8. **Blanket List Scraping**: Running `getDocs(collection(db, 'businesses'))` without `.where('owner_id', '==', uid)` -> **DENIED** (`resource.data.owner_id == request.auth.uid`).
9. **Cross-Tenant Profile PII Read**: User B calling `getDoc(doc(db, 'profiles', userA_uid))` -> **DENIED**.
10. **Value Poisoning on Update**: Updating `financial_year_start_month: 99` or `name` > 120 chars -> **DENIED** (`isValidBusiness`).
11. **Mutating Archived Business**: Updating `name` when `existing().archived_at != null` -> **DENIED** (terminal state lock).
12. **Hard Delete Attempt**: Calling `deleteDoc(doc(db, 'businesses', bizId))` -> **DENIED** (`allow delete: if false`).

### Phase 2 Extensions
13. **Direct Stock Tampering Outside Movement**: Updating `products/{id}.current_stock` or `avg_cost` without changing `last_movement_id` and writing `/inventory_movements/{id}` in the same transaction -> **DENIED** (`affectedKeys()` + `getAfter`).
14. **Silent Negative Stock Breach**: Reducing `current_stock` below `0` when `business_settings.allow_negative_stock == false` -> **DENIED**.
15. **Inventory Movement Mutation / Deletion**: Calling `updateDoc` or `deleteDoc` on `/inventory_movements/{id}` -> **DENIED** (`allow update, delete: if false`).
16. **Orphaned Opening Stock**: Creating `/products/{id}` with `current_stock: 10` and `last_movement_id: null` -> **DENIED** (`getAfter` requires `opening` movement).
17. **Price / Tax Bounds Violation**: Creating a product or service with `selling_price: -5` or `tax_rate: 140` -> **DENIED**.
18. **Cross-Tenant Product Movement**: Creating a movement with `owner_id: uid` targeting another owner's `business_id` or `product_id` -> **DENIED** (`isActiveBusinessOwner` + `getAfter` product `owner_id`).

### Phase 3 Collections & Adversarial Cases
9. **Customers (`/customers/{customerId}`) & Suppliers (`/suppliers/{supplierId}`)**: Scoped to active business owner, validate optional 15-char GSTIN regex and `state_code`, forbid hard deletes (`allow delete: if false`), support archive/restore.
10. **Monotonic Invoice Counters (`/invoice_counters/{counterId}`)**: Strictly monotonic per `(business_id, doc_type, fy_label)` — `create` requires `last_seq == 1`, `update` requires `last_seq == existing().last_seq + 1` with immutable metadata; `delete` forbidden.
11. **Sales & Sale Items (`/sales/{saleId}`, `/sale_items/{itemId}`)**:
    - Sales must start as `draft` (`invoice_number == null`, `amount_paid == 0`, `payment_status == 'unpaid'`).
    - Confirming a draft (`draft -> confirmed`) requires `getAfter` confirmation of the atomic `invoice_counters` sequence and sets immutable `confirmed_at == request.time`.
    - Once `confirmed`, line items cannot be added, edited, or deleted (`returned_quantity` only may increment up to `quantity`); totals (`subtotal`, `tax_total`, `grand_total`, etc.) and `invoice_number` are permanently locked.
    - `sale_items` strictly enforces `product` XOR `service` (`product_id != null && service_id == null` or vice versa).
12. **Purchases & Purchase Items (`/purchases/{purchaseId}`, `/purchase_items/{itemId}`)**:
    - Draft -> Ordered -> Partially Received / Received -> Cancelled (only before stock is received).
    - `purchase_items` enforces `0 <= returned_quantity <= received_quantity <= quantity`.
13. **Append-Only Ledgers (`/payments`, `/sale_returns`, `/sale_return_items`, `/purchase_returns`, `/purchase_return_items`, `/audit_logs`)**:
    - `allow update: if false; allow delete: if false;` on all six ledger collections.
    - Returns require parent sale `status == 'confirmed'` or parent purchase `status in ['partially_received', 'received']`.
14. **Phase 3 Adversarial Payloads**:
    - **19. Mutating Confirmed Sale Totals / Line Items**: Editing `grand_total` or adding/deleting `sale_items` on a `confirmed` sale -> **DENIED**.
    - **20. Counter Sequence Skip or Reset**: Updating `invoice_counters.last_seq` from `5` to `1` or `10` -> **DENIED** (`last_seq == existing().last_seq + 1`).
    - **21. Payment / Audit Tampering**: Calling `updateDoc` or `deleteDoc` on `/payments/{id}` or `/audit_logs/{id}` -> **DENIED**.
    - **22. Return Exceeding Original Quantity**: Updating `sale_items.returned_quantity > quantity` or creating return against a `draft` sale -> **DENIED**.
    - **23. Cancelling Received Purchase**: Transitioning `status: 'received'` -> `'cancelled'` -> **DENIED**.

### Phase 4 Collections & Adversarial Cases
15. **Operating Expenses (`/expenses/{expenseId}`)**:
    - Scoped to `business_id` and `owner_id == request.auth.uid`; parent business must be active on writes; hard deletes forbidden (`allow delete: if false`).
    - Enforces `amount >= 0`, `tax_amount >= 0`, `total_amount >= amount`.
    - Salary-linked expenses (`is_salary_expense == true`) require atomic pairing with `/salary_records/{salary_record_id}` via `getAfter(...)`, and cannot be manually edited or archived separately from payroll.
16. **Employees (`/employees/{employeeId}`) & Attendance (`/attendance/{attendanceId}`)**:
    - Scoped to active business owner; `attendance` verifies parent employee exists in the same business and belongs to the owner; `hours_worked` bounded `0..24`; hard deletes forbidden.
17. **Salary Records (`/salary_records/{salaryId}`)**:
    - Paid salaries (`status == 'paid'`) require an atomically paired `/expenses/{expense_id}` document (`getAfter`).
    - Once `status` reaches `'paid'` or `'cancelled'`, the salary record is terminally locked against edits; hard deletes forbidden.
18. **Phase 4 Adversarial Payloads**:
    - **24. Orphaned Salary-Expense Spoof**: Creating an `expenses` doc with `is_salary_expense: true` and arbitrary `salary_record_id` without matching `salary_records` write -> **DENIED** (`getAfter` check).
    - **25. Mutating Paid Salary Record**: Changing `net_salary` or `status` after `salary_records.status == 'paid'` -> **DENIED** (terminal state lock).
    - **26. Tampering Salary-Linked Expense Amount**: Updating `expenses.amount` where `is_salary_expense == true` -> **DENIED**.
    - **27. Invalid Attendance Hours**: Writing `attendance.hours_worked: 40` or linking an `employee_id` from another business -> **DENIED**.
    - **28. Hard Delete Expense or Employee**: Calling `deleteDoc` on `/expenses/{id}`, `/employees/{id}`, `/attendance/{id}`, or `/salary_records/{id}` -> **DENIED** (`allow delete: if false`).

### Phase 6 Collections & Adversarial Cases
19. **Per-Business Email Notification Settings (`/business_settings/{businessId}`)**:
    - Enforces valid `notification_email_mode` (`owner | custom`), bounded `notification_email`, boolean toggles (`email_notifications_enabled`, `notify_low_stock`, `notify_out_of_stock`), and prevents enabling notifications in `custom` mode unless `notification_email_verified == true` and `notification_email != null`.
20. **Product Alert State (`/products/{productId}.alert_state`)**:
    - Validated in `['ok', 'low', 'out']`; updated atomically alongside inventory movements (`Action 2`) or threshold edits (`Action 1`).
21. **Stock Notifications Outbox & Bell Ledger (`/stock_notifications/{notificationId}`)**:
    - `create` requires `status == 'pending'`, `sent_at == null`, `read_at == null`, `created_at == request.time`, active business ownership, and `getAfter` confirmation that `/products/{product_id}` belongs to the same business and owner.
    - `update` allows only: `Action 1` marking `read_at` in-app, `Action 2` transitioning delivery status from `['pending', 'failed']` to `['sent', 'failed', 'skipped']`, or `Action 3` soft-deleting (`deleted_at == request.time`) / restoring (`deleted_at == null`) for the dropdown. Already-`sent` records cannot mutate status/recipient, and hard deletes remain forbidden (`allow delete: if false`).
22. **Phase 6 Adversarial Payloads**:
    - **29. Unverified Custom Email Spoof**: Updating `business_settings` with `email_notifications_enabled: true, notification_email_mode: 'custom', notification_email_verified: false` -> **DENIED**.
    - **30. Re-mutating Sent Notification**: Updating `stock_notifications/{id}` after `status == 'sent'` to alter `recipient_email` or `status` -> **DENIED**.
    - **31. Spoofed Sent Status on Create**: Creating `/stock_notifications/{id}` directly with `status: 'sent'` -> **DENIED** (`status == 'pending'`).
    - **32. Cross-Tenant Notification Read or Delete**: Accessing another owner's `/stock_notifications/{id}` or calling `deleteDoc` -> **DENIED**.
