import { useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { ROUTES } from '../constants/routes';
import { useNotificationSummary } from '../hooks/useNotificationSummary';
import { TopHeader, WorkspacePageBanner } from '../components/layout/TopHeader';
import { MobileNavDrawer } from '../components/layout/MobileNavDrawer';

/**
 * Full-width authenticated workspace shell with sticky horizontal top navigation
 * and lighter #F8FCFA Modern Teal & Coral canvas.
 */
export function WorkspaceLayout({
  children = null,
  forcedActiveKey = null,
  notificationBadge = null,
  greetingOverride = null,
  showUnreadDot = false,
}) {
  const { pathname } = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuTriggerRef = useRef(null);

  const isStaticPrototype = notificationBadge !== null || Boolean(greetingOverride);
  const { unreadCount, hasUnread } = useNotificationSummary({
    enabled: !isStaticPrototype,
  });

  const effectiveBadge = notificationBadge !== null ? notificationBadge : unreadCount;
  const effectiveUnreadDot = isStaticPrototype ? showUnreadDot : hasUnread;

  // Dashboard renders its own ArtisticPageHeader with original watercolor craft artwork
  const showDefaultPageBanner = pathname !== ROUTES.DASHBOARD || Boolean(greetingOverride);

  return (
    <div className="min-h-[100dvh] w-full flex flex-col bg-brand-bg text-brand-ink relative isolate overflow-x-clip">
      {/* Fixed viewport-sized watercolor background shared with Dashboard */}
      <div className="cf-watercolor-wash" aria-hidden="true" />

      <TopHeader
        menuTriggerRef={mobileMenuTriggerRef}
        onOpenMobileMenu={() => setMobileMenuOpen(true)}
        greetingOverride={greetingOverride}
        showUnreadDot={effectiveUnreadDot}
        notificationBadge={effectiveBadge}
        forcedActiveKey={forcedActiveKey}
      />

      <MobileNavDrawer
        isOpen={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        returnFocusRef={mobileMenuTriggerRef}
        notificationBadge={effectiveBadge}
        forcedActiveKey={forcedActiveKey}
      />

      <main className="relative flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pt-3 sm:pt-4 pb-8 min-w-0">
        {showDefaultPageBanner && (
          <WorkspacePageBanner greetingOverride={greetingOverride} />
        )}
        {children || <Outlet />}
      </main>
    </div>
  );
}
