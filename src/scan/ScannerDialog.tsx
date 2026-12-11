import { useEffect, useRef, useState } from 'preact/hooks'
import { core } from 'data-platform'
import { Button } from 'household-ui/ui/Button.tsx'
import { Dialog } from 'household-ui/ui/Dialog.tsx'
import { TextField } from 'household-ui/ui/TextField.tsx'
import { DialogActions } from 'household-ui/ui/DialogActions.tsx'
import { nativeBarcodeDetector, type BarcodeFormat } from './barcodeDetector.ts'
import './ScannerDialog.css'

export interface ScannerDialogProps {
  open: boolean
  /** Called once with the first detected value that is a Barcode; the camera is already released. */
  onScan: (barcode: core.Barcode) => void
  /** Called instead of `onScan` when the Member refuses camera access; the caller closes the dialog. */
  onDenied: () => void
  /** Called instead of `onScan` when the camera cannot be opened or read for any reason other than denial; the caller closes the dialog. */
  onUnavailable: () => void
  /** The Member dismissed the dialog (Cancel, Escape or browser back); nothing was scanned. */
  onClose: () => void
}

export const CAMERA_DENIED_MESSAGE = 'Camera access needed to scan'
export const CAMERA_UNAVAILABLE_MESSAGE = 'Camera unavailable'

/** The symbologies a GTIN is printed in: EAN-8, UPC-A, EAN-13 and ITF-14. */
const GTIN_FORMATS: BarcodeFormat[] = ['ean_8', 'upc_a', 'ean_13', 'itf']

const DETECT_INTERVAL_MS = 150

/**
 * A dialog (full-screen below 600dp) showing the rear camera until it reads one Barcode, or until one is typed. The camera
 * is released when a Barcode is read, when the camera fails, or whenever the dialog closes, whichever comes
 * first. Where the browser has no BarcodeDetector there is no camera: the dialog shows only the typed field.
 */
export function ScannerDialog({ open, onScan, onDenied, onUnavailable, onClose }: ScannerDialogProps) {
  const cameraAvailable = nativeBarcodeDetector() !== undefined
  return (
    <Dialog open={open} title="Scan barcode" class="scan-dialog" variant="full-screen" onClose={onClose}>
      {(close) =>
        open && (
          <>
            {cameraAvailable ? (
              <CameraReader onScan={onScan} onDenied={onDenied} onUnavailable={onUnavailable} />
            ) : (
              <TypedBarcodeForm onBarcode={onScan} />
            )}
            <DialogActions>
              <Button variant="text" onClick={close}>
                Cancel
              </Button>
            </DialogActions>
          </>
        )
      }
    </Dialog>
  )
}

function CameraReader({
  onScan,
  onDenied,
  onUnavailable,
}: Pick<ScannerDialogProps, 'onScan' | 'onDenied' | 'onUnavailable'>) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)
  const [typing, setTyping] = useState(false)
  /** Stops the camera and hands a Barcode to the caller, as a detection does. */
  const finishRef = useRef<(barcode: core.Barcode) => void>(() => {})
  const onScanRef = useRef(onScan)
  onScanRef.current = onScan
  const onDeniedRef = useRef(onDenied)
  onDeniedRef.current = onDenied
  const onUnavailableRef = useRef(onUnavailable)
  onUnavailableRef.current = onUnavailable

  useEffect(() => {
    let stopped = false
    let stream: MediaStream | undefined
    const release = () => stream?.getTracks().forEach((track) => track.stop())
    /** Hands the first Barcode to the caller once; later calls, from a detection or a typed value, are ignored. */
    const finish = (barcode: core.Barcode) => {
      if (stopped) return
      stopped = true
      release()
      onScanRef.current(barcode)
    }

    async function read() {
      const Detector = nativeBarcodeDetector()
      const video = videoRef.current
      if (Detector === undefined || video === null) return
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
      } catch (err) {
        if (stopped) return
        if (err instanceof DOMException && err.name === 'NotAllowedError') onDeniedRef.current()
        else onUnavailableRef.current()
        return
      }
      if (stopped) return release()
      try {
        video.srcObject = stream
        await video.play()
        if (!stopped) setPlaying(true)
        const detector = new Detector({ formats: GTIN_FORMATS })
        while (!stopped) {
          const found = (await detector.detect(video)).map((code) => code.rawValue).find(core.isBarcode)
          if (stopped) return
          if (found !== undefined) {
            finish(found)
            return
          }
          await new Promise((resolve) => setTimeout(resolve, DETECT_INTERVAL_MS))
        }
      } catch {
        if (stopped) return
        stopped = true
        release()
        onUnavailableRef.current()
      }
    }

    finishRef.current = finish
    void read()
    return () => {
      stopped = true
      release()
    }
  }, [])

  return (
    <>
      <div class="scan-preview">
        <video ref={videoRef} class="scan-video" muted playsInline />
        {!playing && <p class="scan-loading">Starting the camera…</p>}
      </div>
      <p class="scan-hint">{typing ? 'Type the number under the barcode' : 'Point the camera at a barcode'}</p>
      {typing ? (
        <TypedBarcodeForm onBarcode={(barcode) => finishRef.current(barcode)} />
      ) : (
        <Button variant="text" onClick={() => setTyping(true)}>
          Type the barcode
        </Button>
      )}
    </>
  )
}

/** A field for typing a Barcode, handed to `onBarcode` once it is valid. */
function TypedBarcodeForm({ onBarcode }: { onBarcode: (barcode: core.Barcode) => void }) {
  const [typed, setTyped] = useState('')
  const [typedError, setTypedError] = useState<string>()
  return (
    <form
      class="scan-typed"
      onSubmit={(event) => {
        event.preventDefault()
        const value = typed.trim()
        if (core.isBarcode(value)) onBarcode(value)
        else setTypedError('Not a barcode')
      }}
    >
      <TextField
        autoFocus
        label="Barcode"
        inputMode="numeric"
        value={typed}
        error={typedError}
        onInput={(event) => {
          setTyped(event.currentTarget.value)
          setTypedError(undefined)
        }}
      />
      <Button type="submit">Use barcode</Button>
    </form>
  )
}
