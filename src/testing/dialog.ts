import { fireEvent, screen, within } from '@testing-library/preact'
import { expect, vi } from 'vitest'
import { stubModalDialog as stubKitModalDialog } from 'household-ui/testing/dialog.ts'

export { actionLabels } from 'household-ui/testing/dialog.ts'

/** Test-only: the kit's modal-dialog stand-in, plus the browser's focusing step, which moves focus to the dialog's `autofocus` control. For `beforeEach`. */
export function stubModalDialog(): void {
  stubKitModalDialog()
  const open = HTMLDialogElement.prototype.showModal
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    open.call(this)
    this.querySelector<HTMLElement>('[autofocus]')?.focus()
  })
}

/** Test-only: expects the "Discard changes?" prompt, then answers Keep editing. */
export function keepEditing(): void {
  expect(screen.getByText('Discard changes?')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
}

/** Test-only: answers the open "Reset this device?" dialog. */
export function answerResetDialog(answer: 'Reset' | 'Cancel'): void {
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Reset this device?' })).getByRole('button', { name: answer }))
}

/** Test-only: opens the Reset dialog from `reset` twice, cancelling it first and confirming it second: only the second may reach `onResetConfig`. */
export function expectResetOnlyAfterConfirm(reset: HTMLElement, onResetConfig: () => void): void {
  const confirmSpy = vi.spyOn(window, 'confirm')

  fireEvent.click(reset)
  answerResetDialog('Cancel')
  expect(onResetConfig).not.toHaveBeenCalled()

  fireEvent.click(reset)
  answerResetDialog('Reset')
  expect(onResetConfig).toHaveBeenCalledTimes(1)
  expect(confirmSpy).not.toHaveBeenCalled()
}
