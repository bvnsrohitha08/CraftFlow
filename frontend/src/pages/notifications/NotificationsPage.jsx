import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  BellOff,
  Calendar,
  Check,
  CheckCheck,
  Clock,
  CreditCard,
  ExternalLink,
  MapPin,
  ShieldAlert,
  Wallet,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  NOTIFICATION_PRIORITY_LABELS,
  NOTIFICATION_PRIORITY_OPTIONS,
  NOTIFICATION_READ_FILTER_OPTIONS,
  NOTIFICATION_RESOLUTION_FILTER_OPTIONS,
  NOTIFICATION_TYPE_LABELS,
  NOTIFICATION_TYPE_OPTIONS,
  extractOrderRefFromNotification,
  formatNotificationFullTimestamp,
  formatNotificationRelativeTime,
  getNotificationDateGroup,
  getNotificationTargets,
} from '../../services/notificationService';
import {
  useMarkAllNotificationsReadMutation,
  useMarkNotificationReadMutation,
  useNotificationSummary,
  useNotificationsList,
} from '../../hooks/useNotifications';
import { formatDate } from '../../utils/formatters';
import {
  Button,
  EmptyState,
  ErrorState,
  Pagination,
  SearchInput,
  Select,
  Skeleton,
  StatusBadge,
} from '../../components/ui';
import { cn } from '../../utils/cn';

const PAGE_SIZE = 8;
const DATE_GROUP_ORDER = ['Today', 'Yesterday', 'Earlier'];

const PRIORITY_BADGE_STYLES = {
  URGENT: 'bg-[#FDEDEC] text-[#B02A1E] border-[#F4C2BD]',
  HIGH: 'bg-[#FCEBE5] text-[#B8442F] border-[#F5C4B6]',
  MEDIUM: 'bg-[#FEF6E6] text-[#9A5409] border-[#F5D6A7]',
  LOW: 'bg-[#EEF4F2] text-[#4B5E59] border-brand-border',
};

function CategoryIcon({ type, isResolved }) {
  const baseClass = isResolved
    ? 'bg-[#EEF2F1] text-brand-secondary'
    : type === 'ORDER_OVERDUE' || type === 'PAYMENT_OVERDUE'
      ? 'bg-[#FDEDEC] text-[#B02A1E]'
      : type === 'PAYMENT_DEADLINE'
        ? 'bg-[#FCEBE5] text-[#B8442F]'
        : type === 'CUSTOMER_PICKUP'
          ? 'bg-[#FEF6E6] text-[#9A5409]'
          : 'bg-[#EBF6F3] text-brand-teal';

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

  return (
    <span
      className={cn(
        'h-10 w-10 rounded-xl flex items-center justify-center shrink-0',
        baseClass
      )}
      aria-hidden="true"
    >
      <Icon className="h-5 w-5" />
    </span>
  );
}

function NotificationsSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading notifications inbox">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
      </div>
      <Skeleton className="h-24 rounded-2xl" />
      <Skeleton className="h-32 rounded-2xl" />
      <Skeleton className="h-32 rounded-2xl" />
    </div>
  );
}

