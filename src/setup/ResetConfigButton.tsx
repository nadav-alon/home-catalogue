import { useState } from 'preact/hooks'
import { Button, type ButtonVariant } from 'household-ui/ui/Button.tsx'
import { ConfirmDialog } from 'household-ui/ui/ConfirmDialog.tsx'

export interface ResetConfigButtonProps {
  /** Forgets the stored Firebase configuration; called once the user has confirmed. */
  onResetConfig: () => void | Promise<void>
  /** Defaults to `text`, which suits sitting inline in a sentence. */
  variant?: ButtonVariant
}

/** Asks to confirm in a dialog, then resets the Firebase configuration on this device. */
export function ResetConfigButton({ onResetConfig, variant = 'text' }: ResetConfigButtonProps) {
  const [confirming, setConfirming] = useState(false)
  return (
    <>
      <Button variant={variant} destructive aria-label="Reset Firebase configuration" onClick={() => setConfirming(true)}>
        Reset
      </Button>
      <ConfirmDialog
        open={confirming}
        title="Reset this device?"
        supportingText="This device forgets this Household's configuration and returns to setup."
        confirmLabel="Reset"
        cancelLabel="Cancel"
        destructive
        onConfirm={() => {
          setConfirming(false)
          void onResetConfig()
        }}
        onCancel={() => setConfirming(false)}
      />
    </>
  )
}
