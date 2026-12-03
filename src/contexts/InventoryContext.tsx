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
import type {
  Category,
  CategoryType,
  InventoryMovement,
  MovementType,
  Product,
  Service,
  StockAlertState,
  StockNotification,
  StockNotificationStatus,
  StockNotificationType,
} from '../types/database';

interface InventoryContextValue {
  categories: Category[];
  products: Product[];
  services: Service[];
  movements: InventoryMovement[];
  notifications: StockNotification[];
  dropdownNotifications: StockNotification[];
  unreadNotificationsCount: number;
  loading: boolean;
  error: string | null;
}

const InventoryContext = createContext<InventoryContextValue | null>(null);

function mapCategory(data: Record<string, unknown>, id: string): Category {
  return {
    id: typeof data.id === 'string' ? data.id : id,
    business_id: typeof data.business_id === 'string' ? data.business_id : '',
    owner_id: typeof data.owner_id === 'string' ? data.owner_id : '',
    name: typeof data.name === 'string' ? data.name : '',
    type: (data.type as CategoryType) ?? 'product',
    archived_at: data.archived_at ? timestampToIso(data.archived_at) : null,
    created_at: timestampToIso(data.created_at),
    updated_at: timestampToIso(data.updated_at),
  };
}

function mapProduct(data: Record<string, unknown>, id: string): Product {
  return {
    id: typeof data.id === 'string' ? data.id : id,
    business_id: typeof data.business_id === 'string' ? data.business_id : '',
    owner_id: typeof data.owner_id === 'string' ? data.owner_id : '',
    product_code: typeof data.product_code === 'string' ? data.product_code : '',
    name: typeof data.name === 'string' ? data.name : '',
    description: typeof data.description === 'string' ? data.description : null,
    category_id: typeof data.category_id === 'string' ? data.category_id : null,
    purchase_price: typeof data.purchase_price === 'number' ? data.purchase_price : 0,
    selling_price: typeof data.selling_price === 'number' ? data.selling_price : 0,
    avg_cost: typeof data.avg_cost === 'number' ? data.avg_cost : 0,
    current_stock: typeof data.current_stock === 'number' ? data.current_stock : 0,
    last_movement_id: typeof data.last_movement_id === 'string' ? data.last_movement_id : null,
    alert_state:
      data.alert_state === 'ok' || data.alert_state === 'low' || data.alert_state === 'out'
        ? (data.alert_state as StockAlertState)
        : undefined,
    unit: typeof data.unit === 'string' ? data.unit : 'pcs',
    barcode: typeof data.barcode === 'string' ? data.barcode : null,
    image_path: typeof data.image_path === 'string' ? data.image_path : null,
    tax_rate: typeof data.tax_rate === 'number' ? data.tax_rate : 0,
    tax_inclusive: Boolean(data.tax_inclusive),
    low_stock_threshold:
      typeof data.low_stock_threshold === 'number' ? data.low_stock_threshold : 0,
    expiry_tracked: Boolean(data.expiry_tracked),
    supplier_id: typeof data.supplier_id === 'string' ? data.supplier_id : null,
    archived_at: data.archived_at ? timestampToIso(data.archived_at) : null,
    created_at: timestampToIso(data.created_at),
    updated_at: timestampToIso(data.updated_at),
  };
}

function mapService(data: Record<string, unknown>, id: string): Service {
  return {
    id: typeof data.id === 'string' ? data.id : id,
    business_id: typeof data.business_id === 'string' ? data.business_id : '',
    owner_id: typeof data.owner_id === 'string' ? data.owner_id : '',
    name: typeof data.name === 'string' ? data.name : '',
    description: typeof data.description === 'string' ? data.description : null,
    category_id: typeof data.category_id === 'string' ? data.category_id : null,
    cost: typeof data.cost === 'number' ? data.cost : 0,
    selling_price: typeof data.selling_price === 'number' ? data.selling_price : 0,
    tax_rate: typeof data.tax_rate === 'number' ? data.tax_rate : 0,
    archived_at: data.archived_at ? timestampToIso(data.archived_at) : null,
    created_at: timestampToIso(data.created_at),
    updated_at: timestampToIso(data.updated_at),
  };
}

