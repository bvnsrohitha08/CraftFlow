import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart2,
  BarChart3,
  Calendar,
  ChevronDown,
  ClipboardCheck,
  Coins,
  Layers,
  PlusCircle,
  ShoppingBag,
  Truck,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';
import { ROUTES } from '../../constants/routes';
import { WorkspaceLayout } from '../../layouts/WorkspaceLayout';
import { cn } from '../../utils/cn';

const KPI_CARDS = [
  {
    key: 'sales',
    label: 'Sales Value',
    value: '₹48,500',
    delta: '+12.4%',
    icon: ShoppingBag,
    cardBg: 'bg-gradient-to-br from-[#F1FAF7] to-[#E6F5F0]',
    border: 'border-[#D5EBE4]',
    iconBg: 'bg-[#D7ECE6]/85 text-brand-teal',
    waveColor: '#D4ECE5',
  },
  {
    key: 'payments',
    label: 'Payments Received',
    value: '₹42,000',
    delta: '+10.8%',
    icon: Coins,
    cardBg: 'bg-gradient-to-br from-[#F2FAF7] to-[#E9F6F0]',
    border: 'border-[#D5EBE4]',
    iconBg: 'bg-[#D7ECE6]/85 text-brand-teal',
    waveColor: '#D6EDE3',
  },
  {
    key: 'profit',
    label: 'Estimated Profit',
    value: '₹20,000',
    delta: '+15.6%',
    icon: BarChart3,
    cardBg: 'bg-gradient-to-br from-[#FEF5F2] to-[#FCECE6]',
    border: 'border-[#F5DBD2]',
    iconBg: 'bg-[#FADDD3]/80 text-[#D15B44]',
    waveColor: '#FBE0D6',
  },
];

const CHART_SERIES = {
  '30d': {
    labels: ['1 Mar', '5 Mar', '9 Mar', '13 Mar', '17 Mar', '21 Mar', '25 Mar', '30 Mar'],
    sales: [10000, 18000, 22500, 29800, 36500, 42800, 47200, 48500],
    payments: [7000, 14500, 17200, 22200, 28500, 34200, 39800, 42000],
    profit: [3500, 7200, 7900, 9800, 13400, 16600, 19200, 20000],
  },
  '7d': {
    labels: ['24 Mar', '25 Mar', '26 Mar', '27 Mar', '28 Mar', '29 Mar', '30 Mar'],
    sales: [41000, 42500, 44200, 45600, 46800, 47900, 48500],
    payments: [34000, 35800, 37100, 38900, 40100, 41200, 42000],
    profit: [16200, 17100, 17800, 18400, 19000, 19600, 20000],
  },
};

const ORDER_SEGMENTS = [
  { label: 'New Orders', count: 5, pct: 14, color: '#9FD4C5' },
  { label: 'Confirmed', count: 4, pct: 11, color: '#6CC1AC' },
  { label: 'In Progress', count: 8, pct: 22, color: '#ED8E76' },
  { label: 'Ready for Delivery', count: 3, pct: 8, color: '#F6C69F' },
  { label: 'Dispatched', count: 2, pct: 6, color: '#8ED1C1' },
  { label: 'Awaiting Pickup', count: 2, pct: 6, color: '#9BB9C2' },
  { label: 'Completed', count: 12, pct: 33, color: '#26857D' },
];

const UPCOMING_DEADLINES = [
  {
    id: 'CF-1042',
    subtitle: 'Delivery due tomorrow',
    pill: 'Tomorrow',
    pillStyle: 'bg-[#FCEBE5] text-[#B8442F]',
    icon: ShoppingBag,
    iconBg: 'bg-[#FDF0EC] text-[#D15B44]',
  },
  {
    id: 'CF-1039',
    subtitle: 'Dispatch by 2 Apr',
    pill: 'In 2 days',
    pillStyle: 'bg-[#E5F4EE] text-[#1F7A5A]',
    icon: Truck,
    iconBg: 'bg-[#EBF6F3] text-brand-teal',
  },
  {
    id: 'CF-1045',
    subtitle: 'Customer pickup on 4 Apr',
    pill: 'In 4 days',
    pillStyle: 'bg-[#E5F4EE] text-[#1F7A5A]',
    icon: Users,
    iconBg: 'bg-[#FDF0EC] text-[#D15B44]',
  },
];

