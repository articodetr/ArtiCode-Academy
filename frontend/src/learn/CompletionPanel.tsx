// Where the learner stands in the lesson (MOD-20 — D-R134), always as the server
// said, and how they complete one that nothing measures:
// - «مكتمل» with its date and time once the lesson is completed;
// - «إكمال الدرس» under a text, PDF, image or file lesson not completed yet
//   (`completesByButton()` — D-R178): API-234, which checks the learner's own
//   enrollment, stores the completion once and answers the new progress — the
//   lessons list, the level and the course follow that answer;
// - the watched share of a measured medium (API-231, then each API-233 answer).
// A video, an audio and a live lesson never show the button: a file video or an
// audio completes by its watched share, a YouTube video through
// `useYouTubeProgress`, a live lesson by attending its session.
// Used by the course player (LessonView) and the lesson popup of «مدرستي» and
// «دوراتي» (HubLessonBody), so every lesson page completes alike. In
// the author's preview (D-R144) the button shows disabled and nothing is sent.
// Shows nothing while there is nothing to say.
import { CheckCircleFilled, CheckOutlined } from '@ant-design/icons'
import { Alert, Button } from 'antd'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { LearningItem } from '../api/learning'
import { useLocalized } from '../i18n/useLocalized'
import { formatDateTime } from '../users/users.format'
import { actionFailureKey } from './learn.errors'
import { completesByButton } from './learn.state'

export interface CompletionPanelProps {
  item: LearningItem
  /** Sends API-234 and applies its answer; rejects with the server's refusal. */
  onComplete: (itemId: string) => Promise<void>
  /** The author's preview: the button is disabled and API-234 is never sent. */
  preview?: boolean
}

export function CompletionPanel({ item, onComplete, preview = false }: CompletionPanelProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const hintId = useId()
  const doneRef = useRef<HTMLDivElement>(null)
  const pressedRef = useRef(false)
  const progress = item.progress
  const completed = progress.state === 'completed'
  const byButton = !completed && completesByButton(item)
  // TSK-089: the server refuses the completion while a required exercise is not done (409 exercises_pending).
  const waiting = !completed && (item.pendingExercises ?? []).length > 0
  const watched = item.completionMode === 'playback' && !completed && progress.watchedPercent !== null

  // The button goes away with the answer. The focus it held moves to «مكتمل» instead of being lost — unless the
  // learner has moved on to something else meanwhile, and never scrolling back the page of one who read on.
  useEffect(() => {
    if (!completed || !pressedRef.current) return
    pressedRef.current = false
    if (document.activeElement === null || document.activeElement === document.body) doneRef.current?.focus({ preventScroll: true })
  }, [completed])

  const complete = async () => {
    if (busy || preview) return
    setBusy(true)
    setFailure(null)
    pressedRef.current = true
    try {
      await onComplete(item.id)
    } catch (error) {
      pressedRef.current = false
      setFailure(actionFailureKey(error))
    } finally {
      setBusy(false)
    }
  }

  if (!completed && !byButton && !watched) return null

  return (
    <section className="learn-card learn-completion" aria-live="polite">
      {completed ? (
        <div className="learn-completion__done" ref={doneRef} tabIndex={-1}>
          <CheckCircleFilled className="learn-completion__check" aria-hidden />
          <div>
            <strong>{t('learn.completion.completed')}</strong>
            {progress.completedAt ? (
              <span className="learn-muted learn-completion__date">{t('learn.completion.completedOn', { date: formatDateTime(progress.completedAt, language) })}</span>
            ) : null}
          </div>
        </div>
      ) : null}
      {byButton ? (
        <Button
          type="primary"
          icon={<CheckOutlined aria-hidden />}
          loading={busy}
          disabled={preview || waiting}
          aria-describedby={preview || waiting ? hintId : undefined}
          onClick={() => void complete()}
        >
          {t('learn.completion.complete')}
        </Button>
      ) : null}
      {byButton && preview ? (
        <p className="learn-muted learn-completion__preview" id={hintId}>
          {t('learn.preview.completionHint')}
        </p>
      ) : null}
      {byButton && waiting && !preview ? (
        <p className="learn-muted learn-completion__preview" id={hintId}>
          {t('exercises.player.pending')}
        </p>
      ) : null}
      {watched ? <p className="learn-muted learn-completion__watched">{t('learn.completion.watched', { percent: progress.watchedPercent })}</p> : null}
      {failure && !completed ? <Alert className="learn-completion__error" type="error" showIcon title={t(failure)} /> : null}
    </section>
  )
}
