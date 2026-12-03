import {
  collection,
  doc,
  runTransaction,
  serverTimestamp,
  updateDoc,
  writeBatch,
  setDoc,
} from 'firebase/firestore';
import {getDownloadURL, ref, uploadBytes} from 'firebase/storage';
import {
  clampString,
  db,
  handleFirestoreError,
  OperationType,
  sanitizeOptionalString,
  storage,
} from './firebase';
import {
  computeMovementUpdate,
  roundMoney,
  roundQuantity,
  subtractQuantities,
} from './inventoryMath';
import {
  classifyStockAlertState,
  evaluateStockAlertTransition,
} from './stockAlertMath';
import {triggerStockNotificationsInBackground} from './notificationService';
import type {
  Category,
  CategoryType,
  MovementType,
  Product,
  Service,
  StockAlertState,
} from '../types/database';

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

export function validateProductImageFile(file: File): string | null {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return 'Only JPG, PNG, and WEBP images are supported.';
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return 'Image size must be 2 MB or smaller.';
  }
  return null;
}

export async function uploadProductImage(
  businessId: string,
  productId: string,
  file: File
): Promise<{url: string | null; error: string | null}> {
  const validationError = validateProductImageFile(file);
  if (validationError) {
    return {url: null, error: validationError};
  }
  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const objectRef = ref(storage, `businesses/${businessId}/products/${productId}/${Date.now()}.${ext}`);
  try {
    await uploadBytes(objectRef, file, {contentType: file.type});
    const url = await getDownloadURL(objectRef);
    return {url, error: null};
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : 'Storage upload failed. Ensure Firebase Storage is enabled for this project.';
    return {url: null, error: message};
  }
}

export function sanitizeProductImageUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim().slice(0, 500);
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

// ----------------------------------------------------------------------------
// Categories
// ----------------------------------------------------------------------------
export async function createCategory(params: {
  businessId: string;
  ownerId: string;
  name: string;
  type: CategoryType;
  existingCategories: readonly Category[];
}): Promise<{id: string | null; error: string | null}> {
  const cleanName = clampString(params.name, 80);
  if (!cleanName) return {id: null, error: 'Category name is required.'};

  const duplicate = params.existingCategories.some(
    (c) =>
      c.business_id === params.businessId &&
      c.type === params.type &&
      c.name.trim().toLowerCase() === cleanName.toLowerCase()
  );
  if (duplicate) {
    return {
      id: null,
      error: `A ${params.type} category named "${cleanName}" already exists in this business.`,
    };
  }

  const categoryId = crypto.randomUUID();
  try {
    await setDoc(doc(db, 'categories', categoryId), {
      id: categoryId,
      business_id: params.businessId,
      owner_id: params.ownerId,
      name: cleanName,
      type: params.type,
      archived_at: null,
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
    return {id: categoryId, error: null};
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `categories/${categoryId}`);
  }
}

export async function seedStarterCategories(params: {
  businessId: string;
  ownerId: string;
  type: CategoryType;
  names: readonly string[];
  existingCategories: readonly Category[];
}): Promise<{addedCount: number; error: string | null}> {
  const existingSet = new Set(
    params.existingCategories
      .filter((c) => c.business_id === params.businessId && c.type === params.type)
      .map((c) => c.name.trim().toLowerCase())
  );

  const toCreate = params.names
    .map((n) => clampString(n, 80))
    .filter((n) => n.length > 0 && !existingSet.has(n.toLowerCase()));

  if (toCreate.length === 0) {
    return {addedCount: 0, error: null};
  }

  const batch = writeBatch(db);
  for (const name of toCreate) {
    const id = crypto.randomUUID();
    batch.set(doc(db, 'categories', id), {
      id,
      business_id: params.businessId,
      owner_id: params.ownerId,
      name,
      type: params.type,
      archived_at: null,
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return {addedCount: toCreate.length, error: null};
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'categories');
  }
}

export async function renameCategory(params: {
  category: Category;
  newName: string;
  existingCategories: readonly Category[];
}): Promise<{error: string | null}> {
  const cleanName = clampString(params.newName, 80);
  if (!cleanName) return {error: 'Category name is required.'};

  const duplicate = params.existingCategories.some(
    (c) =>
      c.id !== params.category.id &&
      c.business_id === params.category.business_id &&
      c.type === params.category.type &&
      c.name.trim().toLowerCase() === cleanName.toLowerCase()
  );
  if (duplicate) {
    return {
      error: `A ${params.category.type} category named "${cleanName}" already exists.`,
    };
  }

  try {
    await updateDoc(doc(db, 'categories', params.category.id), {
      name: cleanName,
      updated_at: serverTimestamp(),
    });
    return {error: null};
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `categories/${params.category.id}`);
  }
}

export async function toggleArchiveCategory(
  category: Category,
  archive: boolean
): Promise<{error: string | null}> {
  try {
    await updateDoc(doc(db, 'categories', category.id), {
      archived_at: archive ? serverTimestamp() : null,
      updated_at: serverTimestamp(),
    });
    return {error: null};
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `categories/${category.id}`);
  }
}

