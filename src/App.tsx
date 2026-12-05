import {type ReactNode} from 'react';
import {BrowserRouter, Navigate, Route, Routes} from 'react-router-dom';
import {Loader2} from 'lucide-react';
import {ThemeProvider} from './contexts/ThemeContext';
import {ToastProvider} from './contexts/ToastContext';
import {AuthProvider, useAuth} from './contexts/AuthContext';
import {BusinessProvider, useBusiness} from './contexts/BusinessContext';
import {InventoryProvider} from './contexts/InventoryContext';
import {Phase3Provider} from './contexts/Phase3Context';
import {Phase4Provider} from './contexts/Phase4Context';
import {AppShell} from './components/AppShell';
import {AuroraBackground} from './components/AuroraBackground';
import {ErrorBoundary} from './components/ErrorBoundary';
import {LandingPage} from './pages/LandingPage';
import {AuthPage} from './pages/AuthPage';
import {OnboardingPage} from './pages/OnboardingPage';
import {DashboardPage} from './pages/DashboardPage';
import {SettingsPage} from './pages/SettingsPage';
import {ProfilePage} from './pages/ProfilePage';
import {CategoriesPage} from './pages/CategoriesPage';
import {ProductsPage} from './pages/ProductsPage';
import {ProductDetailPage} from './pages/ProductDetailPage';
import {ServicesPage} from './pages/ServicesPage';
import {InventoryPage} from './pages/InventoryPage';
import {CustomersPage} from './pages/CustomersPage';
import {CustomerDetailPage} from './pages/CustomerDetailPage';
import {SuppliersPage} from './pages/SuppliersPage';
import {SupplierDetailPage} from './pages/SupplierDetailPage';
import {SalesPage} from './pages/SalesPage';
import {SaleFormPage} from './pages/SaleFormPage';
import {SaleDetailPage} from './pages/SaleDetailPage';
import {PurchasesPage} from './pages/PurchasesPage';
import {PurchaseFormPage} from './pages/PurchaseFormPage';
import {PurchaseDetailPage} from './pages/PurchaseDetailPage';
import {ExpensesPage} from './pages/ExpensesPage';
import {StaffPage} from './pages/StaffPage';
import {ReportsPage} from './pages/ReportsPage';
import {IntelligencePage} from './pages/IntelligencePage';

function FullPageSpinner() {
  return (
    <div className="relative isolate flex min-h-screen items-center justify-center text-[var(--text)]">
      <AuroraBackground variant="auth" />
      <div className="bizora-card flex items-center gap-2.5 px-4 py-3 text-sm font-medium">
        <Loader2 className="h-5 w-5 animate-spin text-[var(--accent-ink)] dark:text-[var(--accent)]" />
        <span>Loading workspace…</span>
      </div>
    </div>
  );
}

function PublicOnlyRoute({children}: {children: ReactNode}) {
  const {user, loading} = useAuth();
  if (loading) return <FullPageSpinner />;
  if (user) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
}