const QUICK_ACTIONS = [
  {
    label: 'Create Order',
    to: ROUTES.ORDER_NEW,
    icon: PlusCircle,
    bg: 'bg-[#EAF6F3] hover:bg-[#DCF0EB]',
    iconColor: 'text-brand-teal',
  },
  {
    label: 'Add Customer',
    to: ROUTES.CUSTOMERS,
    icon: UserPlus,
    bg: 'bg-[#FDF1ED] hover:bg-[#FCE2DA]',
    iconColor: 'text-[#D15B44]',
  },
  {
    label: 'New Template',
    to: ROUTES.TEMPLATES,
    icon: Layers,
    bg: 'bg-[#EAF6F3] hover:bg-[#DCF0EB]',
    iconColor: 'text-brand-teal',
  },
  {
    label: 'Open Calendar',
    to: ROUTES.CALENDAR,
    icon: Calendar,
    bg: 'bg-[#FDF1ED] hover:bg-[#FCE2DA]',
    iconColor: 'text-[#D15B44]',
  },
];

function buildSmoothPath(points) {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

function FinancialOverviewChart({ range }) {
  const dataset = CHART_SERIES[range] || CHART_SERIES['30d'];
  const width = 620;
  const height = 220;
  const pad = { top: 14, right: 16, bottom: 26, left: 56 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const maxY = 60000;

  const mapSeries = (values) =>
    values.map((val, idx) => ({
      x: pad.left + (idx / (values.length - 1)) * plotW,
      y: pad.top + plotH - (val / maxY) * plotH,
    }));

  const salesPts = mapSeries(dataset.sales);
  const paymentsPts = mapSeries(dataset.payments);
  const profitPts = mapSeries(dataset.profit);

  const buildArea = (pts) => {
    const line = buildSmoothPath(pts);
    const baseY = pad.top + plotH;
    return `${line} L ${pts[pts.length - 1].x} ${baseY} L ${pts[0].x} ${baseY} Z`;
  };

  const yTicks = [0, 10000, 20000, 30000, 40000, 50000, 60000];

  return (
    <div className="w-full">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible">
        <defs>
          <linearGradient id="cfSalesGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#287D78" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#287D78" stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id="cfPayGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#56B89D" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#56B89D" stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id="cfProfitGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ED947E" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#ED947E" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {yTicks.map((tick) => {
          const y = pad.top + plotH - (tick / maxY) * plotH;
          return (
            <g key={tick}>
              <line
                x1={pad.left}
                y1={y}
                x2={width - pad.right}
                y2={y}
                stroke="#EDF3F1"
                strokeWidth="1"
              />
              <text
                x={pad.left - 8}
                y={y + 3.5}
                textAnchor="end"
                fontSize="10.5"
                fill="#647872"
              >
                {tick === 0 ? '₹0' : `₹${tick.toLocaleString('en-IN')}`}
              </text>
            </g>
          );
        })}

        <path d={buildArea(salesPts)} fill="url(#cfSalesGrad)" />
        <path d={buildArea(paymentsPts)} fill="url(#cfPayGrad)" />
        <path d={buildArea(profitPts)} fill="url(#cfProfitGrad)" />

        <path d={buildSmoothPath(salesPts)} fill="none" stroke="#1F6F69" strokeWidth="2.4" strokeLinecap="round" />
        <path d={buildSmoothPath(paymentsPts)} fill="none" stroke="#53B89C" strokeWidth="2.2" strokeLinecap="round" />
        <path d={buildSmoothPath(profitPts)} fill="none" stroke="#ED876F" strokeWidth="2.2" strokeLinecap="round" />

        <circle cx={salesPts.at(-1).x} cy={salesPts.at(-1).y} r="4" fill="#1F6F69" stroke="#FFFFFF" strokeWidth="1.5" />
        <circle cx={paymentsPts.at(-1).x} cy={paymentsPts.at(-1).y} r="4" fill="#53B89C" stroke="#FFFFFF" strokeWidth="1.5" />
        <circle cx={profitPts.at(-1).x} cy={profitPts.at(-1).y} r="4" fill="#ED876F" stroke="#FFFFFF" strokeWidth="1.5" />

        {dataset.labels.map((label, idx) => {
          const x = pad.left + (idx / (dataset.labels.length - 1)) * plotW;
          return (
            <text
              key={label}
              x={x}
              y={height - 6}
              textAnchor="middle"
              fontSize="10.5"
              fill="#647872"
            >
              {label}
            </text>
          );
        })}
      </svg>

      <div className="flex flex-wrap items-center justify-center gap-6 pt-3 text-xs font-medium text-brand-ink">
        <span className="inline-flex items-center gap-2">
          <span className="w-3.5 h-1 rounded-full bg-[#1F6F69]" />
          <span>Sales (₹48,500)</span>
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="w-3.5 h-1 rounded-full bg-[#53B89C]" />
          <span>Payments (₹42,000)</span>
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="w-3.5 h-1 rounded-full bg-[#ED876F]" />
          <span>Profit (₹20,000)</span>
        </span>
      </div>
    </div>
  );
}