function mapMovement(data: Record<string, unknown>, id: string): InventoryMovement {
  const quantityChange = typeof data.quantity_change === 'number' ? data.quantity_change : 0;
  const unitCost = typeof data.unit_cost === 'number' ? data.unit_cost : 0;
  return {
    id: typeof data.id === 'string' ? data.id : id,
    business_id: typeof data.business_id === 'string' ? data.business_id : '',
    owner_id: typeof data.owner_id === 'string' ? data.owner_id : '',
    product_id: typeof data.product_id === 'string' ? data.product_id : '',
    product_name: typeof data.product_name === 'string' ? data.product_name : null,
    unit: typeof data.unit === 'string' ? data.unit : null,
    movement_type: (data.movement_type as MovementType) ?? 'correction',
    quantity_change: quantityChange,
    quantity_in:
      typeof data.quantity_in === 'number'
        ? data.quantity_in
        : quantityChange > 0
          ? quantityChange
          : 0,
    quantity_out:
      typeof data.quantity_out === 'number'
        ? data.quantity_out
        : quantityChange < 0
          ? Math.abs(quantityChange)
          : 0,
    balance_after: typeof data.balance_after === 'number' ? data.balance_after : null,
    unit_cost: unitCost,
    total_value: typeof data.total_value === 'number' ? data.total_value : undefined,
    party_name: typeof data.party_name === 'string' ? data.party_name : null,
    reference_type: typeof data.reference_type === 'string' ? data.reference_type : null,
    reference_id: typeof data.reference_id === 'string' ? data.reference_id : null,
    reason: typeof data.reason === 'string' ? data.reason : '',
    batch_no: typeof data.batch_no === 'string' ? data.batch_no : null,
    expiry_date: typeof data.expiry_date === 'string' ? data.expiry_date : null,
    created_by: typeof data.created_by === 'string' ? data.created_by : '',
    created_by_name:
      typeof data.created_by_name === 'string' ? data.created_by_name : null,
    created_at: timestampToIso(data.created_at),
  };
}

function mapStockNotification(
  data: Record<string, unknown>,
  id: string
): StockNotification {
  return {
    id: typeof data.id === 'string' ? data.id : id,
    business_id: typeof data.business_id === 'string' ? data.business_id : '',
    owner_id: typeof data.owner_id === 'string' ? data.owner_id : '',
    product_id: typeof data.product_id === 'string' ? data.product_id : '',
    product_name: typeof data.product_name === 'string' ? data.product_name : 'Product',
    product_code: typeof data.product_code === 'string' ? data.product_code : 'SKU',
    unit: typeof data.unit === 'string' ? data.unit : 'pcs',
    movement_id: typeof data.movement_id === 'string' ? data.movement_id : null,
    notification_type:
      data.notification_type === 'out_of_stock'
        ? ('out_of_stock' as StockNotificationType)
        : ('low_stock' as StockNotificationType),
    recipient_email: typeof data.recipient_email === 'string' ? data.recipient_email : null,
    current_stock: typeof data.current_stock === 'number' ? data.current_stock : 0,
    threshold: typeof data.threshold === 'number' ? data.threshold : 0,
    status:
      data.status === 'sent' ||
      data.status === 'failed' ||
      data.status === 'skipped'
        ? (data.status as StockNotificationStatus)
        : 'pending',
    sent_at: data.sent_at ? timestampToIso(data.sent_at) : null,
    error_message: typeof data.error_message === 'string' ? data.error_message : null,
    read_at: data.read_at ? timestampToIso(data.read_at) : null,
    deleted_at: data.deleted_at ? timestampToIso(data.deleted_at) : null,
    created_at: timestampToIso(data.created_at),
    updated_at: timestampToIso(data.updated_at),
  };
}

