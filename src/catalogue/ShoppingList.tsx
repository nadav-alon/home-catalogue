import { useEffect, useRef, useState } from 'preact/hooks'
import type { Firestore } from 'firebase/firestore'
import type { core } from 'data-platform'
import { setIngredientBought } from 'data-platform/client'
import { createItem, restoreItemWithEdit, setItemState, type CarriedBarcode, type ItemRecord } from './items.ts'
import { createCategory } from './categories.ts'
import { createAisle } from './aisles.ts'
import { aisleSections, getChosenStoreIds, getSortByAisle, saveChosenStoreIds, saveSortByAisle, storesOfShop, storesToSortBy, withUnplacedExtras } from './aisleSort.ts'
import type { StoreRecord } from './stores.ts'
import { Select } from 'household-ui/ui/Select.tsx'
import { createTag } from './tags.ts'
import type { ShopRecord } from './shops.ts'
import { AlertBanner } from './AlertBanner.tsx'
import { ItemDialog } from './ItemDialog.tsx'
import { RestoreDeletedItemOffer } from '../scan/RestoreDeletedItemOffer.tsx'
import { UnknownBarcodeChooser } from '../scan/UnknownBarcodeChooser.tsx'
import { useScanFlow } from '../scan/useScanFlow.ts'
import { ScanEntry } from '../scan/ScanEntry.tsx'
import { CalendarExport } from '../export/CalendarExport.tsx'
import { ListRow } from 'household-ui/ui/ListRow.tsx'
import { FilterChip } from 'household-ui/ui/FilterChip.tsx'
import { SectionHeading } from 'household-ui/ui/SectionHeading.tsx'
import { Checkbox } from 'household-ui/ui/Checkbox.tsx'
import { Button } from 'household-ui/ui/Button.tsx'
import { Icon } from 'household-ui/ui/Icon.tsx'
import CheckIcon from '~icons/material-symbols/check'
import { STATE_ICONS } from './stateIcons.ts'
import { showSnackbar } from 'household-ui/ui/Snackbar.tsx'
import { narrowedToRecipe, recipesOnList, shoppingListGroups } from './shoppingListGroups.ts'
import { navigate, setRecipeFilter, useRecipeFilter } from '../ui/useRoute.ts'
import { hashOf, route } from '../ui/route.ts'
import 'household-ui/ui/stateLayer.css'
import './ShoppingList.css'
import { RecipeFilter } from './RecipeFilter.tsx'
import { chosenRecipe, recipeChipLabels, wantedRecipesByItem, type RecipeRecord, type RecipeRow } from './recipes.ts'
import { useCatalogue } from './liveCatalogue.tsx'

export interface ShoppingListProps {
  db: Firestore
}