// ----------------------------------------------------------------------------
// Products
// ----------------------------------------------------------------------------
export interface SaveProductInput {
  product_code: string;
  name: string;
  description: string | null;
  category_id: string | null;
  purchase_price: number;
  selling_price: number;
  unit: string;
  barcode: string | null;
  image_path: string | null;
  tax_rate: number;
  tax_inclusive: boolean;
  low_stock_threshold: number;
  expiry_tracked: boolean;
  supplier_id?: string | null;
  opening_stock?: number;
  opening_batch_no?: string | null;
  opening_expiry_date?: string | null;
}

export async function createProduct(params: {
  businessId: string;
  ownerId: string;
  ownerName: string;
  input: SaveProductInput;
  existingProducts: readonly Product[];
}): Promise<{id: string | null; error: string | null}> {
  const cleanCode = clampString(params.input.product_code, 40).toUpperCase();
  const cleanName = clampString(params.input.name, 120);
  const cleanBarcode = sanitizeOptionalString(params.input.barcode, 64);
  const openingStock = roundQuantity(params.input.opening_stock ?? 0);
  const purchasePrice = roundMoney(params.input.purchase_price);
  const sellingPrice = roundMoney(params.input.selling_price);
  const taxRate = roundMoney(params.input.tax_rate);
  const threshold = roundQuantity(params.input.low_stock_threshold);

  if (!cleanCode) return {id: null, error: 'Product code is required.'};
  if (!cleanName) return {id: null, error: 'Product name is required.'};
  if (purchasePrice < 0 || sellingPrice < 0) {
    return {id: null, error: 'Prices must be 0 or greater.'};
  }
  if (taxRate < 0 || taxRate > 100) {
    return {id: null, error: 'Tax rate must be between 0 and 100%.'};
  }
  if (threshold < 0) {
    return {id: null, error: 'Low stock threshold must be 0 or greater.'};
  }
  if (openingStock < 0) {
    return {id: null, error: 'Opening stock cannot be negative.'};
  }

  const dupCode = params.existingProducts.some(
    (p) =>
      p.business_id === params.businessId &&
      p.product_code.trim().toUpperCase() === cleanCode
  );
  if (dupCode) {
    return {id: null, error: `Product code "${cleanCode}" is already used in this business.`};
  }

  if (cleanBarcode) {
    const dupBarcode = params.existingProducts.some(
      (p) =>
        p.business_id === params.businessId &&
        p.barcode &&
        p.barcode.trim().toLowerCase() === cleanBarcode.toLowerCase()
    );
    if (dupBarcode) {
      return {id: null, error: `Barcode "${cleanBarcode}" is already assigned to another product.`};
    }
  }

  const productId = crypto.randomUUID();
  const hasOpening = openingStock > 0;
  const movementId = hasOpening ? crypto.randomUUID() : null;

  const productPayload = {
    id: productId,
    business_id: params.businessId,
    owner_id: params.ownerId,
    product_code: cleanCode,
    name: cleanName,
    description: sanitizeOptionalString(params.input.description, 500),
    category_id: params.input.category_id || null,
    purchase_price: purchasePrice,
    selling_price: sellingPrice,
    avg_cost: hasOpening ? purchasePrice : 0,
    current_stock: openingStock,
    last_movement_id: movementId,
    alert_state: classifyStockAlertState(openingStock, threshold),
    unit: clampString(params.input.unit || 'pcs', 32),
    barcode: cleanBarcode,
    image_path: sanitizeProductImageUrl(params.input.image_path),
    tax_rate: taxRate,
    tax_inclusive: Boolean(params.input.tax_inclusive),
    low_stock_threshold: threshold,
    expiry_tracked: Boolean(params.input.expiry_tracked),
    supplier_id: params.input.supplier_id || null,
    archived_at: null,
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'products', productId), productPayload);

  if (hasOpening && movementId) {
    batch.set(doc(db, 'inventory_movements', movementId), {
      id: movementId,
      business_id: params.businessId,
      owner_id: params.ownerId,
      product_id: productId,
      product_name: cleanName,
      unit: productPayload.unit,
      movement_type: 'opening' satisfies MovementType,
      quantity_change: openingStock,
      quantity_in: openingStock,
      quantity_out: 0,
      balance_after: openingStock,
      unit_cost: purchasePrice,
      total_value: roundMoney(openingStock * purchasePrice),
      party_name: null,
      reference_type: 'opening_balance',
      reference_id: null,
      reason: 'Opening stock recorded on product creation',
      batch_no: sanitizeOptionalString(params.input.opening_batch_no ?? null, 64),
      expiry_date: params.input.opening_expiry_date?.trim() || null,
      created_by: params.ownerId,
      created_by_name: sanitizeOptionalString(params.ownerName, 120),
      created_at: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return {id: productId, error: null};
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `products/${productId}`);
  }
}

