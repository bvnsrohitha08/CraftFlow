import { useState } from 'react';
import { ArrowRight, ClipboardCheck } from 'lucide-react';
import { Cell, Pie, PieChart, Tooltip } from 'recharts';

const ORDER_STATUS_SERIES = [
  { key: 'COMPLETED', label: 'Completed', color: '#287D78' },
  { key: 'IN_PROGRESS', label: 'In Production', color: '#52A69B' },
  { key: 'CONFIRMED', label: 'Confirmed', color: '#F2B880' },
  { key: 'NEW', label: 'Pending / New', color: '#ED856E' },
  { key: 'READY_FOR_DELIVERY', label: 'Ready for Delivery', color: '#4B9BB8' },
  { key: 'DISPATCHED', label: 'Dispatched', color: '#2F7D96' },
  { key: 'AWAITING_PICKUP', label: 'Awaiting Pickup', color: '#8BB2BD' },
  { key: 'DELIVERED', label: 'Delivered', color: '#3FA488' },
  { key: 'PICKED_UP', label: 'Picked Up', color: '#2F8F76' },
  { key: 'CANCELLED', label: 'Cancelled', color: '#D4D9DA' },
];

function OrderDonutTooltip({ active, payload }) {
  if (!active || !payload || !payload.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="rounded-xl border border-brand-border bg-brand-card px-3 py-2 shadow-elevated text-xs">
      <div className="flex items-center gap-2 font-semibold text-brand-ink">
        <span
          className="h-2.5 w-2.5 rounded-full shrink-0"
          style={{ backgroundColor: item.color }}
        />
        <span>{item.label}</span>
      </div>
      <p className="mt-1 font-medium text-brand-ink tabular-nums">
        {item.count} {item.count === 1 ? 'order' : 'orders'} ({item.pctLabel})
      </p>
    </div>
  );
}

/**
 * Compact Order Overview panel restoring original Playfair Display card heading,
 * Modern Teal & Coral palette, and sage-mint #DCE8E4 borders, with non-zero statuses by default.
 */
export function OrderProgressCard({
  orderAnalytics,
  overview,
  title = 'Order Overview',
  className = 'lg:col-span-6',
}) {
  const [showAllStatuses, setShowAllStatuses] = useState(false);
  const countByStatus = orderAnalytics?.countByStatus || {};

  const statusRows = ORDER_STATUS_SERIES.map((meta) => ({
    ...meta,
    count: Number(countByStatus[meta.key] ?? 0),
  }));

  const computedTotal = statusRows.reduce((sum, item) => sum + item.count, 0);
  const totalOrders =
    overview?.totalOrders !== undefined ? Number(overview.totalOrders) : computedTotal;
  const safeDenominator = computedTotal > 0 ? computedTotal : totalOrders;

  const enrichedRows = statusRows.map((item) => {
    const rawPct = safeDenominator > 0 ? (item.count / safeDenominator) * 100 : 0;
    const formattedPct =
      rawPct === 0
        ? '0%'
        : Number.isInteger(rawPct)
          ? `${rawPct}%`
          : `${rawPct.toFixed(0)}%`;
    return { ...item, pctLabel: formattedPct };
  });

  const activeSegments = enrichedRows.filter((item) => item.count > 0);
  const hasOrders = safeDenominator > 0 && activeSegments.length > 0;
  const visibleRows = showAllStatuses
    ? enrichedRows
    : hasOrders
      ? activeSegments
      : enrichedRows.slice(0, 4);

  return (
    <div
      className={`${className} bg-brand-card rounded-2xl border border-brand-border px-5 py-3.5 shadow-card flex flex-col justify-between min-w-0`}
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2.5">
          <ClipboardCheck className="h-5 w-5 text-brand-teal" aria-hidden="true" />
          <h2 className="font-display text-[19px] font-bold text-brand-ink">
            {title}
          </h2>
        </div>
        {hasOrders && activeSegments.length < enrichedRows.length && (
          <button
            type="button"
            onClick={() => setShowAllStatuses((prev) => !prev)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-brand-teal hover:underline shrink-0"
          >
            <span>
              {showAllStatuses
                ? 'Active statuses'
                : `All ${enrichedRows.length} statuses`}
            </span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-5 my-auto">
        {/* Donut Chart */}
        <div className="relative w-[134px] min-w-[134px] h-[134px] shrink-0 flex items-center justify-center">
          {hasOrders ? (
            <PieChart width={134} height={134}>
              <Pie
                data={activeSegments}
                dataKey="count"
                nameKey="label"
                cx={67}
                cy={67}
                innerRadius={42}
                outerRadius={62}
                paddingAngle={activeSegments.length > 1 ? 2 : 0}
                stroke="none"
                isAnimationActive={false}
              >
                {activeSegments.map((entry) => (
                  <Cell key={entry.key} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip content={<OrderDonutTooltip />} />
            </PieChart>
          ) : (
            <svg viewBox="0 0 134 134" className="w-full h-full" aria-hidden="true">
              <circle
                cx="67"
                cy="67"
                r="52"
                fill="none"
                stroke="#E5F1ED"
                strokeWidth="18"
              />
            </svg>
          )}

          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-[26px] font-bold text-brand-ink leading-none tabular-nums">
              {totalOrders}
            </span>
            <span className="text-[11px] font-medium text-brand-muted mt-1">
              Total Orders
            </span>
          </div>
        </div>

        {/* Status Legend */}
        <div className="flex-1 w-full space-y-2 text-[13px]">
          {visibleRows.map((seg) => (
            <div
              key={seg.key}
              className={`flex items-center justify-between gap-2 ${
                seg.count === 0 ? 'opacity-60' : ''
              }`}
            >
              <span className="flex items-center gap-2.5 text-brand-ink font-medium min-w-0">
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="truncate">{seg.label}</span>
              </span>
              <span className="flex items-center gap-1.5 shrink-0 tabular-nums">
                <span className="font-bold text-brand-ink">{seg.count}</span>
                <span className="text-xs text-brand-muted w-10 text-right">
                  ({seg.pctLabel})
                </span>
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