export function NotificationsPage() {
  const [searchTerm, setSearchTerm] = useState('');
  const [readFilter, setReadFilter] = useState('ALL');
  const [resolutionFilter, setResolutionFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [page, setPage] = useState(1);
  const [markingId, setMarkingId] = useState(null);

  const {
    summary,
    unreadCount,
    isLoadingSummary,
    isError: isSummaryError,
    error: summaryError,
    refetch: refetchSummary,
  } = useNotificationSummary();

  // Fetch owner-wide total count across complete dataset (unfiltered)
  const { pagination: allPagination } = useNotificationsList({ page: 1, limit: 1 });

  // Server-filtered list query (up to 100 items per backend max limit) for accurate full-dataset search & grouping
  const backendFilters = useMemo(() => {
    const f = { page: 1, limit: 100 };
    if (readFilter === 'UNREAD') f.isRead = false;
    else if (readFilter === 'READ') f.isRead = true;
    if (resolutionFilter === 'ACTIVE') f.isResolved = false;
    else if (resolutionFilter === 'RESOLVED') f.isResolved = true;
    if (typeFilter) f.type = typeFilter;
    if (priorityFilter) f.priority = priorityFilter;
    return f;
  }, [readFilter, resolutionFilter, typeFilter, priorityFilter]);

  const {
    notifications,
    pagination,
    isLoading: isLoadingList,
    isFetching: isFetchingList,
    isError: isListError,
    error: listError,
    refetch: refetchList,
  } = useNotificationsList(backendFilters);

  const markReadMutation = useMarkNotificationReadMutation();
  const markAllReadMutation = useMarkAllNotificationsReadMutation();

  const normalizedSearch = searchTerm.trim().toLowerCase();

  // Apply search across title, message, type label, and order reference (newest-first preserved from backend)
  const filteredNotifications = useMemo(() => {
    if (!normalizedSearch) return notifications;
    return notifications.filter((n) => {
      const haystack = [
        n.title,
        n.message,
        NOTIFICATION_TYPE_LABELS[n.type] || n.type,
        NOTIFICATION_PRIORITY_LABELS[n.priority] || n.priority,
        n.resolutionReason,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedSearch);
    });
  }, [notifications, normalizedSearch]);

  const totalMatching = filteredNotifications.length;
  const totalPages = Math.max(1, Math.ceil(totalMatching / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  const pagedNotifications = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredNotifications.slice(start, start + PAGE_SIZE);
  }, [filteredNotifications, safePage]);

  // Group current page's notifications by Today / Yesterday / Earlier in studio timezone
  const groupedNotifications = useMemo(() => {
    const map = new Map();
    for (const label of DATE_GROUP_ORDER) map.set(label, []);
    for (const n of pagedNotifications) {
      const grp = getNotificationDateGroup(n.createdAt);
      map.get(grp).push(n);
    }
    return DATE_GROUP_ORDER.map((label) => ({
      label,
      items: map.get(label),
    })).filter((g) => g.items.length > 0);
  }, [pagedNotifications]);

  const totalActionNeeded = useMemo(() => {
    if (!summary) return 0;
    return (
      (summary.orderDeadlineCount || 0) +
      (summary.overdueOrderCount || 0) +
      (summary.paymentDeadlineCount || 0) +
      (summary.overduePaymentCount || 0) +
      (summary.pickupReminderCount || 0)
    );
  }, [summary]);

  const hasActiveFilters = Boolean(
    searchTerm.trim() ||
      readFilter !== 'ALL' ||
      resolutionFilter !== 'ALL' ||
      typeFilter ||
      priorityFilter
  );

  const handleClearFilters = () => {
    setSearchTerm('');
    setReadFilter('ALL');
    setResolutionFilter('ALL');
    setTypeFilter('');
    setPriorityFilter('');
    setPage(1);
  };

  const handleMarkSingleRead = async (notificationId) => {
    if (markingId === notificationId || markReadMutation.isPending) return;
    setMarkingId(notificationId);
    try {
      await markReadMutation.mutateAsync(notificationId);
      toast.success('Notification marked as read.');
    } catch (err) {
      toast.error(err?.message || 'Unable to mark notification as read.');
    } finally {
      setMarkingId(null);
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || markAllReadMutation.isPending) return;
    try {
      const result = await markAllReadMutation.mutateAsync();
      const count = result?.modifiedCount ?? unreadCount;
      toast.success(
        count > 0
          ? `Marked ${count} ${count === 1 ? 'notification' : 'notifications'} as read.`
          : 'All notifications are already read.'
      );
    } catch (err) {
      toast.error(err?.message || 'Unable to mark all notifications as read.');
    }
  };

  if ((isLoadingSummary && !summary) || (isLoadingList && notifications.length === 0)) {
    return <NotificationsSkeleton />;
  }

  if ((isSummaryError && !summary) || (isListError && notifications.length === 0)) {
    return (
      <div className="bg-brand-card rounded-2xl border border-brand-border shadow-card">
        <ErrorState
          title="Unable to load Notifications"
          message={
            listError?.message ||
            summaryError?.message ||
            'Could not retrieve studio notifications.'
          }
          onRetry={() => {
            void refetchSummary();
            void refetchList();
          }}
        />
      </div>
    );
  }

  const totalNotificationsCount = allPagination?.total ?? pagination?.total ?? notifications.length;

  return (
    <div className="space-y-5 min-w-0 max-w-full overflow-x-hidden">
      {/* Row 1: 4 Owner-Wide Overview KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={handleClearFilters}
          className={cn(
            'text-left rounded-2xl border p-4 transition-all cursor-pointer bg-brand-card shadow-card hover:border-brand-teal/50 min-w-0',
            !hasActiveFilters
              ? 'border-brand-teal ring-2 ring-brand-teal/20 bg-[#FAFDFC]'
              : 'border-brand-border'
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-brand-secondary">
                Total Notifications
              </p>
              <p className="font-display text-2xl sm:text-3xl font-bold text-brand-ink mt-1">
                {totalNotificationsCount}
              </p>
            </div>
            <span className="h-10 w-10 rounded-xl bg-[#EBF6F3] text-brand-teal flex items-center justify-center shrink-0">
              <Bell className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <p className="text-xs text-brand-secondary mt-2">
            All recorded studio reminders &amp; history
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setReadFilter((prev) => (prev === 'UNREAD' ? 'ALL' : 'UNREAD'));
            setPage(1);
          }}
          className={cn(
            'text-left rounded-2xl border p-4 transition-all cursor-pointer bg-brand-card shadow-card hover:border-brand-teal/50 min-w-0',
            readFilter === 'UNREAD'
              ? 'border-brand-teal ring-2 ring-brand-teal/20 bg-[#FAFDFC]'
              : 'border-brand-border'
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-brand-secondary">
                Unread Notifications
              </p>
              <p className="font-display text-2xl sm:text-3xl font-bold text-brand-teal mt-1">
                {unreadCount}
              </p>
            </div>
            <span className="h-10 w-10 rounded-xl bg-[#FCEBE5] text-[#B8442F] flex items-center justify-center shrink-0">
              <Bell className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <p className="text-xs text-brand-secondary mt-2">
            {readFilter === 'UNREAD'
              ? 'Filter active · click to reset'
              : `${summary?.activeUnread ?? 0} active unread`}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            if (priorityFilter === 'URGENT' && resolutionFilter === 'ACTIVE') {
              setPriorityFilter('');
              setResolutionFilter('ALL');
            } else {
              setPriorityFilter('URGENT');
              setResolutionFilter('ACTIVE');
            }
            setPage(1);
          }}
          className={cn(
            'text-left rounded-2xl border p-4 transition-all cursor-pointer bg-brand-card shadow-card hover:border-[#E2958D] min-w-0',
            priorityFilter === 'URGENT' && resolutionFilter === 'ACTIVE'
              ? 'border-[#B02A1E] ring-2 ring-[#B02A1E]/20 bg-[#FFF9F8]'
              : 'border-brand-border'
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-brand-secondary">
                Urgent Active Alerts
              </p>
              <p
                className={cn(
                  'font-display text-2xl sm:text-3xl font-bold mt-1',
                  (summary?.activeUrgent ?? 0) > 0 ? 'text-[#B02A1E]' : 'text-brand-ink'
                )}
              >
                {summary?.activeUrgent ?? 0}
              </p>
            </div>
            <span className="h-10 w-10 rounded-xl bg-[#FDEDEC] text-[#B02A1E] flex items-center justify-center shrink-0">
              <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <p className="text-xs text-brand-secondary mt-2">
            {priorityFilter === 'URGENT' && resolutionFilter === 'ACTIVE'
              ? 'Urgent filter active · click to reset'
              : 'Due today or overdue reminders'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setResolutionFilter((prev) => (prev === 'ACTIVE' ? 'ALL' : 'ACTIVE'));
            setPriorityFilter('');
            setPage(1);
          }}
          className={cn(
            'text-left rounded-2xl border p-4 transition-all cursor-pointer bg-brand-card shadow-card hover:border-brand-teal/50 min-w-0',
            resolutionFilter === 'ACTIVE' && !priorityFilter
              ? 'border-brand-teal ring-2 ring-brand-teal/20 bg-[#FAFDFC]'
              : 'border-brand-border'
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-brand-secondary">
                Action Required (Active)
              </p>
              <p className="font-display text-2xl sm:text-3xl font-bold text-brand-ink mt-1">
                {totalActionNeeded}
              </p>
            </div>
            <span className="h-10 w-10 rounded-xl bg-[#FEF6E6] text-[#9A5409] flex items-center justify-center shrink-0">
              <Clock className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <p className="text-xs text-brand-secondary mt-2">
            {resolutionFilter === 'ACTIVE' && !priorityFilter
              ? 'Active filter on · click to reset'
              : 'Unresolved deadline, payment & pickup alerts'}
          </p>
        </button>
      </div>

      {/* Row 2: Search, Filters & Mark All Read Bar */}
      <div className="bg-brand-card rounded-2xl border border-brand-border p-4 sm:p-5 shadow-card space-y-3.5 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-lg font-bold text-brand-ink">
              Notification Inbox
            </h2>
            {isFetchingList && (
              <span className="text-xs text-brand-secondary">Refreshing…</span>
            )}
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            leftIcon={<CheckCheck className="h-4 w-4" />}
            disabled={unreadCount === 0}
            loading={markAllReadMutation.isPending}
            onClick={() => void handleMarkAllRead()}
          >
            Mark All as Read
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 pt-2 border-t border-brand-border min-w-0">
          <div className="lg:col-span-4 min-w-0">
            <SearchInput
              id="notifications-search"
              name="notificationsSearch"
              placeholder="Search title, message, order #..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              onClear={() => {
                setSearchTerm('');
                setPage(1);
              }}
            />
          </div>

          <div className="lg:col-span-2 min-w-0">
            <Select
              id="notifications-read-filter"
              name="notificationsReadFilter"
              aria-label="Filter by read status"
              placeholder=""
              value={readFilter}
              onChange={(e) => {
                setReadFilter(e.target.value);
                setPage(1);
              }}
              options={NOTIFICATION_READ_FILTER_OPTIONS}
            />
          </div>

          <div className="lg:col-span-2 min-w-0">
            <Select
              id="notifications-resolution-filter"
              name="notificationsResolutionFilter"
              aria-label="Filter by active or resolved status"
              placeholder=""
              value={resolutionFilter}
              onChange={(e) => {
                setResolutionFilter(e.target.value);
                setPage(1);
              }}
              options={NOTIFICATION_RESOLUTION_FILTER_OPTIONS}
            />
          </div>

          <div className="lg:col-span-2 min-w-0">
            <Select
              id="notifications-type-filter"
              name="notificationsTypeFilter"
              aria-label="Filter by notification category"
              placeholder=""
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              options={NOTIFICATION_TYPE_OPTIONS}
            />
          </div>

          <div className="lg:col-span-2 min-w-0">
            <Select
              id="notifications-priority-filter"
              name="notificationsPriorityFilter"
              aria-label="Filter by priority"
              placeholder=""
              value={priorityFilter}
              onChange={(e) => {
                setPriorityFilter(e.target.value);
                setPage(1);
              }}
              options={NOTIFICATION_PRIORITY_OPTIONS}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-brand-secondary pt-1">
          <span>
            Showing {totalMatching}{' '}
            {totalMatching === 1 ? 'notification' : 'notifications'} (newest first) ·
            Reading a reminder does not auto-complete its order or payment task.
          </span>
          {hasActiveFilters && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              leftIcon={<X className="h-3.5 w-3.5" />}
              onClick={handleClearFilters}
              className="h-7 px-2.5 text-xs"
            >
              Clear Filters
            </Button>
          )}
        </div>
      </div>

      {/* Row 3: Grouped Notification List */}
      {groupedNotifications.length === 0 ? (
        <div className="bg-brand-card rounded-2xl border border-brand-border shadow-card">
          <EmptyState
            icon={<BellOff className="h-6 w-6" />}
            title={
              hasActiveFilters
                ? 'No notifications match these filters'
                : 'Your notification inbox is all caught up'
            }
            description={
              hasActiveFilters
                ? 'Try clearing filters or switching between Active and Resolved reminders.'
                : 'Upcoming order deadlines, overdue alerts, payment reminders, and scheduled pickups will appear here automatically.'
            }
            action={
              hasActiveFilters ? (
                <Button variant="secondary" onClick={handleClearFilters}>
                  Clear Filters
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="space-y-5">
          {groupedNotifications.map((group) => (
            <section
              key={group.label}
              aria-label={`${group.label} notifications`}
              className="space-y-3"
            >
              <h3 className="text-xs font-semibold uppercase tracking-wider text-brand-secondary px-1">
                {group.label} ({group.items.length})
              </h3>

              <div className="space-y-3">
                {group.items.map((n) => {
                  const isUnread = !n.isRead;
                  const isResolved = Boolean(n.isResolved);
                  const orderRef = extractOrderRefFromNotification(n);
                  const targets = getNotificationTargets(n);
                  const priorityLabel =
                    NOTIFICATION_PRIORITY_LABELS[n.priority] || n.priority;
                  const typeLabel = NOTIFICATION_TYPE_LABELS[n.type] || n.type;
                  const fullTs = formatNotificationFullTimestamp(n.createdAt);
                  const relTs = formatNotificationRelativeTime(n.createdAt);

                  return (
                    <article
                      key={n.id}
                      className={cn(
                        'bg-brand-card rounded-2xl border p-4 sm:p-5 shadow-card transition-colors min-w-0',
                        isUnread && !isResolved
                          ? 'border-brand-teal/50 bg-[#FAFDFC]'
                          : isResolved
                            ? 'border-brand-border/80 bg-brand-bg/45 opacity-90'
                            : 'border-brand-border'
                      )}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3.5 min-w-0">
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <CategoryIcon type={n.type} isResolved={isResolved} />

                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {isUnread && (
                                <span
                                  className="h-2 w-2 rounded-full bg-brand-teal shrink-0"
                                  aria-hidden="true"
                                />
                              )}
                              <h4
                                className={cn(
                                  'text-sm sm:text-base text-brand-ink break-words',
                                  isUnread ? 'font-bold' : 'font-semibold'
                                )}
                              >
                                {n.title}
                              </h4>
                              <span
                                className={cn(
                                  'inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border',
                                  PRIORITY_BADGE_STYLES[n.priority] ||
                                    PRIORITY_BADGE_STYLES.LOW
                                )}
                              >
                                {n.priority === 'URGENT' && (
                                  <AlertTriangle
                                    className="h-3 w-3 mr-1 shrink-0"
                                    aria-hidden="true"
                                  />
                                )}
                                Priority: {priorityLabel}
                              </span>
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-brand-subtle border border-brand-border text-brand-ink">
                                {typeLabel}
                              </span>
                              <StatusBadge
                                status={isUnread ? 'NEW' : 'COMPLETED'}
                                label={isUnread ? 'Unread' : 'Read'}
                                size="sm"
                              />
                              {isResolved && (
                                <StatusBadge
                                  status="CANCELLED"
                                  label="Resolved"
                                  size="sm"
                                />
                              )}
                            </div>

                            <p className="text-xs sm:text-sm text-brand-secondary leading-relaxed break-words">
                              {n.message}
                            </p>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-brand-secondary pt-0.5">
                              <span title={fullTs}>
                                {relTs} · {fullTs}
                              </span>
                              {n.deadlineDate && (
                                <span className="inline-flex items-center gap-1">
                                  <Calendar className="h-3 w-3 text-brand-teal" aria-hidden="true" />
                                  Target Date: {formatDate(n.deadlineDate)}
                                </span>
                              )}
                              {orderRef && (
                                <span className="font-medium text-brand-ink">
                                  Order: {orderRef}
                                </span>
                              )}
                            </div>

                            {isResolved && n.resolutionReason && (
                              <p className="text-[11px] text-brand-secondary italic break-words">
                                Resolved: {n.resolutionReason}
                              </p>
                            )}
                            {targets.isOrderUnavailable && (
                              <p className="text-[11px] text-[#9A5409]">
                                Associated order is no longer available.
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0 sm:pl-2">
                          {isUnread && (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              leftIcon={<Check className="h-3.5 w-3.5" />}
                              loading={markingId === n.id}
                              disabled={markReadMutation.isPending && markingId !== n.id}
                              onClick={() => void handleMarkSingleRead(n.id)}
                            >
                              Mark as Read
                            </Button>
                          )}
                          {targets.primary && (
                            <Link
                              to={targets.primary.to}
                              state={targets.primary.state}
                            >
                              <Button
                                type="button"
                                size="sm"
                                variant="primary"
                                rightIcon={<ExternalLink className="h-3.5 w-3.5" />}
                              >
                                {targets.primary.label}
                              </Button>
                            </Link>
                          )}
                          {targets.secondary && (
                            <Link
                              to={targets.secondary.to}
                              state={targets.secondary.state}
                            >
                              <Button type="button" size="sm" variant="outline">
                                {targets.secondary.label}
                              </Button>
                            </Link>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}

          <div className="bg-brand-card rounded-2xl border border-brand-border px-4 py-3 shadow-card">
            <Pagination
              page={safePage}
              totalPages={totalPages}
              totalItems={totalMatching}
              onPageChange={(next) => setPage(next)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
