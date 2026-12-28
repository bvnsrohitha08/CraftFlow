import { useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronRight, LogOut, User, X } from 'lucide-react';
import { ROUTES } from '../../constants/routes';
import { useAuth } from '../../hooks/useAuth';
import { cn } from '../../utils/cn';
import { CraftFlowLogo } from '../common/CraftFlowLogo';
import { BotanicalCornerSprig } from '../common/BotanicalSprig';
import { IconButton } from '../ui';
import { TOP_NAV_STRUCTURE, isNavItemActive } from './navigationConfig';

/**
 * Responsive artistic slide-over mobile navigation drawer (< lg) triggered by the TopHeader hamburger.
 * Matches Master Reference 7: CraftFlow branding at top, subtle botanical corner accent,
 * grouped navigation with teal active pills, profile summary + sign-out, and original watercolor artwork below.
 */
export function MobileNavDrawer({
  isOpen = false,
  onClose,
  returnFocusRef = null,
  notificationBadge = 0,
  forcedActiveKey = null,
}) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, clearSession } = useAuth();
  const closeBtnRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const frameId = requestAnimationFrame(() => {
      closeBtnRef.current?.focus();
    });

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose?.();
        requestAnimationFrame(() => {
          returnFocusRef?.current?.focus();
        });
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(frameId);
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose, returnFocusRef]);

  if (!isOpen) return null;

  const handleClose = () => {
    onClose?.();
    requestAnimationFrame(() => {
      returnFocusRef?.current?.focus();
    });
  };

  const handleSignOut = () => {
    onClose?.();
    queryClient.clear();
    clearSession();
    navigate(ROUTES.SIGN_IN, { replace: true });
  };

  const directLinks = TOP_NAV_STRUCTURE.filter((entry) => entry.type === 'link');
  const groups = TOP_NAV_STRUCTURE.filter((entry) => entry.type === 'group');
  const displayName = String(user?.name || 'Artisan').trim();
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <div
      className="fixed inset-0 z-50 lg:hidden flex bg-brand-ink/35 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Mobile navigation menu"
      onClick={handleClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative h-full w-[296px] max-w-[calc(100vw-2rem)] bg-brand-card border-r border-brand-border shadow-elevated flex flex-col overflow-hidden"
      >
        {/* Subtle botanical top-right corner accent matching Reference 7 */}
        <div
          className="pointer-events-none absolute -top-2 -right-3 z-0 opacity-45 rotate-180"
          aria-hidden="true"
        >
          <BotanicalCornerSprig className="w-28 h-20" />
        </div>

        {/* Drawer Brand Header */}
        <div className="relative z-10 shrink-0 px-4 py-4 border-b border-brand-border/80 flex items-center justify-between gap-2 bg-gradient-to-b from-[#F4FAF7] to-transparent">
          <Link
            to={ROUTES.DASHBOARD}
            onClick={onClose}
            className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal rounded-lg"
          >
            <div className="flex items-center gap-2.5">
              <CraftFlowLogo size="sm" showText={false} />
              <div className="leading-tight">
                <span className="block font-display text-[20px] font-bold text-brand-ink tracking-tight">
                  CraftFlow
                </span>
                <span className="block text-[10.5px] font-medium text-brand-muted">
                  Artisan Business Workspace
                </span>
              </div>
            </div>
          </Link>
          <IconButton
            ref={closeBtnRef}
            icon={<X className="h-4 w-4" aria-hidden="true" />}
            label="Close navigation menu"
            onClick={handleClose}
            size="sm"
            className="bg-brand-card/90 border border-brand-border/70"
          />
        </div>

        {/* Scrollable Navigation + Profile + Lower Watercolor Artwork */}
        <div className="relative z-10 flex-1 min-h-0 overflow-y-auto cf-scrollbar flex flex-col justify-between">
          <nav
            aria-label="Mobile primary navigation"
            className="p-3.5 space-y-4"
          >
            {groups.map((group) => (
              <div key={group.key} className="space-y-1">
                <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-brand-muted">
                  {group.label}
                </p>
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = isNavItemActive(item, pathname, forcedActiveKey);
                    return (
                      <Link
                        key={item.key}
                        to={item.to}
                        onClick={onClose}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          'flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors',
                          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal',
                          active
                            ? 'bg-brand-teal text-white shadow-[0_3px_10px_rgba(40,125,120,0.22)]'
                            : 'text-brand-ink hover:bg-brand-mint-subtle'
                        )}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            className={cn(
                              'h-4 w-4 shrink-0',
                              active ? 'text-white' : 'text-brand-muted'
                            )}
                            aria-hidden="true"
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.showUnreadBadge && notificationBadge > 0 && (
                          <span
                            className={cn(
                              'inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold',
                              active
                                ? 'bg-white text-brand-teal'
                                : 'bg-[#E5836B] text-white'
                            )}
                          >
                            {notificationBadge > 99 ? '99+' : notificationBadge}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}

            <div className="space-y-1 pt-2 border-t border-brand-border/80">
              <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-brand-muted">
                Workspace
              </p>
              <div className="space-y-0.5">
                {directLinks.map((item) => {
                  const Icon = item.icon;
                  const active = isNavItemActive(item, pathname, forcedActiveKey);
                  return (
                    <Link
                      key={item.key}
                      to={item.to}
                      onClick={onClose}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal',
                        active
                          ? 'bg-brand-teal text-white shadow-[0_3px_10px_rgba(40,125,120,0.22)]'
                          : 'text-brand-ink hover:bg-brand-mint-subtle'
                      )}
                    >
                      <Icon
                        className={cn(
                          'h-4 w-4 shrink-0',
                          active ? 'text-white' : 'text-brand-muted'
                        )}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          </nav>

          {/* Profile Row, Sign Out & Lower Watercolor Craft Artwork (Reference 7) */}
          <div className="mt-2 pt-3 px-3.5 pb-4 border-t border-brand-border/80 space-y-2.5">
            {user && (
              <Link
                to={ROUTES.SETTINGS}
                onClick={onClose}
                className="flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl hover:bg-brand-bg transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="h-9 w-9 rounded-full bg-brand-teal text-white flex items-center justify-center text-sm font-semibold shrink-0">
                    {initial || <User className="h-4 w-4" aria-hidden="true" />}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-brand-ink truncate">
                      {displayName}
                    </p>
                    <p className="text-[11px] text-brand-muted truncate">
                      Studio Owner
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-brand-muted shrink-0" aria-hidden="true" />
              </Link>
            )}

            <button
              type="button"
              onClick={handleSignOut}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-semantic-error hover:bg-[#FEF2F2] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-semantic-error"
            >
              <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Sign Out</span>
            </button>

            <div
              className="pt-1 flex items-center justify-center pointer-events-none select-none"
              aria-hidden="true"
            >
              <img
                src="/images/artisan-studio-transparent.png"
                alt=""
                className="h-[108px] w-auto object-contain opacity-90"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
