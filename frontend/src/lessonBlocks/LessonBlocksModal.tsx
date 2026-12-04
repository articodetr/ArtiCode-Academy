// «العناصر والتمارين» of a saved lesson (TSK-089 — local, roadmap §4u): the elements a learner sees after the lesson's
// own content — a text, a picture, a video, an audio, a PDF, or an interactive EXERCISE on a bank question — in their
// order, read with API-377 and saved as ONE complete list with API-378, only when it differs from the stored one.
//
//   - «تمارين من بنك الأسئلة» picks ready questions of any bank the author sees (the exam's picker, QuestionPickerModal);
//     «تمرين بسؤال جديد» writes one with the bank page's editor into the course's bank (courseQuestionBank(): the one
//     named «أسئلة <الدورة>», else the course's first, else a new one) — saved `ready`, then added here.
//   - Each exercise has its points (the question's by default), whether it is required to complete the lesson, its
//     attempts (empty = unlimited) and when it shows its answer and explanation; «معاينة كطالب» answers it as a
//     learner would and checks the answer on the server (API-379, nothing stored).
//   - An exercise learners answered keeps its question and cannot be removed (the server refuses it too).
//   - Unsaved work: Escape and a mask click do nothing, the close button asks first.
// Mounted per session (KI-049). The author rule is the server's: `canManage` false = read-only.
import { ArrowDownOutlined, ArrowUpOutlined, DatabaseOutlined, DeleteOutlined, EditOutlined, EyeOutlined, PlusOutlined } from '@ant-design/icons'
import { Alert, App, Button, Dropdown, Empty, Flex, Input, InputNumber, Modal, Select, Skeleton, Space, Switch, Tag, Typography, theme } from 'antd'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EXERCISE_REVEALS, getLessonBlocks, LESSON_BLOCKS_MAX, replaceLessonBlocks } from '../api/lessonBlocks'
import type { AuthorExerciseQuestion, LessonBlockKind, LessonBlocks, PresentedQuestion } from '../api/lessonBlocks'
import type { QuestionBank } from '../api/questionBanks'
import type { ScheduleCourse } from '../api/timetable'
import { courseQuestionBank } from '../exams/courseQuestionBank'
import { QuestionPickerModal } from '../exams/QuestionPickerModal'
import { useLocalized } from '../i18n/useLocalized'
import { QuestionEditor } from '../questions/QuestionEditor'
import { localizedLabel } from '../users/users.format'
import { ExercisePreviewModal } from './ExercisePreviewModal'
import { describeBlocksFailure } from './lessonBlocks.errors'
import type { BlocksFailure } from './lessonBlocks.errors'
import { blockIssues, draftOf, emptyBlockDraft, hasRoom, isRemovable, moveDraft, planBlocks, questionDraft } from './lessonBlocks.model'
import type { BlockDraft, BlockIssue, VideoProvider } from './lessonBlocks.model'

const MEDIA_KINDS: readonly LessonBlockKind[] = ['text', 'image', 'video', 'audio', 'pdf']
const TITLE_MAX = 200
const BODY_MAX = 8000
const SHORT_MAX = 300
const URL_MAX = 2048

let keySequence = 0
const newKey = () => {
  keySequence += 1
  return `new-${keySequence}`
}

export interface LessonBlocksModalProps {
  courseId: string
  /** The course, for the bank a new question is kept in. */
  course: ScheduleCourse
  itemId: string
  /** The lesson's title in the active language. */
  title: string
  onClose: () => void
}