function ProtectedRoute({children}: {children: ReactNode}) {
  const {user, loading} = useAuth();
  if (loading) return <FullPageSpinner />;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function WorkspaceRoute({children}: {children: ReactNode}) {
  const {businesses, loading} = useBusiness();
  if (loading) return <FullPageSpinner />;
  if (businesses.length === 0) {
    return <Navigate to="/onboarding" replace />;
  }
  return <AppShell>{children}</AppShell>;
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route
        path="/login"
        element={
          <PublicOnlyRoute>
            <AuthPage mode="login" />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/signup"
        element={
          <PublicOnlyRoute>
            <AuthPage mode="signup" />
          </PublicOnlyRoute>
        }
      />

      <Route
        path="/onboarding"
        element={
          <ProtectedRoute>
            <OnboardingPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <WorkspaceRoute>
              <DashboardPage />
            </WorkspaceRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/products"
        element={
          <ProtectedRoute>
            <WorkspaceRoute>
              <ProductsPage />
            </WorkspaceRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/products/:productId"
        element={
          <ProtectedRoute>
            <WorkspaceRoute>
              <ProductDetailPage />
            </WorkspaceRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/inventory"
        element={
          <ProtectedRoute>
            <WorkspaceRoute>
              <InventoryPage />
            </WorkspaceRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/services"
        element={
          <ProtectedRoute>
            <WorkspaceRoute>
              <ServicesPage />
            </WorkspaceRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/categories"
        element={
          <ProtectedRoute>
            <WorkspaceRoute>
              <CategoriesPage />
            </WorkspaceRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/settings"
        element={
          <ProtectedRoute>
            <WorkspaceRoute>
              <SettingsPage />
            </WorkspaceRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/profile"
        element={
          <ProtectedRoute>
            <WorkspaceRoute>
              <ProfilePage />
            </WorkspaceRoute>
          </ProtectedRoute>
        }
      />

      <Route
        path="/customers"
        element={
          <ProtectedRoute>
            <WorkspaceRoute>
              <CustomersPage />
            </WorkspaceRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/customers/:customerId"
        element={
          <ProtectedRoute>
            <WorkspaceRoute>
              <CustomerDetailPage />
            </WorkspaceRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/suppliers"
        element={
          <ProtectedRoute>
            <WorkspaceRoute>
              <SuppliersPage />
            </WorkspaceRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/suppliers/:supplierId"
        element={
          <ProtectedRoute>
            <WorkspaceRoute>
              <SupplierDetailPage />
            </WorkspaceRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/sales"
        element={
          <ProtectedRoute>
            <WorkspaceRoute>
              <SalesPage />
            </WorkspaceRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/sales/new"
        element={
          <ProtectedRoute>
            <WorkspaceRoute>
              <SaleFormPage />
            </WorkspaceRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/sales/:saleId"
        element={
          <ProtectedRoute>
            <WorkspaceRoute>
              <SaleDetailPage />
            </WorkspaceRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/sales/:saleId/edit"
        element={
          <ProtectedRoute>
            <WorkspaceRoute>
              <SaleFormPage />
            </WorkspaceRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/purchases"
        element={
          <ProtectedRoute>
            <WorkspaceRoute>
              <PurchasesPage />
            </WorkspaceRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/purchases/new"
        element={
          <ProtectedRoute>
            <WorkspaceRoute>
              <PurchaseFormPage />
            </WorkspaceRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/purchases/:purchaseId"
        element={
          <ProtectedRoute>
            <WorkspaceRoute>
              <PurchaseDetailPage />
            </WorkspaceRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/purchases/:purchaseId/edit"
        element={
          <ProtectedRoute>
            <WorkspaceRoute>
              <PurchaseFormPage />
            </WorkspaceRoute>
          </ProtectedRoute>
        }
      />

      <Route
        path="/expenses"
        element={
          <ProtectedRoute>
            <WorkspaceRoute>
              <ExpensesPage />
            </WorkspaceRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/staff"
        element={
          <ProtectedRoute>
            <WorkspaceRoute>
              <StaffPage />
            </WorkspaceRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/reports"
        element={
          <ProtectedRoute>
            <WorkspaceRoute>
              <ReportsPage key="pnl" initialTab="pnl" />
            </WorkspaceRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/gst-reports"
        element={
          <ProtectedRoute>
            <WorkspaceRoute>
              <ReportsPage key="gst" initialTab="gst" />
            </WorkspaceRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/intelligence"
        element={
          <ProtectedRoute>
            <WorkspaceRoute>
              <IntelligencePage />
            </WorkspaceRoute>
          </ProtectedRoute>
        }
      />

      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <BusinessProvider>
              <InventoryProvider>
                <Phase3Provider>
                  <Phase4Provider>
                    <BrowserRouter>
                      <AppRoutes />
                    </BrowserRouter>
                  </Phase4Provider>
                </Phase3Provider>
              </InventoryProvider>
            </BusinessProvider>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
