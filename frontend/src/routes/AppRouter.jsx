import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import {
  Bell,
  Calendar,
  Layers,
  Home,
  Settings,
  ShoppingBag,
  Truck,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react';
import { ROUTES } from '../constants/routes';
import { PublicLayout } from '../layouts/PublicLayout';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout';
import { ProtectedRoute } from './ProtectedRoute';
import {
  OnboardingOnlyRoute,
  RequireArtisanProfileRoute,
} from './ProfileGuards';
import { PlaceholderView } from '../components/common/PlaceholderView';
import { LoadingSpinner } from '../components/ui';
import { HomePage } from '../pages/public/HomePage';
import { SignInPage } from '../pages/auth/SignInPage';
import { SignUpPage } from '../pages/auth/SignUpPage';
import { OnboardingPage } from '../pages/onboarding/OnboardingPage';
import { DashboardPage } from '../pages/dashboard/DashboardPage';
import { CustomersPage } from '../pages/customers/CustomersPage';
import { CustomerDetailPage } from '../pages/customers/CustomerDetailPage';
import { TemplatesPage } from '../pages/templates/TemplatesPage';
import { TemplateBuilderPage } from '../pages/templates/TemplateBuilderPage';
import { TemplateDetailPage } from '../pages/templates/TemplateDetailPage';
import { OrdersPage } from '../pages/orders/OrdersPage';
import { CreateOrderPage } from '../pages/orders/CreateOrderPage';
import { OrderDetailPage } from '../pages/orders/OrderDetailPage';
import { ProductionPage } from '../pages/production/ProductionPage';
import { CalendarPage } from '../pages/calendar/CalendarPage';
import { DeliveriesPage } from '../pages/deliveries/DeliveriesPage';
import { FinancesPage } from '../pages/finances/FinancesPage';
import { NotificationsPage } from '../pages/notifications/NotificationsPage';
import { SettingsPage } from '../pages/settings/SettingsPage';

const DesignSystemPreviewPage = import.meta.env.DEV
  ? lazy(() =>
      import('../pages/dev/DesignSystemPreviewPage').then((m) => ({
        default: m.DesignSystemPreviewPage,
      }))
    )
  : null;

const DashboardPreviewPage = import.meta.env.DEV
  ? lazy(() => import('../pages/dev/DashboardPreviewPage'))
  : null;

const LayoutScrollTestPage = import.meta.env.DEV
  ? lazy(() => import('../pages/dev/LayoutScrollTestPage'))
  : null;

const DevFallback = () => (
  <div className="min-h-screen flex items-center justify-center bg-brand-bg">
    <LoadingSpinner size="lg" label="Loading dev preview..." />
  </div>
);

export function AppRouter() {
  return (
    <Routes>
      {/* Public routes */}
      <Route element={<PublicLayout />}>
        <Route path={ROUTES.HOME} element={<HomePage />} />
        <Route path={ROUTES.SIGN_IN} element={<SignInPage />} />
        <Route path={ROUTES.SIGN_UP} element={<SignUpPage />} />
        {import.meta.env.DEV && DesignSystemPreviewPage && (
          <Route
            path={ROUTES.DESIGN_SYSTEM_PREVIEW}
            element={
              <Suspense fallback={<DevFallback />}>
                <DesignSystemPreviewPage />
              </Suspense>
            }
          />
        )}
      </Route>

      {/* Development-only dashboard visual prototype (excluded from production bundles) */}
      {import.meta.env.DEV && DashboardPreviewPage && (
        <Route
          path={ROUTES.DASHBOARD_PREVIEW}
          element={
            <Suspense fallback={<DevFallback />}>
              <DashboardPreviewPage />
            </Suspense>
          }
        />
      )}

      {import.meta.env.DEV && LayoutScrollTestPage && (
        <Route
          path="/__layout-scroll-test"
          element={
            <Suspense fallback={<DevFallback />}>
              <LayoutScrollTestPage />
            </Suspense>
          }
        />
      )}

      {/* Protected artisan OWNER routes */}
      <Route element={<ProtectedRoute />}>
        <Route element={<OnboardingOnlyRoute />}>
          <Route path={ROUTES.ONBOARDING} element={<OnboardingPage />} />
        </Route>

        <Route element={<RequireArtisanProfileRoute />}>
          {/* The Dashboard supplies its own full-width authenticated workspace shell. */}
          <Route path={ROUTES.DASHBOARD} element={<DashboardPage />} />
          {/* Old review bookmarks now lead to the same real Dashboard. */}
          <Route path={ROUTES.DASHBOARD_REDESIGN} element={<Navigate to={ROUTES.DASHBOARD} replace />} />
          <Route element={<WorkspaceLayout />}>
            <Route path={ROUTES.ORDERS} element={<OrdersPage />} />
            <Route path={ROUTES.ORDER_NEW} element={<CreateOrderPage />} />
            <Route path={ROUTES.ORDER_DETAIL} element={<OrderDetailPage />} />
          <Route path={ROUTES.CUSTOMERS} element={<CustomersPage />} />
          <Route path={ROUTES.CUSTOMER_DETAIL} element={<CustomerDetailPage />} />
          <Route path={ROUTES.TEMPLATES} element={<TemplatesPage />} />
          <Route path={ROUTES.TEMPLATE_NEW} element={<TemplateBuilderPage />} />
          <Route path={ROUTES.TEMPLATE_EDIT} element={<TemplateBuilderPage />} />
          <Route path={ROUTES.TEMPLATE_DETAIL} element={<TemplateDetailPage />} />
          <Route path={ROUTES.PRODUCTION} element={<ProductionPage />} />
          <Route path={ROUTES.DELIVERIES} element={<DeliveriesPage />} />
          <Route path={ROUTES.FINANCES} element={<FinancesPage />} />
          <Route path={ROUTES.CALENDAR} element={<CalendarPage />} />
          <Route path={ROUTES.NOTIFICATIONS} element={<NotificationsPage />} />
          <Route path={ROUTES.SETTINGS} element={<SettingsPage />} />
          </Route>
        </Route>
      </Route>

      {/* Fallback */}
      <Route path="*" element={<Navigate to={ROUTES.HOME} replace />} />
    </Routes>
  );
}
