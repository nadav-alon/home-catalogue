import type { ComponentChildren, JSX } from 'preact'
import { TextField } from 'household-ui/ui/TextField.tsx'
import './SuggestField.css'

/** A name the Member can pick instead of typing it out. */
export interface Suggestion {
  id: string
  name: string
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
 * Member types. A suggestion is chosen by click or tap; the input keeps focus while that happens.
 */
export function SuggestField<T extends Suggestion>({ label, error, value, onInput, onKeyDown, suggestions, onChoose, trailing }: SuggestFieldProps<T>) {
  return (
    <div class="suggest-field">
      <TextField
        label={label}
        error={error}
        value={value}
        onInput={(event) => onInput(event.currentTarget.value)}
        onKeyDown={onKeyDown}
        autoComplete="off"
      />
      <div class="suggest-field__trailing">{trailing}</div>
      {suggestions.length > 0 && (
        <ul class="suggest-field__list" role="listbox" aria-label={`${label} suggestions`}>
          {suggestions.map((suggestion) => (
            <li
              key={suggestion.id}
              role="option"
              aria-selected="false"
              class="suggest-field__option"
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
