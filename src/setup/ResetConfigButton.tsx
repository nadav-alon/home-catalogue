import { useState } from 'preact/hooks'
import { Button } from 'household-ui/ui/Button.tsx'
import { ConfirmDialog } from 'household-ui/ui/ConfirmDialog.tsx'

/** A reset trigger's visible text and its accessible name. */
export interface ResetTrigger {
  label: string
  accessibleName: string
}

export interface ResetConfigButtonProps {
  /** Forgets the stored Firebase configuration; called once the user has confirmed. */
  onResetConfig: () => void | Promise<void>
  /** The trigger's visible text and accessible name; defaults to the developer-facing wording Settings uses. */
  trigger?: ResetTrigger
}

const defaultTrigger: ResetTrigger = { label: 'Reset', accessibleName: 'Reset Firebase configuration' }

/** Asks to confirm in a dialog, then resets the Firebase configuration on this device. */
export function ResetConfigButton({ onResetConfig, trigger = defaultTrigger }: ResetConfigButtonProps) {
  const [confirming, setConfirming] = useState(false)
  return (
    <>
      <Button variant="text" destructive aria-label={trigger.accessibleName} onClick={() => setConfirming(true)}>
        {trigger.label}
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
