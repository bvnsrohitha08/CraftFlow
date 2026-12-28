import {
  Bell,
  Calendar,
  Home,
  Layers,
  Settings,
  ShoppingBag,
  Truck,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react';
import { ROUTES } from '../../constants/routes';

/**
 * Single source of truth for CraftFlow's horizontal top navigation structure
 * (used identically by desktop TopHeader dropdowns and responsive MobileNavDrawer).
 */
export const TOP_NAV_STRUCTURE = [
  {
    key: 'overview',
    label: 'Overview',
    type: 'group',
    items: [
      {
        key: 'dashboard',
        label: 'Dashboard',
        description: 'KPIs, order progress & deadlines',
        to: ROUTES.DASHBOARD,
        icon: Home,
        match: (path) => path === ROUTES.DASHBOARD,
      },
      {
        key: 'notifications',
        label: 'Notifications',
        description: 'Reminders, alerts & inbox',
        to: ROUTES.NOTIFICATIONS,
        icon: Bell,
        showUnreadBadge: true,
        match: (path) => path.startsWith(ROUTES.NOTIFICATIONS),
      },
    ],
  },
  {
    key: 'business',
    label: 'Business',
    type: 'group',
    items: [
      {
        key: 'customers',
        label: 'Customers',
        description: 'Directory, addresses & order history',
        to: ROUTES.CUSTOMERS,
        icon: Users,
        match: (path) => path.startsWith(ROUTES.CUSTOMERS),
      },
      {
        key: 'templates',
        label: 'Product Templates',
        description: 'Dynamic customization schemas',
        to: ROUTES.TEMPLATES,
        icon: Layers,
        match: (path) => path.startsWith(ROUTES.TEMPLATES),
      },
      {
        key: 'orders',
        label: 'Orders',
        description: 'Custom orders, approvals & details',
        to: ROUTES.ORDERS,
        icon: ShoppingBag,
        match: (path) => path.startsWith(ROUTES.ORDERS),
      },
    ],
  },
  {
    key: 'operations',
    label: 'Operations',
    type: 'group',
    items: [
      {
        key: 'production',
        label: 'Production',
        description: 'Item-level crafting progress',
        to: ROUTES.PRODUCTION,
        icon: Wrench,
        match: (path) => path.startsWith(ROUTES.PRODUCTION),
      },
      {
        key: 'calendar',
        label: 'Calendar',
        description: 'Deadlines, pickups & schedules',
        to: ROUTES.CALENDAR,
        icon: Calendar,
        match: (path) => path.startsWith(ROUTES.CALENDAR),
      },
      {
        key: 'deliveries',
        label: 'Deliveries',
        description: 'Dispatches, tracking & pickups',
        to: ROUTES.DELIVERIES,
        icon: Truck,
        match: (path) => path.startsWith(ROUTES.DELIVERIES),
      },
    ],
  },
  {
    key: 'finances',
    label: 'Finances',
    type: 'link',
    to: ROUTES.FINANCES,
    icon: Wallet,
    match: (path) => path.startsWith(ROUTES.FINANCES),
  },
  {
    key: 'settings',
    label: 'Settings',
    type: 'link',
    to: ROUTES.SETTINGS,
    icon: Settings,
    match: (path) => path.startsWith(ROUTES.SETTINGS),
  },
];

export const isNavItemActive = (item, pathname, forcedActiveKey = null) => {
  if (forcedActiveKey) return forcedActiveKey === item.key;
  return Boolean(item.match?.(pathname));
};

export const isNavGroupActive = (group, pathname, forcedActiveKey = null) => {
  if (group.type === 'link') {
    return isNavItemActive(group, pathname, forcedActiveKey);
  }
  return (group.items || []).some((child) =>
    isNavItemActive(child, pathname, forcedActiveKey)
  );
};
