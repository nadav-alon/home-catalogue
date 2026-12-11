import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { ScannerDialog } from './ScannerDialog.tsx'
import { declaration, mediaBlock, outsideMediaBlock } from '../testing/css.ts'

const track = { stop: vi.fn() }
const stream = { getTracks: () => [track] } as unknown as MediaStream
let detected: string[][]

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  })
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  })
  HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve())
  track.stop.mockClear()
  detected = []
  vi.stubGlobal(
    'BarcodeDetector',
    class {
      detect = vi.fn(async () => (detected.shift() ?? []).map((rawValue) => ({ rawValue })))
    },
  )
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: vi.fn(async () => stream) },
  })
})

afterEach(async () => {
  vi.unstubAllGlobals()
  await new Promise((resolve) => setTimeout(resolve, 20))
  history.replaceState(null, '')
})

describe('ScannerDialog', () => {
  it('opens the rear camera', async () => {
    render(<ScannerDialog open onScan={() => {}} onDenied={() => {}} onUnavailable={() => {}} onClose={() => {}} />)
    await waitFor(() =>
      expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({ video: { facingMode: 'environment' } }),
    )
  })

  it('returns the first value that is a Barcode, then releases the camera', async () => {
    detected = [[], ['not a gtin', '12345'], ['4006381333931', '12345678']]
    const onScan = vi.fn()
    render(<ScannerDialog open onScan={onScan} onDenied={() => {}} onUnavailable={() => {}} onClose={() => {}} />)
    await waitFor(() => expect(onScan).toHaveBeenCalledWith('4006381333931'))
    expect(onScan).toHaveBeenCalledOnce()
    expect(track.stop).toHaveBeenCalled()
  })

  it('closes from Cancel without returning anything, and releases the camera once closed', async () => {
    const onScan = vi.fn()
    const onClose = vi.fn()
    const { rerender } = render(<ScannerDialog open onScan={onScan} onDenied={() => {}} onUnavailable={() => {}} onClose={onClose} />)
    await waitFor(() => expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalled())
    const buttons = screen.getAllByRole('button', { name: 'Cancel' })
    expect(buttons).toHaveLength(1)
    fireEvent.click(buttons[0])
    expect(onClose).toHaveBeenCalledOnce()
    rerender(<ScannerDialog open={false} onScan={onScan} onDenied={() => {}} onUnavailable={() => {}} onClose={onClose} />)
    expect(track.stop).toHaveBeenCalled()
    expect(onScan).not.toHaveBeenCalled()
  })

  it('closes on browser back without returning anything', async () => {
    const onScan = vi.fn()
    const onClose = vi.fn()
    render(<ScannerDialog open onScan={onScan} onDenied={() => {}} onUnavailable={() => {}} onClose={onClose} />)
    await waitFor(() => expect(history.state).not.toBeNull())
    history.back()
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onScan).not.toHaveBeenCalled()
  })

  it('releases a camera that was granted only after the dialog closed', async () => {
    let grant: (value: MediaStream) => void = () => {}
    vi.mocked(navigator.mediaDevices.getUserMedia).mockReturnValueOnce(
      new Promise((resolve) => (grant = resolve)),
    )
    const onScan = vi.fn()
    const { rerender } = render(<ScannerDialog open onScan={onScan} onDenied={() => {}} onUnavailable={() => {}} onClose={() => {}} />)
    rerender(<ScannerDialog open={false} onScan={onScan} onDenied={() => {}} onUnavailable={() => {}} onClose={() => {}} />)
    grant(stream)
    await waitFor(() => expect(track.stop).toHaveBeenCalled())
    expect(onScan).not.toHaveBeenCalled()
  })

  it('reports denied camera access instead of scanning', async () => {
    vi.mocked(navigator.mediaDevices.getUserMedia).mockRejectedValueOnce(
      new DOMException('Permission denied', 'NotAllowedError'),
    )
    const onScan = vi.fn()
    const onDenied = vi.fn()
    render(<ScannerDialog open onScan={onScan} onDenied={onDenied} onUnavailable={() => {}} onClose={() => {}} />)
    await waitFor(() => expect(onDenied).toHaveBeenCalledOnce())
    expect(onScan).not.toHaveBeenCalled()
  })

  it('reports the camera as unavailable instead of rethrowing when it cannot be opened for another reason', async () => {
    vi.mocked(navigator.mediaDevices.getUserMedia).mockRejectedValueOnce(new DOMException('No camera', 'NotFoundError'))
    const onDenied = vi.fn()
    const onUnavailable = vi.fn()
    render(<ScannerDialog open onScan={() => {}} onDenied={onDenied} onUnavailable={onUnavailable} onClose={() => {}} />)
    await waitFor(() => expect(onUnavailable).toHaveBeenCalledOnce())
    expect(onDenied).not.toHaveBeenCalled()
  })

  it('reports the camera as unavailable when navigator.mediaDevices is undefined', async () => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined })
    const onDenied = vi.fn()
    const onUnavailable = vi.fn()
    render(<ScannerDialog open onScan={() => {}} onDenied={onDenied} onUnavailable={onUnavailable} onClose={() => {}} />)
    await waitFor(() => expect(onUnavailable).toHaveBeenCalledOnce())
    expect(onDenied).not.toHaveBeenCalled()
  })

  it('releases the camera and reports the camera unavailable when detection fails', async () => {
    vi.stubGlobal(
      'BarcodeDetector',
      class {
        detect = vi.fn(async () => {
          throw new DOMException('No frame', 'InvalidStateError')
        })
      },
    )
    const onUnavailable = vi.fn()
    render(<ScannerDialog open onScan={() => {}} onDenied={() => {}} onUnavailable={onUnavailable} onClose={() => {}} />)
    await waitFor(() => expect(onUnavailable).toHaveBeenCalledOnce())
    expect(track.stop).toHaveBeenCalled()
  })
})

