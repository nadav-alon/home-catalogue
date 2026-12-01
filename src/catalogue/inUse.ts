/** What a record's `referenceCount` counts, in the singular and the plural. */
export interface ReferenceCountNoun {
  singular: string
  plural: string
}

/** The one sentence a Shop's or Category's dialog and delete refusal give for a record that something still points at. */
export function inUseMessage(referenceCount: number, noun: ReferenceCountNoun): string {
  return `Used by ${referenceCount} ${referenceCount === 1 ? noun.singular : noun.plural}, so it cannot be deleted.`
}

/** One kind of record that points at a record, with how many of them do. */
export interface ReferenceCountPart {
  count: number
  noun: ReferenceCountNoun
}

/** Like {@link inUseMessage}, naming each kind of referrer with its count; a kind with a count of 0 is left out. */
export function inUseBreakdownMessage(parts: readonly ReferenceCountPart[]): string {
  const named = parts
    .filter((part) => part.count > 0)
    .map((part) => `${part.count} ${part.count === 1 ? part.noun.singular : part.noun.plural}`)
  return `Used by ${named.join(' and ')}, so it cannot be deleted.`
}
