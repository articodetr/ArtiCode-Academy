// «كتب الدرس» (MOD-22, D-R185) — the authors of a school subject's lesson pick the published books of their subject in
// their grade (API-360), with the unit or chapter and the pages, and whether students see each, saved as ONE complete
// list (API-361). The lesson's own content is never touched. A book the lesson already had keeps its row even after
// the office unpublished or unlinked it (the server accepts it again); a new row offers the available books only.
// Mounted per session (KI-049).
// TSK-090 (local): each row also carries the teacher's reading instructions for students (≤ 1,000 characters, blank =
// none) and a «معاينة» that opens the reader exactly as a student will see it (BookReader).
import { DeleteOutlined, EyeOutlined, PlusOutlined } from '@ant-design/icons'
import { Alert, App, Button, Flex, Input, InputNumber, Modal, Select, Skeleton, Space, Switch, Tag, Typography } from 'antd'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { CurriculumItem } from '../api/curriculum'
import { BOOK_PAGES_MAX, getCourseBooks, LESSON_BOOK_INSTRUCTIONS_MAX, LESSON_BOOKS_MAX, replaceLessonBooks } from '../api/library'
import type { CourseBooks, LessonBook, LessonBookInput } from '../api/library'
import type { LocalizedLabel } from '../api/users'
import { useLocalized } from '../i18n/useLocalized'
import { BookReader } from './BookReader'
import type { ReaderBook } from './BookReader'
import { bookLabel, lessonPagesProblem, libraryFailureMessage } from './library.format'
import './library.css'

interface Row {
  key: number
  bookId: string | undefined
  unit: string
  pageFrom: number | null
  pageTo: number | null
  visibleToLearners: boolean
  instructions: string
}

const UNIT_MAX = 200

let rowSequence = 0
const nextKey = () => {
  rowSequence += 1
  return rowSequence
}

function rowsOf(books: readonly LessonBook[]): Row[] {
  return books.map((book) => ({
    key: nextKey(),
    bookId: book.bookId,
    unit: book.unit ?? '',
    pageFrom: book.pageFrom,
    pageTo: book.pageTo,
    visibleToLearners: book.visibleToLearners,
    instructions: book.instructions ?? '',
  }))
}

function inputOf(row: Row): LessonBookInput {
  const unit = row.unit.trim()
  const instructions = row.instructions.trim()
  return {
    bookId: row.bookId!,
    unit: unit === '' ? null : unit,
    pageFrom: row.pageFrom,
    pageTo: row.pageTo,
    visibleToLearners: row.visibleToLearners,
    instructions: instructions === '' ? null : instructions,
  }
}

export interface LessonBooksModalProps {
  courseId: string
  item: CurriculumItem
  title: string
  onSaved: (books: LessonBook[]) => void
  onClose: () => void
}