export async function updateProductDetails(params: {
  product: Product;
  input: SaveProductInput;
  existingProducts: readonly Product[];
}): Promise<{error: string | null}> {
  const cleanCode = clampString(params.input.product_code, 40).toUpperCase();
  const cleanName = clampString(params.input.name, 120);
  const cleanBarcode = sanitizeOptionalString(params.input.barcode, 64);
  const purchasePrice = roundMoney(params.input.purchase_price);
  const sellingPrice = roundMoney(params.input.selling_price);
  const taxRate = roundMoney(params.input.tax_rate);
  const threshold = roundQuantity(params.input.low_stock_threshold);

  if (!cleanCode) return {error: 'Product code is required.'};
  if (!cleanName) return {error: 'Product name is required.'};
  if (purchasePrice < 0 || sellingPrice < 0) return {error: 'Prices must be 0 or greater.'};
  if (taxRate < 0 || taxRate > 100) return {error: 'Tax rate must be between 0 and 100%.'};
  if (threshold < 0) return {error: 'Low stock threshold must be 0 or greater.'};

  const dupCode = params.existingProducts.some(
    (p) =>
      p.id !== params.product.id &&
      p.business_id === params.product.business_id &&
      p.product_code.trim().toUpperCase() === cleanCode
  );
  if (dupCode) {
    return {error: `Product code "${cleanCode}" is already used in this business.`};
  }

  if (cleanBarcode) {
    const dupBarcode = params.existingProducts.some(
      (p) =>
        p.id !== params.product.id &&
        p.business_id === params.product.business_id &&
        p.barcode &&
        p.barcode.trim().toLowerCase() === cleanBarcode.toLowerCase()
    );
    if (dupBarcode) {
      return {error: `Barcode "${cleanBarcode}" is already assigned to another product.`};
    }
  }

  try {
    await updateDoc(doc(db, 'products', params.product.id), {
      product_code: cleanCode,
      name: cleanName,
      description: sanitizeOptionalString(params.input.description, 500),
      category_id: params.input.category_id || null,
      purchase_price: purchasePrice,
      selling_price: sellingPrice,
      unit: clampString(params.input.unit || 'pcs', 32),
      barcode: cleanBarcode,
      image_path: sanitizeProductImageUrl(params.input.image_path),
      tax_rate: taxRate,
      tax_inclusive: Boolean(params.input.tax_inclusive),
      low_stock_threshold: threshold,
      alert_state: classifyStockAlertState(params.product.current_stock, threshold),
      expiry_tracked: Boolean(params.input.expiry_tracked),
      supplier_id:
        params.input.supplier_id !== undefined
          ? params.input.supplier_id || null
          : params.product.supplier_id ?? null,
      updated_at: serverTimestamp(),
    });
    return {error: null};
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `products/${params.product.id}`);
  }
}

