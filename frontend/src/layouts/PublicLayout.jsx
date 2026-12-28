import { Link, Outlet, useLocation } from 'react-router-dom';
import { ROUTES } from '../constants/routes';
import { useAuth } from '../hooks/useAuth';
import { CraftFlowLogo } from '../components/common/CraftFlowLogo';
import { Button } from '../components/ui';

export function PublicLayout() {
  const { pathname } = useLocation();
  const { isAuthenticated } = useAuth();
  const isHome = pathname === ROUTES.HOME;

  const isSignIn = pathname === ROUTES.SIGN_IN;

  return (
    <div className="min-h-[100dvh] w-full flex flex-col bg-brand-bg text-brand-ink relative isolate overflow-x-clip">
      {/* Fixed viewport-sized watercolor background shared with authenticated workspace */}
      <div className="cf-watercolor-wash" aria-hidden="true" />

      <header className="sticky top-0 z-30 w-full bg-brand-card/95 backdrop-blur-sm border-b border-brand-border shadow-[0_1px_6px_rgba(38,61,59,0.04)]">
        <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 h-16 flex items-center justify-between gap-2 sm:gap-4 min-w-0">
          <Link
            to={ROUTES.HOME}
            className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal rounded-lg shrink-0"
          >
            <CraftFlowLogo size="md" subtitle="Artisan Business Workspace" />
          </Link>

          {isHome && (
            <nav
              aria-label="Landing Navigation"
              className="hidden md:flex items-center gap-7 text-[14px] font-semibold text-brand-ink"
            >
              <a href="#features" className="hover:text-brand-teal transition-colors">
                Features
              </a>
              <a href="#how-it-works" className="hover:text-brand-teal transition-colors">
                How It Works
              </a>
              <a href="#about" className="hover:text-brand-teal transition-colors">
                About
              </a>
            </nav>
          )}

          <div className="flex items-center gap-2.5 shrink-0">
            {isAuthenticated ? (
              <Link to={ROUTES.DASHBOARD}>
                <Button variant="primary" size="sm">
                  Open Workspace
                </Button>
              </Link>
            ) : (
              <>
                <Link to={ROUTES.SIGN_IN}>
                  <Button variant={isSignIn ? 'secondary' : 'outline'} size="sm">
                    Sign In
                  </Button>
                </Link>
                <Link to={ROUTES.SIGN_UP}>
                  <Button variant="primary" size="sm">
                    Get Started
                  </Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>
      <main className="relative flex-1 flex flex-col min-w-0">
        <Outlet />
      </main>
    </div>
  );
}
