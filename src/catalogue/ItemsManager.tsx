import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { Firestore } from 'firebase/firestore'
import type { ComponentChildren } from 'preact'
import { core } from 'data-platform'
import { linkIngredientsToItem, type SeenIngredient } from 'data-platform/client'
import { createItem, softDeleteItem, carriesAnyTag, matchesSearch, noItemsMatchSentence, isLiveReference, resolvedShopId, restoreItem, restoreItemWithEdit, setItemState, updateItem, findBarcodeHolders, type CarriedBarcode, type ItemRecord } from './items.ts'
import { createCategory } from './categories.ts'
import { createAisle, type AisleRecord } from './aisles.ts'
import { createTag } from './tags.ts'
import { useScanFlow } from '../scan/useScanFlow.ts'
import { ScanEntry } from '../scan/ScanEntry.tsx'
import { RestoreDeletedItemOffer } from '../scan/RestoreDeletedItemOffer.tsx'
import { UnknownBarcodeChooser } from '../scan/UnknownBarcodeChooser.tsx'
import { getCollapsedGroups, saveCollapsedGroups, UNCATEGORISED, type GroupKey } from './collapsedCategories.ts'
import { chosenRecipe, unlinkedIngredientNames, unlinkedPositions, type RecipeRecord } from './recipes.ts'
import { RecipePicker } from './RecipePicker.tsx'
import { toggledSelection } from './selection.ts'
import { useScrollEdges } from './useScrollEdges.ts'
import { useCatalogue } from './liveCatalogue.tsx'
import { NO_ITEMS_FILTER } from '../ui/route.ts'
import type { AddItemHandoff, ItemsFilter } from '../ui/route.ts'
import { clearAddItemHandoff, leaveTo, navigateToItems } from '../ui/useRoute.ts'
import { afterPendingPop } from 'household-ui/ui/pendingPop.ts'
import { ItemDialog } from './ItemDialog.tsx'
import { Button } from 'household-ui/ui/Button.tsx'
import { Fab } from 'household-ui/ui/Fab.tsx'
import { showSnackbar } from 'household-ui/ui/Snackbar.tsx'
import { ListRow } from 'household-ui/ui/ListRow.tsx'
import { SegmentedButton } from 'household-ui/ui/SegmentedButton.tsx'
import { SearchBar } from 'household-ui/ui/SearchBar.tsx'
import { Chip } from 'household-ui/ui/Chip.tsx'
import { FilterChip } from 'household-ui/ui/FilterChip.tsx'
import StorefrontIcon from '~icons/material-symbols/storefront'
import SellIcon from '~icons/material-symbols/sell'
import AddIcon from '~icons/material-symbols/add'
import ExpandMoreIcon from '~icons/material-symbols/expand-more'
import { Icon } from 'household-ui/ui/Icon.tsx'
import { STATE_ICONS } from './stateIcons.ts'
import './ItemsManager.css'

export interface ItemsManagerProps {
  db: Firestore
  /** Show only the Items with these ids; unknown ids are ignored. Every Item when empty or omitted. */
  itemIds?: readonly core.ItemId[]
  /** Called when the chip naming the id filter is dismissed, with the Category, Shop and Recipe filters that are live, to be kept. */
  onClearFilter?: (filter: ItemsFilter) => void
  /**
   * Show only the Items in this Category, sold at this Shop (the Item's own or else its Category's) and linked by this Recipe; each is
   * ignored once no live one has the id.
   */
  filter?: ItemsFilter
  /** Called with the Category, Shop and Recipe filters a pressed chip asks for; undefined clears one. */
  onFilterChange?: (filter: ItemsFilter) => void
  /**
   * Opens the add-Item dialog with the name prefilled and State `out`, once, when given. When it carries a return URL
   * the app goes there as the dialog closes, with the new Item's id appended if it was saved.
   */
  handoff?: AddItemHandoff
}

/** The chips of one kind within the shared filter row: a group named by its kind, laid out as if its chips were the row's own. */
function FilterKindGroup({ kind, children }: { kind: 'Category' | 'Shop' | 'Tag'; children: ComponentChildren }) {
  return (
    <div role="group" aria-label={kind} class="items-manager__kind-group">
      {children}
    </div>
  )
}

/** `ids` without `id` when it holds it, else with `id` added: what pressing a chip of a many-at-once group selects. */
function toggledMember<Id extends string>(ids: readonly Id[], id: Id): readonly Id[] {
  return ids.includes(id) ? ids.filter((member) => member !== id) : [...ids, id]
}