describe('ScannerDialog preview', () => {
  it('hints at what to do while the camera runs', async () => {
    render(<ScannerDialog open onScan={() => {}} onDenied={() => {}} onUnavailable={() => {}} onClose={() => {}} />)
    await waitFor(() => expect(screen.queryByText('Starting the camera…')).toBeNull())
    expect(screen.getByText('Point the camera at a barcode')).toBeTruthy()
  })

  it('shows a loading state until the stream is playing, then drops it', async () => {
    let started: () => void = () => {}
    vi.mocked(HTMLMediaElement.prototype.play).mockReturnValueOnce(new Promise<void>((resolve) => (started = resolve)))
    render(<ScannerDialog open onScan={() => {}} onDenied={() => {}} onUnavailable={() => {}} onClose={() => {}} />)
    expect(screen.getByText('Starting the camera…')).toBeTruthy()
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalled())
    expect(screen.getByText('Starting the camera…')).toBeTruthy()
    started()
    await waitFor(() => expect(screen.queryByText('Starting the camera…')).toBeNull())
  })
})

describe('ScannerDialog typed barcode', () => {
  async function openTyping(onScan: (barcode: string) => void) {
    render(<ScannerDialog open onScan={onScan} onDenied={() => {}} onUnavailable={() => {}} onClose={() => {}} />)
    await waitFor(() => expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'Type the barcode' }))
    return screen.getByLabelText('Barcode') as HTMLInputElement
  }

  it('swaps the camera hint for one about typing once the field is shown', async () => {
    await openTyping(() => {})
    expect(screen.queryByText('Point the camera at a barcode')).toBeNull()
    expect(screen.getByText('Type the number under the barcode')).toBeTruthy()
  })

  it('scans a typed Barcode once and releases the camera, as a detection does', async () => {
    const onScan = vi.fn()
    const field = await openTyping(onScan)
    fireEvent.input(field, { target: { value: '4006381333931' } })
    fireEvent.click(screen.getByRole('button', { name: 'Use barcode' }))
    expect(onScan).toHaveBeenCalledExactlyOnceWith('4006381333931')
    await waitFor(() => expect(track.stop).toHaveBeenCalled())
  })

  it('ignores a second submit after a typed Barcode was scanned', async () => {
    const onScan = vi.fn()
    const field = await openTyping(onScan)
    fireEvent.input(field, { target: { value: '4006381333931' } })
    fireEvent.click(screen.getByRole('button', { name: 'Use barcode' }))
    fireEvent.click(screen.getByRole('button', { name: 'Use barcode' }))
    expect(onScan).toHaveBeenCalledExactlyOnceWith('4006381333931')
  })

  it('shows "Not a barcode" for an invalid value and does not scan', async () => {
    const onScan = vi.fn()
    const field = await openTyping(onScan)
    fireEvent.input(field, { target: { value: '12345' } })
    fireEvent.click(screen.getByRole('button', { name: 'Use barcode' }))
    expect(await screen.findByText('Not a barcode')).toBeTruthy()
    expect(onScan).not.toHaveBeenCalled()
  })
})

