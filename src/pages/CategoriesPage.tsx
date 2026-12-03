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
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Categories
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Organize {selectedBusiness.name} products, services, and expense buckets.
          </p>
        </div>

        <button
          type="button"
          onClick={openStarterSuggestions}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <span>Suggested for {selectedBusiness.business_type}</span>
        </button>
      </div>

      {/* Category Type Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Category types"
          className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900"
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
                className={`min-h-9 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                }`}
              >
                {tab.label} ({activeCountsByType[tab.type]})
              </button>
            );
          })}
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-400">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
          />
          <span>Show archived</span>
        </label>
      </div>

      {/* Optional Editable Starter Suggestions Panel */}
      {starterOpen && (
        <section className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-5 dark:border-indigo-900/60 dark:bg-indigo-950/20">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Editable starter {activeType} suggestions for {selectedBusiness.business_type}
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                Rename or remove any suggestion before saving. Nothing is added automatically without confirmation.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStarterOpen(false)}
              aria-label="Close suggestions"
              className="rounded-lg p-1 text-slate-500 hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {starterDraft.length === 0 ? (
            <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">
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
                      className="min-h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setStarterDraft((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label={`Remove ${item}`}
                      className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400"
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
                  className="min-h-9 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={seeding}
                  onClick={() => void handleSeedStarter()}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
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
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {activeTabMeta.label}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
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
              className="min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 sm:w-64 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={creating || !newName.trim()}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              <span>Add</span>
            </button>
          </form>
        </div>

        {loading ? (
          <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            Loading categories…
          </div>
        ) : filteredCategories.length === 0 ? (
          <div className="mt-6 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-950/40">
            <FolderKanban className="h-8 w-8 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
              No {activeType} categories yet
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
              Add your own category above or review editable starter suggestions tailored for{' '}
              {selectedBusiness.business_type}.
            </p>
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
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
                          className="min-h-9 w-full max-w-xs rounded-lg border border-indigo-400 bg-white px-3 text-sm text-slate-900 dark:border-indigo-500 dark:bg-slate-950 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          disabled={savingRename}
                          onClick={() => void handleSaveRename(cat)}
                          aria-label="Save name"
                          className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          aria-label="Cancel rename"
                          className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`text-sm font-medium ${
                            isArchived
                              ? 'text-slate-400 line-through dark:text-slate-500'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {cat.name}
                        </span>
                        {isArchived && (
                          <span className="text-xs text-slate-400 dark:text-slate-500">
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
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                        <span>Rename</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setArchiveTarget(cat)}
                        className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                          isArchived
                            ? 'border-slate-200 bg-white text-emerald-700 hover:bg-emerald-50 dark:border-slate-700 dark:bg-slate-800 dark:text-emerald-400 dark:hover:bg-emerald-950/40'
                            : 'border-slate-200 bg-white text-rose-600 hover:bg-rose-50 dark:border-slate-700 dark:bg-slate-800 dark:text-rose-400 dark:hover:bg-rose-950/40'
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
