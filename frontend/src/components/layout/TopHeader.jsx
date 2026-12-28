import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown, LogOut, Menu, Settings, User } from 'lucide-react';
import { ROUTES } from '../../constants/routes';
import { useAuth } from '../../hooks/useAuth';
import { CraftFlowLogo } from '../common/CraftFlowLogo';
import { NotificationBellDropdown } from '../notifications/NotificationBellDropdown';
import { Dropdown, IconButton } from '../ui';
import { cn } from '../../utils/cn';
import {
  TOP_NAV_STRUCTURE,
  isNavGroupActive,
  isNavItemActive,
} from './navigationConfig';

const ROUTE_HEADER_CONTEXT = [
  {
    match: (path) => path === ROUTES.ORDER_NEW,
    title: 'Create Order',
    subtitle: 'Configure customer details, items, and schedule',
  },
  {
    match: (path) => path.startsWith(`${ROUTES.ORDERS}/`),
    title: 'Order Details',
    subtitle: 'Track items, approvals, production, and delivery',
  },
  {
    match: (path) => path.startsWith(ROUTES.ORDERS),
    title: 'Orders',
    subtitle: 'Manage and track all customer orders',
  },
  {
    match: (path) => path.startsWith(`${ROUTES.CUSTOMERS}/`),
    title: 'Customer Details',
    subtitle: 'View contact profile, saved delivery addresses, and order history',
  },
  {
    match: (path) => path.startsWith(ROUTES.CUSTOMERS),
    title: 'Customers',
    subtitle: 'Manage your customer directory and addresses',
  },
  {
    match: (path) => path === ROUTES.TEMPLATE_NEW,
    title: 'New Product Template',
    subtitle: 'Define a reusable customization structure for future orders',
  },
  {
    match: (path) =>
      path.startsWith(`${ROUTES.TEMPLATES}/`) && path.endsWith('/edit'),
    title: 'Edit Product Template',
    subtitle: 'Update customization fields without affecting past orders',
  },
  {
    match: (path) => path.startsWith(`${ROUTES.TEMPLATES}/`),
    title: 'Template Details',
    subtitle: 'Inspect customization fields, status, and interactive preview',
  },
  {
    match: (path) => path.startsWith(ROUTES.TEMPLATES),
    title: 'Product Templates',
    subtitle: 'Reusable product designs for custom orders',
  },
  {
    match: (path) => path.startsWith(ROUTES.PRODUCTION),
    title: 'Production Tracking',
    subtitle: 'Track item-level work progress',
  },
  {
    match: (path) => path.startsWith(ROUTES.CALENDAR),
    title: 'Studio Calendar',
    subtitle: 'Production, delivery, and order deadlines',
  },
  {
    match: (path) => path.startsWith(ROUTES.DELIVERIES),
    title: 'Deliveries & Fulfilment',
    subtitle: 'Manage dispatches and customer pickups',
  },
  {
    match: (path) => path.startsWith(ROUTES.FINANCES),
    title: 'Finances',
    subtitle: 'Track payments, expenses, and profits',
  },
  {
    match: (path) => path.startsWith(ROUTES.NOTIFICATIONS),
    title: 'Notifications',
    subtitle: 'Stay updated on orders and deadlines',
  },
  {
    match: (path) => path.startsWith(ROUTES.SETTINGS),
    title: 'Settings',
    subtitle: 'Manage your artisan account and business profile',
  },
];

const getTimeGreeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
};

const getFriendlyShortName = (fullName) => {
  const trimmed = String(fullName || '').trim();
  if (!trimmed) return 'Artisan';
  const firstToken = trimmed.split(/\s+/)[0];
  if (firstToken.length <= 16) return firstToken;
  return `${firstToken.slice(0, 15)}…`;
};

const resolveHeaderContext = (pathname, userName, greetingOverride) => {
  if (greetingOverride) {
    return {
      title: greetingOverride,
      subtitle: "Here's how your business is doing today.",
      isGreeting: true,
    };
  }

  if (pathname === ROUTES.DASHBOARD) {
    return {
      title: `${getTimeGreeting()}, ${getFriendlyShortName(userName)}!`,
      subtitle: "Here's how your business is doing today.",
      isGreeting: true,
    };
  }

  const matched = ROUTE_HEADER_CONTEXT.find((entry) => entry.match(pathname));
  if (matched) {
    return {
      title: matched.title,
      subtitle: matched.subtitle,
      isGreeting: false,
    };
  }

  return {
    title: 'CraftFlow Workspace',
    subtitle: 'Artisan Business Workspace',
    isGreeting: false,
  };
};

