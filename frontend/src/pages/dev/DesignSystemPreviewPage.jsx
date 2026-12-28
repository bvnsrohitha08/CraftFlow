import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  Bell,
  Info,
  MoreVertical,
  Package,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { BRAND_COLORS } from '../../constants/theme';
import { ROUTES } from '../../constants/routes';
import { formatINR } from '../../utils/formatters';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  ConfirmationDialog,
  Dropdown,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  LoadingSpinner,
  Modal,
  PageHeader,
  Pagination,
  ProgressBar,
  SearchInput,
  Select,
  Skeleton,
  StatusBadge,
  Table,
  Tabs,
  Textarea,
  Tooltip,
} from '../../components/ui';
import { CraftFlowLogo } from '../../components/common/CraftFlowLogo';

const SWATCHES = [
  { name: 'Main Background', hex: BRAND_COLORS.mainBg, textDark: true },
  { name: 'Primary Teal', hex: BRAND_COLORS.primaryTeal, textDark: false },
  { name: 'Primary Hover', hex: BRAND_COLORS.primaryHover, textDark: false },
  { name: 'Soft Mint', hex: BRAND_COLORS.softMint, textDark: true },
  { name: 'Coral Accent', hex: BRAND_COLORS.coralAccent, textDark: true },
  { name: 'Light Coral Bg', hex: BRAND_COLORS.lightCoralBg, textDark: true },
  { name: 'Primary Text', hex: BRAND_COLORS.primaryText, textDark: false },
  { name: 'Secondary Text', hex: BRAND_COLORS.secondaryText, textDark: false },
  { name: 'Border Colour', hex: BRAND_COLORS.border, textDark: true },
  { name: 'Card Background', hex: BRAND_COLORS.cardBg, textDark: true },
];

const SAMPLE_ROWS = [
  { id: '1', orderNumber: 'CF-2026-0101', customer: 'Asha Menon', status: 'IN_PROGRESS', progress: 65, amount: 4500 },
  { id: '2', orderNumber: 'CF-2026-0102', customer: 'Vikram Rao', status: 'AWAITING_PICKUP', progress: 100, amount: 1850 },
  { id: '3', orderNumber: 'CF-2026-0103', customer: 'Meera Nair', status: 'COMPLETED', progress: 100, amount: 8200 },
];

