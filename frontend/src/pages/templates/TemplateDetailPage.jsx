import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Eye,
  Info,
  Layers,
  Pencil,
  Plus,
  Power,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { ROUTES } from '../../constants/routes';
import { FIELD_TYPE_META } from '../../services/productTemplateService';
import {
  useProductTemplateDetail,
  useProductTemplateMutations,
} from '../../hooks/useProductTemplates';
import { formatDate } from '../../utils/formatters';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ConfirmationDialog,
  ErrorState,
  Skeleton,
  StatusBadge,
} from '../../components/ui';
import { DynamicTemplateRenderer } from '../../components/templates/DynamicTemplateRenderer';

export function TemplateDetailPage() {
  const { id: templateId } = useParams();
  const navigate = useNavigate();

  const [isDeletedRedirecting, setIsDeletedRedirecting] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [previewValues, setPreviewValues] = useState({});

  const {
    template,
    isLoading,
    isError,
    error,
    refetch,
  } = useProductTemplateDetail(templateId, { enabled: !isDeletedRedirecting });

  const { toggleStatus, deleteTemplate } = useProductTemplateMutations();

  const handleToggleStatus = async () => {
    if (!template) return;
    try {
      const nextActive = !template.isActive;
      await toggleStatus.mutateAsync({
        templateId: template.id,
        isActive: nextActive,
      });
      toast.success(
        nextActive
          ? `"${template.templateName}" activated for new orders.`
          : `"${template.templateName}" deactivated for future orders.`
      );
    } catch (err) {
      toast.error(err?.message || 'Unable to update template status.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!template) return;
    setIsDeletedRedirecting(true);
    try {
      await deleteTemplate.mutateAsync(template.id);
      toast.success(`Deleted template "${template.templateName}".`);
      navigate(ROUTES.TEMPLATES, { replace: true });
    } catch (err) {
      setIsDeletedRedirecting(false);
      toast.error(err?.message || 'Unable to delete product template.');
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading template details">
        <Skeleton className="h-8 w-44 rounded-lg" />
        <Skeleton className="h-44 rounded-2xl" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Skeleton className="lg:col-span-6 h-80 rounded-2xl" />
          <Skeleton className="lg:col-span-6 h-80 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (isError || !template) {
    return (
      <div className="space-y-4">
        <Link
          to={ROUTES.TEMPLATES}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-teal hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Product Templates
        </Link>
        <Card>
          <ErrorState
            title="Unable to load product template"
            message={
              error?.message ||
              'This template could not be found or is unavailable.'
            }
            onRetry={() => void refetch()}
          />
        </Card>
      </div>
    );
  }

  const orderedFields = [...(template.fields || [])].sort(
    (a, b) => (a.position ?? 0) - (b.position ?? 0)
  );

  return (
    <div className="space-y-5">
      <Link
        to={ROUTES.TEMPLATES}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-teal hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to Product Templates
      </Link>

      {/* Template Summary Card */}
      <Card>
        <CardContent className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-display text-2xl font-bold text-brand-ink">
                  {template.templateName}
                </h2>
                <StatusBadge
                  status={template.isActive ? 'APPROVED' : 'CLOSED'}
                  label={template.isActive ? 'Active' : 'Inactive'}
                />
                <span className="px-2.5 py-0.5 rounded-full bg-brand-mint-subtle text-brand-teal text-xs font-semibold">
                  {template.category}
                </span>
              </div>

              <p className="text-sm text-brand-muted max-w-2xl">
                {template.description || 'No description added for this template.'}
              </p>

              <p className="text-xs text-brand-muted">
                {orderedFields.length} customization{' '}
                {orderedFields.length === 1 ? 'field' : 'fields'} · Updated{' '}
                {formatDate(template.updatedAt || template.createdAt)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => navigate(`/templates/${template.id}/edit`)}
                leftIcon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Edit Template
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={toggleStatus.isPending}
                onClick={handleToggleStatus}
                leftIcon={<Power className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                {template.isActive ? 'Deactivate' : 'Activate'}
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={!template.isActive}
                title={
                  template.isActive
                    ? 'Create a new custom order using this template'
                    : 'Activate this template before creating a new order'
                }
                onClick={() =>
                  navigate(`${ROUTES.ORDER_NEW}?templateId=${template.id}`)
                }
                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              >
                Create Order
              </Button>
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={() => setIsDeleteDialogOpen(true)}
                leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Delete
              </Button>
            </div>
          </div>

          {!template.isActive && (
            <div className="rounded-xl border border-[#F5DBD2] bg-[#FDF5F2] px-4 py-2.5 flex items-start gap-2 text-xs text-[#9E3524]">
              <Info className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                This template is currently inactive and cannot be selected when creating new orders. Existing historical orders remain unaffected.
              </span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Field Definitions Summary & Interactive Form Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Layers className="h-5 w-5 text-brand-teal" aria-hidden="true" />
              <span>Field Configuration Summary ({orderedFields.length})</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {orderedFields.length === 0 ? (
              <p className="text-sm text-brand-muted py-4">
                This template currently defines zero customization fields.
              </p>
            ) : (
              <div className="space-y-3">
                {orderedFields.map((field, idx) => {
                  const typeLabel =
                    FIELD_TYPE_META.find((t) => t.value === field.type)?.label ||
                    field.type;
                  return (
                    <div
                      key={field.id || idx}
                      className="rounded-xl border border-brand-border bg-[#F8FCFA] p-3.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="inline-flex items-center justify-center h-5 min-w-5 px-1.5 rounded-full bg-brand-teal text-white text-[11px] font-bold">
                            {idx + 1}
                          </span>
                          <span className="text-sm font-semibold text-brand-ink truncate">
                            {field.label}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-full bg-brand-card border border-brand-border text-[11px] font-medium text-brand-ink">
                            {typeLabel}
                          </span>
                          <StatusBadge
                            status={field.required ? 'URGENT' : 'NEUTRAL'}
                            label={field.required ? 'Required' : 'Optional'}
                          />
                        </div>
                      </div>

                      {field.placeholder && (
                        <p className="text-xs text-brand-muted">
                          Placeholder: &ldquo;{field.placeholder}&rdquo;
                        </p>
                      )}
                      {field.type === 'number' && field.unit && (
                        <p className="text-xs text-brand-teal font-medium">
                          Unit: {field.unit}
                        </p>
                      )}
                      {field.type === 'select' && field.options?.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {field.options.map((opt, optIdx) => (
                            <span
                              key={`${opt}-${optIdx}`}
                              className="px-2 py-0.5 rounded-full bg-brand-card border border-brand-border text-[11px] text-brand-ink"
                            >
                              {opt}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Eye className="h-5 w-5 text-brand-teal" aria-hidden="true" />
                <span>Interactive Order Form Preview</span>
              </CardTitle>
              <p className="text-xs text-brand-muted mt-0.5">
                Preview how artisans enter customization details during order creation.
              </p>
            </div>
            {Object.keys(previewValues).length > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setPreviewValues({})}
                leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Reset
              </Button>
            )}
          </CardHeader>
          <CardContent>
            <DynamicTemplateRenderer
              fields={orderedFields}
              values={previewValues}
              onChange={(key, val) =>
                setPreviewValues((prev) => ({ ...prev, [key]: val }))
              }
              idPrefix="detail-preview"
            />
          </CardContent>
        </Card>
      </div>

      {/* Delete Template Confirmation */}
      <ConfirmationDialog
        isOpen={isDeleteDialogOpen}
        onClose={() => {
          if (!deleteTemplate.isPending) setIsDeleteDialogOpen(false);
        }}
        onConfirm={handleConfirmDelete}
        loading={deleteTemplate.isPending}
        title="Delete Product Template"
        confirmLabel="Delete Template"
        message={`Permanently delete "${template.templateName}"? This cannot be undone. Existing historical orders will keep their saved template snapshots intact.`}
      />
    </div>
  );
}
