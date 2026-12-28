import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCheck,
  Clock,
  CreditCard,
  ExternalLink,
  MapPin,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { ROUTES } from '../../constants/routes';
import {
  NOTIFICATION_PRIORITY_LABELS,
  formatNotificationRelativeTime,
  getNotificationTargets,
} from '../../services/notificationService';
import {
  useMarkAllNotificationsReadMutation,
  useMarkNotificationReadMutation,
  useNotificationSummary,
  useRecentUnreadNotifications,
} from '../../hooks/useNotifications';
import { Button, Skeleton } from '../ui';
import { cn } from '../../utils/cn';

function CompactCategoryIcon({ type }) {
  const Icon =
    type === 'ORDER_OVERDUE'
      ? AlertTriangle
      : type === 'PAYMENT_OVERDUE'
        ? CreditCard
        : type === 'PAYMENT_DEADLINE'
          ? Wallet
          : type === 'CUSTOMER_PICKUP'
            ? MapPin
            : Clock;

  const tone =
    type === 'ORDER_OVERDUE' || type === 'PAYMENT_OVERDUE'
      ? 'bg-[#FDEDEC] text-[#B02A1E]'
      : type === 'PAYMENT_DEADLINE'
        ? 'bg-[#FCEBE5] text-[#B8442F]'
        : type === 'CUSTOMER_PICKUP'
          ? 'bg-[#FEF6E6] text-[#9A5409]'
          : 'bg-[#EBF6F3] text-brand-teal';

  return (
    <span
      className={cn(
        'h-8 w-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5',
        tone
      )}
      aria-hidden="true"
    >
      <Icon className="h-4 w-4" />
    </span>
  );
}

/**
 * Header notification bell with live unread count and responsive recent-unread dropdown.
 * Shares the exact same owner-scoped React Query cache as Sidebar and /notifications.
 */
