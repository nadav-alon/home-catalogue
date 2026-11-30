import { useState } from 'preact/hooks'
import type { ComponentChildren, JSX } from 'preact'
import { TextField } from 'household-ui/ui/TextField.tsx'
import './SuggestField.css'

/** A name the Member can pick instead of typing it out. */
export interface Suggestion {
  id: string
  name: string
}

/** The `records` whose name contains `text`, ignoring case and surrounding spaces; blank text suggests nothing. */
export function suggestByName<T extends Suggestion>(records: readonly T[], text: string): T[] {
  const query = text.trim().toLowerCase()
  return query === '' ? [] : records.filter((record) => record.name.toLowerCase().includes(query))
}

export interface SuggestFieldProps<T extends Suggestion> {
  label: string
  error?: string
  value: string
  onInput: (value: string) => void
  onKeyDown?: (event: JSX.TargetedKeyboardEvent<HTMLInputElement>) => void
  /** Offered under the field; empty renders no list. */
  suggestions: readonly T[]
  onChoose: (suggestion: T) => void
  /** Icon buttons laid inside the field's trailing edge. */
  trailing?: ComponentChildren
}

/**
 * A text field with icon buttons inside its trailing edge and, under it, the names it suggests as the
 * Member types. A suggestion is chosen by click or tap, or from the input with ArrowUp/ArrowDown and Enter; the input keeps focus throughout.
 */
export function SuggestField<T extends Suggestion>({ label, error, value, onInput, onKeyDown, suggestions, onChoose, trailing }: SuggestFieldProps<T>) {
  const [active, setActive] = useState<number | null>(null)
  const activeIndex = active !== null && active < suggestions.length ? active : null
  const listId = `${label.replace(/\s+/g, '-').toLowerCase()}-suggestions`

  function handleKeyDown(event: JSX.TargetedKeyboardEvent<HTMLInputElement>) {
    if (suggestions.length > 0 && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActive(activeIndex === null ? (step === 1 ? 0 : suggestions.length - 1) : (activeIndex + step + suggestions.length) % suggestions.length)
      return
    }
    if (event.key === 'Enter' && activeIndex !== null) {
      event.preventDefault()
      setActive(null)
      onChoose(suggestions[activeIndex]!)
      return
    }
    onKeyDown?.(event)
  }

  return (
    <div class="suggest-field">
      <TextField
        label={label}
        error={error}
        value={value}
        onInput={(event) => {
          setActive(null)
          onInput(event.currentTarget.value)
        }}
        onKeyDown={handleKeyDown}
        role="combobox"
        aria-expanded={suggestions.length > 0}
        aria-controls={listId}
        aria-activedescendant={activeIndex === null ? undefined : `${listId}-${activeIndex}`}
        autoComplete="off"
      />
      <div class="suggest-field__trailing">{trailing}</div>
      {suggestions.length > 0 && (
        <ul id={listId} class="suggest-field__list" role="listbox" aria-label={`${label} suggestions`}>
          {suggestions.map((suggestion, index) => (
            <li
              key={suggestion.id}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === activeIndex}
              class={index === activeIndex ? 'suggest-field__option suggest-field__option--active' : 'suggest-field__option'}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onChoose(suggestion)}
            >
              {suggestion.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
