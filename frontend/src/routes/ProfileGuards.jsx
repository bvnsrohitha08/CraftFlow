import { Navigate, Outlet, useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { ROUTES } from '../constants/routes';
import { useAuth } from '../hooks/useAuth';
import { useArtisanProfile } from '../hooks/useArtisanProfile';
import { CraftFlowLogo } from '../components/common/CraftFlowLogo';
import { Button, ErrorState, LoadingSpinner } from '../components/ui';

function ProfileLoadingScreen({ label = 'Checking studio profile...' }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-brand-bg px-4">
      <LoadingSpinner size="lg" label={label} />
    </div>
  );
}

function ProfileVerificationErrorScreen({ error, onRetry }) {
  const { clearSession } = useAuth();
  const navigate = useNavigate();

  const handleSignOut = () => {
    clearSession();
    navigate(ROUTES.SIGN_IN, { replace: true });
  };

  return (
    <div className="min-h-screen bg-brand-bg flex flex-col items-center justify-center px-4 py-10">
      <div className="mb-6">
        <CraftFlowLogo size="md" />
      </div>
      <div className="w-full max-w-lg rounded-2xl bg-brand-card border border-brand-border shadow-card">
        <ErrorState
          title="Could not verify your studio profile"
          message={
            error?.message ||
            'Unable to reach CraftFlow server. Please check your connection and try again.'
          }
          onRetry={onRetry}
        />
        <div className="px-6 pb-5 flex justify-center">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleSignOut}
            leftIcon={<LogOut className="h-4 w-4" aria-hidden="true" />}
          >
            Sign Out
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * Allows access to /onboarding ONLY when authenticated and no ArtisanProfile exists yet (404).
 * Redirects to /dashboard if a business profile already exists.
 */
export function OnboardingOnlyRoute() {
  const { hasProfile, isLoadingProfile, isProfileError, profileError, refetchProfile } =
    useArtisanProfile();

  if (isLoadingProfile) {
    return <ProfileLoadingScreen label="Checking studio onboarding status..." />;
  }

  if (isProfileError) {
    return (
      <ProfileVerificationErrorScreen
        error={profileError}
        onRetry={() => void refetchProfile()}
      />
    );
  }

  if (hasProfile) {
    return <Navigate to={ROUTES.DASHBOARD} replace />;
  }

  return <Outlet />;
}

/**
 * Enforces completed business profile for all main workspace routes (/dashboard, /orders, etc.).
 * Redirects to /onboarding when the backend returns 404 (missing profile),
 * while surfacing network/server failures cleanly without false redirects.
 */
export function RequireArtisanProfileRoute() {
  const { hasProfile, isLoadingProfile, isProfileError, profileError, refetchProfile } =
    useArtisanProfile();

  if (isLoadingProfile) {
    return <ProfileLoadingScreen label="Loading your studio workspace..." />;
  }

  if (isProfileError) {
    return (
      <ProfileVerificationErrorScreen
        error={profileError}
        onRetry={() => void refetchProfile()}
      />
    );
  }

  if (!hasProfile) {
    return <Navigate to={ROUTES.ONBOARDING} replace />;
  }

  return <Outlet />;
}
