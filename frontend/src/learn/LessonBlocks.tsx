// «أنشطة الدرس» (TSK-089 — local, roadmap §4u): the elements a lesson carries after its own content, in their order —
// a text, a picture, a video, an audio, a PDF or an interactive exercise (ExercisePlayer). The media here are not
// measured: a lesson completes by its own content and its REQUIRED exercises (D-R191, provisional). While a required
// exercise is not done yet the section says so (the server refuses the completion — 409 `exercises_pending` — and the
// completion panel waits). Shared by the course player (LessonView) and the lesson popup of «مدرستي» / «دوراتي»
// (HubLessonBody). Shows nothing for a lesson without elements.
import { Alert } from 'antd'
import { useTranslation } from 'react-i18next'
import type { ExerciseAttemptResult, ImageContent, LearningItem, PdfContent } from '../api/learning'
import type { LearnerBlock, LearnerExercise } from '../api/lessonBlocks'
import { useLocalized } from '../i18n/useLocalized'
import { localizedLabel } from '../users/users.format'
import { ExercisePlayer } from './ExercisePlayer'
import { isHttpsUrl, vimeoEmbedUrl, youtubeEmbedUrl } from './learn.format'
import { ImageView, PdfView, Unavailable } from './LessonContent'
import { PlainText } from './PlainText'

export interface LessonBlocksProps {
  item: LearningItem
  /** The author's preview: exercises are not sent. */
  preview?: boolean
  onExerciseAnswered?: (itemId: string, result: ExerciseAttemptResult) => void
}

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)

export function LessonBlocks({ item, preview = false, onExerciseAnswered }: LessonBlocksProps) {
  const { t } = useTranslation()
  const blocks = item.blocks ?? []
  if (blocks.length === 0) return null
  const pending = (item.pendingExercises ?? []).length > 0 && item.progress.state !== 'completed'

  return (
    <section className="learn-card learn-blocks" aria-label={t('exercises.player.sectionTitle')} data-testid="learn-blocks">
      <h2 className="learn-blocks__title">{t('exercises.player.sectionTitle')}</h2>
      {pending ? <Alert type="info" showIcon title={t('exercises.player.pendingTitle')} description={t('exercises.player.pending')} className="learn-blocks__pending" /> : null}
      {blocks.map((block) =>
        block.kind === 'exercise' && block.exercise ? (
          <ExercisePlayer
            key={block.id}
            itemId={item.id}
            block={block as LearnerBlock & { exercise: LearnerExercise }}
            preview={preview}
            onAnswered={(result) => onExerciseAnswered?.(item.id, result)}
          />
        ) : (
          <MediaBlock key={block.id} block={block} />
        ),
      )}
    </section>
  )
}

function MediaBlock({ block }: { block: LearnerBlock }) {
  const { language } = useLocalized()
  const title = block.title ? localizedLabel(block.title, language) : null
  return (
    <div className="learn-block" data-kind={block.kind}>
      {title ? <h3 className="learn-block__title">{title}</h3> : null}
      <MediaBody block={block} title={title ?? ''} />
    </div>
  )
}

function MediaBody({ block, title }: { block: LearnerBlock; title: string }) {
  const { language } = useLocalized()
  const content = block.content
  if (!isRecord(content)) return <Unavailable />
  switch (block.kind) {
    case 'text': {
      const body = isRecord(content.body) && typeof content.body.ar === 'string' ? localizedLabel(content.body as { ar: string }, language) : ''
      return body.trim() ? <PlainText text={body} /> : <Unavailable />
    }
    case 'image':
      return <ImageView content={content as unknown as ImageContent} title={title} />
    case 'pdf':
      return <PdfView content={content as unknown as PdfContent} />
    case 'audio':
      return isHttpsUrl(content.url as string) ? <audio className="learn-block__audio" controls preload="metadata" src={content.url as string} aria-label={title || undefined} /> : <Unavailable />
    case 'video': {
      if (content.provider === 'file') {
        return isHttpsUrl(content.url as string) ? (
          <div className="learn-media">
            <video className="learn-block__video" controls preload="metadata" src={content.url as string} aria-label={title || undefined} />
          </div>
        ) : (
          <Unavailable />
        )
      }
      const videoId = typeof content.videoId === 'string' ? content.videoId : ''
      if (!videoId || (content.provider !== 'youtube' && content.provider !== 'vimeo')) return <Unavailable />
      return (
        <div className="learn-media">
          <div className="learn-embed">
            <iframe
              src={content.provider === 'youtube' ? youtubeEmbedUrl(videoId) : vimeoEmbedUrl(videoId)}
              title={title || block.id}
              allow="encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              loading="lazy"
            />
          </div>
        </div>
      )
    }
    default:
      return <Unavailable />
  }
}
