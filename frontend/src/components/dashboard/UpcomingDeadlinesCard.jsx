import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Calendar,
  ChevronRight,
  ShoppingBag,
  Users,
  Wallet,
} from 'lucide-react';
import { ROUTES } from '../../constants/routes';
import { cn } from '../../utils/cn';
import { formatDate, formatPaiseINR } from '../../utils/formatters';

const buildUrgencyBadge = (daysRemaining) => {
  if (daysRemaining === null || daysRemaining === undefined) {
    return { label: 'Scheduled', style: 'bg-[#EEF4F2] text-brand-ink' };
  }
  if (daysRemaining < 0) {
    const overdueDays = Math.abs(daysRemaining);
    return {
      label: overdueDays === 1 ? 'Overdue 1d' : `Overdue ${overdueDays}d`,
      style: 'bg-[#FDEDEC] text-[#B02A1E]',
    };
  }
  if (daysRemaining === 0) return { label: 'Today', style: 'bg-[#FCEBE5] text-[#B8442F]' };
  if (daysRemaining === 1) return { label: 'Tomorrow', style: 'bg-[#FCEBE5] text-[#B8442F]' };
  return { label: `In ${daysRemaining}d`, style: 'bg-[#E5F4EE] text-[#1F7A5A]' };
};

const normalizeDeadlines = (deadlineAnalytics, timeZone) => {
  if (!deadlineAnalytics) return [];

  const items = [];
  const seen = new Set();
  const pushUnique = (entry) => {
    if (seen.has(entry.key)) return;
    seen.add(entry.key);
    items.push(entry);
  };

  for (const item of deadlineAnalytics.overdueOrders || []) {
    pushUnique({
      key: `delivery:${item.orderId}`,
      orderId: item.orderId,
      title: `Order #${item.orderNumber} overdue`,
      subtitle: `${item.customerName} · Due ${formatDate(item.expectedDeliveryDate, { timeZone })}`,
      daysRemaining: item.daysRemaining,
      icon: AlertTriangle,
      iconBg: 'bg-[#FDEDEC] text-[#C0392B]',
    });
  }

  for (const item of [
    ...(deadlineAnalytics.overduePaymentOrders || []),
    ...(deadlineAnalytics.upcomingPaymentDeadlines || []),
  ]) {
    const formatted = formatDate(item.paymentDueDate, { timeZone });
    const pendingText =
      item.pendingPaymentPaise !== null && item.pendingPaymentPaise !== undefined
        ? formatPaiseINR(item.pendingPaymentPaise)
        : '';
    pushUnique({
      key: `payment:${item.orderId}`,
      orderId: item.orderId,
      title: `${pendingText || 'Payment'} due — ${item.orderNumber}`,
      subtitle: `${item.customerName} · Due ${formatted}`,
      daysRemaining: item.daysRemaining,
      icon: Wallet,
      iconBg: 'bg-[#FCEBE5] text-[#D15B44]',
    });
  }

  for (const item of deadlineAnalytics.upcomingOrderDeadlines || []) {
    const formatted = formatDate(item.expectedDeliveryDate, { timeZone });
    pushUnique({
      key: `delivery:${item.orderId}`,
      orderId: item.orderId,
      title: `Order #${item.orderNumber} delivery`,
      subtitle: `${item.customerName} · Due ${formatted}`,
      daysRemaining: item.daysRemaining,
      icon: ShoppingBag,
      iconBg:
        item.daysRemaining <= 1
          ? 'bg-[#FCEBE5] text-[#D15B44]'
          : 'bg-[#EBF6F3] text-brand-teal',
    });
  }

  for (const item of deadlineAnalytics.upcomingCustomerPickups || []) {
    const formatted = formatDate(item.scheduledPickupDate, { timeZone });
    pushUnique({
      key: `pickup:${item.orderId}`,
      orderId: item.orderId,
      title: `Pickup — ${item.orderNumber}`,
      subtitle: `${item.customerName} · ${formatted}`,
      daysRemaining: item.daysRemaining,
      icon: Users,
      iconBg: 'bg-[#FCEBE5] text-[#D15B44]',
    });
  }

  items.sort((a, b) => {
    const aDays = a.daysRemaining ?? Number.MAX_SAFE_INTEGER;
    const bDays = b.daysRemaining ?? Number.MAX_SAFE_INTEGER;
    if (aDays !== bDays) return aDays - bDays;
    return String(a.title || '').localeCompare(String(b.title || ''));
  });

  return items;
};

