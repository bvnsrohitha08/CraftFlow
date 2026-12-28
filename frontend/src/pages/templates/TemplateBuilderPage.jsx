import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  Info,
  Layers,
  RotateCcw,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import { ROUTES } from '../../constants/routes';
import {
  buildTemplatePayload,
  validateTemplateForm,
} from '../../services/productTemplateService';
import {
  useProductTemplateDetail,
  useProductTemplateMutations,
} from '../../hooks/useProductTemplates';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Checkbox,
  ConfirmationDialog,
  ErrorState,
  Input,
  Skeleton,
  StatusBadge,
  Tabs,
  Textarea,
} from '../../components/ui';
import { TemplateFieldBuilder } from '../../components/templates/TemplateFieldBuilder';
import { DynamicTemplateRenderer } from '../../components/templates/DynamicTemplateRenderer';

const CATEGORY_SUGGESTIONS = [
  'Pottery',
  'Embroidery',
  'Crochet',
  'Handloom Weaving',
  'Jewellery',
  'Woodwork',
  'Painting',
];

const createEmptyField = () => ({
  clientKey: `new-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  label: '',
  type: 'text',
  required: false,
  placeholder: '',
  unit: '',
  options: [],
});

const mapSavedFieldsToBuilder = (savedFields = []) =>
  [...savedFields]
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .map((f) => ({
      id: f.id,
      clientKey: f.id,
      label: f.label || '',
      type: f.type || 'text',
      required: Boolean(f.required),
      placeholder: f.placeholder || '',
      unit: f.unit || '',
      options: Array.isArray(f.options) ? [...f.options] : [],
    }));

const serializeDraftSnapshot = (draft) =>
  JSON.stringify(buildTemplatePayload(draft));

export function TemplateBuilderPage() {
  const { id } = useParams();
  return <TemplateBuilderContent key={id || 'new'} templateId={id} />;
}

function TemplateBuilderContent({ templateId }) {
  const isEditMode = Boolean(templateId);
  const navigate = useNavigate();

  const {
    template: existingTemplate,
    isLoading: isLoadingExisting,
    isError: isLoadError,
    error: loadError,
    refetch,
  } = useProductTemplateDetail(templateId, { enabled: isEditMode });

  const { createTemplate, updateTemplate } = useProductTemplateMutations();
  const isSubmitting = createTemplate.isPending || updateTemplate.isPending;

  const [templateName, setTemplateName] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [fields, setFields] = useState(() => (isEditMode ? [] : [createEmptyField()]));
  const [previewValues, setPreviewValues] = useState({});
  const [mobileTab, setMobileTab] = useState('builder');

  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [discardDialogTarget, setDiscardDialogTarget] = useState(null);

  const baselineSnapshotRef = useRef(
    serializeDraftSnapshot({
      templateName: '',
      category: '',
      description: '',
      isActive: true,
      fields: isEditMode ? [] : [createEmptyField()],
    })
  );
  const hydratedTemplateIdRef = useRef(null);
  const submitLockRef = useRef(false);

  // Hydrate saved template cleanly in Edit mode
  useEffect(() => {
    if (!isEditMode || !existingTemplate) return;
    if (hydratedTemplateIdRef.current === existingTemplate.id) return;
    hydratedTemplateIdRef.current = existingTemplate.id;

    const mappedFields = mapSavedFieldsToBuilder(existingTemplate.fields || []);
    setTemplateName(existingTemplate.templateName || '');
    setCategory(existingTemplate.category || '');
    setDescription(existingTemplate.description || '');
    setIsActive(existingTemplate.isActive !== false);
    setFields(mappedFields);
    setPreviewValues({});
    setErrors({});
    setServerError('');

    baselineSnapshotRef.current = serializeDraftSnapshot({
      templateName: existingTemplate.templateName || '',
      category: existingTemplate.category || '',
      description: existingTemplate.description || '',
      isActive: existingTemplate.isActive !== false,
      fields: mappedFields,
    });
  }, [isEditMode, existingTemplate]);

  const currentSnapshot = useMemo(
    () =>
      serializeDraftSnapshot({
        templateName,
        category,
        description,
        isActive,
        fields,
      }),
    [templateName, category, description, isActive, fields]
  );

  const isDirty = useMemo(() => {
    if (isEditMode && !existingTemplate) return false;
    return currentSnapshot !== baselineSnapshotRef.current;
  }, [isEditMode, existingTemplate, currentSnapshot]);

  // Warn on tab close / refresh when unsaved changes exist
  useEffect(() => {
    if (!isDirty || isSubmitting) return undefined;
    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty, isSubmitting]);

  const clearFieldError = (key) => {
    if (errors[key]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleAddField = () => {
    setFields((prev) => [...prev, createEmptyField()]);
    clearFieldError('fields');
  };

  const handleUpdateField = (index, updatedField) => {
    setFields((prev) => prev.map((item, i) => (i === index ? updatedField : item)));
    const key = updatedField.clientKey || updatedField.id || index;
    if (errors.fields?.[key]) {
      setErrors((prev) => {
        const nextFields = { ...(prev.fields || {}) };
        delete nextFields[key];
        return { ...prev, fields: nextFields };
      });
    }
    if (serverError) setServerError('');
  };

  const handleMoveField = (fromIdx, toIdx) => {
    if (toIdx < 0 || toIdx >= fields.length) return;
    setFields((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, moved);
      return copy;
    });
  };

  const handleRemoveField = (index) => {
    const removed = fields[index];
    const key = removed?.clientKey || removed?.id || String(index);
    setFields((prev) => prev.filter((_, i) => i !== index));
    setPreviewValues((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleCancelOrBack = (targetPath) => {
    if (isSubmitting) return;
    if (isDirty) {
      setDiscardDialogTarget(targetPath);
    } else {
      navigate(targetPath);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitLockRef.current || isSubmitting) return;

    const validation = validateTemplateForm({
      templateName,
      category,
      fields,
    });
    if (Object.keys(validation).length > 0) {
      setErrors(validation);
      if (mobileTab === 'preview') setMobileTab('builder');
      toast.error('Please fix the highlighted template fields before saving.');
      return;
    }

    submitLockRef.current = true;
    setServerError('');

    const draftData = {
      templateName,
      category,
      description,
      isActive,
      fields,
    };

    try {
      let saved;
      if (isEditMode) {
        saved = await updateTemplate.mutateAsync({
          templateId,
          data: draftData,
        });
        toast.success(`Updated template "${saved.templateName}".`);
      } else {
        saved = await createTemplate.mutateAsync(draftData);
        toast.success(`Created template "${saved.templateName}".`);
      }

      baselineSnapshotRef.current = serializeDraftSnapshot(draftData);
      navigate(`/templates/${saved.id}`, { replace: true });
    } catch (err) {
      submitLockRef.current = false;
      const msg =
        err?.message || 'Unable to save product template. Please try again.';
      setServerError(msg);
      toast.error(msg);
    }
  };

  if (isEditMode && isLoadingExisting) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading template builder">
        <Skeleton className="h-8 w-44 rounded-lg" />
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <Skeleton className="xl:col-span-7 h-[520px] rounded-2xl" />
          <Skeleton className="xl:col-span-5 h-[420px] rounded-2xl" />
        </div>
      </div>
    );
  }

  if (isEditMode && (isLoadError || !existingTemplate)) {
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
            title="Unable to load template for editing"
            message={
              loadError?.message ||
              'This product template could not be found or is unavailable.'
            }
            onRetry={() => void refetch()}
          />
        </Card>
      </div>
    );
  }

  const backTarget = isEditMode ? `/templates/${templateId}` : ROUTES.TEMPLATES;

  const renderPreviewCard = (previewPrefix) => (
    <Card className="border-brand-border shadow-card">
      <CardHeader className="border-b border-brand-border/80 pb-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Eye className="h-4 w-4 text-brand-teal" aria-hidden="true" />
              <CardTitle className="text-base">Live Form Preview</CardTitle>
            </div>
            <p className="text-xs text-brand-muted mt-1">
              Updates immediately as you configure customization fields.
            </p>
          </div>

          <StatusBadge
            status={isActive ? 'APPROVED' : 'CLOSED'}
            label={isActive ? 'Active' : 'Inactive'}
          />
        </div>
      </CardHeader>

      <CardContent className="pt-4 space-y-4">
        {/* Template summary preview */}
        <div className="rounded-xl bg-[#F4F9F7] border border-brand-border/90 px-3.5 py-2.5">
          <p className="font-display text-base font-bold text-brand-ink truncate">
            {templateName.trim() || 'Untitled Product Template'}
          </p>
          <p className="text-xs font-medium text-brand-teal mt-0.5 truncate">
            {category.trim() || 'Craft Category'}
          </p>
          {description.trim() && (
            <p className="text-xs text-brand-muted mt-1 line-clamp-2">
              {description.trim()}
            </p>
          )}
        </div>

        <div className="rounded-xl bg-[#FDF5F2] border border-[#F5DBD2] px-3 py-2 text-[11.5px] text-[#9E3524] flex items-start gap-2">
          <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            Interactive preview only — values typed below demonstrate order entry and are not saved with this template.
          </span>
        </div>

        <DynamicTemplateRenderer
          fields={fields}
          values={previewValues}
          onChange={(k, val) =>
            setPreviewValues((prev) => ({ ...prev, [k]: val }))
          }
          idPrefix={previewPrefix}
        />

        {Object.keys(previewValues).length > 0 && (
          <div className="pt-2 flex justify-end">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setPreviewValues({})}
              leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Reset Preview Values
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => handleCancelOrBack(backTarget)}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-teal hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {isEditMode ? 'Back to Template Details' : 'Back to Product Templates'}
        </button>

        <div className="xl:hidden">
          <Tabs
            variant="pill"
            activeTab={mobileTab}
            onChange={setMobileTab}
            tabs={[
              {
                key: 'builder',
                label: 'Builder',
                icon: <Wrench className="h-3.5 w-3.5" aria-hidden="true" />,
              },
              {
                key: 'preview',
                label: 'Live Preview',
                badge: fields.length,
                icon: <Eye className="h-3.5 w-3.5" aria-hidden="true" />,
              },
            ]}
          />
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate>
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left Column: Basic Template Info + Dynamic Field Builder */}
          <div
            className={`xl:col-span-7 space-y-5 ${
              mobileTab === 'preview' ? 'hidden xl:block' : 'block'
            }`}
          >
            {serverError && (
              <div
                role="alert"
                className="rounded-xl border border-semantic-error/30 bg-[#FEF2F2] px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-semantic-error"
              >
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
                <span>{serverError}</span>
              </div>
            )}

            {isEditMode && (
              <div className="rounded-xl border border-brand-border bg-[#EDF7F3] px-4 py-3 flex items-start gap-2.5 text-xs text-brand-ink">
                <Info className="h-4 w-4 mt-0.5 text-brand-teal shrink-0" aria-hidden="true" />
                <span>
                  Template changes apply only to future orders. Existing historical orders retain their saved template snapshots and customization specifications.
                </span>
              </div>
            )}

            {/* Basic Information Card */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Layers className="h-5 w-5 text-brand-teal" aria-hidden="true" />
                  <span>Basic Template Information</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    id="template-name"
                    name="templateName"
                    label="Template Name"
                    required
                    value={templateName}
                    onChange={(e) => {
                      setTemplateName(e.target.value);
                      clearFieldError('templateName');
                    }}
                    error={errors.templateName}
                    placeholder="e.g. Custom Embroidered Hoop, Glazed Vase"
                    disabled={isSubmitting}
                  />

                  <div className="space-y-2">
                    <Input
                      id="template-category"
                      name="category"
                      label="Craft Category"
                      required
                      value={category}
                      onChange={(e) => {
                        setCategory(e.target.value);
                        clearFieldError('category');
                      }}
                      error={errors.category}
                      placeholder="Enter any craft category..."
                      hint="Free-form — never restricted to a preset list."
                      disabled={isSubmitting}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {CATEGORY_SUGGESTIONS.map((cat) => {
                    const active = category.trim().toLowerCase() === cat.toLowerCase();
                    return (
                      <button
                        key={cat}
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => {
                          setCategory(cat);
                          clearFieldError('category');
                        }}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                          active
                            ? 'bg-brand-teal text-white border-brand-teal'
                            : 'bg-[#F4F9F7] text-brand-ink border-brand-border hover:bg-brand-mint-subtle'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>

                <Textarea
                  id="template-description"
                  name="description"
                  label="Description (optional)"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Briefly describe what this product template covers..."
                  disabled={isSubmitting}
                />

                <div className="pt-1">
                  <Checkbox
                    id="template-active-toggle"
                    name="isActive"
                    label="Active template"
                    description="Only active templates can be selected when creating new customer orders."
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    disabled={isSubmitting}
                  />
                </div>
              </CardContent>
            </Card>

            {/* Dynamic Field Builder Card */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Wrench className="h-5 w-5 text-brand-teal" aria-hidden="true" />
                    <span>Customization Fields ({fields.length})</span>
                  </CardTitle>
                  <p className="text-xs text-brand-muted mt-0.5">
                    Add, reorder, and configure the customization inputs collected per order item.
                  </p>
                </div>
              </CardHeader>
              <CardContent>
                <TemplateFieldBuilder
                  fields={fields}
                  fieldErrors={errors.fields || {}}
                  onAddField={handleAddField}
                  onUpdateField={handleUpdateField}
                  onMoveField={handleMoveField}
                  onRemoveField={handleRemoveField}
                  disabled={isSubmitting}
                />
              </CardContent>
            </Card>

            {/* Mobile/Tablet Inline Preview below builder */}
            <div className="xl:hidden">{renderPreviewCard('builder-preview-inline')}</div>

            {/* Save & Cancel Bar */}
            <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-brand-muted">
                {isDirty ? 'You have unsaved template changes.' : 'All changes reflect current draft.'}
              </p>
              <div className="flex items-center gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleCancelOrBack(backTarget)}
                  disabled={isSubmitting}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  loading={isSubmitting}
                  disabled={isSubmitting}
                  leftIcon={
                    !isSubmitting ? (
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    ) : null
                  }
                >
                  {isSubmitting
                    ? 'Saving Template...'
                    : isEditMode
                      ? 'Save Changes'
                      : 'Save Template'}
                </Button>
              </div>
            </Card>
          </div>

          {/* Right Column: Live Template Preview */}
          <div
            className={`xl:col-span-5 xl:sticky xl:top-2 ${
              mobileTab === 'preview' ? 'block' : 'hidden xl:block'
            }`}
          >
            {renderPreviewCard('builder-preview-desktop')}
          </div>
        </div>
      </form>

      {/* Unsaved Changes Guard Modal */}
      <ConfirmationDialog
        isOpen={Boolean(discardDialogTarget)}
        onClose={() => setDiscardDialogTarget(null)}
        onConfirm={() => {
          const target = discardDialogTarget;
          setDiscardDialogTarget(null);
          navigate(target);
        }}
        title="Discard Unsaved Changes?"
        confirmLabel="Discard Changes"
        cancelLabel="Keep Editing"
        variant="coral"
        message="You have unsaved changes to this product template. Leaving now will discard your current edits."
      />
    </div>
  );
}
