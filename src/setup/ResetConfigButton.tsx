import { useState } from 'preact/hooks'
import { Button } from 'household-ui/ui/Button.tsx'
import { ConfirmDialog } from 'household-ui/ui/ConfirmDialog.tsx'
import { ListRow } from 'household-ui/ui/ListRow.tsx'

/** A reset trigger's visible text and its accessible name. */
export interface ResetTrigger {
  label: string
  accessibleName: string
}

export interface ResetConfigButtonProps {
  /** Forgets the stored Firebase configuration; called once the user has confirmed. */
  onResetConfig: () => void | Promise<void>
  /** The trigger's visible text and accessible name; defaults to a plain "Reset". */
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
      <ResetConfirmDialog open={confirming} onResetConfig={onResetConfig} onClose={() => setConfirming(false)} />
    </>
  )
}

/** A Settings list row that asks to confirm in a dialog, then resets this device's Firebase configuration. */
export function ResetDeviceRow({ onResetConfig }: Pick<ResetConfigButtonProps, 'onResetConfig'>) {
  const [confirming, setConfirming] = useState(false)
  return (
    <>
      <ListRow headline="Reset this device" onActivate={() => setConfirming(true)} />
      <ResetConfirmDialog open={confirming} onResetConfig={onResetConfig} onClose={() => setConfirming(false)} />
    </>
  )
}

function ResetConfirmDialog({
  open,
  onResetConfig,
  onClose,
}: Pick<ResetConfigButtonProps, 'onResetConfig'> & { open: boolean; onClose: () => void }) {
  return (
    <ConfirmDialog
      open={open}
      title="Reset this device?"
      supportingText="This device forgets this Household's configuration and returns to setup."
      confirmLabel="Reset"
      cancelLabel="Cancel"
      destructive
      onConfirm={() => {
        onClose()
        void onResetConfig()
      }}
      onCancel={onClose}
    />
  )
}
