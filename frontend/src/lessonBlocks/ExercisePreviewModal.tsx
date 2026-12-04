// «معاينة كطالب» of one exercise in the lesson's elements (TSK-089 — local): the question as a learner is served it —
// the server's own presentation for a saved exercise, else one built here with the server's opaque keys
// (presentedOf()) — answered with the shared controls, and checked by API-379, which grades it on the server and
// answers the key; nothing is stored. Mounted per session.
import { Alert, Button, Flex, Modal, Skeleton, Tag, Typography } from 'antd'
import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { checkExercise } from '../api/lessonBlocks'
import type { AuthorExerciseQuestion, ExerciseCheckResult, PresentedQuestion } from '../api/lessonBlocks'
import { useLocalized } from '../i18n/useLocalized'
import { AnswerKeyView } from '../questions/answer/AnswerKeyView'
import { QuestionAnswerInput, QuestionImage } from '../questions/answer/QuestionAnswerInput'
import { responseOf } from '../questions/answer/answer.model'
import type { AnswerDraft } from '../questions/answer/answer.model'
import { presentedOf } from '../questions/answer/answer.present'
import { localizedLabel } from '../users/users.format'
import { describeBlocksFailure } from './lessonBlocks.errors'

interface ExercisePreviewModalProps {
  courseId: string
  question: AuthorExerciseQuestion
  /** The server's presentation of a saved exercise; null builds one here. */
  presented: PresentedQuestion | null
  onClose: () => void
}

export function ExercisePreviewModal({ courseId, question, presented, onClose }: ExercisePreviewModalProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const promptId = useId()
  const [built, setBuilt] = useState<PresentedQuestion | null | undefined>(presented ?? undefined)
  const [answer, setAnswer] = useState<AnswerDraft | null>(null)
  const [round, setRound] = useState(0)
  const [result, setResult] = useState<ExerciseCheckResult | null>(null)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (presented) return
    let live = true
    void presentedOf(question).then((shape) => {
      if (live) setBuilt(shape)
    })
    return () => {
      live = false
    }
  }, [presented, question])

  const shape = built ?? null
  const response = shape ? responseOf(shape, answer) : null

  const check = async () => {
    if (!response) {
      setError(t('exercises.player.incomplete'))
      return
    }
    setChecking(true)
    setError(null)
    try {
      setResult(await checkExercise(courseId, question.id, response))
    } catch (failure) {
      setError(t(describeBlocksFailure(failure).key))
    } finally {
      setChecking(false)
    }
  }

  const retry = () => {
    setResult(null)
    setAnswer(null)
    setRound((value) => value + 1)
  }

  return (
    <Modal
      open
      title={t('exercises.editor.previewTitle')}
      onCancel={onClose}
      width={680}
      destroyOnHidden
      footer={[
        <Button key="close" onClick={onClose}>
          {t('exercises.editor.close')}
        </Button>,
        result ? (
          <Button key="retry" onClick={retry}>
            {t('exercises.player.retry')}
          </Button>
        ) : (
          <Button key="check" type="primary" loading={checking} disabled={!shape} onClick={() => void check()}>
            {t('exercises.editor.check')}
          </Button>
        ),
      ]}
    >
      <Typography.Paragraph type="secondary">{t('exercises.editor.previewHint')}</Typography.Paragraph>
      <Flex gap={8} wrap style={{ marginBottom: 8 }}>
        <Tag>{t(`examOnline.types.${question.type}`)}</Tag>
        <Tag>{t('exercises.player.points', { points: question.points })}</Tag>
      </Flex>
      {/* A plain element: antd Typography's RTL class would override dir="auto". */}
      <div id={promptId} dir="auto" style={{ fontWeight: 600, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', marginBottom: 8 }}>
        {localizedLabel(question.prompt, language)}
      </div>
      <QuestionImage url={question.imageUrl} alt={t('exercises.answer.imageAlt')} />
      {built === undefined ? (
        <Skeleton active paragraph={{ rows: 2 }} />
      ) : shape === null ? (
        <Alert type="warning" showIcon title={t('exercises.editor.previewUnavailable')} />
      ) : (
        <QuestionAnswerInput key={round} question={shape} answer={answer} onChange={setAnswer} disabled={result !== null || checking} name={`preview-${question.id}-${round}`} labelledBy={promptId} />
      )}
      {error ? <Alert type="error" showIcon title={error} style={{ marginTop: 12 }} /> : null}
      {result && shape ? (
        <div style={{ marginTop: 12 }} data-testid="exercise-preview-result">
          <Alert type={result.isCorrect ? 'success' : 'error'} showIcon title={t(result.isCorrect ? 'exercises.editor.previewCorrect' : 'exercises.editor.previewWrong')} style={{ marginBottom: 8 }} />
          <AnswerKeyView question={shape} answer={answer} answerKey={result.key} />
        </div>
      ) : null}
    </Modal>
  )
}
