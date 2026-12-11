import { Icon } from "household-ui/ui/Icon.tsx";
import { Menu } from "household-ui/ui/Menu.tsx";
import "household-ui/ui/FilterChip.css";
import "household-ui/ui/stateLayer.css";
import ArrowDropDownIcon from "~icons/material-symbols/arrow-drop-down";
import CheckIcon from "~icons/material-symbols/check";
import type { RecipeRecord } from "./recipes.ts";
import "./RecipePicker.css";

export interface RecipePickerProps {
  recipes: readonly RecipeRecord[];
  /** The id of the Recipe the list is narrowed to; undefined when it is not narrowed. */
  selectedId: RecipeRecord["id"] | undefined;
  /** Called with the Recipe the picker chose, or undefined when "None" is chosen to clear it. */
  onChange: (recipeId: RecipeRecord["id"] | undefined) => void;
}

/** One "Recipe" chip with a dropdown arrow that opens a menu of the Recipes over the content. Once one is chosen the chip reads its title and is pressed, and opens the same menu with a "None" entry on top that clears it. Renders nothing while there are no Recipes. */
export function RecipePicker({
  recipes,
  selectedId,
  onChange,
}: RecipePickerProps) {
  const selected = recipes.find((recipe) => recipe.id === selectedId);
  if (recipes.length === 0) return null;
  const recipeItems = recipes.map((recipe) => ({
    label: recipe.title,
    onSelect: () => onChange(recipe.id),
    ...(selected !== undefined && { selected: recipe.id === selected.id }),
  }));
  return (
    <div class="recipe-picker">
      <Menu
        label="Recipes"
        items={
          selected === undefined
            ? recipeItems
            : [
                {
                  label: "None",
                  onSelect: () => onChange(undefined),
                  selected: false,
                },
                ...recipeItems,
              ]
        }
        trigger={(props) => (
          <button
            type="button"
            class="ui-filter-chip ui-state-layer"
            aria-pressed={selected !== undefined}
            {...props}
          >
            {selected !== undefined && (
              <Icon symbol={CheckIcon} size="1.125rem" />
            )}
            {selected?.title ?? "Recipe"}
            <Icon symbol={ArrowDropDownIcon} size="1.125rem" />
          </button>
        )}
      />
    </div>
  );
}
