import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Layers, Sparkles, Users, Wallet } from 'lucide-react';
import { ROUTES } from '../../constants/routes';
import { formatPaiseINR } from '../../utils/formatters';
import { BotanicalCornerSprig } from '../common/BotanicalSprig';

/**
 * Balanced lg:col-span-5 Studio Highlights card paired beside FinancialOverviewCard (lg:col-span-7).
 * Displays real studio metrics and naturally integrates the original pottery watercolor still-life
 * and corner botanical accent inside the card without obstructing any text or controls.
 */
export function StudioSnapshotCard({ overview, financialAnalytics }) {
  const totalCustomers = overview?.totalCustomers ?? 0;
  const activeTemplates = overview?.activeProductTemplates ?? 0;
  const completedOrders = overview?.completedOrders ?? 0;
  const pendingPaise = financialAnalytics?.totalPendingPaymentsPaise ?? 0;
  const profitPaise = financialAnalytics?.estimatedOrderProfitPaise;
  const hasProfit =
    (financialAnalytics?.pricedOrderCount ?? 0) > 0 &&
    profitPaise !== null &&
    profitPaise !== undefined;

  const rows = [
    {
      label: 'Customers',
      value: String(totalCustomers),
      to: ROUTES.CUSTOMERS,
      icon: Users,
      tone: 'bg-[#EBF6F3] text-brand-teal',
    },
    {
      label: 'Active Templates',
      value: String(activeTemplates),
      to: ROUTES.TEMPLATES,
      icon: Layers,
      tone: 'bg-[#FCEBE5] text-[#D15B44]',
    },
    {
      label: 'Completed Orders',
      value: String(completedOrders),
      to: ROUTES.ORDERS,
      icon: CheckCircle2,
      tone: 'bg-[#E6F5EE] text-[#1F7A5A]',
    },
    {
      label: 'Pending Receivables',
      value: formatPaiseINR(pendingPaise),
      to: ROUTES.FINANCES,
      icon: Wallet,
      tone: 'bg-[#FCEBE5] text-[#B8442F]',
    },
  ];

  return (
    <div className="lg:col-span-5 relative overflow-hidden bg-gradient-to-br from-[#FFFFFF] via-[#FAFDFC] to-[#EEF7F4] rounded-2xl border border-brand-border p-5 shadow-card flex flex-col justify-between min-w-0">
      {/* Restrained botanical corner accent inside card */}
      <div
        className="pointer-events-none absolute -top-2 -right-2 z-0 opacity-30 rotate-180"
        aria-hidden="true"
      >
        <BotanicalCornerSprig className="w-28 h-20" />
      </div>

      <div className="relative z-10">
        <div className="flex items-center justify-between gap-2 mb-3.5">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-5 w-5 text-brand-teal" aria-hidden="true" />
            <h2 className="font-display text-[19px] font-bold text-brand-ink">
              Studio Highlights
            </h2>
          </div>
          <Link
            to={ROUTES.FINANCES}
            className="inline-flex items-center gap-1 text-xs font-semibold text-brand-teal hover:underline shrink-0"
          >
            <span>Finances</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {rows.map((row) => {
            const Icon = row.icon;
            return (
              <Link
                key={row.label}
                to={row.to}
                className="rounded-xl bg-brand-card/90 border border-brand-border/90 p-3 hover:border-brand-teal/50 transition-colors min-w-0"
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 ${row.tone}`}
                    aria-hidden="true"
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <span className="text-[11.5px] font-medium text-brand-muted leading-tight">
                    {row.label}
                  </span>
                </div>
                <p className="text-base sm:text-lg font-bold text-brand-ink mt-1.5 tabular-nums">
                  {row.value}
                </p>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Bottom integrated profit readout + naturally blended original pottery watercolor */}
      <div className="relative z-10 mt-4 pt-3 border-t border-brand-border/80 flex items-end justify-between gap-3">
        <div className="min-w-0 space-y-0.5 pb-1">
          <p className="text-[11.5px] font-medium text-brand-muted">
            Estimated Order Profit
          </p>
          <p className="font-display text-2xl font-bold text-brand-teal tabular-nums">
            {hasProfit ? formatPaiseINR(profitPaise) : '—'}
          </p>
          <p className="text-[11px] text-brand-muted">
            Priced order value minus recorded expenses
          </p>
        </div>

        <div
          className="hidden sm:flex items-end justify-end pointer-events-none select-none shrink-0 -mb-2 -mr-1"
          aria-hidden="true"
        >
          <img
            src="/images/artisan-studio-transparent.png"
            alt=""
            className="h-[112px] w-auto object-contain drop-shadow-[0_3px_8px_rgba(38,61,59,0.06)]"
          />
        </div>
      </div>
    </div>
  );
}