export async function toggleArchiveProduct(
  product: Product,
  archive: boolean
): Promise<{error: string | null}> {
  try {
    await updateDoc(doc(db, 'products', product.id), {
      archived_at: archive ? serverTimestamp() : null,
      updated_at: serverTimestamp(),
    });
    return {error: null};
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `products/${product.id}`);
  }
}

// ----------------------------------------------------------------------------
// Services (never linked to inventory_movements)
// ----------------------------------------------------------------------------
export interface SaveServiceInput {
  name: string;
  description: string | null;
  category_id: string | null;
  cost: number;
  selling_price: number;
  tax_rate: number;
}

export async function createService(params: {
  businessId: string;
  ownerId: string;
  input: SaveServiceInput;
}): Promise<{id: string | null; error: string | null}> {
  const cleanName = clampString(params.input.name, 120);
  const cost = roundMoney(params.input.cost);
  const sellingPrice = roundMoney(params.input.selling_price);
  const taxRate = roundMoney(params.input.tax_rate);

  if (!cleanName) return {id: null, error: 'Service name is required.'};
  if (cost < 0 || sellingPrice < 0) return {id: null, error: 'Prices must be 0 or greater.'};
  if (taxRate < 0 || taxRate > 100) return {id: null, error: 'Tax rate must be between 0 and 100%.'};

  const serviceId = crypto.randomUUID();
  try {
    await setDoc(doc(db, 'services', serviceId), {
      id: serviceId,
      business_id: params.businessId,
      owner_id: params.ownerId,
      name: cleanName,
      description: sanitizeOptionalString(params.input.description, 500),
      category_id: params.input.category_id || null,
      cost,
      selling_price: sellingPrice,
      tax_rate: taxRate,
      archived_at: null,
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
    return {id: serviceId, error: null};
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `services/${serviceId}`);
  }
}

export async function updateService(params: {
  service: Service;
  input: SaveServiceInput;
}): Promise<{error: string | null}> {
  const cleanName = clampString(params.input.name, 120);
  const cost = roundMoney(params.input.cost);
  const sellingPrice = roundMoney(params.input.selling_price);
  const taxRate = roundMoney(params.input.tax_rate);

  if (!cleanName) return {error: 'Service name is required.'};
  if (cost < 0 || sellingPrice < 0) return {error: 'Prices must be 0 or greater.'};
  if (taxRate < 0 || taxRate > 100) return {error: 'Tax rate must be between 0 and 100%.'};

  try {
    await updateDoc(doc(db, 'services', params.service.id), {
      name: cleanName,
      description: sanitizeOptionalString(params.input.description, 500),
      category_id: params.input.category_id || null,
      cost,
      selling_price: sellingPrice,
      tax_rate: taxRate,
      updated_at: serverTimestamp(),
    });
    return {error: null};
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `services/${params.service.id}`);
  }
}