export function LessonBlocksModal({ courseId, course, itemId, title, onClose }: LessonBlocksModalProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { message, modal } = App.useApp()
  const [loaded, setLoaded] = useState<LessonBlocks | null>(null)
  const [loadError, setLoadError] = useState<BlocksFailure | null>(null)
  const [reloadTick, setReloadTick] = useState(0)
  const [drafts, setDrafts] = useState<BlockDraft[]>([])
  const [saving, setSaving] = useState(false)
  const [showErrors, setShowErrors] = useState(false)
  const [failure, setFailure] = useState<BlocksFailure | null>(null)
  const [picking, setPicking] = useState(false)
  const [preparingBank, setPreparingBank] = useState(false)
  const [writingIn, setWritingIn] = useState<QuestionBank | null>(null)
  const [previewing, setPreviewing] = useState<{ question: AuthorExerciseQuestion; presented: PresentedQuestion | null } | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    getLessonBlocks(courseId, itemId, controller.signal).then(
      (answer) => {
        if (controller.signal.aborted) return
        setLoaded(answer)
        setDrafts(answer.blocks.map(draftOf))
        setLoadError(null)
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setLoadError(describeBlocksFailure(error))
      },
    )
    return () => controller.abort()
  }, [courseId, itemId, reloadTick])

  const canManage = loaded?.canManage ?? false
  const unsaved = loaded !== null && canManage && planBlocks(loaded.blocks, drafts) !== null
  const room = LESSON_BLOCKS_MAX - drafts.length

  const close = () => {
    if (!unsaved) {
      onClose()
      return
    }
    modal.confirm({
      title: t('exercises.editor.discard.title'),
      content: t('exercises.editor.discard.content'),
      okText: t('exercises.editor.discard.ok'),
      cancelText: t('exercises.editor.discard.cancel'),
      okButtonProps: { danger: true },
      onOk: onClose,
    })
  }

  const update = (key: string, patch: Partial<BlockDraft>) => setDrafts((current) => current.map((draft) => (draft.key === key ? { ...draft, ...patch } : draft)))

  const save = async () => {
    if (!loaded) return
    if (drafts.some((draft) => blockIssues(draft).length > 0)) {
      setShowErrors(true)
      return
    }
    const body = planBlocks(loaded.blocks, drafts)
    if (body === null) {
      message.info(t('exercises.editor.nothingChanged'))
      return
    }
    setSaving(true)
    setFailure(null)
    try {
      const answer = await replaceLessonBlocks(courseId, itemId, body)
      setLoaded(answer)
      setDrafts(answer.blocks.map(draftOf))
      setShowErrors(false)
      message.success(t('exercises.editor.saved'))
    } catch (error) {
      const described = describeBlocksFailure(error)
      setFailure(described)
      // Learners answered an exercise meanwhile: the list on screen can no longer be saved as it is — read it again.
      if (described.code === 'exercise_has_attempts') setReloadTick((tick) => tick + 1)
    } finally {
      setSaving(false)
    }
  }

  const openNewQuestion = async () => {
    setPreparingBank(true)
    try {
      setWritingIn(await courseQuestionBank(course, t('exercises.editor.bankName', { course: localizedLabel(course.name, language) })))
    } catch (error) {
      setFailure({ ...describeBlocksFailure(error), key: 'exercises.editor.bankError' })
    } finally {
      setPreparingBank(false)
    }
  }

  const footer = canManage
    ? [
        <Button key="cancel" onClick={close}>
          {t('exercises.editor.cancel')}
        </Button>,
        <Button key="save" type="primary" loading={saving} disabled={!loaded} onClick={() => void save()}>
          {t('exercises.editor.save')}
        </Button>,
      ]
    : [
        <Button key="close" onClick={close}>
          {t('exercises.editor.close')}
        </Button>,
      ]

  return (
    <Modal
      open
      title={t('exercises.editor.title', { lesson: title })}
      onCancel={close}
      keyboard={!unsaved}
      mask={{ closable: !unsaved }}
      width={820}
      destroyOnHidden
      footer={footer}
    >
      <Typography.Paragraph type="secondary">{t('exercises.editor.intro')}</Typography.Paragraph>
      {loadError && !loaded ? (
        <Alert
          type="error"
          showIcon
          title={t('exercises.editor.loadError')}
          description={t(loadError.key)}
          action={
            <Button size="small" onClick={() => setReloadTick((tick) => tick + 1)}>
              {t('exercises.editor.retry')}
            </Button>
          }
        />
      ) : !loaded ? (
        <Skeleton active />
      ) : (
        <Flex vertical gap={12}>
          {canManage ? null : <Alert type="info" showIcon title={t('exercises.editor.readOnly')} />}
          {failure ? <FailureAlert failure={failure} onClose={() => setFailure(null)} /> : null}
          {drafts.length === 0 ? <Empty description={t('exercises.editor.empty')} /> : null}
          {drafts.map((draft, index) => (
            <BlockCard
              key={draft.key}
              draft={draft}
              number={index + 1}
              first={index === 0}
              last={index === drafts.length - 1}
              readOnly={!canManage}
              issues={showErrors ? blockIssues(draft) : []}
              refused={failure?.problems?.some((problem) => problem.index === index) ?? false}
              onChange={(patch) => update(draft.key, patch)}
              onMove={(delta) => setDrafts((current) => moveDraft(current, index, delta))}
              onRemove={() => setDrafts((current) => current.filter((entry) => entry.key !== draft.key))}
              onPreview={draft.question ? () => setPreviewing({ question: draft.question!, presented: draft.presented }) : undefined}
            />
          ))}
          {canManage ? (
            <Flex gap={8} wrap align="center">
              <Dropdown
                disabled={!hasRoom(drafts)}
                destroyOnHidden
                menu={{
                  items: MEDIA_KINDS.map((kind) => ({ key: kind, label: t(`exercises.editor.kinds.${kind}`) })),
                  onClick: ({ key, domEvent }) => {
                    domEvent.preventDefault()
                    setDrafts((current) => [...current, emptyBlockDraft(key as LessonBlockKind, newKey())])
                  },
                }}
              >
                <Button icon={<PlusOutlined />}>{t('exercises.editor.add')}</Button>
              </Dropdown>
              <Button icon={<DatabaseOutlined />} disabled={!hasRoom(drafts)} onClick={() => setPicking(true)}>
                {t('exercises.editor.addExercise')}
              </Button>
              <Button icon={<EditOutlined />} disabled={!hasRoom(drafts)} loading={preparingBank} onClick={() => void openNewQuestion()}>
                {t('exercises.editor.writeQuestion')}
              </Button>
              {hasRoom(drafts) ? null : <Typography.Text type="secondary">{t('exercises.editor.limit', { max: LESSON_BLOCKS_MAX })}</Typography.Text>}
            </Flex>
          ) : null}
        </Flex>
      )}

      {picking ? (
        <QuestionPickerModal
          linkedIds={new Set(drafts.flatMap((draft) => (draft.questionId ? [draft.questionId] : [])))}
          room={room}
          onAdd={(picked) => {
            setDrafts((current) => [...current, ...picked.map(({ question }) => questionDraft(question, newKey()))].slice(0, LESSON_BLOCKS_MAX))
            setPicking(false)
          }}
          onClose={() => setPicking(false)}
        />
      ) : null}

      {writingIn ? (
        <QuestionEditor
          // A new question per session (KI-049).
          key={writingIn.id}
          bank={writingIn}
          question={null}
          forExam
          onClose={() => setWritingIn(null)}
          onSaved={(question) => {
            setDrafts((current) => (hasRoom(current) ? [...current, questionDraft(question, newKey())] : current))
            setWritingIn(null)
            message.success(t('exercises.editor.added'))
          }}
          onStale={() => {
            setWritingIn(null)
            setFailure({ key: 'exercises.editor.bankError', code: 'question_bank_not_found' })
          }}
        />
      ) : null}

      {previewing ? <ExercisePreviewModal courseId={courseId} question={previewing.question} presented={previewing.presented} onClose={() => setPreviewing(null)} /> : null}
    </Modal>
  )
}