function OrderDonutChart() {
  const total = useMemo(
    () => ORDER_SEGMENTS.reduce((sum, seg) => sum + seg.count, 0),
    []
  );
  const radius = 58;
  const circumference = 2 * Math.PI * radius;

  let cumulative = 0;
  const arcs = ORDER_SEGMENTS.map((seg) => {
    const frac = seg.count / total;
    const strokeLength = frac * circumference;
    const dashOffset = -cumulative * circumference;
    cumulative += frac;
    return {
      ...seg,
      strokeDasharray: `${Math.max(0, strokeLength - 2)} ${circumference}`,
      strokeDashoffset: dashOffset,
    };
  });

  return (
    <div className="relative w-40 h-40 shrink-0 flex items-center justify-center">
      <svg viewBox="0 0 150 150" className="w-full h-full -rotate-90">
        {arcs.map((arc) => (
          <circle
            key={arc.label}
            cx="75"
            cy="75"
            r={radius}
            fill="none"
            stroke={arc.color}
            strokeWidth="21"
            strokeDasharray={arc.strokeDasharray}
            strokeDashoffset={arc.strokeDashoffset}
          />
        ))}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-[26px] font-bold text-brand-ink leading-none">
          {total}
        </span>
        <span className="text-[11px] font-medium text-brand-muted mt-1">
          Total Orders
        </span>
      </div>
    </div>
  );
}

/**
 * Development-only Dashboard Visual Prototype matching the approved Modern Teal & Coral reference.
 * Uses illustrative sample figures strictly for visual layout inspection at /__dashboard-preview.
 */
