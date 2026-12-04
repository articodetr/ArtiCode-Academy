// TSK-090 (local) — the textbook reader inside a lesson: the part of the book the teacher set (pages, unit) with the
// teacher's reading instructions, read where the book lives (D-R181 — the library never re-hosts a file). A direct
// PDF moves page by page and zooms through the browser's own viewer; a Google Drive book shows Google's preview,
// which opens at its first page and has its own page bar and zoom (the reader names the pages to go to). Full screen
// through the Fullscreen API where the browser offers it; «فتح في المصدر» always. The rules live in readerSource.ts.
// The teacher opens the same reader as a preview from «كتب الدرس».
import { CompressOutlined, ExpandOutlined, ExportOutlined, ZoomInOutlined, ZoomOutOutlined } from '@ant-design/icons'
import { Alert, Button, Flex, Modal, Typography } from 'antd'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { LocalizedLabel } from '../api/users'
import { useLocalized } from '../i18n/useLocalized'
import { isHttpsUrl } from '../learn/learn.format'
import { PlainText } from '../learn/PlainText'
import { movePage, pageRangeOf, pdfPageSrc, READER_DEFAULT_ZOOM, READER_ZOOMS, readerSourceOf, stepZoom } from './readerSource'
import { bookLabel, pagesLabel } from './library.format'
import './library.css'

export interface ReaderBook {
  title: LocalizedLabel
  part: number | null
  unit: string | null
  pageFrom: number | null
  pageTo: number | null
  instructions: string | null
  url: string | null
}

export interface BookReaderProps {
  book: ReaderBook
  onClose: () => void
  /** The teacher's preview from «كتب الدرس». */
  preview?: boolean
}

function fullscreenAvailable(): boolean {
  return typeof document !== 'undefined' && document.fullscreenEnabled === true
}

export function BookReader({ book, onClose, preview = false }: BookReaderProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const frameRef = useRef<HTMLDivElement>(null)
  const label = bookLabel(book, language, t)
  const url = book.url && isHttpsUrl(book.url) ? book.url : null
  const source = useMemo(() => readerSourceOf(url), [url])
  const range = pageRangeOf(book.pageFrom, book.pageTo)
  const [page, setPage] = useState(range.first)
  const [zoom, setZoom] = useState<number>(READER_DEFAULT_ZOOM)
  const [fullscreen, setFullscreen] = useState(false)
  const canFullscreen = fullscreenAvailable()
  const pages = pagesLabel(book.pageFrom, book.pageTo, t)
  const instructions = book.instructions?.trim() ?? ''

  useEffect(() => {
    if (!canFullscreen) return undefined
    const frame = frameRef.current
    const follow = () => setFullscreen(document.fullscreenElement !== null && document.fullscreenElement === frame)
    document.addEventListener('fullscreenchange', follow)
    return () => {
      document.removeEventListener('fullscreenchange', follow)
      // Leaving the reader leaves full screen too.
      if (document.fullscreenElement && document.fullscreenElement === frame) void document.exitFullscreen().catch(() => undefined)
    }
  }, [canFullscreen])

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined)
      return
    }
    void frameRef.current?.requestFullscreen().catch(() => undefined)
  }

  const meta = [book.unit ? t('library.learner.unit', { unit: book.unit }) : null, pages].filter(Boolean).join(' · ')

  return (
    <Modal open title={label} onCancel={onClose} footer={null} width="min(1100px, 96vw)" destroyOnHidden className="book-reader-modal">
      <Flex vertical gap={10}>
        {preview ? <Alert type="info" showIcon title={t('library.reader.previewNote')} /> : null}
        {meta ? (
          <Typography.Text type="secondary">
            <bdi dir="auto">{meta}</bdi>
          </Typography.Text>
        ) : null}
        {instructions ? (
          <div className="book-reader__instructions" data-testid="book-reader-instructions">
            <strong>{t('library.reader.instructions')}</strong>
            <PlainText text={instructions} />
          </div>
        ) : null}
        <div ref={frameRef} className="book-reader">
          <Flex className="book-reader__toolbar" gap={8} align="center" wrap>
            {source?.kind === 'pdf' ? (
              <>
                <Button size="small" disabled={page <= range.first} onClick={() => setPage((current) => movePage(current, -1, range))}>
                  {t('library.reader.previous')}
                </Button>
                <Typography.Text strong aria-live="polite">
                  {t('library.reader.page', { page })}
                </Typography.Text>
                <Button size="small" disabled={range.last !== null && page >= range.last} onClick={() => setPage((current) => movePage(current, 1, range))}>
                  {t('library.reader.next')}
                </Button>
                <Button size="small" icon={<ZoomOutOutlined aria-hidden />} aria-label={t('library.reader.zoomOut')} disabled={zoom <= READER_ZOOMS[0]} onClick={() => setZoom((current) => stepZoom(current, -1))} />
                <Typography.Text>{t('library.reader.zoom', { zoom })}</Typography.Text>
                <Button size="small" icon={<ZoomInOutlined aria-hidden />} aria-label={t('library.reader.zoomIn')} disabled={zoom >= READER_ZOOMS[READER_ZOOMS.length - 1]!} onClick={() => setZoom((current) => stepZoom(current, 1))} />
              </>
            ) : null}
            {source && canFullscreen ? (
              <Button size="small" icon={fullscreen ? <CompressOutlined aria-hidden /> : <ExpandOutlined aria-hidden />} onClick={toggleFullscreen}>
                {fullscreen ? t('library.reader.exitFullscreen') : t('library.reader.fullscreen')}
              </Button>
            ) : null}
            {url ? (
              <Button size="small" icon={<ExportOutlined aria-hidden />} href={url} target="_blank" rel="noopener noreferrer">
                {t('library.reader.source')}
                <span className="learn-sr-only"> {t('learn.lesson.newTab')}</span>
              </Button>
            ) : null}
          </Flex>
          {source?.kind === 'drive' ? <Alert type="info" showIcon title={pages ? t('library.reader.driveHint', { pages }) : t('library.reader.driveHintNoPages')} /> : null}
          {source === null ? <Alert type="info" showIcon title={url ? t('library.reader.noEmbed') : t('library.reader.noUrl')} /> : null}
          {source ? (
            <iframe
              // A direct PDF reloads at the new page and zoom (the fragment alone is not read by every viewer).
              key={source.kind === 'pdf' ? `${page}:${zoom}` : source.src}
              className="book-reader__frame"
              src={source.kind === 'pdf' ? pdfPageSrc(source.base, page, zoom) : source.src}
              title={t('library.reader.frameTitle', { book: label })}
              allow="fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          ) : null}
        </div>
      </Flex>
    </Modal>
  )
}
