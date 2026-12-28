import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Eye,
  Feather,
  Layers,
  Palette,
  Pencil,
  Plus,
  Power,
  Scissors,
  Shapes,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { ROUTES } from '../../constants/routes';
import {
  useProductTemplateMutations,
  useProductTemplatesList,
} from '../../hooks/useProductTemplates';
import { cn } from '../../utils/cn';
import {
  Button,
  Card,
  ConfirmationDialog,
  EmptyState,
  ErrorState,
  Pagination,
  SearchInput,
  Select,
  Skeleton,
  StatusBadge,
} from '../../components/ui';

const PAGE_SIZE = 9;

const CARD_VISUALS = [
  { icon: Palette, bg: 'bg-[#EBF6F3] text-brand-teal' },
  { icon: Scissors, bg: 'bg-[#FDF1ED] text-[#D15B44]' },
  { icon: Layers, bg: 'bg-[#EBF6F3] text-brand-teal' },
  { icon: Sparkles, bg: 'bg-[#FDF1ED] text-[#D15B44]' },
  { icon: Shapes, bg: 'bg-[#EBF6F3] text-brand-teal' },
  { icon: Feather, bg: 'bg-[#FDF1ED] text-[#D15B44]' },
];

const STATUS_FILTER_OPTIONS = [
  { value: '', label: 'All Statuses' },
  { value: 'true', label: 'Active Only' },
  { value: 'false', label: 'Inactive Only' },
];