function FailureAlert({ failure, onClose }: { failure: BlocksFailure; onClose: () => void }) {
  const { t } = useTranslation()
  const lines = (failure.problems ?? []).map((problem) =>
    t(`exercises.editor.problems.${problem.problem}`, { number: problem.index + 1, details: problem.details.join('، ') || '—' }),
  )
  return (
    <Alert
      type="error"
      showIcon
      closable={{ onClose }}
      title={t(failure.key, { reason: t('questionBanks.errors.question_bank_not_found') })}
      description={
        lines.length > 0 ? (
          <ul style={{ margin: 0, paddingInlineStart: 20 }}>
            {lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        ) : undefined
      }
      data-testid="lesson-blocks-failure"
    />
  )
}

interface BlockCardProps {
  draft: BlockDraft
  number: number
  first: boolean
  last: boolean
  readOnly: boolean
  issues: BlockIssue[]
  refused: boolean
  onChange: (patch: Partial<BlockDraft>) => void
  onMove: (delta: -1 | 1) => void
  onRemove: () => void
  onPreview: (() => void) | undefined
}

function BlockCard({ draft, number, first, last, readOnly, issues, refused, onChange, onMove, onRemove, onPreview }: BlockCardProps) {
  const { t } = useTranslation()
  const { token } = theme.useToken()
  const name = t('exercises.editor.element', { number })
  const issue = (key: BlockIssue) => (issues.includes(key) ? t(`exercises.editor.validation.${key}`) : null)
  const fieldError = (key: BlockIssue) => {
    const text = issue(key)
    return text ? (
      <Typography.Text type="danger" style={{ display: 'block', fontSize: 12 }}>
        {text}
      </Typography.Text>
    ) : null
  }

  return (
    <section
      role="group"
      aria-label={name}
      data-testid="lesson-block"
      style={{
        border: `1px solid ${refused || issues.length > 0 ? token.colorError : token.colorBorderSecondary}`,
        background: refused ? token.colorErrorBg : undefined,
        borderRadius: token.borderRadius,
        padding: 12,
      }}
    >
      <Flex justify="space-between" align="center" wrap gap={8} style={{ marginBottom: 8 }}>
        <Space size={4} wrap>
          <Typography.Text strong>{name}</Typography.Text>
          <Tag color={draft.kind === 'exercise' ? 'purple' : 'blue'}>{t(`exercises.editor.kinds.${draft.kind}`)}</Tag>
          {draft.kind === 'exercise' ? <Tag>{t(draft.isRequired ? 'exercises.player.required' : 'exercises.player.optional')}</Tag> : null}
        </Space>
        {readOnly ? null : (
          <Space size={4} wrap>
            {onPreview ? (
              <Button size="small" icon={<EyeOutlined />} onClick={onPreview}>
                {t('exercises.editor.preview')}
              </Button>
            ) : null}
            <Button size="small" icon={<ArrowUpOutlined />} aria-label={t('exercises.editor.moveUp', { number })} disabled={first} onClick={() => onMove(-1)} />
            <Button size="small" icon={<ArrowDownOutlined />} aria-label={t('exercises.editor.moveDown', { number })} disabled={last} onClick={() => onMove(1)} />
            <Button size="small" danger icon={<DeleteOutlined />} aria-label={t('exercises.editor.remove', { number })} disabled={!isRemovable(draft)} onClick={onRemove} />
          </Space>
        )}
      </Flex>

      <Flex vertical gap={8}>
        <label>
          <Typography.Text type="secondary">{t('exercises.editor.fields.title')}</Typography.Text>
          <Input value={draft.title} maxLength={TITLE_MAX} placeholder={t('exercises.editor.fields.titleHint')} disabled={readOnly} dir="auto" onChange={(event) => onChange({ title: event.target.value })} />
        </label>

        {draft.kind === 'text' ? (
          <label>
            <Typography.Text type="secondary">{t('exercises.editor.fields.body')}</Typography.Text>
            <Input.TextArea value={draft.body} maxLength={BODY_MAX} autoSize={{ minRows: 3, maxRows: 12 }} disabled={readOnly} dir="auto" status={issue('body') ? 'error' : undefined} onChange={(event) => onChange({ body: event.target.value })} />
            {fieldError('body')}
          </label>
        ) : null}

        {draft.kind === 'video' ? (
          <label>
            <Typography.Text type="secondary">{t('exercises.editor.fields.provider')}</Typography.Text>
            <Select<VideoProvider>
              value={draft.provider}
              disabled={readOnly}
              style={{ width: '100%' }}
              options={(['file', 'youtube', 'vimeo'] as const).map((provider) => ({ value: provider, label: t(`exercises.editor.providers.${provider}`) }))}
              onChange={(provider) => onChange({ provider })}
            />
          </label>
        ) : null}

        {draft.kind === 'image' || draft.kind === 'video' || draft.kind === 'audio' || draft.kind === 'pdf' ? (
          <label>
            <Typography.Text type="secondary">{t('exercises.editor.fields.url')}</Typography.Text>
            <Input value={draft.url} maxLength={URL_MAX} dir="ltr" inputMode="url" placeholder="https://" disabled={readOnly} status={issue('url') ? 'error' : undefined} onChange={(event) => onChange({ url: event.target.value })} />
            {fieldError('url')}
          </label>
        ) : null}

        {draft.kind === 'image' ? (
          <label>
            <Typography.Text type="secondary">{t('exercises.editor.fields.alt')}</Typography.Text>
            <Input value={draft.alt} maxLength={SHORT_MAX} disabled={readOnly} dir="auto" onChange={(event) => onChange({ alt: event.target.value })} />
          </label>
        ) : null}

        {draft.kind === 'video' || draft.kind === 'audio' ? (
          <label>
            <Typography.Text type="secondary">{t('exercises.editor.fields.duration')}</Typography.Text>
            <InputNumber<number>
              value={draft.durationSeconds}
              precision={0}
              disabled={readOnly}
              style={{ width: '100%', maxWidth: 220 }}
              status={issue('duration') ? 'error' : undefined}
              onChange={(value) => onChange({ durationSeconds: typeof value === 'number' ? value : null })}
            />
            {fieldError('duration')}
          </label>
        ) : null}

        {draft.kind === 'exercise' ? <ExerciseFields draft={draft} readOnly={readOnly} issue={issue} fieldError={fieldError} onChange={onChange} /> : null}
      </Flex>
    </section>
  )
}

interface ExerciseFieldsProps {
  draft: BlockDraft
  readOnly: boolean
  issue: (key: BlockIssue) => string | null
  fieldError: (key: BlockIssue) => React.ReactNode
  onChange: (patch: Partial<BlockDraft>) => void
}

function ExerciseFields({ draft, readOnly, issue, fieldError, onChange }: ExerciseFieldsProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { token } = theme.useToken()
  const question = draft.question
  return (
    <Flex vertical gap={8}>
      <div style={{ border: `1px dashed ${token.colorBorder}`, borderRadius: token.borderRadiusSM, padding: 8 }}>
        <Typography.Text type="secondary">{t('exercises.editor.question')}</Typography.Text>
        {question ? (
          <>
            <Flex gap={6} wrap style={{ margin: '4px 0' }}>
              <Tag>{t(`examOnline.types.${question.type}`)}</Tag>
              {question.status === 'ready' ? null : <Tag color="orange">{t(`examOnline.questionStatus.${question.status}`)}</Tag>}
            </Flex>
            <div dir="auto" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {localizedLabel(question.prompt, language)}
            </div>
            {question.status === 'ready' ? null : <Typography.Text type="warning">{t('exercises.editor.questionDraft')}</Typography.Text>}
          </>
        ) : (
          <Typography.Paragraph type="warning" style={{ margin: 0 }}>
            {draft.questionId ? t('exercises.editor.questionMissing') : t('exercises.editor.validation.question')}
          </Typography.Paragraph>
        )}
        {fieldError('question')}
      </div>
      {draft.attemptCount > 0 ? <Alert type="info" showIcon title={t('exercises.editor.answered', { count: draft.attemptCount })} /> : null}
      <Flex gap={12} wrap>
        <label style={{ minWidth: 140 }}>
          <Typography.Text type="secondary">{t('exercises.editor.fields.points')}</Typography.Text>
          {/* No min/max: antd would clamp a typed value silently; the check names the range. */}
          <InputNumber<number>
            value={draft.points}
            step={0.5}
            disabled={readOnly}
            style={{ width: '100%' }}
            status={issue('points') ? 'error' : undefined}
            onChange={(value) => onChange({ points: typeof value === 'number' ? value : null })}
          />
          {fieldError('points')}
        </label>
        <label style={{ minWidth: 160 }}>
          <Typography.Text type="secondary">{t('exercises.editor.fields.attempts')}</Typography.Text>
          <InputNumber<number>
            value={draft.attemptsAllowed}
            precision={0}
            placeholder={t('exercises.editor.fields.attemptsHint')}
            disabled={readOnly}
            style={{ width: '100%' }}
            status={issue('attempts') ? 'error' : undefined}
            onChange={(value) => onChange({ attemptsAllowed: typeof value === 'number' ? value : null })}
          />
          {fieldError('attempts')}
        </label>
        <label style={{ minWidth: 200, flex: 1 }}>
          <Typography.Text type="secondary">{t('exercises.editor.fields.reveal')}</Typography.Text>
          <Select
            value={draft.revealAnswer}
            disabled={readOnly}
            style={{ width: '100%' }}
            options={EXERCISE_REVEALS.map((reveal) => ({ value: reveal, label: t(`exercises.editor.reveals.${reveal}`) }))}
            onChange={(revealAnswer) => onChange({ revealAnswer })}
          />
        </label>
      </Flex>
      <Space>
        <Switch checked={draft.isRequired} disabled={readOnly} onChange={(isRequired) => onChange({ isRequired })} aria-label={t('exercises.editor.fields.required')} />
        <Typography.Text>{t('exercises.editor.fields.required')}</Typography.Text>
      </Space>
    </Flex>
  )
}
