import { BarChart3, Coins, ShoppingBag } from 'lucide-react';
import { cn } from '../../utils/cn';
import { formatPaiseINR } from '../../utils/formatters';

export function FinancialSummaryCards({
  financialAnalytics,
  overview,
  preset = 'ALL_TIME',
  periodLabel = 'All Time',
}) {
  const totalOrders = overview?.totalOrders ?? 0;
  const pricedOrderCount = financialAnalytics?.pricedOrderCount ?? 0;
  const unpricedCount =
    (financialAnalytics?.unpricedOrderCount ?? 0) +
    (financialAnalytics?.partiallyPricedOrderCount ?? 0);

  const salesPaise = financialAnalytics?.totalPricedOrderValuePaise ?? 0;
  const allTimePaymentsPaise =
    financialAnalytics?.totalPaymentsReceivedPaise ?? 0;
  const periodPaymentsPaise =
    financialAnalytics?.periodCashFlow?.paymentsReceivedPaise ??
    allTimePaymentsPaise;
  const isPeriodFiltered = preset !== 'ALL_TIME';
  const displayedPaymentsPaise = isPeriodFiltered
    ? periodPaymentsPaise
    : allTimePaymentsPaise;

  const profitPaise = financialAnalytics?.estimatedOrderProfitPaise;
  const profitMargin = financialAnalytics?.estimatedProfitMargin;
  const hasPricedProfit = pricedOrderCount > 0 && profitPaise !== null && profitPaise !== undefined;
  const isNegativeProfit = hasPricedProfit && profitPaise < 0;

  let salesDisplay = formatPaiseINR(salesPaise);
  let salesSubtitle =
    pricedOrderCount > 0
      ? `Across ${pricedOrderCount} priced ${pricedOrderCount === 1 ? 'order' : 'orders'}`
      : 'No priced orders yet';

  if (pricedOrderCount === 0 && unpricedCount > 0) {
    salesDisplay = 'Unpriced';
    salesSubtitle = `${unpricedCount} active ${unpricedCount === 1 ? 'order awaits' : 'orders await'} pricing`;
  } else if (unpricedCount > 0) {
    salesSubtitle = `${pricedOrderCount} priced · ${unpricedCount} awaiting pricing`;
  }

  let profitDisplay = '₹0.00';
  let profitSubtitle = 'No priced orders yet';
  if (hasPricedProfit) {
    profitDisplay = formatPaiseINR(profitPaise);
    profitSubtitle = 'Priced order value minus expenses';
  } else if (totalOrders > 0 && unpricedCount > 0) {
    profitDisplay = '—';
    profitSubtitle = 'Calculated once orders are priced';
  }

  const cards = [
    {
      key: 'sales',
      label: 'Sales Value',
      value: salesDisplay,
      subtitle: salesSubtitle,
      badge: null,
      icon: ShoppingBag,
      cardBg: 'bg-gradient-to-br from-[#F1FAF7] to-[#E6F5F0]',
      border: 'border-[#D5EBE4]',
      iconBg: 'bg-[#D7ECE6]/85 text-brand-teal',
      waveColor: '#D4ECE5',
      valueClass: 'text-brand-ink',
    },
    {
      key: 'payments',
      label: isPeriodFiltered ? `Payments (${periodLabel})` : 'Payments Received',
      value: formatPaiseINR(displayedPaymentsPaise),
      subtitle: isPeriodFiltered
        ? `All-time recorded: ${formatPaiseINR(allTimePaymentsPaise)}`
        : 'Actual recorded customer payments',
      badge: null,
      icon: Coins,
      cardBg: 'bg-gradient-to-br from-[#F2FAF7] to-[#E9F6F0]',
      border: 'border-[#D5EBE4]',
      iconBg: 'bg-[#D7ECE6]/85 text-brand-teal',
      waveColor: '#D6EDE3',
      valueClass: 'text-brand-ink',
    },
    {
      key: 'profit',
      label: 'Estimated Profit',
      value: profitDisplay,
      subtitle: profitSubtitle,
      badge:
        profitMargin !== null && profitMargin !== undefined
          ? {
              text: `${profitMargin}% margin`,
              tone: isNegativeProfit
                ? 'bg-[#FDEDEC] text-[#B02A1E]'
                : 'bg-[#DCF3E6] text-[#1E7A56]',
            }
          : null,
      icon: BarChart3,
      cardBg: 'bg-gradient-to-br from-[#FEF5F2] to-[#FCECE6]',
      border: 'border-[#F5DBD2]',
      iconBg: 'bg-[#FADDD3]/80 text-[#D15B44]',
      waveColor: '#FBE0D6',
      valueClass: isNegativeProfit ? 'text-[#B02A1E]' : 'text-brand-ink',
    },
  ];

  return (
    <section
      aria-label="Financial summary"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5"
    >
      {cards.map((card) => {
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
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[13px] font-medium text-brand-ink truncate">
                    {card.label}
                  </p>
                  {card.badge && (
                    <span
                      className={cn(
                        'inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0',
                        card.badge.tone
                      )}
                    >
                      {card.badge.text}
                    </span>
                  )}
                </div>

                <p
                  className={cn(
                    'text-[24px] xl:text-[27px] font-bold tracking-tight leading-tight mt-0.5 truncate tabular-nums',
                    card.valueClass
                  )}
                >
                  {card.value}
                </p>

                <p className="text-[11px] text-brand-muted truncate mt-0.5">
                  {card.subtitle}
                </p>
              </div>
            </div>
          </div>
        );
      })}
    </section>
  );
}
