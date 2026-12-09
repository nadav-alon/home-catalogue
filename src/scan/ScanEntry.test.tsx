import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { TopAppBar } from 'household-ui/shell/TopAppBar.tsx'
import { ScanEntry } from './ScanEntry.tsx'

const track = { stop: vi.fn() }
let getUserMedia: ReturnType<typeof vi.fn>

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  })
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  })
  HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve())
  vi.stubGlobal(
    'BarcodeDetector',
    class {
      detect = async () => [{ rawValue: '4006381333931' }]
    },
  )
  getUserMedia = vi.fn(async () => ({ getTracks: () => [track] }))
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })
})

afterEach(async () => {
  vi.unstubAllGlobals()
  await new Promise((resolve) => setTimeout(resolve, 20))
  history.replaceState(null, '')
})

function renderEntry(onScan = vi.fn()) {
  render(
    <TopAppBar title="Items">
      <ScanEntry onScan={onScan} />
    </TopAppBar>,
  )
  return onScan
}

describe('ScanEntry', () => {
  it('puts the scan icon in the top app bar', () => {
    renderEntry()
    expect(within(screen.getByRole('banner')).getByRole('button', { name: 'Scan barcode' })).toBeInTheDocument()
  })

  it('without BarcodeDetector opens straight to the typed field, with no camera, and hands on the typed barcode', async () => {
    vi.unstubAllGlobals()
    const onScan = renderEntry()
    fireEvent.click(screen.getByRole('button', { name: 'Scan barcode' }))
    expect(screen.queryByText('Point the camera at a barcode')).toBeNull()
    expect(screen.queryByText('Starting the camera…')).toBeNull()
    expect(document.querySelector('video')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Type the barcode' })).toBeNull()
    fireEvent.input(await screen.findByLabelText('Barcode'), { target: { value: '4006381333931' } })
    fireEvent.click(screen.getByRole('button', { name: 'Use barcode' }))
    await waitFor(() => expect(onScan).toHaveBeenCalledWith('4006381333931'))
    expect(getUserMedia).not.toHaveBeenCalled()
  })

  it('without BarcodeDetector closes on Cancel and on Escape without handing on a barcode', async () => {
    vi.unstubAllGlobals()
    const onScan = renderEntry()
    fireEvent.click(screen.getByRole('button', { name: 'Scan barcode' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(document.querySelector('dialog')).not.toHaveAttribute('open'))
    fireEvent.click(screen.getByRole('button', { name: 'Scan barcode' }))
    await screen.findByLabelText('Barcode')
    fireEvent(document.querySelector('dialog')!, new Event('cancel', { cancelable: true }))
    await waitFor(() => expect(document.querySelector('dialog')).not.toHaveAttribute('open'))
    expect(onScan).not.toHaveBeenCalled()
  })

  it('hands on the scanned barcode and closes the dialog', async () => {
    const onScan = renderEntry()
    fireEvent.click(screen.getByRole('button', { name: 'Scan barcode' }))
    await waitFor(() => expect(onScan).toHaveBeenCalledWith('4006381333931'))
    await waitFor(() => expect(document.querySelector('dialog')).not.toHaveAttribute('open'))
  })

  it('closes with "Camera access needed to scan" when camera access is denied', async () => {
    getUserMedia.mockRejectedValueOnce(new DOMException('Permission denied', 'NotAllowedError'))
    const onScan = renderEntry()
    fireEvent.click(screen.getByRole('button', { name: 'Scan barcode' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Camera access needed to scan')
    await waitFor(() => expect(document.querySelector('dialog')).not.toHaveAttribute('open'))
    expect(onScan).not.toHaveBeenCalled()
  })

  it('closes with "Camera unavailable" when the camera cannot be opened for another reason', async () => {
    getUserMedia.mockRejectedValueOnce(new DOMException('No camera', 'NotFoundError'))
    const onScan = renderEntry()
    fireEvent.click(screen.getByRole('button', { name: 'Scan barcode' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Camera unavailable')
    await waitFor(() => expect(document.querySelector('dialog')).not.toHaveAttribute('open'))
    expect(onScan).not.toHaveBeenCalled()
  })

  it('closes with "Camera unavailable" when detection fails', async () => {
    vi.stubGlobal(
      'BarcodeDetector',
      class {
        detect = async () => {
          throw new DOMException('No frame', 'InvalidStateError')
        }
      },
    )
    renderEntry()
    fireEvent.click(screen.getByRole('button', { name: 'Scan barcode' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Camera unavailable')
    await waitFor(() => expect(document.querySelector('dialog')).not.toHaveAttribute('open'))
    expect(track.stop).toHaveBeenCalled()
  })
})
