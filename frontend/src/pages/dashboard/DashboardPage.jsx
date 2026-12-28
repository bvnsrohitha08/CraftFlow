import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { ROUTES } from '../../constants/routes';
import { useAuth } from '../../hooks/useAuth';
import { useDashboard } from '../../hooks/useDashboard';
import { useOrdersList } from '../../hooks/useOrders';
import { useNotificationSummary } from '../../hooks/useNotificationSummary';
import { TopHeader } from '../../components/layout/TopHeader';
import { MobileNavDrawer } from '../../components/layout/MobileNavDrawer';
import { ErrorState, Skeleton } from '../../components/ui';
import { DashboardKpiStrip } from '../../components/dashboard/DashboardKpiStrip';
import { OrderProgressCard } from '../../components/dashboard/OrderProgressCard';
import { UpcomingDeadlinesCard } from '../../components/dashboard/UpcomingDeadlinesCard';
import { RecentOrdersCard } from '../../components/dashboard/RecentOrdersCard';
import { QuickActionsCard } from '../../components/dashboard/QuickActionsCard';
import { FinancialOverviewCard } from '../../components/dashboard/FinancialOverviewCard';
import { StudioSnapshotCard } from '../../components/dashboard/StudioSnapshotCard';
import './DashboardPage.css';

function getGreeting(name) {
  const hour = new Date().getHours();
  const dayPart = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
  const token = String(name || '').trim().split(/\s+/)[0] || 'Artisan';
  const shortName = token.length > 16 ? token.slice(0, 15) + '…' : token;
  return `Good ${dayPart}, ${shortName}!`;
}

function StudioGreeting({ name }) {
  return (
    <section className="cfr-hero" aria-labelledby="cfr-greeting">
      <div className="cfr-greeting">
        <h1 id="cfr-greeting">{getGreeting(name)} <span aria-hidden="true">👋</span></h1>
        <p>Here's what's happening in your studio today.</p>
        <div className="cfr-greeting-rule" aria-hidden="true" />
      </div>
      <img
        className="cfr-hero-art"
        src="/images/craftflow-watercolor/dashboard-still-life.png"
        alt=""
        width="1903"
        height="826"
        decoding="async"
      />
      <Link to={ROUTES.ORDER_NEW} className="cfr-new-order">
        <Plus size={18} aria-hidden="true" />
        New Order
      </Link>
    </section>
  );
}

function LoadingDashboard() {
  return (
    <div aria-busy="true" aria-label="Loading dashboard" className="cfr-content">
      <Skeleton className="h-36 rounded-2xl" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Skeleton className="h-44 rounded-2xl" />
        <Skeleton className="h-44 rounded-2xl" />
      </div>
      <Skeleton className="h-28 rounded-2xl" />
    </div>
  );
}

/**
 * Full-width watercolor studio dashboard. All metrics are from the existing live
 * dashboard and order hooks; the artwork is purely presentational.
 */
export function DashboardPage() {
  const { user } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuTrigger = useRef(null);
  const { unreadCount, hasUnread } = useNotificationSummary();
  const [preset, setPreset] = useState('ALL_TIME');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const dateRangeError = preset === 'CUSTOM' && startDate && endDate && startDate > endDate
    ? 'Start date cannot be after end date.' : '';

  const {
    overview, orderAnalytics, productionAnalytics, deadlineAnalytics, financialAnalytics,
    isLoading, isFetching, isError, error, refetch,
  } = useDashboard({ preset, startDate, endDate, deadlineLimit: 20 });
  const { orders, isLoading: isLoadingOrders } = useOrdersList();

  function handlePresetChange(nextPreset) {
    setPreset(nextPreset);
    if (nextPreset !== 'CUSTOM') {
      setStartDate('');
      setEndDate('');
    }
  }

  return (
    <div className="cfr-shell">
      <TopHeader menuTriggerRef={menuTrigger} onOpenMobileMenu={() => setMenuOpen(true)}
        showUnreadDot={hasUnread} notificationBadge={unreadCount} forcedActiveKey="dashboard" />
      <MobileNavDrawer isOpen={menuOpen} onClose={() => setMenuOpen(false)}
        returnFocusRef={menuTrigger} notificationBadge={unreadCount} forcedActiveKey="dashboard" />
      {/* Full-bleed hand-painted watercolor paper and botanical framing.
          The empty central canvas is separate from all real widgets and text. */}
      <div className="cf-watercolor-wash cfr-wash" aria-hidden="true" />
      <main className="cfr-main">
        {isLoading ? <LoadingDashboard /> : isError && !overview ? (
          <div className="cfr-error bg-brand-card rounded-2xl border border-brand-border shadow-card">
            <ErrorState title="Unable to load dashboard analytics"
              message={error?.message || 'Could not reach CraftFlow dashboard services. Check your connection and try again.'}
              onRetry={() => void refetch()} />
          </div>
        ) : (
          <div className="cfr-content">
            {isError && overview && (
              <div role="alert" className="rounded-xl border border-semantic-error/30 bg-[#FEF2F2] px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-semantic-error">
                <span>{error?.message || 'Could not refresh dashboard metrics.'}</span>
                <button type="button" onClick={() => void refetch()} className="font-semibold underline shrink-0">Retry</button>
              </div>
            )}
            <StudioGreeting name={user?.name} />
            <div className="cfr-kpis">
              <DashboardKpiStrip overview={overview} productionAnalytics={productionAnalytics}
                financialAnalytics={financialAnalytics} />
            </div>
            <section className="cfr-primary" aria-label="Order progress and upcoming deadlines">
              <OrderProgressCard className="cfr-overview" orderAnalytics={orderAnalytics} overview={overview} />
              <UpcomingDeadlinesCard className="cfr-attention" deadlineAnalytics={deadlineAnalytics} title="Needs Your Attention" />
            </section>
            <div className="cfr-recent"><RecentOrdersCard orders={orders} isLoading={isLoadingOrders} /></div>
            <div className="cfr-quick"><QuickActionsCard /></div>
            <section className="cfr-secondary grid grid-cols-1 lg:grid-cols-12 items-stretch" aria-label="Financial and studio insights">
              <FinancialOverviewCard financialAnalytics={financialAnalytics} preset={preset}
                startDate={startDate} endDate={endDate} dateRangeError={dateRangeError}
                isFetching={isFetching} onPresetChange={handlePresetChange}
                onStartDateChange={setStartDate} onEndDateChange={setEndDate} />
              <StudioSnapshotCard overview={overview} financialAnalytics={financialAnalytics} />
            </section>
          </div>
        )}
      </main>
    </div>
  );
}

export default DashboardPage;
