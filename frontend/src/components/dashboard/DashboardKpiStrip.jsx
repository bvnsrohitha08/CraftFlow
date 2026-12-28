import { Link } from 'react-router-dom';
import { Layers, ShoppingBag, Truck, Wallet } from 'lucide-react';
import { ROUTES } from '../../constants/routes';
import { formatPaiseINR } from '../../utils/formatters';
import { BotanicalCardSprig } from '../common/BotanicalSprig';

/**
 * Four balanced KPI cards restoring CraftFlow's original Modern Teal & Coral pastel gradients,
 * subtle bottom waves, soft icon tiles, and botanical corner accents — with readable mobile labels.
 */
export function DashboardKpiStrip({
  overview,
  productionAnalytics,
  financialAnalytics,
}) {
  const activeOrders = overview?.totalActiveOrders ?? 0;
  const totalOrders = overview?.totalOrders ?? 0;
  const inProduction = overview?.inProgressOrders ?? 0;
  const remainingUnits = productionAnalytics?.totalRemainingQuantity ?? null;
  const readyForDelivery = overview?.readyForDeliveryOrders ?? 0;
  const inTransit =
    (overview?.dispatchedOrders ?? 0) + (overview?.awaitingPickupOrders ?? 0);
  const receivedPaise = financialAnalytics?.totalPaymentsReceivedPaise ?? 0;
  const pendingPaise = financialAnalytics?.totalPendingPaymentsPaise ?? 0;

  const cards = [
    {
      key: 'active-orders',
      label: 'Active Orders',
      value: String(activeOrders),
      subtext: `${totalOrders} total`,
      to: ROUTES.ORDERS,
      icon: ShoppingBag,
      cardStyle: 'bg-gradient-to-br from-[#F4FAF7] to-[#EBF6F2] border-[#D9EBE5]',
      iconStyle: 'bg-[#DCF0E9] text-brand-teal',
      waveColor: '#D9EFE8',
      sprigTone: 'teal',
    },
    {
      key: 'in-production',
      label: 'In Production',
      value: String(inProduction),
      subtext:
        remainingUnits !== null && remainingUnits > 0
          ? `${remainingUnits} units left`
          : 'In crafting',
      to: ROUTES.PRODUCTION,
      icon: Layers,
      cardStyle: 'bg-gradient-to-br from-[#FEF7F4] to-[#FDF0EB] border-[#F4DFD7]',
      iconStyle: 'bg-[#FBE2D9] text-[#D15B44]',
      waveColor: '#FBE3DA',
      sprigTone: 'coral',
    },
    {
      key: 'ready-for-delivery',
      label: 'Ready for Delivery',
      value: String(readyForDelivery),
      subtext: inTransit > 0 ? `${inTransit} in handover` : 'Ready to ship',
      to: ROUTES.DELIVERIES,
      icon: Truck,
      cardStyle: 'bg-gradient-to-br from-[#F3F9FB] to-[#EBF5F8] border-[#D7E9EE]',
      iconStyle: 'bg-[#DCEEF3] text-[#287D8C]',
      waveColor: '#D9ECF1',
      sprigTone: 'teal',
    },
    {
      key: 'payments-received',
      label: 'Payments Received',
      value: formatPaiseINR(receivedPaise),
      subtext:
        pendingPaise > 0
          ? `${formatPaiseINR(pendingPaise)} due`
          : 'All settled',
      to: ROUTES.FINANCES,
      icon: Wallet,
      cardStyle: 'bg-gradient-to-br from-[#F4FAF7] to-[#EBF6F2] border-[#D9EBE5]',
      iconStyle: 'bg-[#DCF0E9] text-brand-teal',
      waveColor: '#D9EFE8',
      sprigTone: 'teal',
    },
  ];

  return (
    <section
      aria-label="Studio summary metrics"
      className="grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4"
    >
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <Link
            key={card.key}
            to={card.to}
            className={`group relative overflow-hidden rounded-2xl border ${card.cardStyle} px-2.5 py-3 min-[390px]:px-3.5 min-[390px]:py-3.5 sm:px-4 sm:py-4 shadow-[0_2px_12px_rgba(38,61,59,0.04)] hover:border-brand-teal/55 hover:shadow-[0_4px_14px_rgba(40,125,120,0.1)] transition-all min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal`}
          >
            {/* Subtle bottom wave */}
            <svg
              viewBox="0 0 320 42"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-0 w-full h-7 opacity-65"
            >
              <path
                d="M0 24C65 6 125 34 195 18C248 6 285 16 320 12V42H0Z"
                fill={card.waveColor}
              />
            </svg>

            <BotanicalCardSprig
              tone={card.sprigTone}
              className="absolute -bottom-1 -right-1"
            />

            <div className="relative z-10 flex items-center gap-2 min-[390px]:gap-3 sm:gap-3.5 min-w-0">
              <span
                className={`h-9 w-9 min-[390px]:h-11 min-[390px]:w-11 sm:h-[52px] sm:w-[52px] rounded-full flex items-center justify-center shrink-0 ${card.iconStyle}`}
                aria-hidden="true"
              >
                <Icon className="h-4 w-4 min-[390px]:h-5 min-[390px]:w-5 sm:h-[22px] sm:w-[22px]" strokeWidth={1.9} />
              </span>

              <div className="min-w-0 flex-1">
                <p className="text-[11.5px] min-[390px]:text-[12px] sm:text-[13px] font-semibold text-brand-ink leading-snug break-words">
                  {card.label}
                </p>
                <p className="font-sans text-[17px] min-[390px]:text-[20px] sm:text-[25px] font-bold text-brand-ink mt-0.5 leading-tight tabular-nums break-words">
                  {card.value}
                </p>
                <p className="text-[10.5px] min-[390px]:text-[11px] text-brand-muted mt-0.5 leading-snug break-words">
                  {card.subtext}
                </p>
              </div>
            </div>
          </Link>
        );
      })}
    </section>
  );
}