export function InventoryProvider({children}: {children: ReactNode}) {
  const {user, isAuthReady} = useAuth();
  const {selectedBusiness} = useBusiness();

  const [allCategories, setAllCategories] = useState<Category[]>([]);
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [allServices, setAllServices] = useState<Service[]>([]);
  const [allMovements, setAllMovements] = useState<InventoryMovement[]>([]);
  const [allNotifications, setAllNotifications] = useState<StockNotification[]>([]);
  const [loadedFlags, setLoadedFlags] = useState({
    categories: false,
    products: false,
    services: false,
    movements: false,
  });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthReady || !user) {
      setAllCategories([]);
      setAllProducts([]);
      setAllServices([]);
      setAllMovements([]);
      setAllNotifications([]);
      setLoadedFlags({
        categories: !isAuthReady ? false : true,
        products: !isAuthReady ? false : true,
        services: !isAuthReady ? false : true,
        movements: !isAuthReady ? false : true,
      });
      setError(null);
      return;
    }

    setError(null);
    setLoadedFlags({
      categories: false,
      products: false,
      services: false,
      movements: false,
    });

    const catQ = query(collection(db, 'categories'), where('owner_id', '==', user.uid));
    const prodQ = query(collection(db, 'products'), where('owner_id', '==', user.uid));
    const svcQ = query(collection(db, 'services'), where('owner_id', '==', user.uid));
    const movQ = query(
      collection(db, 'inventory_movements'),
      where('owner_id', '==', user.uid)
    );

    const unsubCat = onSnapshot(
      catQ,
      (snap) => {
        setAllCategories(
          snap.docs
            .map((d) => mapCategory(d.data() as Record<string, unknown>, d.id))
            .sort((a, b) => a.name.localeCompare(b.name))
        );
        setLoadedFlags((prev) => ({...prev, categories: true}));
      },
      (err) => {
        setError(err.message);
        setLoadedFlags((prev) => ({...prev, categories: true}));
        handleFirestoreError(err, OperationType.LIST, 'categories');
      }
    );

    const unsubProd = onSnapshot(
      prodQ,
      (snap) => {
        setAllProducts(
          snap.docs.map((d) => mapProduct(d.data() as Record<string, unknown>, d.id))
        );
        setLoadedFlags((prev) => ({...prev, products: true}));
      },
      (err) => {
        setError(err.message);
        setLoadedFlags((prev) => ({...prev, products: true}));
        handleFirestoreError(err, OperationType.LIST, 'products');
      }
    );

    const unsubSvc = onSnapshot(
      svcQ,
      (snap) => {
        setAllServices(
          snap.docs.map((d) => mapService(d.data() as Record<string, unknown>, d.id))
        );
        setLoadedFlags((prev) => ({...prev, services: true}));
      },
      (err) => {
        setError(err.message);
        setLoadedFlags((prev) => ({...prev, services: true}));
        handleFirestoreError(err, OperationType.LIST, 'services');
      }
    );

    const unsubMov = onSnapshot(
      movQ,
      (snap) => {
        setAllMovements(
          snap.docs
            .map((d) => mapMovement(d.data() as Record<string, unknown>, d.id))
            .sort((a, b) => b.created_at.localeCompare(a.created_at))
        );
        setLoadedFlags((prev) => ({...prev, movements: true}));
      },
      (err) => {
        setError(err.message);
        setLoadedFlags((prev) => ({...prev, movements: true}));
        handleFirestoreError(err, OperationType.LIST, 'inventory_movements');
      }
    );

    const notifQ = query(
      collection(db, 'stock_notifications'),
      where('owner_id', '==', user.uid)
    );
    const unsubNotif = onSnapshot(
      notifQ,
      (snap) => {
        setAllNotifications(
          snap.docs
            .map((d) => mapStockNotification(d.data() as Record<string, unknown>, d.id))
            .sort((a, b) => b.created_at.localeCompare(a.created_at))
        );
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'stock_notifications');
      }
    );

    return () => {
      unsubCat();
      unsubProd();
      unsubSvc();
      unsubMov();
      unsubNotif();
    };
  }, [user, isAuthReady]);

  const activeBusinessId = selectedBusiness?.id ?? null;

  const categories = useMemo(
    () =>
      activeBusinessId
        ? allCategories.filter((c) => c.business_id === activeBusinessId)
        : [],
    [allCategories, activeBusinessId]
  );

  const products = useMemo(
    () =>
      activeBusinessId
        ? allProducts.filter((p) => p.business_id === activeBusinessId)
        : [],
    [allProducts, activeBusinessId]
  );

  const services = useMemo(
    () =>
      activeBusinessId
        ? allServices.filter((s) => s.business_id === activeBusinessId)
        : [],
    [allServices, activeBusinessId]
  );

  const movements = useMemo(
    () =>
      activeBusinessId
        ? allMovements.filter((m) => m.business_id === activeBusinessId)
        : [],
    [allMovements, activeBusinessId]
  );

  const notifications = useMemo(
    () =>
      activeBusinessId
        ? allNotifications.filter((n) => n.business_id === activeBusinessId)
        : [],
    [allNotifications, activeBusinessId]
  );

  const dropdownNotifications = useMemo(
    () => notifications.filter((n) => !n.deleted_at),
    [notifications]
  );

  const unreadNotificationsCount = useMemo(
    () => dropdownNotifications.filter((n) => n.read_at === null).length,
    [dropdownNotifications]
  );

  const loading =
    !loadedFlags.categories ||
    !loadedFlags.products ||
    !loadedFlags.services ||
    !loadedFlags.movements;

  return (
    <InventoryContext.Provider
      value={{
        categories,
        products,
        services,
        movements,
        notifications,
        dropdownNotifications,
        unreadNotificationsCount,
        loading,
        error,
      }}
    >
      {children}
    </InventoryContext.Provider>
  );
}

export function useInventory() {
  const ctx = useContext(InventoryContext);
  if (!ctx) throw new Error('useInventory must be used within InventoryProvider');
  return ctx;
}
