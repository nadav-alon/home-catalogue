import {
  collection,
  deleteField,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type FieldValue,
  type Firestore,
} from 'firebase/firestore'
import { catalogue } from 'data-platform'
import type { CategoryRecord } from './categories.ts'
import { inUseBreakdownMessage, inUseMessage } from './inUse.ts'
import type { ItemRecord } from './items.ts'
import { reportWriteRejection } from './writeRejections.ts'

export interface ShopRecord extends catalogue.Shop {
  id: catalogue.ShopId
}

export const UNKNOWN_SHOP_NAME = 'Unknown Shop'

/** The Shop's display name, or {@link UNKNOWN_SHOP_NAME} when `shops` has no record for it: deleted, not yet synced, or invalid. */
export function shopName(shops: ShopRecord[], shopId: catalogue.ShopId): string {
  return shops.find((shop) => shop.id === shopId)?.name ?? UNKNOWN_SHOP_NAME
}

/** How many live Categories have the Shop as their default, and how many live Items override their Shop with it. */
export interface ShopUsage {
  categories: number
  items: number
}

/** The usage of `shopId` among the live `categories` and `items`. */
export function shopUsage(shopId: catalogue.ShopId, categories: readonly CategoryRecord[], items: readonly ItemRecord[]): ShopUsage {
  return {
    categories: categories.filter((category) => category.defaultShopId === shopId).length,
    items: items.filter((item) => item.shopId === shopId).length,
  }
}

/**
 * The Edit Shop dialog's up-front note: the Categories and Items that use the Shop, each with its
 * count. `usage` is undefined until both the Categories and the Items have loaded; the note is
 * withheld, rather than shown partial, then and whenever `usage` does not add up to the cached
 * `referenceCount` (one of the two is still catching up).
 */
export function shopInUseNote(shop: ShopRecord, usage: ShopUsage | undefined): string | null {
  if (!isShopInUse(shop) || usage === undefined || usage.categories + usage.items !== shop.referenceCount) return null
  return inUseBreakdownMessage([
    { count: usage.categories, noun: { singular: 'Category', plural: 'Categories' } },
    { count: usage.items, noun: { singular: 'Item', plural: 'Items' } },
  ])
}

/** Whether the cached `referenceCount` says something still points at the Shop, so it cannot be deleted. */
export function isShopInUse(shop: ShopRecord): boolean {
  return shop.referenceCount > 0
}

/** Thrown by {@link deleteShop} when the cached `referenceCount` says the Shop is still in use. */
export class ShopInUseError extends Error {}

function toShopRecord(id: string, data: catalogue.Shop): ShopRecord {
  return { id: catalogue.shopId(id), ...data }
}

/**
 * Notifies `callback` with every Shop that isn't soft-deleted (`deletedAt` unset), ordered by name. A
 * document failing {@link catalogue.shopSchema} is skipped and logged rather than breaking the
 * whole list. A listener failure goes to `onError`. Returns the unsubscribe function.
 */
export function watchShops(db: Firestore, callback: (shops: ShopRecord[]) => void, onError?: (error: Error) => void): () => void {
  const shopsQuery = query(collection(db, catalogue.SHOPS_COLLECTION), orderBy('name'))
  return onSnapshot(shopsQuery, (snapshot) => {
    callback(
      snapshot.docs.flatMap((snapshotDoc) => {
        const parsed = catalogue.shopSchema.safeParse(snapshotDoc.data())
        if (!parsed.success) {
          console.error(`Skipping invalid Shop document ${snapshotDoc.id}`, parsed.error)
          return []
        }
        if (parsed.data.deletedAt !== undefined) return []
        return [toShopRecord(snapshotDoc.id, parsed.data)]
      }),
    )
  }, onError)
}

/**
 * Validates against {@link catalogue.shopSchema} before writing a new Shop, and resolves with its id
 * once the write is queued, not once Firestore acknowledges it, so a caller offline is not left
 * waiting; a write the server later rejects is reported through {@link reportWriteRejection}.
 */
export async function createShop(db: Firestore, name: string): Promise<catalogue.ShopId> {
  const data = catalogue.shopSchema.parse({ name, referenceCount: 0 })
  const shopRef = doc(collection(db, catalogue.SHOPS_COLLECTION))
  void setDoc(shopRef, data).catch((err: unknown) => {
    reportWriteRejection(`new Shop ${data.name}`, err)
  })
  return catalogue.shopId(shopRef.id)
}

/** Validates the new name against {@link catalogue.shopSchema} before writing it. Resolves once queued, see {@link createShop}. */
export async function renameShop(db: Firestore, shop: ShopRecord, name: string): Promise<void> {
  const validName = catalogue.shopSchema.shape.name.parse(name)
  void updateDoc(doc(db, catalogue.SHOPS_COLLECTION, shop.id), { name: validName }).catch((err: unknown) => {
    reportWriteRejection(`rename of Shop ${shop.name} to ${validName}`, err)
  })
}

/**
 * Refuses with {@link ShopInUseError}, writing nothing, while the cached `referenceCount` is above 0;
 * the platform's rules refuse a stale count too. Otherwise soft-deletes the Shop by setting
 * `deletedAt` to the server's commit time. Resolves once the write is queued, see {@link createShop};
 * a write the rules refuse is reported through {@link reportWriteRejection}.
 */
export async function deleteShop(db: Firestore, shop: ShopRecord): Promise<void> {
  if (isShopInUse(shop)) throw new ShopInUseError(inUseMessage(shop.referenceCount, { singular: 'Category or Item', plural: 'Categories and Items' }))
  commitShopDeletion(db, shop, serverTimestamp(), 'deleted')
}

/** Brings a soft-deleted Shop back by clearing `deletedAt`. Resolves once queued, see {@link createShop}. */
export async function restoreShop(db: Firestore, shop: ShopRecord): Promise<void> {
  commitShopDeletion(db, shop, deleteField(), 'restored')
}

/** The one write behind {@link deleteShop} and {@link restoreShop}, so the two stay in step. */
function commitShopDeletion(
  db: Firestore,
  shop: ShopRecord,
  deletedAt: FieldValue,
  label: 'deleted' | 'restored',
): void {
  void updateDoc(doc(db, catalogue.SHOPS_COLLECTION, shop.id), { deletedAt }).catch((err: unknown) => {
    reportWriteRejection(`${label} Shop ${shop.name}`, err)
  })
}
