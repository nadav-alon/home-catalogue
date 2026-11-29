/** What a record's `referenceCount` counts, in the singular and the plural. */
export interface ReferenceCountNoun {
  singular: string
  plural: string
}

/** The one sentence a Shop's or Category's dialog and delete refusal give for a record that something still points at. */
export function inUseMessage(referenceCount: number, noun: ReferenceCountNoun): string {
  return `Used by ${referenceCount} ${referenceCount === 1 ? noun.singular : noun.plural}, so it cannot be deleted.`
}