/**
 * Full-width page title & greeting banner rendered at the top of <main> above page content.
 * Preserves Dashboard greeting synchronization and per-route Playfair Display page headers.
 */
export function WorkspacePageBanner({ greetingOverride = null }) {
  const { user } = useAuth();
  const location = useLocation();
  const ctx = resolveHeaderContext(location.pathname, user?.name, greetingOverride);

  return (
    <div className="mb-4 sm:mb-5 min-w-0">
      <h1 className="font-display text-xl sm:text-2xl lg:text-[27px] font-bold text-brand-ink tracking-tight flex items-center gap-1.5 min-w-0">
        <span className="truncate">{ctx.title}</span>
        {ctx.isGreeting && (
          <span aria-hidden="true" className="text-lg sm:text-xl lg:text-2xl shrink-0">
            👋
          </span>
        )}
      </h1>
      <p className="text-xs sm:text-[13.5px] text-brand-muted mt-0.5 truncate">
        {ctx.subtitle}
      </p>
    </div>
  );
}

/**
 * Sticky horizontal top-navigation bar replacing the permanent left sidebar.
 * Left: Mobile menu button + CraftFlow logo.
 * Center: Overview (Dashboard, Notifications), Business (Customers, Templates, Orders),
 *         Operations (Production, Calendar, Deliveries), Finances, Settings.
 * Right: Notification bell dropdown + User profile dropdown.
 */