export async function toggleArchiveService(
  service: Service,
  archive: boolean
): Promise<{error: string | null}> {
  try {
    await updateDoc(doc(db, 'services', service.id), {
      archived_at: archive ? serverTimestamp() : null,
      updated_at: serverTimestamp(),
    });
    return {error: null};
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `services/${service.id}`);
  }
}

// ----------------------------------------------------------------------------
// Atomic Stock Movement Transaction (Phase 3-ready reference signature)
// ----------------------------------------------------------------------------
export interface RecordStockMovementInput {
  movementId?: string;
  businessId: string;
  ownerId: string;
  ownerName: string;
  productId: string;
  movementType: MovementType;
  quantityChange: number;
  unitCost: number;
  reason: string;
  partyName?: string | null;
  referenceType?: string | null;
  referenceId?: string | null;
  batchNo?: string | null;
  expiryDate?: string | null;
}

export async function recordStockMovement(
  input: RecordStockMovementInput
): Promise<{movementId: string | null; error: string | null}> {
  const cleanReason = clampString(input.reason, 240);
  if (!cleanReason) {
    return {movementId: null, error: 'A reason is required for every stock adjustment.'};
  }

  const movementId =
    input.movementId && /^[a-zA-Z0-9_-]{1,128}$/.test(input.movementId)
      ? input.movementId
      : crypto.randomUUID();
  const productRef = doc(db, 'products', input.productId);
  const settingsRef = doc(db, 'business_settings', input.businessId);
  const movementRef = doc(db, 'inventory_movements', movementId);

  let createdNotificationId: string | null = null;

  try {
    await runTransaction(db, async (tx) => {
      const [productSnap, settingsSnap] = await Promise.all([
        tx.get(productRef),
        tx.get(settingsRef),
      ]);

      if (!productSnap.exists()) {
        throw new Error('Product does not exist.');
      }
      const pData = productSnap.data();
      if (pData.business_id !== input.businessId || pData.owner_id !== input.ownerId) {
        throw new Error('You do not have permission to adjust stock for this product.');
      }
      if (pData.archived_at !== null) {
        throw new Error('Restore this archived product before recording stock movements.');
      }
      if (input.movementType === 'opening' && pData.last_movement_id) {
        throw new Error('Opening stock has already been recorded for this product.');
      }

      const allowNegativeStock = settingsSnap.exists()
        ? Boolean(settingsSnap.data().allow_negative_stock)
        : false;

      const prevStock = typeof pData.current_stock === 'number' ? pData.current_stock : 0;
      const computed = computeMovementUpdate({
        currentStock: prevStock,
        currentAvgCost: typeof pData.avg_cost === 'number' ? pData.avg_cost : 0,
        movementType: input.movementType,
        quantityChange: input.quantityChange,
        unitCost: input.unitCost,
        allowNegativeStock,
      });

      const productName =
        clampString(typeof pData.name === 'string' ? pData.name : 'Product', 120) || 'Product';
      const productCode =
        clampString(typeof pData.product_code === 'string' ? pData.product_code : 'SKU', 40) ||
        'SKU';
      const productUnit =
        clampString(typeof pData.unit === 'string' ? pData.unit : 'pcs', 32) || 'pcs';
      const threshold =
        typeof pData.low_stock_threshold === 'number' ? roundQuantity(pData.low_stock_threshold) : 0;
      const prevAlertState: StockAlertState | undefined =
        pData.alert_state === 'ok' ||
        pData.alert_state === 'low' ||
        pData.alert_state === 'out'
          ? (pData.alert_state as StockAlertState)
          : undefined;

      const transition = evaluateStockAlertTransition({
        prevStock,
        newStock: computed.newStock,
        threshold,
        prevAlertState,
      });

      const quantityIn = computed.quantityChange > 0 ? computed.quantityChange : 0;
      const quantityOut =
        computed.quantityChange < 0 ? roundQuantity(Math.abs(computed.quantityChange)) : 0;
      const totalValue = roundMoney(Math.abs(computed.quantityChange) * computed.unitCost);

      tx.update(productRef, {
        current_stock: computed.newStock,
        avg_cost: computed.newAvgCost,
        last_movement_id: movementId,
        alert_state: transition.nextAlertState,
        updated_at: serverTimestamp(),
      });

      tx.set(movementRef, {
        id: movementId,
        business_id: input.businessId,
        owner_id: input.ownerId,
        product_id: input.productId,
        product_name: productName,
        unit: productUnit,
        movement_type: input.movementType,
        quantity_change: computed.quantityChange,
        quantity_in: quantityIn,
        quantity_out: quantityOut,
        balance_after: computed.newStock,
        unit_cost: computed.unitCost,
        total_value: totalValue,
        party_name: sanitizeOptionalString(input.partyName ?? null, 120),
        reference_type: sanitizeOptionalString(input.referenceType ?? null, 40),
        reference_id: sanitizeOptionalString(input.referenceId ?? null, 128),
        reason: cleanReason,
        batch_no: sanitizeOptionalString(input.batchNo ?? null, 64),
        expiry_date: input.expiryDate?.trim() || null,
        created_by: input.ownerId,
        created_by_name: sanitizeOptionalString(input.ownerName, 120),
        created_at: serverTimestamp(),
      });

      if (transition.trigger !== null) {
        const notificationId = `alert_${movementId}`;
        createdNotificationId = notificationId;
        tx.set(doc(db, 'stock_notifications', notificationId), {
          id: notificationId,
          business_id: input.businessId,
          owner_id: input.ownerId,
          product_id: input.productId,
          product_name: productName,
          product_code: productCode,
          unit: productUnit,
          movement_id: movementId,
          notification_type: transition.trigger,
          recipient_email: null,
          current_stock: computed.newStock,
          threshold,
          status: 'pending',
          sent_at: null,
          error_message: null,
          read_at: null,
          created_at: serverTimestamp(),
          updated_at: serverTimestamp(),
        });
      }
    });

    if (createdNotificationId) {
      triggerStockNotificationsInBackground(input.businessId, [createdNotificationId]);
    }

    return {movementId, error: null};
  } catch (err) {
    if (err instanceof Error && !err.message.toLowerCase().includes('permission')) {
      return {movementId: null, error: err.message};
    }
    handleFirestoreError(err, OperationType.WRITE, `products/${input.productId}`);
  }
}

