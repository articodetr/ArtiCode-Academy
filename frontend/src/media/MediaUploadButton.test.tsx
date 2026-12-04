// TEST-391 (frontend) — TSK-092: «رفع من الجهاز» checks the file, sends it and hands the stored file back.
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/client'
import { ar } from '../i18n/ar'
import { renderWithProviders } from '../test/render'
import { MediaUploadButton } from './MediaUploadButton'

const upload = vi.hoisted(() => vi.fn())
vi.mock('../api/media', () => ({ uploadCourseMedia: upload }))

const HEX = '0123456789abcdef0123456789abcdef'
const choose = (file: File) => fireEvent.change(screen.getByTestId('media-upload-input'), { target: { files: [file] } })

describe('MediaUploadButton', () => {
  afterEach(() => upload.mockReset())

  it('refuses a file of another family before any request', () => {
    const onUploaded = vi.fn()
    renderWithProviders(<MediaUploadButton courseId="c1" families={['audio']} onUploaded={onUploaded} />)
    choose(new File(['%PDF-'], 'notes.pdf', { type: 'application/pdf' }))
    expect(screen.getByRole('alert')).toHaveTextContent(ar.mediaUpload.errors.type)
    expect(upload).not.toHaveBeenCalled()
    expect(onUploaded).not.toHaveBeenCalled()
  })

  it('sends the file with its type and hands back the stored file, busy meanwhile', async () => {
    const media = { file: `${HEX}.mp3`, url: `/api/media/${HEX}.mp3`, contentType: 'audio/mpeg', family: 'audio', bytes: 3, name: 'سورة.mp3' }
    let finish: (value: unknown) => void = () => undefined
    upload.mockImplementation(() => new Promise((resolve) => (finish = resolve)))
    const onUploaded = vi.fn()
    const onBusyChange = vi.fn()
    renderWithProviders(<MediaUploadButton courseId="c1" families={['audio']} onUploaded={onUploaded} onBusyChange={onBusyChange} />)
    choose(new File(['ID3'], 'سورة.mp3', { type: 'audio/mpeg' }))
    expect(upload).toHaveBeenCalledWith('c1', expect.any(File), 'audio/mpeg', expect.objectContaining({ signal: expect.any(AbortSignal) }))
    expect(onBusyChange).toHaveBeenLastCalledWith(true)
    expect(screen.getByRole('button', { name: new RegExp(ar.mediaUpload.cancel) })).toBeInTheDocument()
    finish(media)
    await waitFor(() => expect(onUploaded).toHaveBeenCalledWith(media))
    expect(onBusyChange).toHaveBeenLastCalledWith(false)
  })

  it('words the server’s refusal', async () => {
    upload.mockRejectedValue(new ApiError(413, 'too large', { code: 'media_quota_exceeded' }))
    renderWithProviders(<MediaUploadButton courseId="c1" families={['pdf']} onUploaded={vi.fn()} />)
    choose(new File(['%PDF-'], 'a.pdf', { type: 'application/pdf' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(ar.mediaUpload.errors.quota)
  })
})