export function DashboardPreviewPage() {
  const [chartRange, setChartRange] = useState('30d');

  return (
    <WorkspaceLayout
      forcedActiveKey="dashboard"
      notificationBadge={3}
      greetingOverride="Good morning, Artisan!"
      showUnreadDot
    >
      <div className="space-y-5">
        {/* Dev-only notice badge */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-brand-card border border-brand-border text-xs text-brand-muted">
          <span>
            <strong className="text-brand-ink">Visual Prototype (Dev Only):</strong> Illustrative
            sample figures matching your approved CraftFlow dashboard design reference.
          </span>
          <Link
            to={ROUTES.DESIGN_SYSTEM_PREVIEW}
            className="font-semibold text-brand-teal hover:underline"
          >
            View Design System Components →
          </Link>
        </div>

        {/* Row 1: Three Prominent KPI Cards */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {KPI_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.key}
                className={cn(
                  'relative overflow-hidden rounded-2xl border px-5 py-4 shadow-[0_2px_12px_rgba(38,61,59,0.04)]',
                  card.cardBg,
                  card.border
                )}
              >
                {/* Soft decorative curved bottom wave */}
                <svg
                  viewBox="0 0 320 42"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-0 left-0 w-full h-8 opacity-70"
                >
                  <path
                    d="M0 24C65 6 125 34 195 18C248 6 285 16 320 12V42H0Z"
                    fill={card.waveColor}
                  />
                </svg>

                <div className="relative z-10 flex items-center gap-4">
                  <div
                    className={cn(
                      'h-14 w-14 rounded-2xl flex items-center justify-center shrink-0',
                      card.iconBg
                    )}
                  >
                    <Icon className="h-7 w-7" strokeWidth={1.75} aria-hidden="true" />
                  </div>

                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-medium text-brand-ink truncate">
                      {card.label}
                    </p>
                    <div className="flex items-end justify-between gap-2 mt-0.5">
                      <span className="text-[28px] font-bold tracking-tight text-brand-ink leading-none">
                        {card.value}
                      </span>
                      <div className="text-right shrink-0">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#DCF3E6] text-[#1E7A56] text-[11px] font-semibold">
                          ↑ {card.delta}
                        </span>
                        <p className="text-[10.5px] text-brand-muted mt-0.5">
                          vs. previous period
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </section>

        {/* Row 2: Financial Overview Chart + Order Progress Donut */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 bg-brand-card rounded-2xl border border-brand-border p-5 shadow-[0_2px_12px_rgba(38,61,59,0.045)]">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <BarChart2 className="h-5 w-5 text-brand-teal" aria-hidden="true" />
                <h2 className="font-display text-[18px] font-bold text-brand-ink">
                  Financial Overview
                </h2>
              </div>
              <div className="relative">
                <select
                  id="financial-overview-period"
                  name="financialOverviewPeriod"
                  aria-label="Financial overview period"
                  value={chartRange}
                  onChange={(e) => setChartRange(e.target.value)}
                  className="appearance-none h-8 rounded-lg border border-brand-border bg-brand-card pl-3 pr-8 text-xs font-medium text-brand-ink focus:outline-none focus:ring-2 focus:ring-brand-teal/25"
                >
                  <option value="30d">Last 30 Days</option>
                  <option value="7d">Last 7 Days</option>
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-brand-muted"
                  aria-hidden="true"
                />
              </div>
            </div>
            <FinancialOverviewChart range={chartRange} />
          </div>

          <div className="lg:col-span-5 bg-brand-card rounded-2xl border border-brand-border p-5 shadow-[0_2px_12px_rgba(38,61,59,0.045)] flex flex-col justify-between">
            <div className="flex items-center gap-2.5 mb-4">
              <ClipboardCheck className="h-5 w-5 text-brand-teal" aria-hidden="true" />
              <h2 className="font-display text-[18px] font-bold text-brand-ink">
                Order Progress
              </h2>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-5 my-auto">
              <OrderDonutChart />

              <div className="flex-1 w-full space-y-2 text-[12.5px]">
                {ORDER_SEGMENTS.map((seg) => (
                  <div
                    key={seg.label}
                    className="flex items-center justify-between gap-2"
                  >
                    <span className="flex items-center gap-2 text-brand-ink min-w-0">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: seg.color }}
                      />
                      <span className="truncate">{seg.label}</span>
                    </span>
                    <span className="flex items-center gap-2 shrink-0 tabular-nums">
                      <span className="font-semibold text-brand-ink">
                        {seg.count}
                      </span>
                      <span className="text-[11px] text-brand-muted w-8 text-right">
                        ({seg.pct}%)
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Row 3: Upcoming Deadlines + Quick Actions */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 bg-brand-card rounded-2xl border border-brand-border p-5 shadow-[0_2px_12px_rgba(38,61,59,0.045)]">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-2.5">
                <Calendar className="h-5 w-5 text-brand-teal" aria-hidden="true" />
                <h2 className="font-display text-[18px] font-bold text-brand-ink">
                  Upcoming Deadlines
                </h2>
              </div>
              <Link
                to={ROUTES.CALENDAR}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#D15B44] hover:underline"
              >
                <span>View Calendar</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <div className="divide-y divide-[#EEF4F2]">
              {UPCOMING_DEADLINES.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.id}
                    className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div
                        className={cn(
                          'h-10 w-10 rounded-xl flex items-center justify-center shrink-0',
                          item.iconBg
                        )}
                      >
                        <Icon className="h-[18px] w-[18px]" strokeWidth={1.8} aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-brand-ink truncate">
                          Order #{item.id}
                        </p>
                        <p className="text-xs text-brand-muted truncate">
                          {item.subtitle}
                        </p>
                      </div>
                    </div>
                    <span
                      className={cn(
                        'px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap shrink-0',
                        item.pillStyle
                      )}
                    >
                      {item.pill}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 bg-brand-card rounded-2xl border border-brand-border p-5 shadow-[0_2px_12px_rgba(38,61,59,0.045)] flex flex-col justify-between">
            <div className="flex items-center gap-2.5 mb-4">
              <Zap className="h-5 w-5 text-brand-teal" aria-hidden="true" />
              <h2 className="font-display text-[18px] font-bold text-brand-ink">
                Quick Actions
              </h2>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-auto">
              {QUICK_ACTIONS.map((action) => {
                const Icon = action.icon;
                return (
                  <Link
                    key={action.label}
                    to={action.to}
                    className={cn(
                      'rounded-2xl px-2.5 py-5 flex flex-col items-center justify-center text-center gap-2.5 transition-all duration-150',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal',
                      action.bg
                    )}
                  >
                    <Icon
                      className={cn('h-6 w-6', action.iconColor)}
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span className="text-xs font-medium text-brand-ink leading-tight">
                      {action.label}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    </WorkspaceLayout>
  );
}

export default DashboardPreviewPage;