/** The Unlinked Ingredients of a Recipe that an Item added from its note links, as the note showed them. */
interface IngredientLink {
  recipe: RecipeRecord
  ingredients: readonly SeenIngredient[]
}

function ingredientLinkFor(recipe: RecipeRecord | undefined, name: string): IngredientLink | undefined {
  if (recipe === undefined) return undefined
  return { recipe, ingredients: unlinkedPositions(recipe, name).map((position) => ({ position, name })) }
}

/** The Items screen: requires a `LiveCatalogueProvider` ancestor; opens no listener of its own; `db` is for writes. */
export function ItemsManager({ db, itemIds = [], onClearFilter, filter, onFilterChange, handoff }: ItemsManagerProps) {
  const { categoryId, shopId, recipeId, tagIds: selectedTagIds } = filter ?? NO_ITEMS_FILTER
  const catalogueNow = useCatalogue()
  const { records: categories, loaded: categoriesLoaded } = catalogueNow.categories
  const { records: shops, loaded: shopsLoaded } = catalogueNow.shops
  const { records: tags, loaded: tagsLoaded } = catalogueNow.tags
  const { records: aisles } = catalogueNow.aisles
  const { records: recipes, loaded: recipesLoaded } = catalogueNow.recipes
  /** `undefined` until the Items have delivered. */
  const items = catalogueNow.items.loaded ? catalogueNow.items.records : undefined
  const chipsRef = useScrollEdges<HTMLDivElement>()
  const itemsRef = useRef(items)
  itemsRef.current = items
  // Undo outlives the render that deleted the Item, so it reads the Categories and Shops as they are when it is pressed.
  const categoriesRef = useRef(categories)
  categoriesRef.current = categories
  const shopsRef = useRef(shops)
  shopsRef.current = shops
  /**
   * `null` while the Item dialog is closed; otherwise editing `item`, restoring the deleted `item` with a live
   * Category and Shop, or adding an Item that may carry `barcode`.
   */
  const [dialog, setDialog] = useState<
    | { kind: 'edit'; item: ItemRecord }
    | { kind: 'restore'; item: ItemRecord }
    | { kind: 'add'; barcode?: CarriedBarcode; handoff?: AddItemHandoff; name?: string; link?: IngredientLink }
    | null
  >(null)
  // Only once both lists have delivered does a missing Category or Shop mean deleted rather than not-yet-loaded; Undo reads it
  // as it is when pressed.
  const listsLoadedRef = useRef(categoriesLoaded && shopsLoaded)
  listsLoadedRef.current = categoriesLoaded && shopsLoaded
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  /** The groups collapsed on this device, remembered across reloads. */
  const [collapsedGroups, setCollapsedGroups] = useState(getCollapsedGroups)
  /** The Item just created from a scan or restored through the Item dialog, whose filter opens once the dialog has closed. */
  const filterOnClose = useRef<core.ItemId | undefined>(undefined)

  // A layout effect, so it runs after the closed dialog's cleanup has issued its history pop in the same commit: the filter's
  // push then waits for that pop rather than landing on top of the dialog's entry.
  useLayoutEffect(() => {
    if (dialog !== null || filterOnClose.current === undefined) return
    const id = filterOnClose.current
    filterOnClose.current = undefined
    navigateToItems([id])
  }, [dialog])

  /** Whether the hand-off has opened its dialog, so one link opens one dialog however often the screen re-renders. */
  const handoffOpened = useRef(false)
  /** The id of the Item the hand-off's dialog saved; undefined while it is unsaved or cancelled. */
  const handoffSavedId = useRef<core.ItemId | undefined>(undefined)
  useEffect(() => {
    if (handoff === undefined) {
      handoffOpened.current = false
      return
    }
    if (handoffOpened.current) return
    if (handoff.barcode === undefined) {
      handoffOpened.current = true
      setDialog({ kind: 'add', handoff })
      return
    }
    // The lookup reads the Items, so it waits for them: before they deliver, a live holder would be missed.
    const loadedItems = itemsRef.current
    if (loadedItems === undefined) return
    handoffOpened.current = true
    // The dialog opens once the barcode's holders are known, so a save can never precede moving it off them.
    const value = handoff.barcode
    let cancelled = false
    let settled = false
    findBarcodeHolders(db, loadedItems, value).then(
      (holders) => {
        settled = true
        if (!cancelled) setDialog({ kind: 'add', handoff, barcode: { value, movedOff: holders } })
      },
      (err) => {
        settled = true
        if (cancelled) return
        setError(err instanceof Error ? err.message : 'Could not look up the barcode')
        // Opening without the holders would leave two Items carrying the barcode, so the hand-off is dropped instead.
        clearAddItemHandoff()
      },
    )
    return () => {
      cancelled = true
      // A lookup abandoned before it answered has opened nothing, so the hand-off may start again.
      if (!settled) handoffOpened.current = false
    }
  }, [handoff, items !== undefined])

  const dialogHandoff = dialog?.kind === 'add' ? dialog.handoff : undefined
  const dialogLink = dialog?.kind === 'add' ? dialog.link : undefined
  // A hand-off or a Recipe's "Add to Catalogue" is for something already missing, so its Item opens out.
  const opensOut = dialogHandoff !== undefined || dialogLink !== undefined

  /** What a closed hand-off dialog still owes the hand-off: leave for its return URL, or only forget it without one. */
  const handoffCompletion = useRef<(() => void) | undefined>(undefined)

  // A layout effect, so it runs after the closed dialog's cleanup has issued its history pop in the same commit. The dialog's
  // entry sits on top of the hand-off's: only once that pop has landed is the hand-off URL on the current entry, where it can
  // be dropped, and where leaving is no longer cancelled by the pop.
  useLayoutEffect(() => {
    if (dialog !== null || handoffCompletion.current === undefined) return
    const complete = handoffCompletion.current
    handoffCompletion.current = undefined
    afterPendingPop(complete)
  }, [dialog])

  /** Closes the dialog; one opened by a hand-off then completes the hand-off. */
  function closeDialog() {
    const closing = dialogHandoff
    setDialog(null)
    if (closing === undefined) return
    const id = handoffSavedId.current
    handoffSavedId.current = undefined
    handoffCompletion.current = () => (closing.returnUrl === undefined ? clearAddItemHandoff() : leaveTo(closing.returnUrl, id))
  }

  const scanFlow = useScanFlow({
    db,
    items,
    categories,
    shops,
    listsLoaded: categoriesLoaded && shopsLoaded,
    onError: setError,
    // A known Barcode filters to the Items that carry it.
    onKnown: (found) => navigateToItems(found.map((item) => item.id)),
    onRestored: (item) => navigateToItems([item.id]),
    onRestoreNeedsEdit: (item) => setDialog({ kind: 'restore', item }),
    onAttached: (item, attachText) => {
      showSnackbar({ text: attachText })
      navigateToItems([item.id])
    },
    onNewItem: (barcode) => setDialog({ kind: 'add', barcode }),
  })

  function toggleGroup(key: GroupKey) {
    const next = new Set(collapsedGroups)
    if (!next.delete(key)) next.add(key)
    saveCollapsedGroups(next)
    setCollapsedGroups(next)
  }

  /**
   * Links the Recipe's Ingredients to the new Item `id` in one write, all or nothing; the Item stays whatever happens, and the Member is told if the link is rejected, whenever that arrives.
   * Offline the write lands in the cache at once and the promise settles only when the server answers (or rejects at once if the Recipe is not cached), so callers must not await this.
   */
  async function linkIngredients({ recipe, ingredients }: IngredientLink, id: core.ItemId) {
    try {
      await linkIngredientsToItem(db, recipe.id, ingredients, id)
    } catch {
      showSnackbar({ text: `Added to the Catalogue, but not linked to ${recipe.title}` })
    }
  }

  function openDialog(item: ItemRecord | undefined) {
    setDialog(item ? { kind: 'edit', item } : { kind: 'add' })
  }

  async function handleSetState(item: ItemRecord, state: core.State) {
    try {
      await setItemState(db, item, state)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update State')
    }
  }

  /** A State change from the row control; Undo writes the State the Item had. */
  function handleChangeState(item: ItemRecord, state: core.State) {
    void handleSetState(item, state)
    showSnackbar({
      text: `Marked ${item.name} ${state}`,
      action: { label: 'Undo', onAction: () => void handleSetState(item, item.state) },
    })
  }

  function handleDelete(item: ItemRecord) {
    void softDeleteItem(db, item)
    showSnackbar({ text: `Deleted ${item.name}`, action: { label: 'Undo', onAction: () => void undoDelete(item) } })
  }

  function undoDelete(item: ItemRecord) {
    // Until both lists have loaded, a Category or Shop cannot be told from a deleted one, so nothing is refused.
    const loaded = listsLoadedRef.current
    return restoreItem(
      db,
      item,
      loaded ? categoriesRef.current : [{ id: item.categoryId }],
      loaded || item.shopId === undefined ? shopsRef.current : [{ id: item.shopId }],
    )
  }

  const carriedBarcode: CarriedBarcode | undefined =
    dialog?.kind !== 'add' ? undefined : dialog.barcode
  const pendingBarcode = carriedBarcode?.value
  // The Item may have changed elsewhere since the dialog opened; the dialog and its save work from the current record.
  const editedItem =
    dialog !== null && dialog.kind !== 'add'
      ? (items?.find((item) => item.id === dialog.item.id) ?? dialog.item)
      : undefined

  const scanFiltered = itemIds.length > 0
  const candidateItems = (items ?? []).filter((item) => !scanFiltered || itemIds.includes(item.id))
  const scannedLabel =
    candidateItems.length === 0
      ? 'no Items'
      : candidateItems.length === 1
        ? candidateItems[0]!.name
        : `${candidateItems.length} Items`
  // Until a list has loaded, its id is taken at its word; afterwards one that names nothing live filters nothing.
  const activeCategoryId = !categoriesLoaded || isLiveReference(categories, categoryId) ? categoryId : undefined
  const activeShopId = !shopsLoaded || isLiveReference(shops, shopId) ? shopId : undefined
  const categoriesById = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories])
  // Only a Tag some live Item carries is offered, so a Tag nothing carries any more filters nothing.
  const offeredTags = tags.filter((tag) => (items ?? []).some((item) => carriesAnyTag(item, [tag.id])))
  // The pressed Tags are the filter's; one that is not offered filters nothing, and is pressed again if it is offered again.
  const activeTagIds = selectedTagIds.filter((id) => offeredTags.some((tag) => tag.id === id))
  // A Recipe that is deleted stops filtering (until restored), as a Category or Shop that names nothing live does.
  const chosen = useMemo(() => chosenRecipe(recipes, recipeId), [recipes, recipeId])
  const activeRecipe = chosen?.recipe
  const recipeItemIds = chosen?.itemIds
  const activeRecipeId = !recipesLoaded || isLiveReference(recipes, recipeId) ? recipeId : undefined
  // Until the Items and Tags have both loaded nothing is offered, so the pressed Tags are written back as they are, not wiped.
  const filterTagIds = items === undefined || !tagsLoaded ? selectedTagIds : activeTagIds
  const activeFilter: ItemsFilter = { categoryId: activeCategoryId, shopId: activeShopId, recipeId: activeRecipeId, tagIds: filterTagIds }
  const unlinkedNames = activeRecipe === undefined ? [] : unlinkedIngredientNames(activeRecipe)
  const chipFiltered =
    activeCategoryId !== undefined || activeShopId !== undefined || activeTagIds.length > 0 || activeRecipe !== undefined
  const searchText = search.trim()
  const searching = !scanFiltered && searchText !== ''
  const visibleItems = (scanFiltered ? candidateItems : candidateItems.filter((item) => matchesSearch(item, search, tags))).filter(
    (item) =>
      (activeCategoryId === undefined || item.categoryId === activeCategoryId) &&
      // An Item's Shop may come from its Category, so the Shop filter waits for the Categories rather than hide those Items.
      (activeShopId === undefined ||
        !categoriesLoaded ||
        resolvedShopId(item, categoriesById.get(item.categoryId)) === activeShopId) &&
      (activeTagIds.length === 0 || carriesAnyTag(item, activeTagIds)) &&
      (recipeItemIds === undefined || recipeItemIds.has(item.id)),
  )
  /** Why no Item is visible: the one cause both the message and the offered action follow. */
  const emptyCause =
    items?.length === 0
      ? 'no-items'
      : searching && chipFiltered
        ? 'both'
        : searching
          ? 'search'
          : chipFiltered
            ? 'filters'
            : 'scan'
  const emptyMessage = {
    'no-items': 'No Items yet.',
    both: `No Items match "${searchText}" with these filters.`,
    search: noItemsMatchSentence(searchText),
    filters: 'No Items match your filters.',
    scan: 'No scanned Items found.',
  }[emptyCause]
  const clearSearch = () => setSearch('')
  const clearFilters = () => onFilterChange?.(NO_ITEMS_FILTER)
  const clearSearchAndFilters = () => {
    clearSearch()
    clearFilters()
  }
  const clearSearchAction = { label: 'Clear search', onClick: clearSearch }
  const clearFiltersAction = { label: 'Clear filters', onClick: clearFilters }
  const clearSearchAndFiltersAction = { label: 'Clear search and filters', onClick: clearSearchAndFilters }
  const addSearchedItem = { label: `Add '${searchText}'`, onClick: () => setDialog({ kind: 'add', name: searchText }) }
  const emptyActions = {
    'no-items': [],
    both: [clearSearchAndFiltersAction, addSearchedItem],
    filters: [clearFiltersAction],
    search: [clearSearchAction, addSearchedItem],
    scan: [],
  }[emptyCause]
  // A search, scan or chip filter shows its matches whatever was collapsed; the remembered state is left alone for when it clears.
  const filterActive = scanFiltered || searching || chipFiltered
  const groupToggle = (key: GroupKey) => ({
    collapsed: !filterActive && collapsedGroups.has(key),
    toggleDisabled: filterActive,
    onToggle: () => toggleGroup(key),
  })
  const groups = categories
    .map((category) => ({ category, items: visibleItems.filter((item) => item.categoryId === category.id) }))
    .filter((group) => group.items.length > 0)
  const uncategorisedItems = visibleItems.filter(
    (item) => !categories.some((category) => category.id === item.categoryId),
  )

  return (
    <section class="items-manager">
      <ScanEntry onScan={scanFlow.scan} />
      {error !== null && <p role="alert">{error}</p>}
      {scanFlow.waiting && <p role="status">Items are still loading, scan again in a moment</p>}
      {!scanFiltered ? (
        <SearchBar label="Search Items" value={search} onChange={setSearch} />
      ) : (
        items !== undefined && (
          <Chip label={`Scanned: ${scannedLabel}`} dismissLabel="Clear scanned filter" onDismiss={() => onClearFilter?.(activeFilter)} />
        )
      )}
      <div class="items-manager__chips" ref={chipsRef}>
      <FilterKindGroup kind="Category">
        {categories.map((category) => (
          <FilterChip
            key={category.id}
            label={category.name}
            selected={category.id === activeCategoryId}
            onToggle={() => onFilterChange?.({ ...activeFilter, categoryId: toggledSelection(activeCategoryId, category.id) })}
          />
        ))}
      </FilterKindGroup>
      <FilterKindGroup kind="Shop">
        {shops.map((shop) => (
          <FilterChip
            key={shop.id}
            label={shop.name}
            icon={StorefrontIcon}
            selected={shop.id === activeShopId}
            onToggle={() => onFilterChange?.({ ...activeFilter, shopId: toggledSelection(activeShopId, shop.id) })}
          />
        ))}
      </FilterKindGroup>
      {offeredTags.length > 0 && (
        <FilterKindGroup kind="Tag">
          {offeredTags.map((tag) => (
            <FilterChip
              key={tag.id}
              label={tag.name}
              icon={SellIcon}
              selected={activeTagIds.includes(tag.id)}
              onToggle={() => onFilterChange?.({ ...activeFilter, tagIds: toggledMember(filterTagIds, tag.id) })}
            />
          ))}
        </FilterKindGroup>
      )}
      <RecipePicker recipes={recipes} selectedId={activeRecipeId} onChange={(next) => onFilterChange?.({ ...activeFilter, recipeId: next })} />
      </div>
      {unlinkedNames.length > 0 && (
        <div role="status" class="items-manager__unlinked">
          <p>
            {unlinkedNames.length} {unlinkedNames.length === 1 ? 'Ingredient' : 'Ingredients'} not in the Catalogue
          </p>
          <ul>
            {unlinkedNames.map((name) => (
              <li key={name}>
                <span>{name}</span>
                <Button variant="tonal" aria-label={`Add ${name} to Catalogue`} onClick={() => setDialog({ kind: 'add', name, link: ingredientLinkFor(activeRecipe, name) })}>
                  Add to Catalogue
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {items !== undefined && visibleItems.length === 0 && (
        <div class="items-manager__empty">
          <p>{emptyMessage}</p>
          {emptyActions.map((action) => (
            <Button key={action.label} variant="tonal" onClick={action.onClick}>
              {action.label}
            </Button>
          ))}
        </div>
      )}
      {groups.map(({ category, items: categoryItems }) => (
        <ItemGroup key={category.id} heading={category.name} {...groupToggle(category.id)} items={categoryItems} aisles={aisles} onSetState={handleChangeState} onOpen={openDialog} />
      ))}
      {uncategorisedItems.length > 0 && (
        <ItemGroup heading="Uncategorised" {...groupToggle(UNCATEGORISED)} items={uncategorisedItems} aisles={aisles} onSetState={handleChangeState} onOpen={openDialog} />
      )}
      <RestoreDeletedItemOffer {...scanFlow.offer} />
      <UnknownBarcodeChooser {...scanFlow.chooser} />
      <Fab extended symbol={AddIcon} label="Add Item" onClick={() => openDialog(undefined)} />
      <ItemDialog
        open={dialog !== null}
        item={editedItem}
        restoring={dialog?.kind === 'restore'}
        initialName={dialogHandoff?.name ?? (dialog?.kind === 'add' ? dialog.name : undefined)}
        initialState={opensOut ? 'out' : undefined}
        initialCategoryId={activeCategoryId}
        barcode={pendingBarcode}
        categories={categories}
        shops={shops}
        tags={tags}
        aisles={aisles}
        onCreateCategory={(name, defaultShopId) => createCategory(db, name, defaultShopId)}
        onCreateTag={(name) => createTag(db, name)}
        onCreateAisle={(name) => createAisle(db, name)}
        onSave={async (input) => {
          if (dialog?.kind === 'restore' && editedItem) {
            await restoreItemWithEdit(db, editedItem, input)
            filterOnClose.current = editedItem.id
            return
          }
          if (input.state !== undefined) {
            const id = await createItem(db, { ...input, barcode: carriedBarcode })
            // A hand-off hands the user back to its return URL rather than filtering the list on the new Item.
            if (pendingBarcode !== undefined && dialogHandoff === undefined) filterOnClose.current = id
            if (dialogHandoff !== undefined) handoffSavedId.current = id
            if (dialog?.kind === 'add' && dialog.link !== undefined) void linkIngredients(dialog.link, id)
            showSnackbar({ text: `Added ${input.name}` })
            return
          }
          if (!editedItem) return
          // Its reference counts move from the current record.
          await updateItem(db, editedItem, input, categories)
        }}
        onDelete={dialog?.kind === 'restore' ? undefined : handleDelete}
        onClose={closeDialog}
      />
    </section>
  )
}

interface ItemGroupProps {
  heading: string
  collapsed: boolean
  /** True while a search or scan filter is showing its matches, when collapsing would change nothing. */
  toggleDisabled: boolean
  onToggle: () => void
  items: ItemRecord[]
  /** The live Aisles; an Item whose Aisle is not among them shows none. */
  aisles: readonly AisleRecord[]
  onSetState: (item: ItemRecord, state: core.State) => void
  onOpen: (item: ItemRecord) => void
}

/** An Item row's supporting line: its State first, then brand note, Necessity and Aisle name where present. */
function itemSupporting(item: ItemRecord, aisles: readonly AisleRecord[]): string {
  const aisleName = aisles.find((aisle) => aisle.id === item.aisleId)?.name
  return [item.state, item.brandNote, item.necessity, aisleName].filter((part) => part !== undefined).join(' · ')
}

/** The heading of a collapsed group, followed by how many of its Items are running low or out; unchanged when none are. */
function collapsedHeading(heading: string, items: ItemRecord[]): string {
  const counts = (['running low', 'out'] as const).map((state) => ({
    label: state,
    count: items.filter((item) => item.state === state).length,
  }))
  const summary = counts.filter(({ count }) => count > 0).map(({ count, label }) => `${count} ${label}`).join(', ')
  return summary === '' ? heading : `${heading} · ${summary}`
}

function ItemGroup({ heading, collapsed, toggleDisabled, onToggle, items, aisles, onSetState, onOpen }: ItemGroupProps) {
  return (
    <div>
      <h3 class="item-group__heading">
        <button type="button" class="item-group__toggle" aria-expanded={!collapsed} disabled={toggleDisabled} onClick={onToggle}>
          <Icon symbol={ExpandMoreIcon} />
          {collapsed ? collapsedHeading(heading, items) : heading}
        </button>
      </h3>
      {!collapsed && (
        <ul class="item-group__items">
          {items.map((item) => (
            <ListRow
              key={item.id}
              headline={item.name}
              supporting={itemSupporting(item, aisles)}
              onActivate={() => onOpen(item)}
              trailing={
                <SegmentedButton
                  label={`State for ${item.name}`}
                  iconOnly
                  options={core.stateSchema.options.map((state) => ({ value: state, label: state, icon: STATE_ICONS[state] }))}
                  value={item.state}
                  onChange={(state) => {
                    if (state !== item.state) onSetState(item, state)
                  }}
                />
              }
            />
          ))}
        </ul>
      )}
    </div>
  )
}
