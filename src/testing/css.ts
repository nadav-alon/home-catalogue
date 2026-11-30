import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** Test-only: reads a file by its repo-relative path. Nothing in the app may import this module. */
export const read = (path: string) => readFileSync(path, 'utf8')

/** The custom properties `theme.css` and `tokens.css` define. */
export const defined = new Set(
  ['src/theme.css', fileURLToPath(import.meta.resolve('household-ui/ui/tokens.css'))].flatMap((path) => [...read(path).matchAll(/^\s*(--[\w-]+):/gm)].map((m) => m[1])),
)

/** The custom properties a stylesheet, given by repo-relative path, reads, split by whether `defined` has them. */
export function tokenUsage(stylesheet: string): { used: string[]; undefinedTokens: string[] } {
  const used = [...new Set([...read(stylesheet).matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]))]
  return { used, undefinedTokens: used.filter((property) => !defined.has(property)) }
}

const mediaPattern = (query: string) =>
  new RegExp(`@media ${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*{((?:[^{}]*{[^}]*})*)\\s*}`)

/** The rules inside a stylesheet's `@media <query>` block, e.g. `(hover: hover)`; empty when it has none. */
export const mediaBlock = (stylesheet: string, query: string) => read(stylesheet).match(mediaPattern(query))?.[1] ?? ''

/** A stylesheet with its `@media <query>` block removed. */
export const outsideMediaBlock = (stylesheet: string, query: string) => read(stylesheet).replace(mediaPattern(query), '')

/** The value a stylesheet's last `selector { … }` rule gives `property`, or undefined when no rule sets it. */
export function declaration(stylesheet: string, selector: string, property: string): string | undefined {
  const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const rule = new RegExp(`${escape(selector)}\\s*{([^}]*)}`, 'g')
  const values = [...read(stylesheet).matchAll(rule)].flatMap(([, body]) =>
    [...body!.matchAll(new RegExp(`(?:^|[;\\s])${escape(property)}\\s*:\\s*([^;]+)`, 'g'))].map((m) => m[1]!.trim()),
  )
  return values.at(-1)
}

/** The value `tokens.css` gives the custom property `name` (e.g. `--md-sys-typescale-body-large-size`), or undefined when it defines none. */
export function tokenValue(name: string): string | undefined {
  const tokens = read(fileURLToPath(import.meta.resolve('household-ui/ui/tokens.css')))
  return tokens.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1]?.trim()
}
