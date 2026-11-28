declare const portBrand: unique symbol

/** A TCP port: an integer from 1 to 65535. */
export type Port = number & { readonly [portBrand]: true }

export function isPort(value: number): value is Port {
  return Number.isInteger(value) && value >= 1 && value <= 65535
}

export class InvalidPortError extends Error {}

/** Narrows, or throws {@link InvalidPortError} naming the offending value. */
export function port(value: number): Port {
  if (!isPort(value)) throw new InvalidPortError(`Port must be an integer from 1 to 65535, got ${JSON.stringify(value)}`)
  return value
}
