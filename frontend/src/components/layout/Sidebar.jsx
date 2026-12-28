import { useEffect, useRef } from 'react';
import { NavLink } from 'react-router-dom';
import {
  Bell,
  Calendar,
  Home,
  Layers,
  Settings,
  ShoppingBag,
  Truck,
  Users,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { ROUTES } from '../../constants/routes';
import { cn } from '../../utils/cn';
import { CraftFlowLogo } from '../common/CraftFlowLogo';
import { IconButton } from '../ui';

const PRIMARY_NAV_ITEMS = [
  { key: 'dashboard', to: ROUTES.DASHBOARD, label: 'Dashboard', icon: Home, end: true },
  { key: 'orders', to: ROUTES.ORDERS, label: 'Orders', icon: ShoppingBag, end: false },
  { key: 'customers', to: ROUTES.CUSTOMERS, label: 'Customers', icon: Users, end: false },
  { key: 'templates', to: ROUTES.TEMPLATES, label: 'Product Templates', icon: Layers, end: false },
  { key: 'production', to: ROUTES.PRODUCTION, label: 'Production', icon: Wrench, end: false },
  { key: 'calendar', to: ROUTES.CALENDAR, label: 'Calendar', icon: Calendar, end: false },
  { key: 'deliveries', to: ROUTES.DELIVERIES, label: 'Deliveries', icon: Truck, end: false },
  { key: 'finances', to: ROUTES.FINANCES, label: 'Finances', icon: Wallet, end: false },
  { key: 'notifications', to: ROUTES.NOTIFICATIONS, label: 'Notifications', icon: Bell, end: false },
];

export function Sidebar({
  isOpenMobile = false,
  onCloseMobile,
  returnFocusRef = null,
  notificationBadge = null,
  forcedActiveKey = null,
}) {
  const closeButtonRef = useRef(null);

  useEffect(() => {
    if (!isOpenMobile) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const frameId = requestAnimationFrame(() => {
      closeButtonRef.current?.focus();
    });

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseMobile?.();
        requestAnimationFrame(() => {
          returnFocusRef?.current?.focus();
        });
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(frameId);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpenMobile, onCloseMobile, returnFocusRef]);

  const handleCloseClick = () => {
    onCloseMobile?.();
    requestAnimationFrame(() => {
      returnFocusRef?.current?.focus();
    });
  };

  const renderNavLink = (item) => {
    const Icon = item.icon;
    const isNotification = item.key === 'notifications';

    return (
      <NavLink
        key={item.to}
        to={item.to}
        end={Boolean(item.end)}
        onClick={() => onCloseMobile?.()}
        className={({ isActive }) => {
          const active = forcedActiveKey ? forcedActiveKey === item.key : isActive;
          return cn(
            'flex items-center justify-between gap-2.5 px-3.5 py-2 rounded-xl text-[13.5px] font-medium transition-all duration-150',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal',
            active
              ? 'bg-brand-teal text-white shadow-[0_4px_12px_rgba(40,125,120,0.22)]'
              : 'text-brand-ink hover:bg-[#E7F3EF]'
          );
        }}
      >
        {({ isActive }) => {
          const active = forcedActiveKey ? forcedActiveKey === item.key : isActive;
          return (
            <>
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={cn(
                    'h-[17px] w-[17px] shrink-0',
                    active ? 'text-white' : 'text-[#4F6863]'
                  )}
                  strokeWidth={1.85}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </span>
              {isNotification &&
                notificationBadge !== null &&
                notificationBadge > 0 && (
                  <span
                    className={cn(
                      'inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold',
                      active
                        ? 'bg-white text-brand-teal'
                        : 'bg-[#E5836B] text-white'
                    )}
                  >
                    {notificationBadge}
                  </span>
                )}
            </>
          );
        }}
      </NavLink>
    );
  };

  const buildSidebarShell = (isDrawer = false) => (
    <aside className="flex flex-col h-full w-[236px] shrink-0 bg-gradient-to-b from-[#EFF8F5] via-[#E9F5F1] to-[#E3F1EC] border-r border-brand-border relative overflow-hidden">
      {/* Stationary Branding Top */}
      <div className="shrink-0 px-4 pt-4 pb-3 flex items-center justify-between">
        <NavLink
          to={ROUTES.DASHBOARD}
          onClick={() => onCloseMobile?.()}
          className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal rounded-lg"
        >
          <CraftFlowLogo />
        </NavLink>
        {isDrawer && onCloseMobile && (
          <IconButton
            ref={closeButtonRef}
            icon={<X className="h-4 w-4" aria-hidden="true" />}
            label="Close navigation menu"
            onClick={handleCloseClick}
            className="lg:hidden"
          />
        )}
      </div>

      {/* Navigation area — fits cleanly without scrollbar on normal screens; scrolls only when zoomed/short */}
      <div className="flex-1 min-h-0 px-4 pb-1.5 overflow-y-auto cf-scrollbar">
        <nav aria-label="Primary Sidebar Navigation" className="space-y-0.5">
          {PRIMARY_NAV_ITEMS.map(renderNavLink)}
          <div className="pt-2.5">
            {renderNavLink({
              key: 'settings',
              to: ROUTES.SETTINGS,
              label: 'Settings',
              icon: Settings,
              end: false,
            })}
          </div>
        </nav>
      </div>

      {/* Tactile artisan studio illustration anchored at sidebar bottom */}
      <div
        className="shrink-0 px-2 pb-1 pt-0 pointer-events-none select-none"
        aria-hidden="true"
      >
        <img
          src="/images/artisan-studio-sidebar.jpg"
          alt=""
          style={{
            WebkitMaskImage:
              'radial-gradient(ellipse 68% 72% at 50% 60%, black 38%, transparent 82%)',
            maskImage:
              'radial-gradient(ellipse 68% 72% at 50% 60%, black 38%, transparent 82%)',
          }}
          className="w-full max-h-[124px] object-contain mx-auto mix-blend-multiply brightness-[1.03] contrast-[1.03]"
        />
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:flex h-full shrink-0">{buildSidebarShell(false)}</div>

      {isOpenMobile && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex bg-brand-ink/35 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label="Workspace navigation"
          onClick={handleCloseClick}
        >
          <div onClick={(e) => e.stopPropagation()} className="h-full">
            {buildSidebarShell(true)}
          </div>
        </div>
      )}
    </>
  );
}