describe('ScannerDialog variant', () => {
  it("is a full-screen dialog on a phone, with the kit's Close icon", () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }))
    render(<ScannerDialog open onScan={() => {}} onDenied={() => {}} onUnavailable={() => {}} onClose={() => {}} />)
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy()
  })
})

describe('ScannerDialog layout', () => {
  it('is full-screen below 600dp only, a basic dialog from 600dp up', () => {
    const css = 'src/scan/ScannerDialog.css'
    expect(outsideMediaBlock(css, '(max-width: 599.98px)')).not.toMatch(/\.ui-dialog\.scan-dialog\s*{[^}]*(width|height):\s*100%/)
    expect(mediaBlock(css, '(max-width: 599.98px)')).toMatch(/\.ui-dialog\.scan-dialog\s*{(?=[^}]*width:\s*100%)(?=[^}]*height:\s*100%)[^}]*}/)
  })

  it('gives the preview a 4:3 frame from 600dp up, capped so a short landscape viewport keeps the Cancel row', () => {
    const css = 'src/scan/ScannerDialog.css'
    const desktop = mediaBlock(css, '(min-width: 600px)')
    expect(desktop).toMatch(/\.scan-video\s*{[^}]*aspect-ratio:\s*4 \/ 3/)
    expect(desktop).toMatch(/\.scan-video\s*{[^}]*max-height:\s*calc\(100dvh - 14rem\)/)
    expect(outsideMediaBlock(css, '(min-width: 600px)')).not.toMatch(/aspect-ratio/)
  })

  it('sizes "Type the barcode" to its label, 8dp under the hint', () => {
    expect(declaration('src/scan/ScannerDialog.css', '.scan-dialog > .ui-button', 'align-self')).toBe('center')
    expect(declaration('src/scan/ScannerDialog.css', '.scan-dialog > .ui-button', 'margin-top')).toBe('var(--md-sys-spacing-2)')
  })

  it('stacks the camera and the Cancel row in a column, so Cancel stays on screen under the camera', () => {
    expect(declaration('src/scan/ScannerDialog.css', '.ui-dialog.scan-dialog[open]', 'display')).toBe('flex')
    expect(declaration('src/scan/ScannerDialog.css', '.ui-dialog.scan-dialog[open]', 'flex-direction')).toBe('column')
    expect(declaration('src/scan/ScannerDialog.css', '.scan-dialog .scan-preview', 'min-height')).toBe('0')
    expect(declaration('src/scan/ScannerDialog.css', '.scan-dialog .scan-preview', 'flex')).toBe('1')
  })

  it('centres the typed-barcode button on the field and runs the field to the margin', () => {
    expect(declaration('src/scan/ScannerDialog.css', '.scan-typed', 'align-items')).toBe('flex-start')
    expect(declaration('src/scan/ScannerDialog.css', '.scan-typed .ui-button', 'margin-top')).toBe('0.5rem')
    expect(declaration('src/scan/ScannerDialog.css', '.scan-typed .ui-field', 'flex')).toBe('1')
    expect(declaration('src/scan/ScannerDialog.css', '.scan-typed .ui-field', 'min-width')).toBe('0')
  })
})
