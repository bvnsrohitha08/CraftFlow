import { Link } from 'react-router-dom';
import { Calendar, Layers, Plus, Users, Wallet, Zap } from 'lucide-react';
import { ROUTES } from '../../constants/routes';

const ACTIONS = [
  {
    key: 'create-order',
    label: 'Create Order',
    to: ROUTES.ORDER_NEW,
    icon: Plus,
    style: 'bg-[#EAF5F1] text-brand-teal hover:bg-[#D7ECE6]',
  },
  {
    key: 'new-template',
    label: 'New Template',
    to: ROUTES.TEMPLATE_NEW,
    icon: Layers,
    style: 'bg-[#FCEBE5] text-[#B8442F] hover:bg-[#F9DDD4]',
  },
  {
    key: 'open-calendar',
    label: 'Open Calendar',
    to: ROUTES.CALENDAR,
    icon: Calendar,
    style: 'bg-[#EAF5F1] text-brand-teal hover:bg-[#D7ECE6]',
  },
  {
    key: 'customers',
    label: 'Customers',
    to: ROUTES.CUSTOMERS,
    icon: Users,
    style: 'bg-[#EEF4F2] text-brand-ink hover:bg-[#DCE8E4]',
  },
  {
    key: 'finances',
    label: 'Finances',
    to: ROUTES.FINANCES,
    icon: Wallet,
    style: 'bg-[#FCEBE5] text-[#B8442F] hover:bg-[#F9DDD4]',
  },
];

/**
 * Compact horizontal Quick Actions strip matching Master Reference 1:
 * Zap icon + Playfair Display heading on left, pastel pill action links on right.
 */
export function QuickActionsCard() {
  return (
    <section
      aria-label="Quick actions"
      className="bg-brand-card rounded-2xl border border-brand-border px-4 sm:px-5 py-3 shadow-card flex flex-col md:flex-row md:items-center justify-between gap-3"
    >
      <div className="flex items-center gap-2 shrink-0">
        <Zap className="h-[18px] w-[18px] text-brand-teal" aria-hidden="true" />
        <h2 className="font-display text-[17px] font-bold text-brand-ink">
          Quick Actions
        </h2>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {ACTIONS.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.key}
              to={item.to}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal ${item.style}`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
