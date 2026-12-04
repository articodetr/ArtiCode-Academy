// One interactive exercise of a lesson as its learner answers it (TSK-089 — local, roadmap §4u). The question is the
// PRESENTED one (no key); the answer is graded by the server (API-380), which answers the outcome, the exercise as the
// learner sees it now — attempts used, done, and the key once the exercise's rule allows it — and the lesson's state.
//
//   - «تحقّق من إجابتي» is enabled once the answer is whole (an ordering confirmed, every matching pair chosen).
//   - A wrong answer with attempts left shows «إجابة غير صحيحة», the key when the rule shows it after every attempt,
//     and «محاولة جديدة», which clears the controls for the next attempt.
//   - A correct answer, or the last attempt used, closes the exercise: the learner's answer beside the key when the
//     rule allows it (`after_done`, `after_attempt`), else a note that it is never shown.
//   - Nothing about right or wrong is computed here; every word is the server's.
//
// In the author's preview nothing is sent: the controls work, the check is disabled with a note.
import { CheckCircleFilled, CloseCircleFilled } from '@ant-design/icons'
import { Alert, Button, Tag } from 'antd'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { attemptExercise } from '../api/learning'
import type { ExerciseAttemptResult } from '../api/learning'
import type { LearnerBlock, LearnerExercise } from '../api/lessonBlocks'
import { useLocalized } from '../i18n/useLocalized'
import { AnswerKeyView } from '../questions/answer/AnswerKeyView'
import { QuestionAnswerInput, QuestionImage } from '../questions/answer/QuestionAnswerInput'
import { draftOfShown, responseOf } from '../questions/answer/answer.model'
import type { AnswerDraft } from '../questions/answer/answer.model'
import { describeAttemptFailure } from '../lessonBlocks/lessonBlocks.errors'
import { localizedLabel } from '../users/users.format'

export interface ExercisePlayerProps {
  itemId: string
  block: LearnerBlock & { exercise: LearnerExercise }
  /** The author's preview: nothing is sent. */
  preview?: boolean
  /** The server's answer to an attempt, for the lesson to follow it (progress, pending exercises, the block). */
  onAnswered?: (result: ExerciseAttemptResult) => void
}

export function ExercisePlayer({ itemId, block, preview = false, onAnswered }: ExercisePlayerProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const promptId = useId()
  // The block as the latest answer returned it, until the lesson hands down a newer one.
  const [own, setOwn] = useState<LearnerBlock | null>(null)
  const [seen, setSeen] = useState(block)
  if (seen !== block) {
    setSeen(block)
    setOwn(null)
  }
  const exercise = (own?.exercise ?? block.exercise) as LearnerExercise
  const [answer, setAnswer] = useState<AnswerDraft | null>(null)
  const [round, setRound] = useState(0)
  const [answered, setAnswered] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [completedNow, setCompletedNow] = useState(false)

  const question = exercise.question
  const response = responseOf(question, answer)
  const last = exercise.lastAttempt
  const lastAnswer = last ? draftOfShown(last.answer) : null
  const attemptsText =
    exercise.attemptsAllowed === null
      ? t('exercises.player.attemptsUnlimited', { used: exercise.attemptsUsed })
      : t('exercises.player.attemptsLimited', { used: exercise.attemptsUsed, allowed: exercise.attemptsAllowed })

  const check = async () => {
    if (preview || busy) return
    if (!response) {
      setFailure(t('exercises.player.incomplete'))
      return
    }
    setBusy(true)
    setFailure(null)
    try {
      const result = await attemptExercise(itemId, block.id, response)
      setOwn(result.block)
      setAnswered(true)
      setCompletedNow(result.completedNow)
      onAnswered?.(result)
    } catch (error) {
      setFailure(t(describeAttemptFailure(error).key))
    } finally {
      setBusy(false)
    }
  }

  const retry = () => {
    setAnswered(false)
    setAnswer(null)
    setFailure(null)
    setRound((value) => value + 1)
  }

  const title = block.title ? localizedLabel(block.title, language) : t('exercises.player.exercise')
  const keyNote = exercise.key ? null : exercise.revealAnswer === 'never' ? t('exercises.player.keyNever') : t('exercises.player.keyAfterDone')

  return (
    <section className="learn-exercise" aria-labelledby={`${promptId}-title`} data-testid="learn-exercise" data-done={exercise.done ? 'true' : undefined}>
      <header className="learn-exercise__head">
        <h3 className="learn-exercise__title" id={`${promptId}-title`}>
          {title}
        </h3>
        <span className="learn-exercise__tags">
          <Tag variant="filled" color={exercise.isRequired ? 'blue' : undefined}>
            {t(exercise.isRequired ? 'exercises.player.required' : 'exercises.player.optional')}
          </Tag>
          <Tag variant="filled">{t('exercises.player.points', { points: exercise.points })}</Tag>
        </span>
      </header>

      {/* A plain element: antd Typography's RTL class would override dir="auto". */}
      <div id={promptId} className="learn-exercise__prompt" dir="auto">
        {localizedLabel(question.prompt, language)}
      </div>
      <QuestionImage url={question.imageUrl} alt={t('exercises.answer.imageAlt')} />

      {exercise.done ? (
        <div className="learn-exercise__final" aria-live="polite">
          {last?.isCorrect ? (
            <p className="learn-exercise__verdict is-right">
              <CheckCircleFilled aria-hidden /> {t('exercises.player.correct')}
            </p>
          ) : (
            <p className="learn-exercise__verdict is-wrong">
              <CloseCircleFilled aria-hidden /> {t('exercises.player.exhausted')}
            </p>
          )}
          {last ? (
            <p className="learn-muted">
              {last.isCorrect ? `${t('exercises.player.done')} · ` : ''}
              {t('exercises.player.pointsAwarded', { awarded: last.pointsAwarded, max: exercise.points })}
            </p>
          ) : null}
          {completedNow ? <Alert type="success" showIcon title={t('exercises.player.lessonCompleted')} /> : null}
          <AnswerKeyView question={question} answer={lastAnswer} answerKey={exercise.key} />
          {keyNote ? <p className="learn-muted">{keyNote}</p> : null}
        </div>
      ) : answered && last ? (
        <div className="learn-exercise__feedback" aria-live="polite">
          <p className={`learn-exercise__verdict ${last.isCorrect ? 'is-right' : 'is-wrong'}`}>
            {last.isCorrect ? <CheckCircleFilled aria-hidden /> : <CloseCircleFilled aria-hidden />} {t(last.isCorrect ? 'exercises.player.correct' : 'exercises.player.wrong')}
          </p>
          {exercise.key ? <AnswerKeyView question={question} answer={lastAnswer} answerKey={exercise.key} /> : null}
          <Button onClick={retry}>{t('exercises.player.retry')}</Button>
        </div>
      ) : (
        <div className="learn-exercise__answer">
          <QuestionAnswerInput key={round} question={question} answer={answer} onChange={setAnswer} disabled={busy} name={`exercise-${block.id}-${round}`} labelledBy={promptId} />
          <div className="learn-exercise__actions">
            <Button type="primary" loading={busy} disabled={preview || response === null} onClick={() => void check()}>
              {t('exercises.player.check')}
            </Button>
            {preview ? <span className="learn-muted">{t('exercises.player.previewNote')}</span> : null}
          </div>
        </div>
      )}

      <p className="learn-muted learn-exercise__attempts">{attemptsText}</p>
      {failure ? <Alert type="error" showIcon title={failure} /> : null}
    </section>
  )
}
