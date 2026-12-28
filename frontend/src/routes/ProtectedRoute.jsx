import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { ROUTES } from '../constants/routes';
import { LoadingSpinner } from '../components/ui';

export function ProtectedRoute() {
  const { isAuthenticated, isHydrated, isCheckingAuth } = useAuth();

  if (!isHydrated || isCheckingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-brand-bg">
        <LoadingSpinner size="lg" label="Verifying workspace session..." />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to={ROUTES.SIGN_IN} replace />;
  }

  return <Outlet />;
}