export function DesignSystemPreviewPage() {
  const [search, setSearch] = useState('');
  const [selectVal, setSelectVal] = useState('COURIER');
  const [checked, setChecked] = useState(true);
  const [activeTab, setActiveTab] = useState('overview');
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [page, setPage] = useState(1);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <PageHeader
        title="CraftFlow Design System Preview"
        subtitle="Development-only showcase of tokens, typography, accessible controls, states, and feedback components."
        backTo={ROUTES.HOME}
        backLabel="Back to Home"
        badge={<StatusBadge status="DUE_TODAY" label="Dev Only" />}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to={ROUTES.DASHBOARD_PREVIEW}>
              <Button variant="secondary" size="sm">
                Dashboard Prototype
              </Button>
            </Link>
            <Button
              variant="outline"
              size="sm"
              onClick={() => toast.success('CraftFlow success toast verified!')}
            >
              Success Toast
            </Button>
            <Button
              variant="coral"
              size="sm"
              onClick={() => toast.error('CraftFlow error toast verified!')}
            >
              Error Toast
            </Button>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => setModalOpen(true)}
            >
              Open Modal
            </Button>
          </div>
        }
      />

      {/* Section 01: Colour Palette and Typography */}
      <section id="ds-palette-typography" className="grid md:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>01. Brand Identity &amp; Typography</CardTitle>
            <CardDescription>Playfair Display headings paired with Inter UI typography</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <CraftFlowLogo size="lg" />
            <div className="space-y-2 pt-3 border-t border-brand-border">
              <h2 className="font-display text-2xl font-bold text-brand-ink">
                Heading in Playfair Display
              </h2>
              <h3 className="text-base font-semibold text-brand-ink">
                Section Subheading in Inter SemiBold
              </h3>
              <p className="text-sm text-brand-muted leading-relaxed">
                Body text, tables, navigation, and form controls render cleanly in Inter with strong
                accessible contrast on soft mint (#D7ECE6) and off-white (#F4F9F7) surfaces.
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Modern Teal &amp; Coral Colour Palette</CardTitle>
            <CardDescription>Canonical surface, accent, text, and border tokens</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {SWATCHES.map((swatch) => (
              <div
                key={swatch.name}
                className="rounded-lg border border-brand-border overflow-hidden text-[11px]"
              >
                <div
                  className="h-10 flex items-end p-1.5 font-mono"
                  style={{
                    backgroundColor: swatch.hex,
                    color: swatch.textDark ? '#263D3B' : '#FFFFFF',
                  }}
                >
                  {swatch.hex}
                </div>
                <div className="p-1.5 bg-brand-card font-medium text-brand-ink truncate">
                  {swatch.name}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </section>

      {/* Section 02: Buttons and Form Controls */}
      <section id="ds-buttons-forms">
        <Card>
          <CardHeader
            action={
              <Dropdown
                trigger={
                  <Button variant="outline" size="sm" rightIcon={<MoreVertical className="h-3.5 w-3.5" />}>
                    Dropdown Menu
                  </Button>
                }
                items={[
                  { key: 'modal', label: 'Open Sample Modal', onClick: () => setModalOpen(true) },
                  { key: 'toast', label: 'Show Info Toast', onClick: () => toast.info('Order deadline tomorrow') },
                  { divider: true },
                  {
                    key: 'delete',
                    label: 'Open Confirm Dialog',
                    tone: 'danger',
                    icon: <Trash2 className="h-4 w-4" />,
                    onClick: () => setConfirmOpen(true),
                  },
                ]}
              />
            }
          >
            <CardTitle>02. Buttons &amp; Form Controls</CardTitle>
            <CardDescription>Primary, secondary, outline, disabled, loading buttons, inputs, selects, search bars, and checkboxes</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary">Primary Teal</Button>
              <Button variant="secondary">Secondary Mint</Button>
              <Button variant="coral">Coral Accent</Button>
              <Button variant="outline">Outline</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="primary" disabled>
                Disabled
              </Button>
              <Button variant="primary" loading>
                Saving...
              </Button>
              <Button variant="danger" onClick={() => setConfirmOpen(true)}>
                Danger Action
              </Button>
              <Tooltip content="Quick notifications tooltip">
                <IconButton
                  icon={<Bell className="h-4 w-4" />}
                  label="Sample notification bell"
                  variant="subtle"
                />
              </Tooltip>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2 border-t border-brand-border">
              <Input
                label="Customer Name"
                placeholder="e.g. Asha Menon"
                required
                hint="Internal artisan customer record"
              />
              <Input
                label="Price (INR)"
                defaultValue="-50"
                error="Monetary values cannot be negative"
              />
              <Select
                label="Fulfilment Method"
                value={selectVal}
                onChange={(e) => setSelectVal(e.target.value)}
                options={[
                  { value: 'COURIER', label: 'Courier Delivery' },
                  { value: 'LOCAL_DELIVERY', label: 'Local Delivery' },
                  { value: 'CUSTOMER_PICKUP', label: 'Customer Pickup' },
                ]}
              />
              <div className="sm:col-span-2">
                <Textarea
                  label="Order Customization Notes"
                  placeholder="Record customer thread shade and sizing measurements..."
                  rows={2}
                />
              </div>
              <div className="space-y-3 pt-1">
                <SearchInput
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onClear={() => setSearch('')}
                  placeholder="Search customers or orders..."
                />
                <Checkbox
                  label="Save delivery address to customer profile"
                  description="Keeps customer address book updated"
                  checked={checked}
                  onChange={(e) => setChecked(e.target.checked)}
                />
              </div>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Section 03: Cards, Status Badges and Progress Bars */}
      <section id="ds-cards-badges-progress">
        <Card>
          <CardHeader>
            <CardTitle>03. Cards, Status Badges &amp; Progress Bars</CardTitle>
            <CardDescription>Semantic status badges and production completion bars</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex flex-wrap gap-2">
              {[
                'NEW',
                'CONFIRMED',
                'IN_PROGRESS',
                'READY_FOR_DELIVERY',
                'DISPATCHED',
                'AWAITING_PICKUP',
                'DELIVERED',
                'COMPLETED',
                'CANCELLED',
                'PAID',
                'OVERDUE',
                'URGENT',
              ].map((st) => (
                <StatusBadge key={st} status={st} />
              ))}
            </div>
            <div className="grid sm:grid-cols-3 gap-4">
              <Card className="bg-brand-bg/50">
                <CardContent className="space-y-2">
                  <p className="text-xs font-medium text-brand-muted">Active Orders Workload</p>
                  <p className="font-display text-2xl font-bold text-brand-ink">18 Orders</p>
                  <ProgressBar label="Production Progress" value={68} tone="teal" />
                </CardContent>
              </Card>
              <Card className="bg-brand-bg/50">
                <CardContent className="space-y-2">
                  <p className="text-xs font-medium text-brand-muted">Payments Collected</p>
                  <p className="font-display text-2xl font-bold text-brand-ink">{formatINR(24500)}</p>
                  <ProgressBar label="Collection Progress" value={82} tone="success" />
                </CardContent>
              </Card>
              <Card className="bg-brand-bg/50">
                <CardContent className="space-y-2">
                  <p className="text-xs font-medium text-brand-muted">Upcoming Deadline</p>
                  <p className="font-display text-2xl font-bold text-brand-ink">Tomorrow</p>
                  <ProgressBar label="Urgency Window" value={35} tone="coral" />
                </CardContent>
              </Card>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Section 04: Tables, Tabs and Pagination */}
      <section id="ds-tables-tabs-pagination">
        <Card>
          <CardHeader>
            <CardTitle>04. Tables, Tabs &amp; Pagination</CardTitle>
            <CardDescription>Interactive tabs, responsive tabular rows, and pagination controls</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <Tabs
              variant="pill"
              activeTab={activeTab}
              onChange={setActiveTab}
              tabs={[
                { key: 'overview', label: 'All Orders', badge: 3 },
                { key: 'active', label: 'In Production', badge: 1 },
                { key: 'completed', label: 'Completed', badge: 1 },
              ]}
            />
            <p className="text-xs text-brand-muted">
              Selected tab: <span className="font-semibold text-brand-ink">{activeTab}</span>
            </p>
            <Table
              columns={[
                { key: 'orderNumber', header: 'Order #' },
                { key: 'customer', header: 'Customer' },
                {
                  key: 'status',
                  header: 'Status',
                  render: (row) => <StatusBadge status={row.status} />,
                },
                {
                  key: 'progress',
                  header: 'Production',
                  render: (row) => <ProgressBar value={row.progress} size="sm" showPercentage={false} />,
                },
                {
                  key: 'amount',
                  header: 'Total (INR)',
                  align: 'right',
                  render: (row) => <span className="font-semibold">{formatINR(row.amount)}</span>,
                },
              ]}
              data={SAMPLE_ROWS}
            />
            <Pagination page={page} totalPages={3} totalItems={28} onPageChange={setPage} />
          </CardContent>
        </Card>
      </section>

      {/* Section 05: Dialogs and Feedback Components */}
      <section id="ds-dialogs-feedback">
        <Card>
          <CardHeader
            action={
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => setModalOpen(true)}>
                  Show Modal
                </Button>
                <Button variant="danger" size="sm" onClick={() => setConfirmOpen(true)}>
                  Show Confirm Dialog
                </Button>
              </div>
            }
          >
            <CardTitle>05. Dialogs &amp; Feedback Components</CardTitle>
            <CardDescription>Loading spinners, skeletons, empty states, error states, and modals</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex flex-wrap items-center gap-8 p-4 rounded-control bg-brand-bg border border-brand-border">
              <LoadingSpinner label="Syncing order workspace..." />
              <div className="flex items-center gap-3">
                <Skeleton variant="circle" className="h-10 w-10" />
                <div className="space-y-1.5">
                  <Skeleton variant="text" className="w-36" />
                  <Skeleton variant="text" className="w-24" />
                </div>
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              <EmptyState
                icon={<Package className="h-6 w-6" />}
                title="No orders match filter"
                description="Adjust your search or create a custom order to get started."
                action={<Button size="sm" leftIcon={<Sparkles className="h-3.5 w-3.5" />}>New Custom Order</Button>}
              />
              <ErrorState
                message="Example error state displaying calm retry feedback."
                onRetry={() => toast.info('Retrying fetch...')}
              />
            </div>
          </CardContent>
        </Card>
      </section>

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Sample CraftFlow Dialog"
        description="Keyboard Escape, focus ring, and Mint/Coral tokens applied."
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setModalOpen(false);
                toast.success('Confirmed from modal!');
              }}
            >
              Save Changes
            </Button>
          </>
        }
      >
        <div className="flex items-start gap-3 text-sm text-brand-ink">
          <Info className="h-5 w-5 text-brand-teal shrink-0 mt-0.5" />
          <p>
            All dialogs share consistent rounding, elevation, backdrop dimming, and accessible
            escape-key dismissal.
          </p>
        </div>
      </Modal>

      <ConfirmationDialog
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false);
          toast.success('Confirmation dialog action verified!');
        }}
        title="Void Sample Record?"
        message="Confirming destructive operations always uses an explicit dialog with clear context."
        confirmLabel="Confirm Void"
      />
    </div>
  );
}
