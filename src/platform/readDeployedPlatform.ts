import { doc, getDoc, type Firestore } from 'firebase/firestore'
import { core } from 'data-platform'

/** The household's deployed `meta/platform` doc, or `undefined` if nothing has deployed it yet, or what's there doesn't parse. */
export async function readDeployedPlatform(db: Firestore): Promise<core.PlatformMeta | undefined> {
  const snapshot = await getDoc(doc(db, core.PLATFORM_DOC_PATH))
  const result = core.platformMetaSchema.safeParse(snapshot.data())
  return result.success ? result.data : undefined
}
