import { useRef, useState } from "preact/hooks";
import type { JSX } from "preact";
import type { ShoppingListGroup } from "../catalogue/shoppingListGroups.ts";
import { Button } from "household-ui/ui/Button.tsx";
import { IconButton } from "household-ui/ui/IconButton.tsx";
import { showSnackbar } from "household-ui/ui/Snackbar.tsx";
import CalendarIcon from "~icons/material-symbols/calendar-month-outline";
import { Dialog } from "household-ui/ui/Dialog.tsx";
import { DIALOG_FORM_CLASS, DialogActions } from "household-ui/ui/DialogActions.tsx";
import { TextField } from "household-ui/ui/TextField.tsx";
import { TopAppBarActions } from "household-ui/shell/TopAppBar.tsx";
import { isExportDate, todayExportDate } from "./exportDate.ts";
import {
  exportShoppingList,
  type ShopFallbackLink,
} from "./exportShoppingList.ts";
import "./CalendarExport.css";
import { shoppingListEvents, type RecipesByItem } from "./shopGroups.ts";

export interface CalendarExportProps {
  /** The Shopping list's groups as it shows them: the export copies them, so it matches the list by construction. */
  groups: readonly ShoppingListGroup[];
  /** The Wanted Recipes each Item is needed by, named in the Items' "(for <Recipe>)" chips. */
  recipesByItem: RecipesByItem;
}

type ExportStatus =
  | { phase: "idle" }
  | { phase: "exporting" }
  | { phase: "exported" }
  | { phase: "fallback"; links: ShopFallbackLink[] }
  | { phase: "cancelled" }
  | { phase: "popup-blocked" }
  | { phase: "error"; message: string };

function pendingItems(count: number): string {
  return `${count} pending Item${count === 1 ? "" : "s"}`;
}

function needShopMessage(count: number): string {
  const [verb, pronoun] = count === 1 ? ["needs", "it"] : ["need", "they"];
  return `${pendingItems(count)} ${verb} a Shop before ${pronoun} can be exported.`;
}

/**
 * Export of the Shopping list to Calendar, opened from a top app bar action: one event per group, or a
 * deep link per group if the Calendar API or the token request fails; a cancelled or blocked Google
 * sign-in just says so, so Export can be retried. Works from the Shopping list's groups it is given.
 */
export function CalendarExport({ groups: listGroups, recipesByItem }: CalendarExportProps) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const [status, setStatus] = useState<ExportStatus>({ phase: "idle" });
  // A missing date belongs to the Date field, not to the export's status.
  const [dateError, setDateError] = useState<string>();
  // A result that landed while the dialog was closed and has not been shown yet.
  const [unseenResult, setUnseenResult] = useState(false);
  // Mirrors `open` for the async export continuation, which needs the current value, not its render's.
  // Open and close only through `setDialogOpen`, or an unseen result is never flagged.
  const openRef = useRef(false);

  const { groups, unresolvedCount, nothingToBuy } = shoppingListEvents(listGroups);

  // With nothing left to export, a pressed Export would replace the result's fallback links with an error.
  const exportDisabled =
    status.phase === "exporting" ||
    (nothingToBuy &&
      (status.phase === "exported" || status.phase === "fallback"));

  async function handleExport(event: JSX.TargetedEvent<HTMLFormElement>) {
    event.preventDefault();

    if (exportDisabled) return;

    if (!isExportDate(date)) {
      // An earlier outcome must not stay on screen beside the Date field's error.
      setStatus({ phase: "idle" });
      setDateError("Choose a date to export to.");
      return;
    }
    setDateError(undefined);

    if (groups.length === 0) {
      setStatus({
        phase: "error",
        message:
          unresolvedCount > 0
            ? needShopMessage(unresolvedCount)
            : "No pending Items to export.",
      });
      return;
    }

    if (!navigator.onLine) {
      setStatus({
        phase: "error",
        message:
          "Exporting to Calendar needs a connection. Try again once you are online.",
      });
      return;
    }

    setStatus({ phase: "exporting" });
    const result = await exportShoppingList(groups, recipesByItem, date);
    setStatus(
      result.status === "fallback"
        ? { phase: "fallback", links: result.links }
        : { phase: result.status },
    );
    if (!openRef.current) setUnseenResult(true);
  }

  function pressExport() {
    // An export still in flight, or a result not yet seen, is shown by the dialog whether or not the device is online.
    const resumesExport = status.phase === "exporting" || unseenResult;
    // Offline the export cannot reach Google, so say so instead of opening a dialog that could only fail.
    if (!navigator.onLine && !resumesExport) {
      showSnackbar({ text: "Export needs a connection" });
      return;
    }
    // An export still in flight keeps the dialog showing it, date included, so Export stays disabled and its
    // result lands beside the date it was made for.
    if (!resumesExport) {
      setDate(todayExportDate());
      setDateError(undefined);
      setStatus({ phase: "idle" });
    }
    setUnseenResult(false);
    setDialogOpen(true);
  }

  function setDialogOpen(next: boolean) {
    openRef.current = next;
    setOpen(next);
  }

  const errorMessage =
    status.phase === "error"
      ? status.message
      : status.phase === "popup-blocked"
        ? "Your browser blocked the Google sign-in window. Allow pop-ups and try again."
        : undefined;

  return (
    <>
      <TopAppBarActions>
        <IconButton
          symbol={CalendarIcon}
          label="Export to Calendar"
          disabled={nothingToBuy && !unseenResult}
          onClick={pressExport}
        />
      </TopAppBarActions>
      <Dialog
        open={open}
        title="Export to Calendar"
        onClose={() => setDialogOpen(false)}
      >
        {(close) => (
          <>
            <p class="calendar-export__supporting">
              Creates one Calendar event per Shop on this date, listing what to buy
              there.
            </p>
            {unresolvedCount > 0 && groups.length > 0 && (
              <p>
                {pendingItems(unresolvedCount)} with no Shop to export under won't
                be included in the export.
              </p>
            )}
            <form
              class={DIALOG_FORM_CLASS}
              onSubmit={(event) => void handleExport(event)}
            >
              <TextField
                label="Date"
                type="date"
                value={date}
                error={dateError}
                onInput={(event) => {
                  setDate(event.currentTarget.value);
                  setDateError(undefined);
                }}
              />

              {errorMessage !== undefined && (
                <p role="alert" class="calendar-export__error">
                  {errorMessage}
                </p>
              )}
              {status.phase === "exported" && (
                <p role="status">Exported to Calendar.</p>
              )}
              {status.phase === "cancelled" && (
                <p role="alert" class="calendar-export__signin-error">
                  Google sign-in was cancelled.
                </p>
              )}
              {status.phase === "fallback" && (
                <div role="status">
                  <p>Couldn't reach Google Calendar. Add these events yourself:</p>
                  <ul>
                    {status.links.map((link) => (
                      <li key={link.groupName}>
                        <a href={link.url} target="_blank" rel="noreferrer">
                          {link.groupName}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <DialogActions>
                <Button variant="text" onClick={close}>
                  Cancel
                </Button>
                <Button variant="text" type="submit" disabled={exportDisabled}>
                  {status.phase === "exporting" ? "Exporting…" : "Export"}
                </Button>
              </DialogActions>
            </form>
          </>
        )}
      </Dialog>
    </>
  );
}