export function LessonBooksModal({ courseId, item, title, onSaved, onClose }: LessonBooksModalProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { message } = App.useApp()
  const current = useMemo(() => item.books ?? [], [item.books])
  const [rows, setRows] = useState<Row[]>(() => rowsOf(current))
  const [available, setAvailable] = useState<CourseBooks | null>(null)
  const [loadError, setLoadError] = useState<unknown>(null)
  const [saving, setSaving] = useState(false)
  const [showErrors, setShowErrors] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [previewing, setPreviewing] = useState<ReaderBook | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    getCourseBooks(courseId, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setAvailable(result)
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) setLoadError(caught)
      })
    return () => controller.abort()
  }, [courseId])

  // The available books, then the lesson's own that are no longer offered (kept for its rows only).
  const options = useMemo(() => {
    const offered = (available?.books ?? []).map((book) => ({ value: book.id, label: bookLabel(book, language, t) }))
    const offeredIds = new Set(offered.map((option) => option.value))
    const kept = current
      .filter((book) => !offeredIds.has(book.bookId))
      .filter((book, index, list) => list.findIndex((other) => other.bookId === book.bookId) === index)
      .map((book) => ({ value: book.bookId, label: `${bookLabel(book, language, t)} — ${t('library.lessonBooks.notPublished')}` }))
    return [...offered, ...kept]
  }, [available, current, language, t])
  const pageCountOf = useMemo(() => new Map((available?.books ?? []).map((book) => [book.id, book.pageCount])), [available])
  const statusOf = useMemo(() => new Map(current.map((book) => [book.bookId, book.status])), [current])
  // What the reader needs of a book: the offered books first, then the lesson's own.
  const bookOf = useMemo(() => {
    const books = new Map<string, { title: LocalizedLabel; part: number | null; url: string | null }>()
    for (const book of current) books.set(book.bookId, { title: book.title, part: book.part, url: book.url })
    for (const book of available?.books ?? []) books.set(book.id, { title: book.title, part: book.part, url: book.url })
    return books
  }, [available, current])
  const readerBookOf = (row: Row): ReaderBook | null => {
    const book = row.bookId ? bookOf.get(row.bookId) : undefined
    if (!book) return null
    const instructions = row.instructions.trim()
    const unit = row.unit.trim()
    return { ...book, unit: unit === '' ? null : unit, pageFrom: row.pageFrom, pageTo: row.pageTo, instructions: instructions === '' ? null : instructions }
  }

  const update = (key: number, patch: Partial<Row>) => setRows((list) => list.map((row) => (row.key === key ? { ...row, ...patch } : row)))
  const problemOf = (row: Row): string | null => {
    if (!row.bookId) return t('library.form.required')
    const pages = lessonPagesProblem(row.pageFrom, row.pageTo)
    if (pages) return t(`library.lessonBooks.${pages}`)
    if (row.instructions.trim().length > LESSON_BOOK_INSTRUCTIONS_MAX) return t('library.lessonBooks.instructionsTooLong', { max: LESSON_BOOK_INSTRUCTIONS_MAX })
    return null
  }

  const save = async () => {
    setShowErrors(true)
    if (rows.some((row) => problemOf(row) !== null)) return
    setSaving(true)
    setFailure(null)
    try {
      const result = await replaceLessonBooks(courseId, item.id, rows.map(inputOf))
      message.success(t('library.lessonBooks.saved'))
      onSaved(result.books)
    } catch (caught) {
      setFailure(libraryFailureMessage(caught, t))
    } finally {
      setSaving(false)
    }
  }

  const body = () => {
    if (loadError) return <Alert type="error" showIcon title={libraryFailureMessage(loadError, t)} />
    if (!available) return <Skeleton active paragraph={{ rows: 3 }} />
    if (available.school === null) return <Alert type="info" showIcon title={t('library.lessonBooks.noSchool')} />
    return (
      <Flex vertical gap={12}>
        <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
          {t('library.lessonBooks.intro')}
        </Typography.Paragraph>
        {available.books.length === 0 && current.length === 0 ? <Alert type="warning" showIcon title={t('library.lessonBooks.noBooks')} /> : null}
        {rows.map((row, index) => {
          const problem = showErrors ? problemOf(row) : null
          const pageMax = (row.bookId ? pageCountOf.get(row.bookId) : null) ?? BOOK_PAGES_MAX
          const status = row.bookId ? statusOf.get(row.bookId) : undefined
          return (
            <div key={row.key} className="library-lesson-book" data-testid="lesson-book-row">
              <Flex vertical gap={8}>
                <Flex gap={8} align="center" wrap>
                  <Select
                    aria-label={t('library.lessonBooks.book')}
                    placeholder={t('library.lessonBooks.book')}
                    value={row.bookId}
                    options={options}
                    onChange={(value: string) => update(row.key, { bookId: value })}
                    style={{ flex: '1 1 260px', minWidth: 0 }}
                    status={problem && !row.bookId ? 'error' : undefined}
                  />
                  {status && status !== 'published' ? <Tag color="orange">{t('library.lessonBooks.notPublished')}</Tag> : null}
                  <Button size="small" danger icon={<DeleteOutlined />} aria-label={`${t('library.lessonBooks.remove')} ${index + 1}`} onClick={() => setRows((list) => list.filter((other) => other.key !== row.key))} />
                </Flex>
                <Flex gap={8} align="center" wrap>
                  <Input
                    aria-label={t('library.lessonBooks.unit')}
                    placeholder={t('library.lessonBooks.unit')}
                    value={row.unit}
                    maxLength={UNIT_MAX}
                    onChange={(event) => update(row.key, { unit: event.target.value })}
                    style={{ flex: '1 1 200px', minWidth: 0 }}
                  />
                  <InputNumber
                    aria-label={t('library.lessonBooks.pageFrom')}
                    placeholder={t('library.lessonBooks.pageFrom')}
                    min={1}
                    max={pageMax}
                    precision={0}
                    value={row.pageFrom}
                    onChange={(value) => update(row.key, { pageFrom: typeof value === 'number' ? value : null })}
                  />
                  <InputNumber
                    aria-label={t('library.lessonBooks.pageTo')}
                    placeholder={t('library.lessonBooks.pageTo')}
                    min={1}
                    max={pageMax}
                    precision={0}
                    value={row.pageTo}
                    onChange={(value) => update(row.key, { pageTo: typeof value === 'number' ? value : null })}
                  />
                  <Space size={6}>
                    <Switch size="small" checked={row.visibleToLearners} onChange={(checked) => update(row.key, { visibleToLearners: checked })} aria-label={t('library.lessonBooks.visible')} />
                    <Typography.Text>{row.visibleToLearners ? t('library.lessonBooks.visible') : t('library.lessonBooks.teacherOnly')}</Typography.Text>
                  </Space>
                </Flex>
                <Input.TextArea
                  aria-label={t('library.lessonBooks.instructions')}
                  placeholder={t('library.lessonBooks.instructionsPlaceholder')}
                  value={row.instructions}
                  maxLength={LESSON_BOOK_INSTRUCTIONS_MAX}
                  showCount
                  autoSize={{ minRows: 2, maxRows: 6 }}
                  onChange={(event) => update(row.key, { instructions: event.target.value })}
                />
                <Button
                  size="small"
                  icon={<EyeOutlined aria-hidden />}
                  style={{ alignSelf: 'flex-start' }}
                  disabled={!row.bookId}
                  title={row.bookId ? undefined : t('library.lessonBooks.previewUnavailable')}
                  aria-label={`${t('library.lessonBooks.preview')} ${index + 1}`}
                  onClick={() => setPreviewing(readerBookOf(row))}
                >
                  {t('library.lessonBooks.preview')}
                </Button>
                {problem ? <Typography.Text type="danger">{problem}</Typography.Text> : null}
              </Flex>
            </div>
          )
        })}
        <Button
          type="dashed"
          icon={<PlusOutlined />}
          style={{ alignSelf: 'flex-start' }}
          disabled={rows.length >= LESSON_BOOKS_MAX || options.length === 0}
          onClick={() => setRows((list) => [...list, { key: nextKey(), bookId: undefined, unit: '', pageFrom: null, pageTo: null, visibleToLearners: true, instructions: '' }])}
        >
          {t('library.lessonBooks.add')}
        </Button>
        {failure ? <Alert type="error" showIcon title={failure} /> : null}
      </Flex>
    )
  }

  return (
    <Modal
      open
      title={`${t('library.lessonBooks.title')} — ${title}`}
      onCancel={onClose}
      width={720}
      destroyOnHidden
      footer={[
        <Button key="cancel" onClick={onClose}>
          {t('library.lessonBooks.cancel')}
        </Button>,
        <Button key="save" type="primary" loading={saving} disabled={!available || available.school === null} onClick={() => void save()}>
          {t('library.lessonBooks.save')}
        </Button>,
      ]}
    >
      {body()}
      {previewing ? <BookReader book={previewing} preview onClose={() => setPreviewing(null)} /> : null}
    </Modal>
  )
}
