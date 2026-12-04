// TSK-092 — «رفع من الجهاز»: picks a file, checks it locally (media.rules.ts),
// sends it to API-370 with a progress bar and hands the stored file back to the
// field (its `url` replaces the link). Cancelling aborts the request; nothing
// is kept on the server for a cancelled upload. The server decides again from
// the bytes: its refusal is shown under the button.
import { CloseOutlined, UploadOutlined } from '@ant-design/icons'
import { Button, Flex, Progress, Typography } from 'antd'
import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { uploadCourseMedia } from '../api/media'
import type { CourseMedia } from '../api/media'
import { acceptOf, checkLocalFile } from './media.rules'
import type { MediaFamily } from './media.rules'
import { uploadFailureMessage } from './media.upload'

export interface MediaUploadButtonProps {
  courseId: string
  families: readonly MediaFamily[]
  /** The stored file: the field takes its `url`. */
  onUploaded: (media: CourseMedia) => void
  /** While a file is on its way (a form keeps its save button off). */
  onBusyChange?: (busy: boolean) => void
  disabled?: boolean
  /** Accessible name when several buttons share a form (an attachment row). */
  ariaLabel?: string
  size?: 'small' | 'middle'
}

export function MediaUploadButton({ courseId, families, onUploaded, onBusyChange, disabled, ariaLabel, size = 'middle' }: MediaUploadButtonProps) {
  const { t } = useTranslation()
  const input = useRef<HTMLInputElement>(null)
  const controller = useRef<AbortController | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const busy = progress !== null

  useEffect(() => () => controller.current?.abort(), [])

  const setBusy = (value: number | null) => {
    setProgress(value)
    onBusyChange?.(value !== null)
  }

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // The same file can be chosen again after a refusal.
    event.target.value = ''
    if (!file) return
    setError(null)
    const checked = checkLocalFile(file, families)
    if ('problem' in checked) {
      setError(uploadFailureMessage(t, checked.problem))
      return
    }
    const abort = new AbortController()
    controller.current = abort
    setBusy(0)
    try {
      const media = await uploadCourseMedia(courseId, file, checked.type, { signal: abort.signal, onProgress: (fraction) => setProgress(fraction) })
      onUploaded(media)
    } catch (caught) {
      if (!(caught instanceof DOMException && caught.name === 'AbortError')) setError(uploadFailureMessage(t, caught))
    } finally {
      if (controller.current === abort) controller.current = null
      setBusy(null)
    }
  }

  return (
    <Flex vertical gap={4}>
      <input ref={input} type="file" hidden style={{ display: 'none' }} accept={acceptOf(families)} onChange={(event) => void choose(event)} data-testid="media-upload-input" />
      <Flex gap={8} align="center" wrap>
        {busy ? (
          <>
            <Progress percent={Math.round((progress ?? 0) * 100)} size="small" style={{ width: 160, margin: 0 }} aria-label={t('mediaUpload.uploading', { percent: Math.round((progress ?? 0) * 100) })} />
            <Button size={size} icon={<CloseOutlined />} onClick={() => controller.current?.abort()}>
              {t('mediaUpload.cancel')}
            </Button>
          </>
        ) : (
          <Button size={size} icon={<UploadOutlined />} disabled={disabled} onClick={() => input.current?.click()} aria-label={ariaLabel}>
            {t('mediaUpload.button')}
          </Button>
        )}
      </Flex>
      {error ? (
        <Typography.Text type="danger" role="alert">
          {error}
        </Typography.Text>
      ) : null}
    </Flex>
  )
}