/** The Shopping list: reads the live catalogue from the live catalogue mounted above the router and opens no listener of its own; `db` is for writes. */
export function ShoppingList({ db }: ShoppingListProps) {
  const catalogueNow = useCatalogue()
  /** The first failed listener of the live catalogue: the list is then partial, or never loads. */
  const failedListenerError = Object.values(catalogueNow).find((collection) => collection.error !== null)?.error ?? null
  const { records: categories, loaded: categoriesLoaded } = catalogueNow.categories
  const { records: shops, loaded: shopsLoaded } = catalogueNow.shops
  const { records: tags } = catalogueNow.tags
  const { records: aisles } = catalogueNow.aisles
  const { records: stores } = catalogueNow.stores
  /** `null` until the Items have delivered. */
  const items = catalogueNow.items.loaded ? catalogueNow.items.records : null
  /** `null` until the Recipes have delivered. */
  const recipes = catalogueNow.recipes.loaded ? catalogueNow.recipes.records : null
  /** The Household's Shop for Recipe Ingredients: `undefined` when unset or not live, `null` until the setting has loaded. */
  const recipeShopId = catalogueNow.recipeIngredientShop.loaded ? catalogueNow.recipeIngredientShop.records[0] : null
  const [sortByAisle, setSortByAisle] = useState(getSortByAisle)
  const [chosenStoreIds, setChosenStoreIds] = useState(getChosenStoreIds)
  /** The Recipe the list is narrowed to, kept in the route as `recipe=<id>`; one that is deleted stops filtering. */
  const selectedRecipeId = useRecipeFilter()
  const [error, setError] = useState<string | null>(null)

  /** The deleted Item whose Category or Shop is gone, while the Member picks live ones to restore it with. */
  const [itemToRestore, setItemToRestore] = useState<ItemRecord>()
  /** The Barcode a new Item carries from the start, while the Item dialog is open. */
  const [newItemBarcode, setNewItemBarcode] = useState<CarriedBarcode>()
  /** What the last scan attached, waiting to be shown as a snackbar of its own once the Undo snackbar naming only the State change ends; dropped by the next scan, a tick, Undo, a change of Recipe filter or leaving the screen. */
  const pendingAttach = useRef<{ text: string }>()
  function dropPendingAttach() { pendingAttach.current = undefined }
  useEffect(() => dropPendingAttach, [])

  async function handleSetState(item: ItemRecord, state: core.State) {
    try {
      await setItemState(db, item, state)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update State')
    }
  }

  function handleTick(item: ItemRecord, attachText?: string) {
    void handleSetState(item, 'enough')
    // An object, not the bare text: `pendingAttach.current !== attach` is an identity check, so two attaches with the same text stay distinct.
    const attach = attachText === undefined ? undefined : { text: attachText }
    pendingAttach.current = attach
    showSnackbar({
      text: `Marked ${item.name} enough`,
      action: { label: 'Undo', onAction: () => { dropPendingAttach(); void handleSetState(item, item.state) } },
      onDismiss: () => {
        if (attach === undefined || pendingAttach.current !== attach) return
        dropPendingAttach()
        showSnackbar({ text: attach.text })
      },
    })
  }

  async function handleSetBought(row: RecipeRow, bought: boolean) {
    try {
      await setIngredientBought(db, row.recipe.id, row.name, bought)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the Ingredient')
    }
  }

  /** Ticking a Recipe row marks its Ingredient Bought; Undo clears that. */
  function handleTickRecipeRow(row: RecipeRow) {
    dropPendingAttach()
    void handleSetBought(row, true)
    showSnackbar({
      text: `Marked ${row.name} bought`,
      action: { label: 'Undo', onAction: () => void handleSetBought(row, false) },
    })
  }

  const scanFlow = useScanFlow({
    db,
    items: items ?? undefined,
    categories,
    shops,
    listsLoaded: categoriesLoaded && shopsLoaded,
    onError: setError,
    // A scanned Barcode sits on at most one Item; it is set `enough` whether or not it is on the Shopping list.
    onKnown: ([item]) => {
      if (item.state === 'enough') showSnackbar({ text: `${item.name} is already enough` })
      else handleTick(item)
    },
    onRestored: (item) => showSnackbar({ text: `Restored ${item.name}` }),
    onRestoreNeedsEdit: setItemToRestore,
    // Attaching sets the picked Item `enough` with Undo, unless it already is. Undo reverts the State, not the attach, so the
    // snackbar names only the State and the attach is acknowledged apart from it.
    onAttached: (item, attachText) => {
      if (item.state === 'enough') {
        showSnackbar({ text: attachText })
      } else {
        handleTick(item, attachText)
      }
    },
    onNewItem: setNewItemBarcode,
  })

  function handleScan(barcode: core.Barcode) {
    dropPendingAttach()
    scanFlow.scan(barcode)
  }

  function handleRecipeFilter(id: Parameters<typeof setRecipeFilter>[0]) {
    dropPendingAttach()
    setRecipeFilter(id)
  }

  function handleToggleSortByAisle(on: boolean) {
    setSortByAisle(on)
    saveSortByAisle(on)
  }

  function handleChooseStore(shop: ShopRecord, store: StoreRecord) {
    const next = new Map(chosenStoreIds).set(shop.id, store.id)
    setChosenStoreIds(next)
    saveChosenStoreIds(next)
  }

  const sortingStores = storesToSortBy(sortByAisle, shops, stores, aisles, chosenStoreIds)
  /** Aisle headings appear only for the Stores the list sorts by, so the hint asks about those, and waits for Stores and Aisles to load. */
  const noStorePlacesAnAisle = catalogueNow.stores.loaded && catalogueNow.aisles.loaded && ![...sortingStores.values()].some((store) => store.aisleOrder.length > 0)
  const recipesByItem = wantedRecipesByItem(recipes ?? [])
  const selected = chosenRecipe(recipes ?? [], selectedRecipeId)
  const selectedRecipe = selected?.recipe
  const allGroups = shoppingListGroups(items ?? [], categories, shops, sortingStores, recipes ?? [], shopsLoaded ? recipeShopId : null)
  const groups = selected === undefined ? allGroups : narrowedToRecipe(allGroups, selected.recipe.id, selected.itemIds)

  const renderItem = (item: ItemRecord) => (
    <ShoppingListRow key={item.id} item={item} neededBy={recipesByItem.get(item.id) ?? []} onTick={() => handleTick(item)} />
  )
  const renderRecipeRow = (row: RecipeRow) => <ShoppingListRecipeRow key={`${row.recipe.id}:${row.position}`} row={row} onTick={() => handleTickRecipeRow(row)} />

  return (
    <section class="shopping-list">
      <div class="shopping-list__chips">
        <FilterChip label="Sort by aisle" selected={sortByAisle} onToggle={() => handleToggleSortByAisle(!sortByAisle)} />
        <RecipeFilter recipes={recipesOnList(allGroups, recipes ?? [], recipesByItem, selectedRecipe?.id)} selectedId={selectedRecipe?.id} onChange={handleRecipeFilter} />
      </div>
      {sortByAisle && noStorePlacesAnAisle && (
        <p class="shopping-list__sort-hint">
          <a href={hashOf(SETTINGS_SHOPS)}>Add a Store and order its aisles in Settings → Shops</a>
        </p>
      )}
      <ScanEntry onScan={handleScan} />
      <AlertBanner items={items ?? []} />
      {/* Export ignores the Recipe filter. */}
      <CalendarExport groups={allGroups} recipesByItem={recipesByItem} />
      {failedListenerError !== null && <p role="alert">{failedListenerError.message}</p>}
      {error !== null && <p role="alert">{error}</p>}
      {scanFlow.waiting && <p role="status">Items are still loading, scan again in a moment</p>}
      {items !== null && recipes !== null && groups.length === 0 &&
        (selectedRecipe !== undefined ? (
          <div class="shopping-list__empty">
            <p>Nothing on the list is for {selectedRecipe.title}.</p>
            <Button variant="text" onClick={() => setRecipeFilter(undefined)}>
              Show the whole list
            </Button>
          </div>
        ) : (
          <div class="shopping-list__empty">
            <Icon symbol={CheckIcon} size="48px" />
            <h2 class="shopping-list__empty-headline">You have enough of everything</h2>
            {onlyOptionalLeft(items) && <p>Only optional Items are left, and no Wanted Recipe needs them.</p>}
            <Button variant="text" onClick={() => navigate(ITEMS)}>
              Go to Items
            </Button>
          </div>
        ))}
      {groups.map(({ kind, name, shop, items: groupItems, recipeRows: groupRecipeRows }) => {
        const options = sortByAisle && shop !== undefined ? storesOfShop(stores, shop) : []
        const sortingStore = shop === undefined ? undefined : sortingStores.get(shop.id)
        return (
          <div key={shop?.id ?? kind}>
            <SectionHeading level={2}>{name}</SectionHeading>
            {shop !== undefined && sortingStore !== undefined && options.length > 1 && (
              <Select
                label="Store"
                value={sortingStore.id}
                onChange={(event) => {
                  const picked = options.find((option) => option.id === event.currentTarget.value)
                  if (picked !== undefined) handleChooseStore(shop, picked)
                }}
              >
                {options.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                  </option>
                ))}
              </Select>
            )}
            {sortingStore === undefined ? (
              <ul>
                {groupItems.map(renderItem)}
                {groupRecipeRows.map(renderRecipeRow)}
              </ul>
            ) : (
              withUnplacedExtras(aisleSections(groupItems, sortingStore, aisles), groupRecipeRows).map((section) => (
                <div class="shopping-list__aisle" key={section.kind === 'aisle' ? section.aisle.id : 'unplaced'}>
                  <SectionHeading level={3} subhead>
                    {section.kind === 'aisle' ? section.aisle.name : NO_AISLE_HEADING}
                  </SectionHeading>
                  <ul>
                    {section.items.map(renderItem)}
                    {section.extras.map(renderRecipeRow)}
                  </ul>
                </div>
              ))
            )}
          </div>
        )
      })}
      <RestoreDeletedItemOffer {...scanFlow.offer} />
      <UnknownBarcodeChooser {...scanFlow.chooser} />
      <ItemDialog
        open={newItemBarcode !== undefined}
        barcode={newItemBarcode?.value}
        categories={categories}
        shops={shops}
        tags={tags}
        aisles={aisles}
        onCreateCategory={(name, defaultShopId) => createCategory(db, name, defaultShopId)}
        onCreateTag={(name) => createTag(db, name)}
        onCreateAisle={(name) => createAisle(db, name)}
        onSave={async (input) => {
          if (input.state !== undefined) await createItem(db, { ...input, barcode: newItemBarcode })
        }}
        onClose={() => setNewItemBarcode(undefined)}
      />
      <ItemDialog
        open={itemToRestore !== undefined}
        item={itemToRestore}
        restoring
        categories={categories}
        shops={shops}
        tags={tags}
        aisles={aisles}
        onCreateCategory={(name, defaultShopId) => createCategory(db, name, defaultShopId)}
        onCreateTag={(name) => createTag(db, name)}
        onCreateAisle={(name) => createAisle(db, name)}
        onSave={async (input) => {
          if (itemToRestore !== undefined) await restoreItemWithEdit(db, itemToRestore, input)
        }}
        onClose={() => setItemToRestore(undefined)}
      />
    </section>
  )
}