export function TemplatesPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [searchInput, setSearchInput] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState(null);

  // Support Dashboard New Template quick action (/templates?action=create -> /templates/new)
  useEffect(() => {
    if (searchParams.get('action') === 'create') {
      navigate(ROUTES.TEMPLATE_NEW, { replace: true });
    }
  }, [searchParams, navigate]);

  // Query all owner templates for dynamic category pills, plus backend-filtered list
  const { templates: allOwnerTemplates } = useProductTemplatesList({});
  const {
    templates: backendFilteredTemplates,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useProductTemplatesList({
    category: selectedCategory,
    isActive: statusFilter,
  });

  const { toggleStatus, deleteTemplate } = useProductTemplateMutations();

  // Derive unique free-form categories discovered across the artisan's actual templates
  const dynamicCategories = useMemo(() => {
    const map = new Map();
    for (const tpl of allOwnerTemplates) {
      const cat = String(tpl?.category || '').trim();
      if (!cat) continue;
      const lower = cat.toLowerCase();
      if (!map.has(lower)) {
        map.set(lower, cat);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [allOwnerTemplates]);

  // Client-side name/description search (backend filters by category and isActive)
  const visibleTemplates = useMemo(() => {
    const query = searchInput.trim().toLowerCase();
    if (!query) return backendFilteredTemplates;
    return backendFilteredTemplates.filter((tpl) => {
      const name = String(tpl.templateName || '').toLowerCase();
      const cat = String(tpl.category || '').toLowerCase();
      const desc = String(tpl.description || '').toLowerCase();
      return name.includes(query) || cat.includes(query) || desc.includes(query);
    });
  }, [backendFilteredTemplates, searchInput]);

  const totalPages = Math.max(1, Math.ceil(visibleTemplates.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginatedTemplates = visibleTemplates.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  const hasActiveFilters = Boolean(
    searchInput.trim() || selectedCategory || statusFilter !== ''
  );

  const handleClearFilters = () => {
    setSearchInput('');
    setSelectedCategory('');
    setStatusFilter('');
    setPage(1);
  };

  const handleToggleActive = async (template) => {
    try {
      const nextActive = !template.isActive;
      await toggleStatus.mutateAsync({
        templateId: template.id,
        isActive: nextActive,
      });
      toast.success(
        nextActive
          ? `"${template.templateName}" is now active for new orders.`
          : `"${template.templateName}" deactivated for future orders.`
      );
    } catch (err) {
      toast.error(err?.message || 'Unable to update template status.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteTemplate.mutateAsync(deleteTarget.id);
      toast.success(`Deleted template "${deleteTarget.templateName}".`);
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err?.message || 'Unable to delete template.');
    }
  };

  if (isError && backendFilteredTemplates.length === 0) {
    return (
      <Card>
        <ErrorState
          title="Unable to load product templates"
          message={
            error?.message ||
            'Could not reach CraftFlow server. Please check your connection and try again.'
          }
          onRetry={() => void refetch()}
        />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Search, Status Filter, Dynamic Category Pills & New Template CTA */}
      <Card className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
            <SearchInput
              id="templates-search-input"
              name="templateSearch"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setPage(1);
              }}
              onClear={() => {
                setSearchInput('');
                setPage(1);
              }}
              placeholder="Search templates by name or description..."
              ariaLabel="Search product templates"
              className="sm:max-w-sm"
            />

            <div className="w-full sm:w-44">
              <Select
                id="templates-status-filter"
                name="templateStatusFilter"
                aria-label="Filter templates by active status"
                placeholder=""
                options={STATUS_FILTER_OPTIONS}
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
              />
            </div>
          </div>

          <div className="flex items-center justify-between lg:justify-end gap-3">
            <span className="text-xs text-brand-muted">
              {isFetching && !isLoading
                ? 'Refreshing...'
                : `${visibleTemplates.length} ${
                    visibleTemplates.length === 1 ? 'template' : 'templates'
                  }`}
            </span>
            <Button
              type="button"
              variant="primary"
              onClick={() => navigate(ROUTES.TEMPLATE_NEW)}
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            >
              New Template
            </Button>
          </div>
        </div>

        {/* Dynamic Free-Form Craft Category Pills */}
        {dynamicCategories.length > 0 && (
          <div
            role="group"
            aria-label="Filter templates by craft category"
            className="flex flex-wrap items-center gap-2 pt-2 border-t border-brand-border/70"
          >
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('');
                setPage(1);
              }}
              className={cn(
                'px-3 py-1 rounded-full text-xs font-medium border transition-colors',
                selectedCategory === ''
                  ? 'bg-brand-teal text-white border-brand-teal shadow-xs'
                  : 'bg-[#F4F9F7] text-brand-ink border-brand-border hover:bg-brand-mint-subtle'
              )}
            >
              All
            </button>
            {dynamicCategories.map((cat) => {
              const active =
                selectedCategory.toLowerCase() === cat.toLowerCase();
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(cat);
                    setPage(1);
                  }}
                  className={cn(
                    'px-3 py-1 rounded-full text-xs font-medium border transition-colors',
                    active
                      ? 'bg-brand-teal text-white border-brand-teal shadow-xs'
                      : 'bg-[#F4F9F7] text-brand-ink border-brand-border hover:bg-brand-mint-subtle'
                  )}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        )}
      </Card>

      {/* Template Grid */}
      {isLoading ? (
        <div
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5"
          aria-busy="true"
          aria-label="Loading templates"
        >
          {Array.from({ length: 6 }).map((_, idx) => (
            <Skeleton key={idx} className="h-56 rounded-2xl" />
          ))}
        </div>
      ) : visibleTemplates.length === 0 ? (
        <Card>
          {hasActiveFilters ? (
            <EmptyState
              icon={<Layers className="h-6 w-6" aria-hidden="true" />}
              title="No matching templates found"
              description="Try clearing your search, craft category, or active status filters."
              action={
                <Button variant="outline" onClick={handleClearFilters}>
                  Clear Filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<Layers className="h-6 w-6" aria-hidden="true" />}
              title="No product templates created yet"
              description="Define reusable custom product templates with dynamic customization fields tailored to any craft."
              action={
                <Button
                  variant="primary"
                  onClick={() => navigate(ROUTES.TEMPLATE_NEW)}
                  leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                >
                  Create First Template
                </Button>
              }
            />
          )}
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {paginatedTemplates.map((tpl, idx) => {
              const visual = CARD_VISUALS[idx % CARD_VISUALS.length];
              const Icon = visual.icon;
              const fieldCount = tpl.fields?.length ?? 0;

              return (
                <Card
                  key={tpl.id}
                  className={cn(
                    'flex flex-col justify-between p-5 transition-shadow hover:shadow-elevated',
                    !tpl.isActive && 'opacity-85 bg-[#FAFDFC]'
                  )}
                >
                  <div className="space-y-3">
                    {/* Card Header */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={cn(
                            'h-11 w-11 rounded-xl flex items-center justify-center shrink-0',
                            visual.bg
                          )}
                        >
                          <Icon className="h-5 w-5" strokeWidth={1.85} aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <Link
                            to={`/templates/${tpl.id}`}
                            className="font-display text-lg font-bold text-brand-ink hover:text-brand-teal transition-colors line-clamp-1"
                          >
                            {tpl.templateName}
                          </Link>
                          <p className="text-xs font-medium text-brand-teal mt-0.5 truncate">
                            {tpl.category}
                          </p>
                        </div>
                      </div>

                      <StatusBadge
                        status={tpl.isActive ? 'APPROVED' : 'CLOSED'}
                        label={tpl.isActive ? 'Active' : 'Inactive'}
                      />
                    </div>

                    {/* Description */}
                    <p className="text-xs sm:text-sm text-brand-muted line-clamp-2 min-h-[38px]">
                      {tpl.description || 'No description provided for this template.'}
                    </p>

                    {/* Field Count Summary */}
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F4F9F7] border border-brand-border text-xs font-medium text-brand-ink">
                      <Layers className="h-3.5 w-3.5 text-brand-teal" aria-hidden="true" />
                      <span>
                        {fieldCount} customization {fieldCount === 1 ? 'field' : 'fields'}
                      </span>
                    </div>
                  </div>

                  {/* Card Footer Actions */}
                  <div className="pt-4 mt-4 border-t border-brand-border/80 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => navigate(`/templates/${tpl.id}`)}
                        leftIcon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                      >
                        View
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => navigate(`/templates/${tpl.id}/edit`)}
                        leftIcon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                      >
                        Edit
                      </Button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={toggleStatus.isPending}
                        onClick={() => handleToggleActive(tpl)}
                        leftIcon={<Power className="h-3.5 w-3.5" aria-hidden="true" />}
                      >
                        {tpl.isActive ? 'Deactivate' : 'Activate'}
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        onClick={() => setDeleteTarget(tpl)}
                        aria-label={`Delete ${tpl.templateName}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>

          <Pagination
            page={currentPage}
            totalPages={totalPages}
            totalItems={visibleTemplates.length}
            onPageChange={setPage}
          />
        </>
      )}

      {/* Permanent Template Deletion Confirmation */}
      <ConfirmationDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleteTemplate.isPending) setDeleteTarget(null);
        }}
        onConfirm={handleConfirmDelete}
        loading={deleteTemplate.isPending}
        title="Delete Product Template"
        confirmLabel="Delete Template"
        message={
          deleteTarget
            ? `Permanently delete "${deleteTarget.templateName}" (${deleteTarget.category})? This action cannot be undone. Previously created orders will retain their saved template snapshots.`
            : ''
        }
      />
    </div>
  );
}
