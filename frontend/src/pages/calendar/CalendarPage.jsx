import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Calendar as CalendarIcon,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  List,
  ShoppingBag,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { ROUTES } from '../../constants/routes';
import {
  CALENDAR_EVENT_TYPE_META,
  CALENDAR_EVENT_TYPE_OPTIONS,
  CALENDAR_ORDER_STATUS_FILTER_OPTIONS,
  CALENDAR_URGENCY_FILTER_OPTIONS,
  DEFAULT_CALENDAR_TIMEZONE,
  HISTORICAL_ORDER_STATUSES,
  WEEKDAY_HEADERS,
  diffCalendarDays,
  enumerateCalendarDates,
  formatCalendarDateLabel,
  getCalendarDateString,
  getMondayOfWeek,
  getMonthGridInfo,
  getSundayOfWeek,
  shiftCalendarDateString,
  shiftCalendarMonth,
} from '../../services/calendarService';
import {
  useCalendarDeadlinesSummary,
  useCalendarEvents,
  useCalendarUnscheduled,
  useCalendarWorkload,
} from '../../hooks/useCalendar';
import { useOrdersList } from '../../hooks/useOrders';
import { useProductTemplatesList } from '../../hooks/useProductTemplates';
import { CalendarEventInspector } from '../../components/calendar/CalendarEventInspector';
import { ScheduleProductionModal } from '../../components/calendar/ScheduleProductionModal';
import { ProductionWorkspaceModal } from '../../components/production/ProductionWorkspaceModal';
import {
  Button,
  EmptyState,
  ErrorState,
  Modal,
  SearchInput,
  Select,
  Skeleton,
  StatusBadge,
} from '../../components/ui';
import { cn } from '../../utils/cn';

const MONTH_OPTIONS = [
  { value: '01', label: 'January' },
  { value: '02', label: 'February' },
  { value: '03', label: 'March' },
  { value: '04', label: 'April' },
  { value: '05', label: 'May' },
  { value: '06', label: 'June' },
  { value: '07', label: 'July' },
  { value: '08', label: 'August' },
  { value: '09', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' },
];

const CLOSED_DEADLINE_STATUSES = new Set([
  'DELIVERED',
  'PICKED_UP',
  'COMPLETED',
  'CANCELLED',
]);

function CalendarSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading studio calendar">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
      </div>
      <Skeleton className="h-16 rounded-2xl" />
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <Skeleton className="h-[480px] rounded-2xl xl:col-span-8" />
        <Skeleton className="h-[480px] rounded-2xl xl:col-span-4" />
      </div>
    </div>
  );
}

const buildUrgencyTag = (daysRemaining) => {
  if (daysRemaining === null || daysRemaining === undefined) {
    return { label: 'Scheduled', cls: 'bg-[#EEF4F2] text-[#4B5E59] border-brand-border' };
  }
  if (daysRemaining < 0) {
    const overdue = Math.abs(daysRemaining);
    return {
      label: overdue === 1 ? 'Overdue 1d' : `Overdue ${overdue}d`,
      cls: 'bg-[#FDEDEC] text-[#B02A1E] border-[#F4C2BD]',
    };
  }
  if (daysRemaining === 0) {
    return { label: 'Today', cls: 'bg-[#FCEBE5] text-[#B8442F] border-[#F5C4B6]' };
  }
  if (daysRemaining === 1) {
    return { label: 'Tomorrow', cls: 'bg-[#FCEBE5] text-[#B8442F] border-[#F5C4B6]' };
  }
  if (daysRemaining <= 3) {
    return { label: `In ${daysRemaining}d`, cls: 'bg-[#FEF5E7] text-[#9A5409] border-[#F5D6A7]' };
  }
  return {
    label: `In ${daysRemaining}d`,
    cls: 'bg-[#E6F5EE] text-[#1F7A5A] border-[#BDE3D2]',
  };
};

