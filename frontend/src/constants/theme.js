export const BRAND_COLORS = {
  mainBg: '#F4F9F7',
  primaryTeal: '#287D78',
  primaryHover: '#206963',
  softMint: '#D7ECE6',
  coralAccent: '#ED947E',
  coralAccessibleText: '#B8442F',
  lightCoralBg: '#FCEBE5',
  cardBg: '#FFFFFF',
  primaryText: '#263D3B',
  secondaryText: '#647872',
  border: '#DCE8E4',
};

export const SEMANTIC_COLORS = {
  success: { text: '#1F7A5A', bg: '#E6F5EE', border: '#BDE3D2' },
  warning: { text: '#9A5409', bg: '#FEF5E7', border: '#F5D6A7' },
  error: { text: '#B02A1E', bg: '#FDEDEC', border: '#F4C2BD' },
  info: { text: '#1F5D73', bg: '#E8F4F8', border: '#BBDCE8' },
  coral: { text: '#B8442F', bg: '#FCEBE5', border: '#F5C4B6' },
  teal: { text: '#206963', bg: '#E6F4F1', border: '#B9DED6' },
  neutral: { text: '#4B5E59', bg: '#EEF4F2', border: '#DCE8E4' },
};

/**
 * Accessible colour variants for StatusBadge across order, approval, payment,
 * deadline, notification priority, and calendar statuses.
 */
export const STATUS_META = {
  // Order lifecycle statuses
  NEW: { label: 'New', tone: 'info' },
  CONFIRMED: { label: 'Confirmed', tone: 'teal' },
  IN_PROGRESS: { label: 'In Progress', tone: 'warning' },
  READY_FOR_DELIVERY: { label: 'Ready for Delivery', tone: 'teal' },
  DISPATCHED: { label: 'Dispatched', tone: 'info' },
  AWAITING_PICKUP: { label: 'Awaiting Pickup', tone: 'coral' },
  DELIVERED: { label: 'Delivered', tone: 'success' },
  PICKED_UP: { label: 'Picked Up', tone: 'success' },
  COMPLETED: { label: 'Completed', tone: 'success' },
  CANCELLED: { label: 'Cancelled', tone: 'error' },

  // Approval statuses
  PENDING: { label: 'Pending Approval', tone: 'warning' },
  APPROVED: { label: 'Approved', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'error' },

  // Payment statuses
  UNPRICED: { label: 'Unpriced', tone: 'neutral' },
  PARTIALLY_PRICED: { label: 'Partially Priced', tone: 'warning' },
  PRICED: { label: 'Priced', tone: 'info' },
  UNPAID: { label: 'Unpaid', tone: 'error' },
  PARTIALLY_PAID: { label: 'Partially Paid', tone: 'warning' },
  PAID: { label: 'Paid', tone: 'success' },
  OVERPAID: { label: 'Overpaid', tone: 'coral' },

  // Deadline / reminder / priority statuses
  NO_DEADLINE: { label: 'No Deadline', tone: 'neutral' },
  UPCOMING: { label: 'Upcoming', tone: 'info' },
  DUE_SOON: { label: 'Due Soon', tone: 'warning' },
  DUE_TODAY: { label: 'Due Today', tone: 'coral' },
  OVERDUE: { label: 'Overdue', tone: 'error' },
  CLOSED: { label: 'Closed', tone: 'neutral' },
  SETTLED: { label: 'Settled', tone: 'success' },
  LOW: { label: 'Low', tone: 'neutral' },
  MEDIUM: { label: 'Medium', tone: 'info' },
  HIGH: { label: 'High', tone: 'warning' },
  URGENT: { label: 'Urgent', tone: 'error' },
};