/** The heading over Items with no placed Aisle. */
const NO_AISLE_HEADING = 'No aisle'

const ITEMS = route('/items')
const SETTINGS_SHOPS = route('/settings/shops')

/** Whether the list is empty of Items to buy only because the Items not enough yet are optional ones no Wanted Recipe needs; otherwise every Item is enough. */
function onlyOptionalLeft(items: readonly ItemRecord[]): boolean {
  return items.some((item) => item.state !== 'enough' && item.necessity === 'optional')
}

interface ShoppingListRowProps {
  item: ItemRecord
  /** The Wanted Recipes that link the Item; each is named in a chip. */
  neededBy: readonly RecipeRecord[]
  onTick: () => void
}

function ShoppingListRow({ item, neededBy, onTick }: ShoppingListRowProps) {
  const runningLow = item.state === 'running low'
  const flag = runningLow ? { supporting: 'Running low', supportingIcon: STATE_ICONS['running low'] } : {}
  return (
    <ListRow
      headline={item.name}
      {...flag}
      onActivate={onTick}
      leading={<TickCheckbox name={item.name} onTick={onTick} />}
      trailing={<RecipeChips recipes={neededBy} />}
    />
  )
}

/** A Recipe row: the Ingredient's name and its Recipe's chip, with no State flag. */
function ShoppingListRecipeRow({ row, onTick }: { row: RecipeRow; onTick: () => void }) {
  return <ListRow headline={row.name} onActivate={onTick} leading={<TickCheckbox name={row.name} onTick={onTick} />} trailing={<RecipeChips recipes={[row.recipe]} />} />
}

/** The tick checkbox leading a row. It sits outside the row's text button, so it ticks on its own. */
function TickCheckbox({ name, onTick }: { name: string; onTick: () => void }) {
  return <Checkbox checked={false} aria-label={name} onChange={onTick} />
}

/** The "for <Recipe>" chips of a row: the one place a chip's markup and class live; none for a row no Recipe needs, so the wrapper never renders empty. */
function RecipeChips({ recipes }: { recipes: readonly RecipeRecord[] }) {
  if (recipes.length === 0) return null
  return (
    <div class="shopping-list__recipe-chips">
      {recipeChipLabels(recipes).map(({ key, label, filterName }) => (
        <button key={key} type="button" class="shopping-list__recipe-chip ui-state-layer" aria-label={filterName} onClick={() => setRecipeFilter(key)}>
          {label}
        </button>
      ))}
    </div>
  )
}