export function CalendarPage() {
  const initialToday = useMemo(
    () => getCalendarDateString(new Date(), DEFAULT_CALENDAR_TIMEZONE),
    []
  );

  const [viewMode, setViewMode] = useState('month'); // 'month' | 'week' | 'agenda'
  const [anchorDate, setAnchorDate] = useState(initialToday);
  const [selectedDate, setSelectedDate] = useState(initialToday);
  const [selectedEventId, setSelectedEventId] = useState(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [eventTypeFilter, setEventTypeFilter] = useState('');
  const [urgencyFilter, setUrgencyFilter] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('');
  const [templateFilter, setTemplateFilter] = useState('');

  const [productionOrderId, setProductionOrderId] = useState(null);
  const [scheduleOrderId, setScheduleOrderId] = useState(null);
  const [infoModalKind, setInfoModalKind] = useState(null); // 'UNSCHEDULED' | 'NO_DEADLINE' | null

  // Complete dataset & summary hooks (independent of current calendar grid viewport)
  const { orders: allOwnerOrders } = useOrdersList();
  const { deadlineAnalytics, refetch: refetchDeadlines } = useCalendarDeadlinesSummary();
  const { unscheduledData, refetch: refetchUnscheduled } = useCalendarUnscheduled();
  const { templates } = useProductTemplatesList({ limit: 100 });

  const timeZone =
    deadlineAnalytics?.timezone || DEFAULT_CALENDAR_TIMEZONE;

  const todayDate = useMemo(
    () => getCalendarDateString(new Date(), timeZone),
    [timeZone]
  );

  // Month grid / Week range calculation (Monday start per backend weekStartsOn: MONDAY)
  const monthGrid = useMemo(() => getMonthGridInfo(anchorDate), [anchorDate]);
  const weekStartDate = useMemo(() => getMondayOfWeek(anchorDate), [anchorDate]);
  const weekEndDate = useMemo(() => getSundayOfWeek(anchorDate), [anchorDate]);

  // Query parameters sent to GET /api/calendar/events and GET /api/calendar/workload
  const rangeParams = useMemo(() => {
    if (viewMode === 'week') {
      return {
        view: 'week',
        date: anchorDate,
      };
    }
    if (viewMode === 'agenda') {
      return {
        view: 'month',
        date: anchorDate,
      };
    }
    // Use bounded custom range for Month view so leading/trailing grid days display real events cleanly
    return {
      view: 'custom',
      startDate: monthGrid.gridStart,
      endDate: monthGrid.gridEnd,
    };
  }, [viewMode, anchorDate, monthGrid.gridStart, monthGrid.gridEnd]);

  // Ensure completed / cancelled order filters also request COMPLETED / CANCELLED eventStatus from backend
  const effectiveEventStatusParam = useMemo(() => {
    if (urgencyFilter === 'ALL') {
      return 'UPCOMING,DUE_TODAY,OVERDUE,COMPLETED,CANCELLED';
    }
    if (urgencyFilter) {
      return urgencyFilter;
    }
    if (HISTORICAL_ORDER_STATUSES.has(orderStatusFilter)) {
      return 'UPCOMING,DUE_TODAY,OVERDUE,COMPLETED,CANCELLED';
    }
    return '';
  }, [urgencyFilter, orderStatusFilter]);

  const calendarQueryParams = useMemo(
    () => ({
      ...rangeParams,
      ...(eventTypeFilter ? { eventType: eventTypeFilter } : {}),
      ...(effectiveEventStatusParam ? { eventStatus: effectiveEventStatusParam } : {}),
      ...(orderStatusFilter ? { orderStatus: orderStatusFilter } : {}),
      ...(templateFilter ? { productTemplateId: templateFilter } : {}),
    }),
    [
      rangeParams,
      eventTypeFilter,
      effectiveEventStatusParam,
      orderStatusFilter,
      templateFilter,
    ]
  );

  const {
    calendarData,
    isLoading,
    isFetching,
    isError,
    error,
    refetch: refetchEvents,
  } = useCalendarEvents(calendarQueryParams);

  const {
    workloadData,
    refetch: refetchWorkload,
  } = useCalendarWorkload(rangeParams);

  const ordersById = useMemo(() => {
    const map = new Map();
    for (const ord of allOwnerOrders) {
      if (ord?.id) map.set(ord.id, ord);
    }
    return map;
  }, [allOwnerOrders]);

  // Filter events by instant search across orderNumber, customerName, productTemplateName, eventTitle
  const normalizedSearch = searchTerm.trim().toLowerCase();

  const {
    eventsByDate,
    allVisibleEvents,
    visibleDayGroups,
  } = useMemo(() => {
    const bucketMap = new Map();
    const flat = [];

    for (const dayBucket of calendarData?.days || []) {
      const matching = (dayBucket.events || []).filter((ev) => {
        if (!normalizedSearch) return true;
        return (
          ev.orderNumber?.toLowerCase().includes(normalizedSearch) ||
          ev.customerName?.toLowerCase().includes(normalizedSearch) ||
          ev.productTemplateName?.toLowerCase().includes(normalizedSearch) ||
          ev.eventTitle?.toLowerCase().includes(normalizedSearch)
        );
      });

      if (matching.length > 0) {
        bucketMap.set(dayBucket.date, matching);
        for (const ev of matching) {
          flat.push(ev);
        }
      }
    }

    const groups = Array.from(bucketMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, events]) => ({ date, events }));

    return {
      eventsByDate: bucketMap,
      allVisibleEvents: flat,
      visibleDayGroups: groups,
    };
  }, [calendarData, normalizedSearch]);

  const workloadByDate = useMemo(() => {
    const map = new Map();
    for (const day of workloadData?.days || []) {
      map.set(day.date, day);
    }
    return map;
  }, [workloadData]);

  // Complete owner-dataset overview metrics (independent of current calendar page)
  const overviewStats = useMemo(() => {
    const currentWeekStart = getMondayOfWeek(todayDate);
    const currentWeekEnd = getSundayOfWeek(todayDate);

    let dueTodayCount = 0;
    let dueThisWeekCount = 0;
    let overdueOrdersCount = 0;
    let upcomingPickupsCount = 0;
    let awaitingPickupCount = 0;
    let overduePickupsCount = 0;
    let noDeadlineCount = 0;

    for (const order of allOwnerOrders) {
      const status = order.status || 'NEW';
      const isClosed = CLOSED_DEADLINE_STATUSES.has(status);

      if (!isClosed) {
        const expCal = order.expectedDeliveryDate
          ? getCalendarDateString(order.expectedDeliveryDate, timeZone)
          : '';
        if (!expCal) {
          noDeadlineCount += 1;
        } else {
          if (expCal < todayDate) {
            overdueOrdersCount += 1;
          } else {
            if (expCal === todayDate) {
              dueTodayCount += 1;
            }
            if (expCal >= currentWeekStart && expCal <= currentWeekEnd) {
              dueThisWeekCount += 1;
            }
          }
        }
      }

      if (
        order.fulfilment?.method === 'CUSTOMER_PICKUP' &&
        order.fulfilment?.scheduledPickupDate &&
        !isClosed &&
        !order.fulfilment?.pickedUpAt
      ) {
        const pickCal = getCalendarDateString(
          order.fulfilment.scheduledPickupDate,
          timeZone
        );
        if (pickCal >= todayDate) {
          upcomingPickupsCount += 1;
          if (status === 'AWAITING_PICKUP') {
            awaitingPickupCount += 1;
          }
        } else {
          overduePickupsCount += 1;
        }
      }
    }

    // Prefer exact backend counts when order list is still empty or verify consistency
    const apiCounts = deadlineAnalytics?.counts;
    return {
      dueTodayCount:
        allOwnerOrders.length > 0 ? dueTodayCount : apiCounts?.dueToday ?? 0,
      dueThisWeekCount,
      dueNext7DaysCount: apiCounts?.dueWithinNext7Days ?? dueThisWeekCount,
      overdueOrdersCount:
        allOwnerOrders.length > 0
          ? overdueOrdersCount
          : apiCounts?.overdueOrders ?? 0,
      upcomingPickupsCount,
      awaitingPickupCount,
      overduePickupsCount,
      noDeadlineCount:
        allOwnerOrders.length > 0
          ? noDeadlineCount
          : apiCounts?.ordersWithoutDeadlines ?? 0,
    };
  }, [allOwnerOrders, deadlineAnalytics, todayDate, timeZone]);

  // Chronological Upcoming Schedule across full owner dataset (Delivery Deadlines & Customer Pickups)
  const upcomingScheduleItems = useMemo(() => {
    const items = [];

    for (const order of allOwnerOrders) {
      const status = order.status || 'NEW';
      if (CLOSED_DEADLINE_STATUSES.has(status)) continue;

      const templateName =
        order.templateSnapshot?.templateName || 'Custom Order';
      const customerName = order.customerSnapshot?.name || 'Customer';

      if (order.expectedDeliveryDate) {
        const calDate = getCalendarDateString(order.expectedDeliveryDate, timeZone);
        const diff = diffCalendarDays(calDate, todayDate);
        items.push({
          key: `delivery:${order.id}`,
          kind: 'ORDER_DEADLINE',
          orderId: order.id,
          orderNumber: order.orderNumber,
          customerName,
          productTemplateName: templateName,
          orderStatus: status,
          calendarDate: calDate,
          daysRemaining: diff,
          progress: order.productionSummary?.productionProgressPercentage ?? 0,
        });
      }

      if (
        order.fulfilment?.method === 'CUSTOMER_PICKUP' &&
        order.fulfilment?.scheduledPickupDate &&
        !order.fulfilment?.pickedUpAt
      ) {
        const pickCal = getCalendarDateString(
          order.fulfilment.scheduledPickupDate,
          timeZone
        );
        const diff = diffCalendarDays(pickCal, todayDate);
        items.push({
          key: `pickup:${order.id}`,
          kind: 'CUSTOMER_PICKUP',
          orderId: order.id,
          orderNumber: order.orderNumber,
          customerName,
          productTemplateName: templateName,
          orderStatus: status,
          calendarDate: pickCal,
          pickupLocation: order.fulfilment?.pickupLocation || '',
          daysRemaining: diff,
          progress: order.productionSummary?.productionProgressPercentage ?? 0,
        });
      }
    }

    items.sort((a, b) => {
      const da = a.daysRemaining ?? Number.MAX_SAFE_INTEGER;
      const db = b.daysRemaining ?? Number.MAX_SAFE_INTEGER;
      if (da !== db) return da - db;
      return String(a.orderNumber).localeCompare(String(b.orderNumber));
    });

    return items.slice(0, 12);
  }, [allOwnerOrders, todayDate, timeZone]);

  const noDeadlineOrders = useMemo(
    () =>
      allOwnerOrders.filter(
        (ord) =>
          !CLOSED_DEADLINE_STATUSES.has(ord.status) && !ord.expectedDeliveryDate
      ),
    [allOwnerOrders]
  );

  // Selected date & event resolution
  const selectedDateEvents = useMemo(
    () => eventsByDate.get(selectedDate) || [],
    [eventsByDate, selectedDate]
  );

  useEffect(() => {
    if (selectedDateEvents.length === 0) {
      setSelectedEventId(null);
      return;
    }
    const stillExists = selectedDateEvents.some(
      (ev) => ev.eventId === selectedEventId
    );
    if (!stillExists) {
      setSelectedEventId(selectedDateEvents[0].eventId);
    }
  }, [selectedDateEvents, selectedEventId]);

  const selectedEvent = useMemo(
    () =>
      selectedDateEvents.find((ev) => ev.eventId === selectedEventId) ||
      selectedDateEvents[0] ||
      null,
    [selectedDateEvents, selectedEventId]
  );

  // Navigation handlers
  const handlePrev = () => {
    const nextAnchor =
      viewMode === 'week'
        ? shiftCalendarDateString(anchorDate, -7)
        : shiftCalendarMonth(anchorDate, -1);
    setAnchorDate(nextAnchor);
    setSelectedDate(nextAnchor);
  };

  const handleNext = () => {
    const nextAnchor =
      viewMode === 'week'
        ? shiftCalendarDateString(anchorDate, 7)
        : shiftCalendarMonth(anchorDate, 1);
    setAnchorDate(nextAnchor);
    setSelectedDate(nextAnchor);
  };

  const handleToday = () => {
    setAnchorDate(todayDate);
    setSelectedDate(todayDate);
  };

  const anchorYear = anchorDate.slice(0, 4);
  const anchorMonth = anchorDate.slice(5, 7);

  const yearOptions = useMemo(() => {
    const currentY = Number(todayDate.slice(0, 4));
    const anchorY = Number(anchorYear);
    const minY = Math.min(currentY - 2, anchorY - 1);
    const maxY = Math.max(currentY + 4, anchorY + 1);
    const opts = [];
    for (let y = minY; y <= maxY; y += 1) {
      opts.push({ value: String(y), label: String(y) });
    }
    return opts;
  }, [todayDate, anchorYear]);

  const handleMonthYearChange = (nextYearStr, nextMonthStr) => {
    const ty = Number(nextYearStr);
    const tm = Number(nextMonthStr);
    const curDay = Number(anchorDate.slice(8, 10));
    const maxDay = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
    const clampedDay = Math.min(curDay, maxDay);
    const nextDate = `${nextYearStr}-${nextMonthStr}-${String(clampedDay).padStart(
      2,
      '0'
    )}`;
    setAnchorDate(nextDate);
    setSelectedDate(nextDate);
  };

  const handleSelectDate = useCallback((calDate, targetEventId = null) => {
    setSelectedDate(calDate);
    if (targetEventId) {
      setSelectedEventId(targetEventId);
    }
  }, []);

  // Keyboard navigation inside month grid (Arrow keys across calendar cells)
  const handleDayCellKeyDown = (e, cellDate) => {
    let delta = null;
    if (e.key === 'ArrowLeft') delta = -1;
    else if (e.key === 'ArrowRight') delta = 1;
    else if (e.key === 'ArrowUp') delta = -7;
    else if (e.key === 'ArrowDown') delta = 7;

    if (delta === null) return;
    e.preventDefault();
    const target = shiftCalendarDateString(cellDate, delta);
    setSelectedDate(target);
    if (
      viewMode === 'month' &&
      target.slice(0, 7) !== anchorDate.slice(0, 7)
    ) {
      setAnchorDate(target);
    }
    const targetBtn = document.querySelector(`[data-calendar-day="${target}"]`);
    if (targetBtn instanceof HTMLElement) {
      targetBtn.focus();
    }
  };

  const hasActiveFilters = Boolean(
    searchTerm.trim() ||
      eventTypeFilter ||
      urgencyFilter ||
      orderStatusFilter ||
      templateFilter
  );

  const handleClearFilters = () => {
    setSearchTerm('');
    setEventTypeFilter('');
    setUrgencyFilter('');
    setOrderStatusFilter('');
    setTemplateFilter('');
  };

  const handleRefreshAll = () => {
    void refetchEvents();
    void refetchWorkload();
    void refetchDeadlines();
    void refetchUnscheduled();
  };

  const templateFilterOptions = useMemo(
    () => [
      { value: '', label: 'All Templates' },
      ...templates.map((t) => ({ value: t.id, label: t.templateName })),
    ],
    [templates]
  );

  const weekDates = useMemo(
    () => enumerateCalendarDates(weekStartDate, weekEndDate),
    [weekStartDate, weekEndDate]
  );

  const periodHeadingLabel = useMemo(() => {
    if (viewMode === 'week') {
      const startLabel = formatCalendarDateLabel(
        weekStartDate,
        { day: 'numeric', month: 'short' },
        timeZone
      );
      const endLabel = formatCalendarDateLabel(
        weekEndDate,
        { day: 'numeric', month: 'short', year: 'numeric' },
        timeZone
      );
      return `${startLabel} – ${endLabel}`;
    }
    return formatCalendarDateLabel(
      `${anchorYear}-${anchorMonth}-01`,
      { month: 'long', year: 'numeric' },
      timeZone
    );
  }, [viewMode, weekStartDate, weekEndDate, anchorYear, anchorMonth, timeZone]);

  if (isLoading && !calendarData) {
    return <CalendarSkeleton />;
  }

  if (isError && !calendarData) {
    return (
      <div className="bg-brand-card rounded-2xl border border-brand-border shadow-card">
        <ErrorState
          title="Unable to load Studio Calendar"
          message={error?.message || 'Could not retrieve scheduled calendar events.'}
          onRetry={handleRefreshAll}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5 min-w-0 max-w-full overflow-x-hidden">
      {/* Row 1: 4 Overview Summary Cards across Complete Dataset */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => {
            if (urgencyFilter === 'DUE_TODAY') {
              setUrgencyFilter('');
            } else {
              setUrgencyFilter('DUE_TODAY');
              setEventTypeFilter('');
              handleToday();
            }
          }}
          className={cn(
            'text-left rounded-2xl border p-4 sm:p-5 transition-all cursor-pointer bg-brand-card shadow-card hover:border-brand-teal/50',
            urgencyFilter === 'DUE_TODAY'
              ? 'border-brand-teal ring-2 ring-brand-teal/20 bg-[#FAFDFC]'
              : 'border-brand-border'
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-brand-secondary">
                Orders Due Today
              </p>
              <p className="font-display text-2xl sm:text-3xl font-bold text-brand-ink mt-1">
                {overviewStats.dueTodayCount}
              </p>
            </div>
            <span className="h-10 w-10 rounded-xl bg-[#FCEBE5] text-[#B8442F] flex items-center justify-center shrink-0">
              <Clock className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <p className="text-xs text-brand-secondary mt-2">
            {urgencyFilter === 'DUE_TODAY'
              ? 'Filter active · click to clear'
              : 'Active delivery commitments due today'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setViewMode('week');
            setUrgencyFilter('');
            handleToday();
          }}
          className={cn(
            'text-left rounded-2xl border p-4 sm:p-5 transition-all cursor-pointer bg-brand-card shadow-card hover:border-brand-teal/50',
            viewMode === 'week' && anchorDate === todayDate && !urgencyFilter
              ? 'border-brand-teal ring-2 ring-brand-teal/20 bg-[#FAFDFC]'
              : 'border-brand-border'
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-brand-secondary">
                Orders Due This Week
              </p>
              <p className="font-display text-2xl sm:text-3xl font-bold text-brand-ink mt-1">
                {overviewStats.dueThisWeekCount}
              </p>
            </div>
            <span className="h-10 w-10 rounded-xl bg-[#EBF6F3] text-brand-teal flex items-center justify-center shrink-0">
              <ShoppingBag className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <p className="text-xs text-brand-secondary mt-2">
            Mon–Sun current week · Next 7d: {overviewStats.dueNext7DaysCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            if (urgencyFilter === 'OVERDUE') {
              setUrgencyFilter('');
            } else {
              setUrgencyFilter('OVERDUE');
              setEventTypeFilter('');
            }
          }}
          className={cn(
            'text-left rounded-2xl border p-4 sm:p-5 transition-all cursor-pointer bg-brand-card shadow-card hover:border-[#E2958D]',
            urgencyFilter === 'OVERDUE'
              ? 'border-[#B02A1E] ring-2 ring-[#B02A1E]/20 bg-[#FFF9F8]'
              : 'border-brand-border'
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-brand-secondary">
                Overdue Orders
              </p>
              <p
                className={cn(
                  'font-display text-2xl sm:text-3xl font-bold mt-1',
                  overviewStats.overdueOrdersCount > 0
                    ? 'text-[#B02A1E]'
                    : 'text-brand-ink'
                )}
              >
                {overviewStats.overdueOrdersCount}
              </p>
            </div>
            <span className="h-10 w-10 rounded-xl bg-[#FDEDEC] text-[#B02A1E] flex items-center justify-center shrink-0">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <p className="text-xs text-brand-secondary mt-2">
            {urgencyFilter === 'OVERDUE'
              ? 'Filter active · click to clear'
              : overviewStats.overduePickupsCount > 0
                ? `+ ${overviewStats.overduePickupsCount} overdue pickup`
                : 'Past expected delivery deadline'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            if (eventTypeFilter === 'CUSTOMER_PICKUP') {
              setEventTypeFilter('');
            } else {
              setEventTypeFilter('CUSTOMER_PICKUP');
              setUrgencyFilter('');
            }
          }}
          className={cn(
            'text-left rounded-2xl border p-4 sm:p-5 transition-all cursor-pointer bg-brand-card shadow-card hover:border-brand-teal/50',
            eventTypeFilter === 'CUSTOMER_PICKUP'
              ? 'border-brand-teal ring-2 ring-brand-teal/20 bg-[#FAFDFC]'
              : 'border-brand-border'
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-brand-secondary">
                Upcoming Customer Pickups
              </p>
              <p className="font-display text-2xl sm:text-3xl font-bold text-brand-ink mt-1">
                {overviewStats.upcomingPickupsCount}
              </p>
            </div>
            <span className="h-10 w-10 rounded-xl bg-[#FCEBE5] text-[#B8442F] flex items-center justify-center shrink-0">
              <Users className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <p className="text-xs text-brand-secondary mt-2">
            {eventTypeFilter === 'CUSTOMER_PICKUP'
              ? 'Filter active · click to clear'
              : `${overviewStats.awaitingPickupCount} currently awaiting pickup`}
          </p>
        </button>
      </div>

      {/* Optional Contextual Insights Strip (Unscheduled / Conflicts / Orders without deadlines) */}
      {(unscheduledData.totalUnscheduled > 0 ||
        overviewStats.noDeadlineCount > 0 ||
        (workloadData?.summary?.ordersWithConflictsCount || 0) > 0) && (
        <div className="bg-brand-card rounded-2xl border border-brand-border px-3.5 sm:px-4 py-3 shadow-card flex flex-wrap items-center justify-between gap-2.5 text-xs min-w-0 max-w-full">
          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl sm:rounded-full bg-brand-subtle text-brand-ink border border-brand-border font-medium max-w-full whitespace-normal text-left">
              <CalendarClock className="h-3.5 w-3.5 text-brand-teal shrink-0" aria-hidden="true" />
              <span>{timeZone} (Mon–Sun)</span>
            </span>

            {unscheduledData.totalUnscheduled > 0 && (
              <button
                type="button"
                onClick={() => setInfoModalKind('UNSCHEDULED')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl sm:rounded-full bg-[#E8F4F8] text-[#1F5D73] border border-[#BBDCE8] font-medium hover:brightness-95 cursor-pointer max-w-full whitespace-normal text-left"
              >
                <Wrench className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {unscheduledData.totalUnscheduled} active{' '}
                  {unscheduledData.totalUnscheduled === 1 ? 'order' : 'orders'}{' '}
                  unscheduled
                </span>
              </button>
            )}

            {overviewStats.noDeadlineCount > 0 && (
              <button
                type="button"
                onClick={() => setInfoModalKind('NO_DEADLINE')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl sm:rounded-full bg-[#EEF4F2] text-[#4B5E59] border border-brand-border font-medium hover:bg-[#E2ECE8] cursor-pointer max-w-full whitespace-normal text-left"
              >
                <span>
                  {overviewStats.noDeadlineCount}{' '}
                  {overviewStats.noDeadlineCount === 1 ? 'order' : 'orders'}{' '}
                  without deadline (no fake dates)
                </span>
              </button>
            )}

            {(workloadData?.summary?.ordersWithConflictsCount || 0) > 0 && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl sm:rounded-full bg-semantic-warning-bg text-[#9A5409] border border-[#F5D6A7] font-medium max-w-full whitespace-normal text-left">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {workloadData.summary.ordersWithConflictsCount} schedule{' '}
                  {workloadData.summary.ordersWithConflictsCount === 1
                    ? 'conflict'
                    : 'conflicts'}
                </span>
              </span>
            )}
          </div>

          <Link
            to={ROUTES.ORDER_NEW}
            className="inline-flex items-center gap-1 text-brand-teal font-medium hover:text-brand-teal-hover shrink-0"
          >
            <span>+ New Custom Order</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}

      {/* Row 2: Calendar Toolbar + Search & Filters */}
      <div className="bg-brand-card rounded-2xl border border-brand-border p-4 sm:p-5 shadow-card space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Month/Year Heading & Navigation */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handlePrev}
                aria-label={viewMode === 'week' ? 'Previous week' : 'Previous month'}
                className="px-2.5"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleToday}
              >
                Today
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleNext}
                aria-label={viewMode === 'week' ? 'Next week' : 'Next month'}
                className="px-2.5"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>

            <h2 className="font-display text-lg sm:text-xl font-bold text-brand-ink">
              {periodHeadingLabel}
            </h2>

            {/* Quick Month & Year Jump (Month/Year & Leap Year friendly) */}
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Select month"
                value={anchorMonth}
                onChange={(e) => handleMonthYearChange(anchorYear, e.target.value)}
                className="h-8 px-2.5 rounded-lg border border-brand-border bg-brand-card text-xs font-medium text-brand-ink focus:outline-none focus:ring-2 focus:ring-brand-teal/20 focus:border-brand-teal cursor-pointer"
              >
                {MONTH_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Select year"
                value={anchorYear}
                onChange={(e) => handleMonthYearChange(e.target.value, anchorMonth)}
                className="h-8 px-2.5 rounded-lg border border-brand-border bg-brand-card text-xs font-medium text-brand-ink focus:outline-none focus:ring-2 focus:ring-brand-teal/20 focus:border-brand-teal cursor-pointer"
              >
                {yearOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* View Switcher (Month / Week / Agenda) */}
          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2">
            {isFetching && (
              <span className="text-xs text-brand-secondary mr-1">Syncing…</span>
            )}
            <div
              role="group"
              aria-label="Calendar view mode"
              className="inline-flex p-1 rounded-xl bg-brand-subtle border border-brand-border"
            >
              {[
                { key: 'month', label: 'Month', icon: CalendarIcon },
                { key: 'week', label: 'Week', icon: CalendarClock },
                { key: 'agenda', label: 'Agenda', icon: List },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = viewMode === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setViewMode(tab.key)}
                    aria-pressed={active}
                    className={cn(
                      'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer',
                      active
                        ? 'bg-brand-teal text-white shadow-xs'
                        : 'text-brand-secondary hover:text-brand-ink'
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Search & Filter Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 pt-2 border-t border-brand-border min-w-0">
          <div className="lg:col-span-3 min-w-0">
            <SearchInput
              id="calendar-search"
              name="calendarSearch"
              placeholder="Search order #, customer, product..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onClear={() => setSearchTerm('')}
            />
          </div>
          <div className="lg:col-span-2 min-w-0">
            <Select
              id="calendar-event-type"
              name="calendarEventType"
              aria-label="Filter by event type"
              placeholder=""
              value={eventTypeFilter}
              onChange={(e) => setEventTypeFilter(e.target.value)}
              options={CALENDAR_EVENT_TYPE_OPTIONS}
            />
          </div>
          <div className="lg:col-span-3 min-w-0">
            <Select
              id="calendar-urgency"
              name="calendarUrgency"
              aria-label="Filter by deadline urgency or status"
              placeholder=""
              value={urgencyFilter}
              onChange={(e) => setUrgencyFilter(e.target.value)}
              options={CALENDAR_URGENCY_FILTER_OPTIONS}
            />
          </div>
          <div className="lg:col-span-2 min-w-0">
            <Select
              id="calendar-order-status"
              name="calendarOrderStatus"
              aria-label="Filter by order status"
              placeholder=""
              value={orderStatusFilter}
              onChange={(e) => setOrderStatusFilter(e.target.value)}
              options={CALENDAR_ORDER_STATUS_FILTER_OPTIONS}
            />
          </div>
          <div className="lg:col-span-2 min-w-0">
            <Select
              id="calendar-template"
              name="calendarTemplate"
              aria-label="Filter by product template"
              placeholder=""
              value={templateFilter}
              onChange={(e) => setTemplateFilter(e.target.value)}
              options={templateFilterOptions}
            />
          </div>
        </div>

        {/* Legend Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-brand-secondary">
          <div className="flex flex-wrap items-center gap-3">
            {Object.values(CALENDAR_EVENT_TYPE_META).map((meta) => (
              <span key={meta.value} className="inline-flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: meta.dotColor }}
                  aria-hidden="true"
                />
                <span>{meta.label}</span>
              </span>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span>
              Showing {allVisibleEvents.length}{' '}
              {allVisibleEvents.length === 1 ? 'event' : 'events'} in view
            </span>
            {hasActiveFilters && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleClearFilters}
                leftIcon={<X className="h-3.5 w-3.5" />}
                className="h-7 px-2.5 text-xs whitespace-nowrap"
              >
                Clear Filters
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Row 3: Calendar View + Selected-Date & Event Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start min-w-0">
        {/* Main Calendar Area */}
        <div className="xl:col-span-8 min-w-0 space-y-4">
          {/* MONTH VIEW */}
          {viewMode === 'month' && (
            <div className="bg-brand-card rounded-2xl border border-brand-border p-1.5 sm:p-4 shadow-card overflow-hidden min-w-0">
              <div
                role="grid"
                aria-label={`Monthly calendar for ${periodHeadingLabel}`}
                className="w-full min-w-0"
              >
                {/* Monday–Sunday Header */}
                <div className="grid grid-cols-7 gap-0.5 sm:gap-1.5 mb-1.5">
                  {WEEKDAY_HEADERS.map((day) => (
                    <div
                      key={day.full}
                      className="text-center py-1 sm:py-1.5 text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-brand-secondary min-w-0"
                      aria-label={day.full}
                    >
                      <span className="sm:hidden">{day.short}</span>
                      <span className="hidden sm:inline">{day.medium}</span>
                    </div>
                  ))}
                </div>

                {/* Day Cells */}
                <div className="grid grid-cols-7 gap-0.5 sm:gap-1.5">
                  {monthGrid.cells.map((cell) => {
                    const dayEvents = eventsByDate.get(cell.date) || [];
                    const dayWorkload = workloadByDate.get(cell.date);
                    const isToday = cell.date === todayDate;
                    const isSelected = cell.date === selectedDate;
                    const maxChips = 2;
                    const visibleChips = dayEvents.slice(0, maxChips);
                    const hiddenCount = Math.max(0, dayEvents.length - maxChips);
                    const hasOverdue = dayEvents.some(
                      (ev) => ev.eventStatus === 'OVERDUE'
                    );
                    const hasPickup = dayEvents.some(
                      (ev) => ev.eventType === 'CUSTOMER_PICKUP'
                    );

                    return (
                      <div
                        key={cell.date}
                        role="gridcell"
                        aria-selected={isSelected}
                        className={cn(
                          'min-w-0 min-h-[56px] sm:min-h-[104px] lg:min-h-[116px] rounded-xl border p-0.5 sm:p-1.5 flex flex-col transition-colors',
                          cell.inCurrentMonth
                            ? 'bg-brand-card'
                            : 'bg-[#F8FBFA] opacity-65',
                          isSelected
                            ? 'border-brand-teal bg-[#EFF8F5] ring-2 ring-brand-teal/25 opacity-100'
                            : isToday
                              ? 'border-brand-coral ring-1 ring-brand-coral/40 opacity-100'
                              : 'border-brand-border hover:border-brand-teal/45'
                        )}
                      >
                        <button
                          type="button"
                          data-calendar-day={cell.date}
                          onClick={() => handleSelectDate(cell.date)}
                          onKeyDown={(e) => handleDayCellKeyDown(e, cell.date)}
                          aria-label={`${formatCalendarDateLabel(
                            cell.date,
                            { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
                            timeZone
                          )}, ${dayEvents.length} events`}
                          className="w-full min-w-0 flex items-center justify-between gap-0.5 sm:gap-1 text-left focus:outline-none cursor-pointer"
                        >
                          <span
                            className={cn(
                              'inline-flex items-center justify-center h-5 min-w-[18px] sm:h-6 sm:min-w-[24px] px-0.5 sm:px-1 rounded-full text-[10px] sm:text-xs font-semibold',
                              isToday
                                ? 'bg-brand-teal text-white'
                                : isSelected
                                  ? 'bg-brand-ink text-white'
                                  : cell.inCurrentMonth
                                    ? 'text-brand-ink'
                                    : 'text-brand-secondary'
                            )}
                          >
                            {cell.dayNumber}
                          </span>

                          {dayWorkload?.conflictingOrdersCount > 0 && (
                            <span
                              title="Schedule conflict on this date"
                              className="h-2 w-2 rounded-full bg-[#B02A1E] shrink-0"
                            />
                          )}
                        </button>

                        {/* Compact mobile indicators (< sm, safe at 320px width) */}
                        <div className="sm:hidden mt-auto pt-1 flex flex-wrap items-center gap-0.5 justify-center">
                          {dayEvents.slice(0, 3).map((ev) => {
                            const dotColor =
                              ev.eventStatus === 'OVERDUE'
                                ? '#B02A1E'
                                : CALENDAR_EVENT_TYPE_META[ev.eventType]
                                    ?.dotColor || '#287D78';
                            return (
                              <span
                                key={ev.eventId}
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: dotColor }}
                              />
                            );
                          })}
                          {dayEvents.length > 3 && (
                            <span className="text-[9px] font-bold text-brand-ink leading-none">
                              +{dayEvents.length - 3}
                            </span>
                          )}
                        </div>

                        {/* Rich desktop/tablet chips (>= sm) */}
                        <div className="hidden sm:flex flex-col gap-1 mt-1.5 min-w-0">
                          {visibleChips.map((ev) => {
                            const meta = CALENDAR_EVENT_TYPE_META[ev.eventType] || {
                              shortLabel: ev.eventType,
                              pillClass:
                                'bg-[#EEF4F2] text-[#4B5E59] border-brand-border',
                              dotColor: '#287D78',
                            };
                            const isUrgent = ev.eventStatus === 'OVERDUE';
                            const isSelectedEv = selectedEvent?.eventId === ev.eventId;

                            return (
                              <button
                                key={ev.eventId}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSelectDate(cell.date, ev.eventId);
                                }}
                                title={`${meta.label}: ${ev.orderNumber} (${ev.customerName})`}
                                className={cn(
                                  'w-full text-left px-1.5 py-0.5 rounded-md border text-[11px] font-medium truncate flex items-center gap-1 cursor-pointer transition-all',
                                  isUrgent
                                    ? 'bg-[#FDEDEC] text-[#B02A1E] border-[#F4C2BD]'
                                    : ev.eventStatus === 'COMPLETED'
                                      ? 'bg-[#E6F5EE] text-[#1F7A5A] border-[#BDE3D2]'
                                      : ev.eventStatus === 'CANCELLED'
                                        ? 'bg-[#EEF4F2] text-[#647872] border-brand-border line-through'
                                        : meta.pillClass,
                                  isSelectedEv && 'ring-1 ring-brand-ink'
                                )}
                              >
                                <span
                                  className="h-1.5 w-1.5 rounded-full shrink-0"
                                  style={{
                                    backgroundColor: isUrgent
                                      ? '#B02A1E'
                                      : meta.dotColor,
                                  }}
                                  aria-hidden="true"
                                />
                                <span className="truncate">
                                  {ev.orderNumber.split('-').pop()} · {meta.shortLabel}
                                </span>
                              </button>
                            );
                          })}

                          {hiddenCount > 0 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSelectDate(cell.date);
                              }}
                              className="w-full text-left px-1.5 py-0.5 rounded-md bg-brand-subtle hover:bg-[#DCECE6] text-[11px] font-semibold text-brand-teal transition-colors cursor-pointer"
                            >
                              +{hiddenCount} more
                            </button>
                          )}

                          {dayEvents.length === 0 && (hasOverdue || hasPickup) ? null : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* WEEKLY VIEW (Monday -> Sunday) */}
          {viewMode === 'week' && (
            <div className="bg-brand-card rounded-2xl border border-brand-border p-3 sm:p-4 shadow-card">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-7 gap-2.5">
                {weekDates.map((wDate) => {
                  const dayEvents = eventsByDate.get(wDate) || [];
                  const isToday = wDate === todayDate;
                  const isSelected = wDate === selectedDate;
                  const dayWorkload = workloadByDate.get(wDate);

                  return (
                    <div
                      key={wDate}
                      className={cn(
                        'rounded-xl border p-2.5 flex flex-col gap-2 min-w-0 min-h-[140px] lg:min-h-[300px] transition-colors',
                        isSelected
                          ? 'border-brand-teal bg-[#EFF8F5] ring-2 ring-brand-teal/20'
                          : isToday
                            ? 'border-brand-coral bg-[#FFFBF9]'
                            : 'border-brand-border bg-[#FAFCFB]'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectDate(wDate)}
                        className="flex items-center justify-between gap-2 pb-2 border-b border-brand-border text-left cursor-pointer"
                      >
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-secondary">
                            {formatCalendarDateLabel(
                              wDate,
                              { weekday: 'short' },
                              timeZone
                            )}
                          </p>
                          <p className="font-display text-base font-bold text-brand-ink">
                            {formatCalendarDateLabel(
                              wDate,
                              { day: 'numeric', month: 'short' },
                              timeZone
                            )}
                          </p>
                        </div>
                        {isToday && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-brand-teal text-white">
                            Today
                          </span>
                        )}
                      </button>

                      {dayWorkload?.scheduledProductionOrdersCount > 0 && (
                        <div className="text-[11px] px-2 py-1 rounded-lg bg-brand-card border border-brand-border text-brand-secondary">
                          {dayWorkload.scheduledProductionOrdersCount} scheduled
                        </div>
                      )}

                      {dayEvents.length === 0 ? (
                        <p className="text-xs text-brand-secondary py-2">
                          No events
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {dayEvents.map((ev) => {
                            const meta =
                              CALENDAR_EVENT_TYPE_META[ev.eventType] || {};
                            const isActiveEv =
                              selectedEvent?.eventId === ev.eventId;

                            return (
                              <button
                                key={ev.eventId}
                                type="button"
                                onClick={() =>
                                  handleSelectDate(wDate, ev.eventId)
                                }
                                className={cn(
                                  'w-full text-left p-2 rounded-lg border text-xs transition-all cursor-pointer',
                                  ev.eventStatus === 'OVERDUE'
                                    ? 'bg-[#FDEDEC] text-[#B02A1E] border-[#F4C2BD]'
                                    : meta.pillClass ||
                                        'bg-brand-card text-brand-ink border-brand-border',
                                  isActiveEv && 'ring-2 ring-brand-teal'
                                )}
                              >
                                <p className="font-semibold truncate">
                                  {meta.shortLabel || ev.eventType}
                                </p>
                                <p className="truncate font-medium">
                                  {ev.orderNumber}
                                </p>
                                <p className="text-[11px] opacity-85 truncate">
                                  {ev.customerName}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* AGENDA / LIST VIEW */}
          {viewMode === 'agenda' && (
            <div className="bg-brand-card rounded-2xl border border-brand-border p-4 sm:p-5 shadow-card">
              {visibleDayGroups.length === 0 ? (
                <EmptyState
                  icon={<CalendarIcon className="h-6 w-6" />}
                  title={
                    hasActiveFilters
                      ? 'No calendar events match your filters'
                      : 'No events scheduled for this month'
                  }
                  description={
                    hasActiveFilters
                      ? 'Try clearing filters or switching urgency scope to include historical orders.'
                      : 'Orders with expected delivery dates, scheduled pickups, or production plans appear here automatically.'
                  }
                  action={
                    hasActiveFilters ? (
                      <Button variant="secondary" onClick={handleClearFilters}>
                        Clear Filters
                      </Button>
                    ) : (
                      <Link to={ROUTES.ORDER_NEW}>
                        <Button>Create Order</Button>
                      </Link>
                    )
                  }
                />
              ) : (
                <div className="space-y-4">
                  {visibleDayGroups.map(({ date, events }) => {
                    const isToday = date === todayDate;
                    return (
                      <div key={date} className="space-y-2">
                        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-brand-border">
                          <button
                            type="button"
                            onClick={() => handleSelectDate(date)}
                            className="font-display text-base font-bold text-brand-ink hover:text-brand-teal cursor-pointer text-left"
                          >
                            {formatCalendarDateLabel(
                              date,
                              {
                                weekday: 'long',
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              },
                              timeZone
                            )}
                          </button>
                          <div className="flex items-center gap-2">
                            {isToday && (
                              <StatusBadge status="DUE_TODAY" label="Today" />
                            )}
                            <span className="text-xs text-brand-secondary">
                              {events.length}{' '}
                              {events.length === 1 ? 'event' : 'events'}
                            </span>
                          </div>
                        </div>

                        <div className="space-y-2">
                          {events.map((ev) => {
                            const meta =
                              CALENDAR_EVENT_TYPE_META[ev.eventType] || {};
                            const isSelectedEv =
                              selectedEvent?.eventId === ev.eventId;

                            return (
                              <button
                                key={ev.eventId}
                                type="button"
                                onClick={() =>
                                  handleSelectDate(date, ev.eventId)
                                }
                                className={cn(
                                  'w-full text-left p-3.5 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer',
                                  isSelectedEv
                                    ? 'bg-[#EAF5F1] border-brand-teal ring-1 ring-brand-teal/25'
                                    : 'bg-[#FAFCFB] border-brand-border hover:bg-[#F3F9F7]'
                                )}
                              >
                                <div className="min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span
                                      className={cn(
                                        'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border',
                                        meta.pillClass ||
                                          'bg-[#EEF4F2] text-brand-ink border-brand-border'
                                      )}
                                    >
                                      {meta.label || ev.eventType}
                                    </span>
                                    <StatusBadge status={ev.eventStatus} />
                                    <StatusBadge
                                      status={ev.currentOrderStatus}
                                    />
                                  </div>
                                  <p className="text-sm font-semibold text-brand-ink">
                                    {ev.orderNumber} · {ev.customerName}
                                  </p>
                                  <p className="text-xs text-brand-secondary">
                                    {ev.productTemplateName}
                                    {ev.productionProgress !== null &&
                                    ev.productionProgress !== undefined
                                      ? ` · Production ${Math.round(
                                          ev.productionProgress
                                        )}%`
                                      : ''}
                                  </p>
                                </div>

                                <span className="text-xs font-medium text-brand-teal shrink-0">
                                  Inspect Details →
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Overlapping Planned Production Windows in Current View */}
          {Array.isArray(calendarData?.overlappingProductionSchedules) &&
            calendarData.overlappingProductionSchedules.length > 0 && (
              <div className="bg-brand-card rounded-2xl border border-brand-border p-4 shadow-card space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-base font-bold text-brand-ink">
                    Planned Production Windows in View
                  </h3>
                  <span className="text-xs text-brand-secondary">
                    {calendarData.overlappingProductionSchedules.length} active
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {calendarData.overlappingProductionSchedules.map((sched) => (
                    <div
                      key={sched.orderId}
                      className="p-3 rounded-xl bg-[#F8FBFA] border border-brand-border flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-brand-ink truncate">
                            {sched.orderNumber}
                          </span>
                          <StatusBadge
                            status={sched.currentOrderStatus}
                            size="sm"
                          />
                        </div>
                        <p className="text-xs text-brand-secondary truncate mt-0.5">
                          {sched.customerName} · {sched.productTemplateName}
                        </p>
                        <p className="text-[11px] font-medium text-brand-teal mt-1">
                          {sched.plannedStartCalendarDate} →{' '}
                          {sched.plannedEndCalendarDate}
                          {sched.productionProgress !== null
                            ? ` (${Math.round(sched.productionProgress)}%)`
                            : ''}
                        </p>
                      </div>
                      <Link
                        to={ROUTES.ORDER_DETAIL.replace(':id', sched.orderId)}
                        className="text-xs font-medium text-brand-teal hover:underline shrink-0"
                      >
                        View
                      </Link>
                    </div>
                  ))}
                </div>
              </div>
            )}

          {viewMode !== 'agenda' && allVisibleEvents.length === 0 && (
            <div className="bg-brand-card rounded-2xl border border-brand-border shadow-card">
              <EmptyState
                icon={<CalendarIcon className="h-6 w-6" />}
                title={
                  hasActiveFilters
                    ? 'No matching calendar events in this view'
                    : 'No events scheduled in this period'
                }
                description={
                  hasActiveFilters
                    ? 'Try adjusting or clearing your filters, or toggle All (Include Historical & Cancelled) to see past orders.'
                    : 'Navigate months or create a custom order with a delivery deadline or pickup date.'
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
          )}
        </div>

        {/* Right Side: Selected Date Events & Event Details Inspector */}
        <div className="xl:col-span-4 min-w-0 xl:sticky xl:top-4">
          <CalendarEventInspector
            selectedDate={selectedDate}
            todayDate={todayDate}
            selectedDateEvents={selectedDateEvents}
            dayWorkload={workloadByDate.get(selectedDate) || null}
            selectedEvent={selectedEvent}
            ordersById={ordersById}
            timeZone={timeZone}
            onSelectEvent={(ev) => setSelectedEventId(ev.eventId)}
            onOpenProductionWorkspace={(orderId) =>
              setProductionOrderId(orderId)
            }
            onOpenScheduleModal={(orderId) => setScheduleOrderId(orderId)}
          />
        </div>
      </div>

      {/* Row 4: Chronological Upcoming Schedule Section (Section 8) */}
      <div className="bg-brand-card rounded-2xl border border-brand-border p-4 sm:p-5 shadow-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-brand-border">
          <div>
            <h2 className="font-display text-lg font-bold text-brand-ink">
              Upcoming Schedule
            </h2>
            <p className="text-xs text-brand-secondary mt-0.5">
              Chronological delivery deadlines and scheduled customer pickups across all active orders
            </p>
          </div>
          <Link
            to={ROUTES.ORDERS}
            className="inline-flex items-center gap-1 text-xs font-semibold text-brand-teal hover:text-brand-teal-hover"
          >
            <span>View All Orders</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {upcomingScheduleItems.length === 0 ? (
          <div className="py-6 text-center text-sm text-brand-secondary">
            No upcoming delivery deadlines or scheduled customer pickups across active orders.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {upcomingScheduleItems.map((item) => {
              const urgency = buildUrgencyTag(item.daysRemaining);
              const meta = CALENDAR_EVENT_TYPE_META[item.kind];

              return (
                <div
                  key={item.key}
                  className={cn(
                    'rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors',
                    item.daysRemaining !== null && item.daysRemaining < 0
                      ? 'bg-[#FFF9F8] border-[#F4C2BD]'
                      : 'bg-[#FAFCFB] border-brand-border hover:bg-[#F3F9F7]'
                  )}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={cn(
                          'inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border',
                          urgency.cls
                        )}
                      >
                        {urgency.label}
                      </span>
                      <span
                        className={cn(
                          'inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border',
                          meta?.pillClass
                        )}
                      >
                        {meta?.shortLabel}
                      </span>
                      <StatusBadge status={item.orderStatus} size="sm" />
                    </div>

                    <p className="text-sm font-semibold text-brand-ink truncate">
                      {item.orderNumber} · {item.customerName}
                    </p>
                    <p className="text-xs text-brand-secondary truncate">
                      {item.productTemplateName} ·{' '}
                      {formatCalendarDateLabel(
                        item.calendarDate,
                        { weekday: 'short', day: 'numeric', month: 'short' },
                        timeZone
                      )}
                      {item.pickupLocation ? ` · ${item.pickupLocation}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setAnchorDate(item.calendarDate);
                        setSelectedDate(item.calendarDate);
                        setSelectedEventId(
                          `${item.kind}:${item.orderId}:${item.calendarDate}`
                        );
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                    >
                      Focus Date
                    </Button>
                    <Link to={ROUTES.ORDER_DETAIL.replace(':id', item.orderId)}>
                      <Button
                        variant="ghost"
                        size="sm"
                        rightIcon={<ExternalLink className="h-3.5 w-3.5" />}
                      >
                        Order
                      </Button>
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Reusable Production Workspace Modal */}
      <ProductionWorkspaceModal
        orderId={productionOrderId}
        onClose={() => setProductionOrderId(null)}
      />

      {/* Reusable Order Schedule Modal */}
      <ScheduleProductionModal
        orderId={scheduleOrderId}
        timeZone={timeZone}
        onClose={() => setScheduleOrderId(null)}
      />

      {/* Secondary Modal: Unscheduled Production or Orders Without Deadlines */}
      <Modal
        isOpen={Boolean(infoModalKind)}
        onClose={() => setInfoModalKind(null)}
        title={
          infoModalKind === 'UNSCHEDULED'
            ? 'Orders Awaiting Production Schedule'
            : 'Active Orders Without Deadlines'
        }
        size="lg"
      >
        {infoModalKind === 'UNSCHEDULED' ? (
          <div className="space-y-3">
            <p className="text-xs text-brand-secondary">
              These active orders do not have planned start and end production
              dates yet. Choose any order below to assign studio production dates.
            </p>
            {unscheduledData.orders.length === 0 ? (
              <p className="text-sm text-brand-secondary py-4 text-center">
                All active pre-ready orders currently have production schedules.
              </p>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {unscheduledData.orders.map((ord) => (
                  <div
                    key={ord.orderId}
                    className="p-3 rounded-xl border border-brand-border bg-[#FAFCFB] flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-semibold text-brand-ink">
                          {ord.orderNumber}
                        </span>
                        <StatusBadge status={ord.status} />
                        {ord.deadlineStatus && (
                          <StatusBadge status={ord.deadlineStatus} />
                        )}
                      </div>
                      <p className="text-xs text-brand-secondary mt-0.5">
                        {ord.customerName} · {ord.productTemplateName}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setInfoModalKind(null);
                        setScheduleOrderId(ord.orderId);
                      }}
                    >
                      Schedule
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-brand-secondary">
              These active orders have no expected delivery date saved. CraftFlow
              never invents artificial calendar events for orders without deadlines.
            </p>
            {noDeadlineOrders.length === 0 ? (
              <p className="text-sm text-brand-secondary py-4 text-center">
                All active orders have an expected delivery date.
              </p>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {noDeadlineOrders.map((ord) => (
                  <div
                    key={ord.id}
                    className="p-3 rounded-xl border border-brand-border bg-[#FAFCFB] flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-brand-ink">
                          {ord.orderNumber}
                        </span>
                        <StatusBadge status={ord.status} />
                      </div>
                      <p className="text-xs text-brand-secondary mt-0.5">
                        {ord.customerSnapshot?.name || 'Customer'} ·{' '}
                        {ord.templateSnapshot?.templateName || 'Custom Order'}
                      </p>
                    </div>
                    <Link
                      to={ROUTES.ORDER_DETAIL.replace(':id', ord.id)}
                      onClick={() => setInfoModalKind(null)}
                    >
                      <Button variant="secondary" size="sm">
                        View Order
                      </Button>
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
