import { FilterChip } from 'household-ui/ui/FilterChip.tsx'
import type { RecipeRecord } from './recipes.ts'
import { toggledSelection } from './selection.ts'
import './RecipeFilter.css'

export interface RecipeFilterProps {
  recipes: readonly RecipeRecord[]
  /** The Recipe the list is narrowed to; undefined when it is not narrowed. */
  selectedId: RecipeRecord['id'] | undefined
  /** Called with the Recipe a pressed chip asks for, or undefined when the selected one is pressed again. */
  onChange: (recipeId: RecipeRecord['id'] | undefined) => void
}

/** The one-at-a-time "Filter by Recipe" chips of the Shopping list; the Items list collapses them into a `RecipePicker`. Renders nothing when no Recipe is offered. */
export function RecipeFilter({ recipes, selectedId, onChange }: RecipeFilterProps) {
  if (recipes.length === 0) return null
  return (
    <div role="group" aria-label="Filter by Recipe" class="recipe-filter">
      {recipes.map((recipe) => (
        <FilterChip
          key={recipe.id}
          label={recipe.title}
          selected={recipe.id === selectedId}
          onToggle={() => onChange(toggledSelection(selectedId, recipe.id))}
        />
      ))}
    </div>
  )
}
