import { Card, CardContent, EmptyState, PageHeader, StatusBadge } from '../ui';

export function PlaceholderView({
  title,
  subtitle = 'Foundation placeholder — full feature implementation will be added in an upcoming step.',
  phaseBadge = 'Foundation Ready',
  icon = null,
  action = null,
}) {
  return (
    <div>
      <PageHeader
        title={title}
        subtitle={subtitle}
        badge={<StatusBadge status="UPCOMING" label={phaseBadge} />}
      />
      <Card>
        <CardContent>
          <EmptyState
            icon={icon}
            title={`${title} Workspace`}
            description="This route and layout foundation are connected and protected. Full functionality will be built in subsequent CraftFlow frontend phases."
            action={action}
          />
        </CardContent>
      </Card>
    </div>
  );
}
