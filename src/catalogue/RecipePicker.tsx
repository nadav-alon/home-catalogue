import { FilterChip } from "household-ui/ui/FilterChip.tsx";
import { Menu } from "household-ui/ui/Menu.tsx";
import { Icon } from "household-ui/ui/Icon.tsx";
import "household-ui/ui/FilterChip.css";
import "household-ui/ui/stateLayer.css";
import ArrowDropDownIcon from "~icons/material-symbols/arrow-drop-down";
import type { RecipeRecord } from "./recipes.ts";

export interface RecipePickerProps {
  recipes: readonly RecipeRecord[];
  /** The id of the Recipe the list is narrowed to; undefined when it is not narrowed. */
  selectedId: RecipeRecord["id"] | undefined;
  /** Called with the Recipe the picker chose, or undefined when the chip of the chosen Recipe is tapped to clear it. */
  onChange: (recipeId: RecipeRecord["id"] | undefined) => void;
}

/** One "Recipe" chip that opens a menu of the Recipes over the content; once one is chosen the chip reads its title, is pressed, and clears it when tapped. Renders nothing while there are no Recipes. */
export function RecipePicker({
  recipes,
  selectedId,
  onChange,
}: RecipePickerProps) {
  const selected = recipes.find((recipe) => recipe.id === selectedId);
  if (recipes.length === 0) return null;
  return (
    <div class="recipe-picker">
      {selected !== undefined ? (
        <FilterChip
          label={selected.title}
          selected
          onToggle={() => onChange(undefined)}
        />
      ) : (
        <Menu
          label="Recipes"
          items={recipes.map((recipe) => ({
            label: recipe.title,
            onSelect: () => onChange(recipe.id),
          }))}
          trigger={(props) => (
            <button
              type="button"
              class="ui-filter-chip ui-state-layer"
              aria-pressed={false}
              {...props}
            >
              Recipe
              <Icon symbol={ArrowDropDownIcon} size="1.125rem" />
            </button>
          )}
        />
      )}
    </div>
  );
}