export async function adjustStockToCount(params: {
  businessId: string;
  ownerId: string;
  ownerName: string;
  product: Product;
  countedQuantity: number;
  unitCost?: number;
  reason: string;
  batchNo?: string | null;
  expiryDate?: string | null;
}): Promise<{movementId: string | null; error: string | null}> {
  const target = roundQuantity(params.countedQuantity);
  if (target < 0) {
    return {movementId: null, error: 'Counted quantity cannot be negative.'};
  }
  const delta = subtractQuantities(target, params.product.current_stock);
  if (delta === 0) {
    return {
      movementId: null,
      error: 'Counted quantity matches current stock; no movement created.',
    };
  }

  return recordStockMovement({
    businessId: params.businessId,
    ownerId: params.ownerId,
    ownerName: params.ownerName,
    productId: params.product.id,
    movementType: delta > 0 ? 'adjustment_increase' : 'adjustment_decrease',
    quantityChange: delta,
    unitCost:
      params.unitCost !== undefined
        ? params.unitCost
        : params.product.avg_cost > 0
          ? params.product.avg_cost
          : params.product.purchase_price,
    reason: params.reason,
    referenceType: 'stock_count',
    referenceId: null,
    batchNo: params.batchNo,
    expiryDate: params.expiryDate,
  });
}
