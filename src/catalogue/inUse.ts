/** What a record's `referenceCount` counts, in the singular and the plural. */
export interface ReferenceCountNoun {
  singular: string
  plural: string
}

/** One kind of record that points at a record, with how many of them do. */
export interface ReferrerCount {
  count: number
  noun: ReferenceCountNoun
}

/** The one sentence a record's dialog and delete refusal give for a record that something still points at, naming each kind of referrer with its count; a kind with a count of 0 is left out. */
export function inUseBreakdownMessage(referrers: readonly ReferrerCount[]): string {
  const named = referrers
    .filter((referrer) => referrer.count > 0)
    .map((referrer) => `${referrer.count} ${referrer.count === 1 ? referrer.noun.singular : referrer.noun.plural}`)
  return `Used by ${named.join(' and ')}, so it cannot be deleted.`
}

/** {@link inUseBreakdownMessage} for a record with a single kind of referrer. */
export function inUseMessage(referenceCount: number, noun: ReferenceCountNoun): string {
  return inUseBreakdownMessage([{ count: referenceCount, noun }])
}