export function TopHeader({
  menuTriggerRef = null,
  onOpenMobileMenu,
  greetingOverride = null,
  showUnreadDot = false,
  notificationBadge = 0,
  forcedActiveKey = null,
}) {
  const { user, clearSession } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();

  const [openGroupKey, setOpenGroupKey] = useState(null);
  const navRef = useRef(null);

  // Close open nav dropdown on route change
  useEffect(() => {
    setOpenGroupKey(null);
  }, [location.pathname]);

  // Close open nav dropdown on outside click or Escape
  useEffect(() => {
    if (!openGroupKey) return undefined;
    const handlePointerDown = (e) => {
      if (navRef.current && !navRef.current.contains(e.target)) {
        setOpenGroupKey(null);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setOpenGroupKey(null);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openGroupKey]);

  const handleSignOut = () => {
    queryClient.clear();
    clearSession();
    navigate(ROUTES.SIGN_IN, { replace: true });
  };

  const shortName = getFriendlyShortName(user?.name);

  return (
    <header className="sticky top-0 z-30 w-full bg-brand-card/95 backdrop-blur-sm border-b border-brand-border shadow-[0_1px_6px_rgba(38,61,59,0.04)]">
      <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 h-16 flex items-center justify-between gap-2 sm:gap-4 min-w-0">
        {/* Left: Mobile Hamburger + CraftFlow Brand */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
          <IconButton
            ref={menuTriggerRef}
            icon={<Menu className="h-5 w-5" aria-hidden="true" />}
            label="Open navigation menu"
            onClick={onOpenMobileMenu}
            className="lg:hidden bg-brand-bg border border-brand-border shrink-0"
          />
          <Link
            to={ROUTES.DASHBOARD}
            className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal rounded-lg shrink-0"
          >
            <CraftFlowLogo size="md" subtitle="Artisan Business Workspace" />
          </Link>
        </div>

        {/* Center: Desktop Horizontal Primary Navigation */}
        <nav
          ref={navRef}
          aria-label="Primary Navigation"
          className="hidden lg:flex items-center gap-2 xl:gap-3 min-w-0"
        >
          {TOP_NAV_STRUCTURE.map((entry) => {
            const isActive = isNavGroupActive(
              entry,
              location.pathname,
              forcedActiveKey
            );

            if (entry.type === 'link') {
              return (
                <Link
                  key={entry.key}
                  to={entry.to}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    'inline-flex items-center px-4 py-1.5 rounded-full text-[14px] font-semibold transition-all duration-150 whitespace-nowrap',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal',
                    isActive
                      ? 'bg-brand-teal text-white shadow-[0_4px_12px_rgba(40,125,120,0.22)]'
                      : 'text-brand-ink hover:bg-brand-mint-subtle'
                  )}
                >
                  <span>{entry.label}</span>
                </Link>
              );
            }

            const isMenuOpen = openGroupKey === entry.key;
            const hasGroupUnread =
              entry.key === 'overview' && notificationBadge > 0;

            return (
              <div key={entry.key} className="relative">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={isMenuOpen}
                  onClick={() =>
                    setOpenGroupKey((prev) =>
                      prev === entry.key ? null : entry.key
                    )
                  }
                  className={cn(
                    'inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-[14px] font-semibold transition-all duration-150 whitespace-nowrap',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal',
                    isActive
                      ? 'bg-brand-teal text-white shadow-[0_4px_12px_rgba(40,125,120,0.22)]'
                      : isMenuOpen
                        ? 'bg-brand-mint-subtle text-brand-ink'
                        : 'text-brand-ink hover:bg-brand-mint-subtle'
                  )}
                >
                  <span>{entry.label}</span>
                  {hasGroupUnread && (
                    <span
                      className={cn(
                        'inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold leading-none',
                        isActive
                          ? 'bg-white text-brand-teal'
                          : 'bg-[#E5836B] text-white'
                      )}
                      aria-hidden="true"
                    >
                      {notificationBadge > 9 ? '9+' : notificationBadge}
                    </span>
                  )}
                  <ChevronDown
                    className={cn(
                      'h-3.5 w-3.5 transition-transform duration-150 shrink-0',
                      isActive ? 'text-white/90' : 'text-brand-muted',
                      isMenuOpen && 'rotate-180'
                    )}
                    aria-hidden="true"
                  />
                </button>

                {isMenuOpen && (
                  <div
                    role="menu"
                    aria-label={`${entry.label} menu`}
                    className="absolute left-0 top-full mt-2 w-64 rounded-2xl bg-brand-card border border-brand-border shadow-elevated p-1.5 z-40"
                  >
                    {entry.items.map((item) => {
                      const Icon = item.icon;
                      const itemActive = isNavItemActive(
                        item,
                        location.pathname,
                        forcedActiveKey
                      );
                      return (
                        <Link
                          key={item.key}
                          to={item.to}
                          role="menuitem"
                          aria-current={itemActive ? 'page' : undefined}
                          onClick={() => setOpenGroupKey(null)}
                          className={cn(
                            'flex items-start gap-3 px-3 py-2.5 rounded-xl transition-colors',
                            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal',
                            itemActive
                              ? 'bg-[#EAF5F1] text-brand-teal'
                              : 'text-brand-ink hover:bg-brand-bg'
                          )}
                        >
                          <span
                            className={cn(
                              'h-8 w-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5',
                              itemActive
                                ? 'bg-brand-teal text-white'
                                : 'bg-brand-subtle text-brand-muted'
                            )}
                          >
                            <Icon className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-2">
                              <span
                                className={cn(
                                  'text-xs font-semibold truncate',
                                  itemActive ? 'text-brand-teal' : 'text-brand-ink'
                                )}
                              >
                                {item.label}
                              </span>
                              {item.showUnreadBadge && notificationBadge > 0 && (
                                <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1.5 rounded-full text-[10px] font-bold bg-[#E5836B] text-white leading-none">
                                  {notificationBadge > 99 ? '99+' : notificationBadge}
                                </span>
                              )}
                            </span>
                            <span className="block text-[11px] text-brand-muted mt-0.5 leading-snug">
                              {item.description}
                            </span>
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Right: Notification Bell & User Profile Controls */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <NotificationBellDropdown
            isStaticPrototype={Boolean(greetingOverride)}
            staticUnreadDot={showUnreadDot}
          />

          <Dropdown
            header={
              user ? (
                <div className="max-w-[200px]">
                  <p className="text-xs font-semibold text-brand-ink truncate">
                    {user.name}
                  </p>
                  <p className="text-[11px] text-brand-muted truncate">
                    {user.email}
                  </p>
                </div>
              ) : null
            }
            trigger={
              <span className="inline-flex items-center gap-1.5 rounded-full py-1 pl-1 pr-1.5 hover:bg-brand-bg transition-colors">
                <span className="h-9 w-9 rounded-full bg-brand-teal text-white flex items-center justify-center text-sm font-semibold shadow-sm">
                  {shortName.charAt(0).toUpperCase() || (
                    <User className="h-4 w-4" aria-hidden="true" />
                  )}
                </span>
                <ChevronDown
                  className="h-3.5 w-3.5 text-brand-muted"
                  aria-hidden="true"
                />
              </span>
            }
            items={[
              {
                key: 'settings',
                label: 'Workspace Settings',
                icon: (
                  <Settings
                    className="h-4 w-4 text-brand-muted"
                    aria-hidden="true"
                  />
                ),
                onClick: () => navigate(ROUTES.SETTINGS),
              },
              { divider: true },
              {
                key: 'signout',
                label: 'Sign Out',
                tone: 'danger',
                icon: <LogOut className="h-4 w-4" aria-hidden="true" />,
                onClick: handleSignOut,
              },
            ]}
          />
        </div>
      </div>
    </header>
  );
}