export function NotificationBellDropdown({
  isStaticPrototype = false,
  staticUnreadDot = false,
}) {
  const navigate = useNavigate();
  const containerRef = useRef(null);
  const [isOpen, setIsOpen] = useState(false);
  const [markingId, setMarkingId] = useState(null);

  const { unreadCount, hasUnread } = useNotificationSummary({
    enabled: !isStaticPrototype,
  });

  const {
    notifications: recentUnread,
    isLoading: isLoadingRecent,
    isError: isRecentError,
    refetch: refetchRecent,
  } = useRecentUnreadNotifications({
    limit: 6,
    enabled: !isStaticPrototype && isOpen,
  });

  const markReadMutation = useMarkNotificationReadMutation();
  const markAllReadMutation = useMarkAllNotificationsReadMutation();

  useEffect(() => {
    if (!isOpen) return undefined;
    const handlePointerDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const effectiveUnreadCount = isStaticPrototype ? (staticUnreadDot ? 1 : 0) : unreadCount;
  const effectiveHasUnread = isStaticPrototype ? staticUnreadDot : hasUnread;

  const handleToggle = () => {
    if (isStaticPrototype) {
      navigate(ROUTES.NOTIFICATIONS);
      return;
    }
    setIsOpen((prev) => !prev);
  };

  const handleMarkSingleRead = async (e, notificationId) => {
    e.stopPropagation();
    if (markingId === notificationId || markReadMutation.isPending) return;
    setMarkingId(notificationId);
    try {
      await markReadMutation.mutateAsync(notificationId);
    } catch (err) {
      toast.error(err?.message || 'Unable to mark notification as read.');
    } finally {
      setMarkingId(null);
    }
  };

  const handleMarkAllRead = async () => {
    if (effectiveUnreadCount === 0 || markAllReadMutation.isPending) return;
    try {
      await markAllReadMutation.mutateAsync();
      toast.success('All unread notifications marked as read.');
    } catch (err) {
      toast.error(err?.message || 'Unable to mark all notifications as read.');
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label={
          effectiveUnreadCount > 0
            ? `Notifications (${effectiveUnreadCount} unread)`
            : 'Notifications'
        }
        className="relative inline-flex items-center justify-center h-9 w-9 rounded-full bg-brand-card border border-brand-border text-brand-ink hover:bg-brand-mint-subtle transition-colors shadow-[0_1px_4px_rgba(38,61,59,0.04)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal"
      >
        <Bell className="h-[17px] w-[17px]" strokeWidth={1.9} aria-hidden="true" />
        {effectiveHasUnread && (
          <span
            className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#E5836B] text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-white leading-none"
            aria-hidden="true"
          >
            {effectiveUnreadCount > 9 ? '9+' : effectiveUnreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Recent notifications"
          className="fixed left-3 right-3 top-[4.25rem] sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96 z-40 rounded-2xl bg-brand-card border border-brand-border shadow-elevated overflow-hidden flex flex-col max-h-[calc(100dvh-5.25rem)]"
        >
          {/* Dropdown Header */}
          <div className="px-4 py-3 border-b border-brand-border flex items-center justify-between gap-2 bg-brand-bg/50">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="font-display text-sm font-bold text-brand-ink">
                Notifications
              </h3>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#FCEBE5] text-[#B8442F]">
                {effectiveUnreadCount} unread
              </span>
            </div>
            {effectiveUnreadCount > 0 && (
              <button
                type="button"
                disabled={markAllReadMutation.isPending}
                onClick={() => void handleMarkAllRead()}
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-teal hover:underline disabled:opacity-50 shrink-0"
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Mark all read</span>
              </button>
            )}
          </div>

          {/* Dropdown Body */}
          <div className="flex-1 min-h-0 overflow-y-auto cf-scrollbar divide-y divide-brand-border/70">
            {isLoadingRecent ? (
              <div className="p-3.5 space-y-2.5">
                <Skeleton className="h-14 rounded-xl" />
                <Skeleton className="h-14 rounded-xl" />
              </div>
            ) : isRecentError ? (
              <div className="p-4 text-center space-y-2 text-xs">
                <p className="text-[#B02A1E] font-medium">
                  Could not load recent notifications.
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => void refetchRecent()}
                >
                  Retry
                </Button>
              </div>
            ) : recentUnread.length === 0 ? (
              <div className="p-6 text-center space-y-1.5">
                <p className="text-sm font-semibold text-brand-ink">
                  You&apos;re all caught up
                </p>
                <p className="text-xs text-brand-secondary">
                  No unread studio reminders right now.
                </p>
              </div>
            ) : (
              recentUnread.map((n) => {
                const targets = getNotificationTargets(n);
                const priorityLabel =
                  NOTIFICATION_PRIORITY_LABELS[n.priority] || n.priority;
                return (
                  <div
                    key={n.id}
                    className="p-3.5 hover:bg-brand-bg/50 transition-colors flex items-start gap-2.5 min-w-0"
                  >
                    <CompactCategoryIcon type={n.type} />
                    <div className="min-w-0 flex-1 space-y-1 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-brand-ink leading-snug break-words">
                          {n.title}
                        </p>
                        <span className="text-[10px] text-brand-secondary shrink-0">
                          {formatNotificationRelativeTime(n.createdAt)}
                        </span>
                      </div>
                      <p className="text-brand-secondary line-clamp-2 break-words">
                        {n.message}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-brand-secondary">
                          Priority: {priorityLabel}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={markingId === n.id || markReadMutation.isPending}
                            onClick={(e) => void handleMarkSingleRead(e, n.id)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-secondary hover:text-brand-ink disabled:opacity-50"
                          >
                            <Check className="h-3 w-3" aria-hidden="true" />
                            <span>Mark read</span>
                          </button>
                          {targets.primary && (
                            <Link
                              to={targets.primary.to}
                              state={targets.primary.state}
                              onClick={() => setIsOpen(false)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-teal hover:underline"
                            >
                              <span>{targets.primary.label}</span>
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </Link>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Dropdown Footer */}
          <div className="px-4 py-2.5 border-t border-brand-border bg-brand-bg/60">
            <Link
              to={ROUTES.NOTIFICATIONS}
              onClick={() => setIsOpen(false)}
              className="block w-full text-center text-xs font-semibold text-brand-teal hover:underline py-1"
            >
              View All Notifications
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
