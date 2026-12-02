import {type ReactNode} from 'react';
import {BrowserRouter, Navigate, Route, Routes} from 'react-router-dom';
import {Loader2} from 'lucide-react';
import {isSupabaseConfigured} from './lib/supabase';
import {ThemeProvider} from './contexts/ThemeContext';
import {ToastProvider} from './contexts/ToastContext';
import {AuthProvider, useAuth} from './contexts/AuthContext';
import {BusinessProvider, useBusiness} from './contexts/BusinessContext';
import {AppShell} from './components/AppShell';
import {SetupRequiredPage} from './pages/SetupRequiredPage';
import {AuthPage} from './pages/AuthPage';
import {ResetPasswordPage} from './pages/ResetPasswordPage';
import {OnboardingPage} from './pages/OnboardingPage';
import {DashboardPage} from './pages/DashboardPage';
import {SettingsPage} from './pages/SettingsPage';
import {ProfilePage} from './pages/ProfilePage';

function FullPageSpinner() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-300">
      <div className="flex items-center gap-2.5 text-sm font-medium">
        <Loader2 className="h-5 w-5 animate-spin text-indigo-600 dark:text-indigo-400" />
        <span>Loading workspace…</span>
      </div>
    </div>
  );
}

function PublicOnlyRoute({children}: {children: ReactNode}) {
  const {user, loading, isRecoveryMode} = useAuth();
  if (loading) return <FullPageSpinner />;
  if (user && !isRecoveryMode) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
}

function ProtectedRoute({children}: {children: ReactNode}) {
  const {user, loading, isRecoveryMode} = useAuth();
  if (loading) return <FullPageSpinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (isRecoveryMode) return <Navigate to="/reset-password" replace />;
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
  if (!isSupabaseConfigured) {
    return <SetupRequiredPage />;
  }

  return (
    <Routes>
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
        path="/forgot-password"
        element={
          <PublicOnlyRoute>
            <AuthPage mode="forgot" />
          </PublicOnlyRoute>
        }
      />
      <Route path="/reset-password" element={<ResetPasswordPage />} />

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

      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BusinessProvider>
            <BrowserRouter>
              <AppRoutes />
            </BrowserRouter>
          </BusinessProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
