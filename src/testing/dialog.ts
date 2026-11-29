import { vi } from 'vitest'

/** Test-only: jsdom has no modal dialog; stands in for the browser's open/close bookkeeping and for its focusing steps, which move focus to the dialog's `autofocus` control. For `beforeEach`. */
export function stubModalDialog(): void {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
    this.querySelector<HTMLElement>('[autofocus]')?.focus()
  })
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  })
}

/** Test-only: the labels of a dialog's form buttons in order, leaving out the title-row icon. */
export function actionLabels(dialog: HTMLElement): string[] {
  return [...dialog.querySelectorAll('form button')].map((button) => button.textContent ?? '')
}
