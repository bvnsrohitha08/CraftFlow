import { WorkspaceLayout } from '../../layouts/WorkspaceLayout';
import { Card, CardContent, CardHeader, CardTitle, StatusBadge } from '../../components/ui';

const LONG_SCROLL_BLOCKS = Array.from({ length: 18 }, (_, index) => ({
  id: index + 1,
  title: `Studio Layout Scroll Block #${index + 1}`,
  note:
    'Used in development mode only to verify that main workspace content scrolls independently while the left sidebar, bottom artwork, and top header stay stationary.',
}));

export default function LayoutScrollTestPage() {
  return (
    <WorkspaceLayout
      forcedActiveKey="orders"
      notificationBadge={2}
      greetingOverride="Scroll Behaviour Verification"
      showUnreadDot
    >
      <div className="space-y-4">
        <div className="rounded-xl bg-brand-card border border-brand-border px-4 py-3 flex items-center justify-between gap-2 text-xs text-brand-muted">
          <span>
            <strong className="text-brand-ink">Dev-Only Scroll Test:</strong> 18 stacked blocks to
            exercise long vertical scrolling inside the workspace shell.
          </span>
          <StatusBadge status="IN_PROGRESS" label="Scroll Test Active" />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {LONG_SCROLL_BLOCKS.map((item) => (
            <Card key={item.id}>
              <CardHeader>
                <CardTitle>{item.title}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-brand-muted">{item.note}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </WorkspaceLayout>
  );
}
