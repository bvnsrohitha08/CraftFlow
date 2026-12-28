import { Link } from 'react-router-dom';
import { ArrowRight, Plus, ShoppingBag } from 'lucide-react';
import { ROUTES } from '../../constants/routes';
import { formatDate, formatINR } from '../../utils/formatters';
import { Button, Skeleton, StatusBadge } from '../ui';

const getRowAccentColor = (status) => {
  if (status === 'COMPLETED' || status === 'DELIVERED' || status === 'PICKED_UP') {
    return 'bg-brand-teal';
  }
  if (status === 'DISPATCHED' || status === 'READY_FOR_DELIVERY') {
    return 'bg-[#5FA8C4]';
  }
  if (status === 'CANCELLED') {
    return 'bg-[#B8C4C1]';
  }
  return 'bg-brand-coral';
};

/**
 * Clean, spacious Recent Orders table restoring Playfair Display heading,
 * original mint-tinted table header (#EEF7F4), and sage-mint #DCE8E4 borders.
 */
export function RecentOrdersCard({ orders = [], isLoading = false }) {
  const recentOrders = [...orders]
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
    .slice(0, 6);

  return (
    <section
      aria-label="Recent orders"
      className="bg-brand-card rounded-2xl border border-brand-border shadow-card overflow-hidden"
    >
      <div className="px-5 py-3.5 border-b border-brand-border flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <ShoppingBag className="h-5 w-5 text-brand-teal shrink-0" aria-hidden="true" />
          <h2 className="font-display text-[19px] font-bold text-brand-ink">
            Recent Orders
          </h2>
        </div>

        <Link
          to={ROUTES.ORDERS}
          className="inline-flex items-center gap-1 text-xs font-semibold text-brand-teal hover:underline shrink-0"
        >
          <span>View All Orders</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {isLoading && orders.length === 0 ? (
        <div className="p-5 space-y-2.5">
          <Skeleton className="h-10 rounded-xl" />
          <Skeleton className="h-10 rounded-xl" />
          <Skeleton className="h-10 rounded-xl" />
        </div>
      ) : recentOrders.length === 0 ? (
        <div className="p-7 text-center space-y-2.5">
          <ShoppingBag className="h-7 w-7 text-brand-teal/45 mx-auto" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-brand-ink">No custom orders yet</p>
            <p className="text-xs text-brand-muted mt-0.5">
              Create your first custom order to track crafting progress, deliveries, and payments here.
            </p>
          </div>
          <Link to={ROUTES.ORDER_NEW} className="inline-block">
            <Button size="sm" variant="primary" leftIcon={<Plus className="h-4 w-4" />}>
              New Order
            </Button>
          </Link>
        </div>
      ) : (
        <>
          {/* Desktop & Tablet Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#EEF7F4] border-b border-brand-border text-[11.5px] font-semibold uppercase tracking-wider text-brand-muted">
                  <th className="py-2.5 px-5">Order Ref.</th>
                  <th className="py-2.5 px-4">Customer</th>
                  <th className="py-2.5 px-4">Product</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Due Date</th>
                  <th className="py-2.5 px-5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF4F2] text-[13.5px]">
                {recentOrders.map((order) => {
                  const totalAmt =
                    order.financeSummary?.paymentSummary?.finalOrderAmount ??
                    order.pricing?.finalOrderAmount ??
                    null;
                  const unitCount =
                    order.productionSummary?.totalOrderedQuantity ??
                    (order.items || []).reduce((s, it) => s + Number(it.quantity || 0), 0);

                  return (
                    <tr
                      key={order.id}
                      className="hover:bg-[#F7FBFA] transition-colors"
                    >
                      <td className="py-3 px-5 font-semibold text-brand-ink whitespace-nowrap">
                        <Link
                          to={ROUTES.ORDER_DETAIL.replace(':id', order.id)}
                          className="inline-flex items-center gap-2.5 hover:text-brand-teal transition-colors"
                        >
                          <span
                            className={`h-4 w-1 rounded-full shrink-0 ${getRowAccentColor(order.status)}`}
                            aria-hidden="true"
                          />
                          <span>{order.orderNumber}</span>
                        </Link>
                      </td>
                      <td className="py-3 px-4 text-brand-ink max-w-[180px] truncate">
                        {order.customerSnapshot?.name || 'Customer'}
                      </td>
                      <td className="py-3 px-4 text-brand-muted max-w-[220px] truncate">
                        {order.templateSnapshot?.templateName || 'Custom Order'} ({unitCount}{' '}
                        {unitCount === 1 ? 'unit' : 'units'})
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusBadge status={order.status} size="sm" />
                      </td>
                      <td className="py-3 px-4 text-xs text-brand-muted whitespace-nowrap">
                        {order.expectedDeliveryDate
                          ? formatDate(order.expectedDeliveryDate)
                          : 'No deadline'}
                      </td>
                      <td className="py-3 px-5 text-right font-bold text-brand-ink tabular-nums whitespace-nowrap">
                        {totalAmt !== null && totalAmt !== undefined
                          ? formatINR(totalAmt)
                          : 'Unpriced'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Card Stack */}
          <div className="md:hidden divide-y divide-[#EEF4F2]">
            {recentOrders.map((order) => {
              const totalAmt =
                order.financeSummary?.paymentSummary?.finalOrderAmount ??
                order.pricing?.finalOrderAmount ??
                null;
              return (
                <Link
                  key={order.id}
                  to={ROUTES.ORDER_DETAIL.replace(':id', order.id)}
                  className="block p-4 hover:bg-[#F7FBFA] transition-colors space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 font-semibold text-sm text-brand-ink truncate">
                      <span
                        className={`h-3.5 w-1 rounded-full shrink-0 ${getRowAccentColor(order.status)}`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{order.orderNumber}</span>
                    </span>
                    <StatusBadge status={order.status} size="sm" />
                  </div>
                  <p className="text-xs text-brand-muted truncate pl-3">
                    {order.customerSnapshot?.name || 'Customer'} ·{' '}
                    {order.templateSnapshot?.templateName || 'Custom Order'}
                  </p>
                  <div className="flex items-center justify-between gap-2 text-xs pl-3">
                    <span className="font-bold text-brand-ink tabular-nums">
                      {totalAmt !== null && totalAmt !== undefined
                        ? formatINR(totalAmt)
                        : 'Unpriced'}
                    </span>
                    <span className="text-brand-muted">
                      {order.expectedDeliveryDate
                        ? `Due ${formatDate(order.expectedDeliveryDate)}`
                        : 'No deadline'}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