/**
 * Compact Needs Your Attention panel restoring Playfair Display heading,
 * #DCE8E4 sage-mint border, and Modern Teal & Coral styling.
 */
export function UpcomingDeadlinesCard({
  deadlineAnalytics,
  title = 'Needs Your Attention',
  className = 'lg:col-span-6',
}) {
  const timeZone = deadlineAnalytics?.timezone || 'Asia/Kolkata';
  const allDeadlines = normalizeDeadlines(deadlineAnalytics, timeZone);
  const visibleDeadlines = allDeadlines.slice(0, 4);

  return (
    <div
      className={`${className} bg-brand-card rounded-2xl border border-brand-border px-5 py-3.5 shadow-card flex flex-col justify-between min-w-0`}
    >
      <div>
        <div className="flex items-center justify-between gap-3 mb-2">
          <div className="flex items-center gap-2.5">
            <Bell className="h-5 w-5 text-[#D15B44]" aria-hidden="true" />
            <h2 className="font-display text-[19px] font-bold text-brand-ink">
              {title}
            </h2>
          </div>
          <Link
            to={ROUTES.CALENDAR}
            className="inline-flex items-center gap-1 text-xs font-semibold text-brand-teal hover:underline shrink-0"
          >
            <span>View Calendar</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {visibleDeadlines.length > 0 ? (
          <div className="divide-y divide-[#EEF4F2]">
            {visibleDeadlines.map((item) => {
              const Icon = item.icon;
              const badge = buildUrgencyBadge(item.daysRemaining);
              return (
                <Link
                  key={item.key}
                  to={`/orders/${item.orderId}`}
                  className="py-2.5 first:pt-1 last:pb-1 -mx-2 px-2 rounded-xl flex items-center justify-between gap-3 hover:bg-[#F7FBFA] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={cn(
                        'h-9 w-9 rounded-xl flex items-center justify-center shrink-0',
                        item.iconBg
                      )}
                    >
                      <Icon className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold text-brand-ink truncate">
                        {item.title}
                      </p>
                      <p className="text-xs text-brand-muted truncate">
                        {item.subtitle}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={cn(
                        'px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap',
                        badge.style
                      )}
                    >
                      {badge.label}
                    </span>
                    <ChevronRight className="h-4 w-4 text-brand-muted" aria-hidden="true" />
                  </div>
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="py-6 text-center rounded-xl border border-dashed border-brand-border bg-brand-bg">
            <Calendar className="h-7 w-7 text-brand-teal/50 mx-auto mb-1.5" aria-hidden="true" />
            <p className="text-sm font-semibold text-brand-ink">
              All clear for now
            </p>
            <p className="text-xs text-brand-muted max-w-xs mx-auto mt-0.5">
              Overdue orders, upcoming delivery deadlines, pickups, and payment dues will surface here automatically.
            </p>
          </div>
        )}
      </div>

      {allDeadlines.length > visibleDeadlines.length && (
        <div className="pt-2 mt-2 border-t border-[#EEF4F2] text-right">
          <Link
            to={ROUTES.CALENDAR}
            className="text-[11.5px] font-semibold text-brand-teal hover:underline"
          >
            + {allDeadlines.length - visibleDeadlines.length} more in Calendar
          </Link>
        </div>
      )}
    </div>
  );
}
