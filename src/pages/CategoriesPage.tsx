import {useMemo, useState, type FormEvent} from 'react';
import {
  Archive,
  Check,
  Edit2,
  FolderKanban,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {useBusiness} from '../contexts/BusinessContext';
import {useInventory} from '../contexts/InventoryContext';
import {useToast} from '../contexts/ToastContext';
import {ConfirmDialog} from '../components/ConfirmDialog';
import {STARTER_CATEGORIES_BY_TYPE} from '../lib/inventoryMath';
import {
  createCategory,
  renameCategory,
  seedStarterCategories,
  toggleArchiveCategory,
} from '../lib/inventoryService';
import type {Category, CategoryType} from '../types/database';

const CATEGORY_TABS: {type: CategoryType; label: string; description: string}[] = [
  {
    type: 'product',
    label: 'Product categories',
    description: 'Organize physical inventory SKUs and stock valuation groups.',
  },
  {
    type: 'service',
    label: 'Service categories',
    description: 'Group billable services and engagements.',
  },
  {
    type: 'expense',
    label: 'Expense categories',
    description: 'Organize operating expense buckets tracked across Expenses and P&L reports.',
  },
];

export function CategoriesPage() {
  const {user} = useAuth();
  const {selectedBusiness} = useBusiness();
  const {categories, loading} = useInventory();
  const {addToast} = useToast();

  const [activeType, setActiveType] = useState<CategoryType>('product');
  const [showArchived, setShowArchived] = useState(false);
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [savingRename, setSavingRename] = useState(false);

  const [archiveTarget, setArchiveTarget] = useState<Category | null>(null);
  const [archiving, setArchiving] = useState(false);

  // Editable starter suggestions state
  const [starterOpen, setStarterOpen] = useState(false);
  const [starterDraft, setStarterDraft] = useState<string[]>([]);
  const [seeding, setSeeding] = useState(false);

  const filteredCategories = useMemo(() => {
    return categories.filter((c) => {
      if (c.type !== activeType) return false;
      if (!showArchived && c.archived_at !== null) return false;
      return true;
    });
  }, [categories, activeType, showArchived]);

  const activeCountsByType = useMemo(() => {
    const counts: Record<CategoryType, number> = {product: 0, service: 0, expense: 0};
    for (const c of categories) {
      if (c.archived_at === null) counts[c.type] += 1;
    }
    return counts;
  }, [categories]);

  if (!selectedBusiness || !user) return null;

  const openStarterSuggestions = () => {
    const defaults = STARTER_CATEGORIES_BY_TYPE[selectedBusiness.business_type]?.[activeType] ?? [];
    const existingSet = new Set(
      categories
        .filter((c) => c.type === activeType)
        .map((c) => c.name.trim().toLowerCase())
    );
    setStarterDraft(defaults.filter((d) => !existingSet.has(d.toLowerCase())));
    setStarterOpen(true);
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    const {error} = await createCategory({
      businessId: selectedBusiness.id,
      ownerId: user.uid,
      name: newName.trim(),
      type: activeType,
      existingCategories: categories,
    });
    setCreating(false);

    if (error) {
      addToast({type: 'error', title: 'Could not add category', description: error});
      return;
    }
    setNewName('');
    addToast({type: 'success', title: 'Category created'});
  };

  const handleSaveRename = async (category: Category) => {
    if (!editingName.trim()) return;
    setSavingRename(true);
    const {error} = await renameCategory({
      category,
      newName: editingName.trim(),
      existingCategories: categories,
    });
    setSavingRename(false);
    if (error) {
      addToast({type: 'error', title: 'Rename failed', description: error});
      return;
    }
    setEditingId(null);
    addToast({type: 'success', title: 'Category renamed'});
  };

  const handleConfirmArchiveToggle = async () => {
    if (!archiveTarget) return;
    const willArchive = archiveTarget.archived_at === null;
    setArchiving(true);
    const {error} = await toggleArchiveCategory(archiveTarget, willArchive);
    setArchiving(false);
    setArchiveTarget(null);

    if (error) {
      addToast({type: 'error', title: 'Action failed', description: error});
      return;
    }
    addToast({
      type: 'success',
      title: willArchive ? 'Category archived' : 'Category restored',
      description: willArchive
        ? 'Existing products and services keep this category label.'
        : undefined,
    });
  };

  const handleSeedStarter = async () => {
    setSeeding(true);
    const {addedCount, error} = await seedStarterCategories({
      businessId: selectedBusiness.id,
      ownerId: user.uid,
      type: activeType,
      names: starterDraft,
      existingCategories: categories,
    });
    setSeeding(false);
    if (error) {
      addToast({type: 'error', title: 'Could not add starter categories', description: error});
      return;
    }
    setStarterOpen(false);
    addToast({
      type: 'success',
      title:
        addedCount > 0
          ? `Added ${addedCount} ${activeType} ${addedCount === 1 ? 'category' : 'categories'}`
          : 'No new categories added',
    });
  };

  const activeTabMeta = CATEGORY_TABS.find((t) => t.type === activeType)!;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col gap-3 border-b border-[var(--border)] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">
            Categories
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Organize {selectedBusiness.name} products, services, and expense buckets.
          </p>
        </div>

        <button
          type="button"
          onClick={openStarterSuggestions}
          className="bizora-btn-secondary inline-flex min-h-10 items-center gap-2 px-3.5 py-2 text-xs font-medium"
        >
          <Sparkles className="h-4 w-4 text-[#0B3B2E] dark:text-[var(--accent)]" />
          <span>Suggested for {selectedBusiness.business_type}</span>
        </button>
      </div>

      {/* Category Type Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Category types"
          className="bizora-card flex flex-wrap gap-1 p-1.5"
        >
          {CATEGORY_TABS.map((tab) => {
            const active = activeType === tab.type;
            return (
              <button
                key={tab.type}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActiveType(tab.type);
                  setStarterOpen(false);
                  setEditingId(null);
                }}
                className={`min-h-9 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)] shadow-sm'
                    : 'text-[var(--text-soft)] hover:bg-[var(--accent-soft)] hover:text-[var(--text)]'
                }`}
              >
                {tab.label} ({activeCountsByType[tab.type]})
              </button>
            );
          })}
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-muted)]">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
            className="h-4 w-4 rounded border-[var(--border-strong)]"
          />
          <span>Show archived</span>
        </label>
      </div>

      {/* Optional Editable Starter Suggestions Panel */}
      {starterOpen && (
        <section className="rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text)]">
                Editable starter {activeType} suggestions for {selectedBusiness.business_type}
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Rename or remove any suggestion before saving. Nothing is added automatically without confirmation.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStarterOpen(false)}
              aria-label="Close suggestions"
              className="rounded-lg p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {starterDraft.length === 0 ? (
            <p className="mt-3 text-xs text-[var(--text-muted)]">
              All starter suggestions for this type are already in your workspace.
            </p>
          ) : (
            <>
              <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {starterDraft.map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={80}
                      value={item}
                      onChange={(e) =>
                        setStarterDraft((prev) =>
                          prev.map((v, i) => (i === idx ? e.target.value : v))
                        )
                      }
                      className="bizora-input min-h-9 flex-1 px-3 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setStarterDraft((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label={`Remove ${item}`}
                      className="bizora-btn-secondary inline-flex min-h-9 min-w-9 items-center justify-center text-[var(--text-muted)] hover:text-[var(--negative)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setStarterOpen(false)}
                  className="bizora-btn-secondary min-h-9 px-3 py-1.5 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={seeding}
                  onClick={() => void handleSeedStarter()}
                  className="bizora-btn-primary inline-flex min-h-9 items-center gap-1.5 px-3.5 py-1.5 text-xs"
                >
                  {seeding && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Add selected ({starterDraft.filter((s) => s.trim()).length})</span>
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {/* Create Form + Category List */}
      <section className="bizora-panel p-6">
        <div className="flex flex-col gap-4 border-b border-[var(--border)] pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[var(--text)]">
              {activeTabMeta.label}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              {activeTabMeta.description}
            </p>
          </div>

          <form onSubmit={handleCreate} className="flex w-full gap-2 sm:w-auto">
            <input
              type="text"
              maxLength={80}
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={`New ${activeType} category…`}
              aria-label={`New ${activeType} category name`}
              className="bizora-input min-h-10 w-full px-3 text-sm sm:w-64"
            />
            <button
              type="submit"
              disabled={creating || !newName.trim()}
              className="bizora-btn-primary inline-flex min-h-10 shrink-0 items-center gap-1.5 px-4 py-2 text-xs"
            >
              {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              <span>Add</span>
            </button>
          </form>
        </div>

        {loading ? (
          <div className="py-10 text-center text-sm text-[var(--text-muted)]">
            Loading categories…
          </div>
        ) : filteredCategories.length === 0 ? (
          <div className="bizora-empty-state mt-6 flex flex-col items-center justify-center px-6 py-12 text-center">
            <FolderKanban className="h-8 w-8 text-[var(--text-faint)]" />
            <p className="mt-3 text-sm font-medium text-[var(--text)]">
              No {activeType} categories yet
            </p>
            <p className="mt-1 max-w-md text-xs text-[var(--text-muted)]">
              Add your own category above or review editable starter suggestions tailored for{' '}
              {selectedBusiness.business_type}.
            </p>
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-[var(--divider-row)]">
            {filteredCategories.map((cat) => {
              const isEditing = editingId === cat.id;
              const isArchived = cat.archived_at !== null;
              return (
                <li
                  key={cat.id}
                  className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          maxLength={80}
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleSaveRename(cat);
                            } else if (e.key === 'Escape') {
                              setEditingId(null);
                            }
                          }}
                          autoFocus
                          className="bizora-input min-h-9 w-full max-w-xs px-3 text-sm"
                        />
                        <button
                          type="button"
                          disabled={savingRename}
                          onClick={() => void handleSaveRename(cat)}
                          aria-label="Save name"
                          className="bizora-btn-primary inline-flex min-h-9 min-w-9 items-center justify-center"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          aria-label="Cancel rename"
                          className="bizora-btn-secondary inline-flex min-h-9 min-w-9 items-center justify-center"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`text-sm font-medium ${
                            isArchived
                              ? 'text-[var(--text-faint)] line-through'
                              : 'text-[var(--text)]'
                          }`}
                        >
                          {cat.name}
                        </span>
                        {isArchived && (
                          <span className="text-xs text-[var(--text-faint)]">
                            Archived
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {!isEditing && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(cat.id);
                          setEditingName(cat.name);
                        }}
                        className="bizora-btn-secondary inline-flex min-h-9 items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                        <span>Rename</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setArchiveTarget(cat)}
                        className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium transition-colors ${
                          isArchived
                            ? 'text-[var(--positive)] hover:bg-[var(--accent-soft)]'
                            : 'text-[var(--negative)] hover:bg-rose-500/10'
                        }`}
                      >
                        {isArchived ? (
                          <>
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Restore</span>
                          </>
                        ) : (
                          <>
                            <Archive className="h-3.5 w-3.5" />
                            <span>Archive</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={
          archiveTarget?.archived_at === null
            ? `Archive "${archiveTarget?.name}"?`
            : `Restore "${archiveTarget?.name}"?`
        }
        description={
          archiveTarget?.archived_at === null
            ? 'Archived categories are hidden from new item pickers, while existing products and services retain their category label.'
            : 'Restored categories become selectable again when creating or editing items.'
        }
        confirmLabel={archiveTarget?.archived_at === null ? 'Archive' : 'Restore'}
        destructive={archiveTarget?.archived_at === null}
        loading={archiving}
        onConfirm={() => void handleConfirmArchiveToggle()}
        onCancel={() => setArchiveTarget(null)}
      />
    </div>
  );
}
