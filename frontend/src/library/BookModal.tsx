// Add a book by hand or review one (MOD-22, API-351/353/356): its title, part, edition, curriculum, source (name, page,
// file — https links, never a copy, D-R181), page count, rights and review notes, and the subjects × grades (× one
// section) that use it. A new book is a draft. Editing sends the smallest PATCH and, when the links changed, their
// complete list. Mounted per session (KI-049).
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import { Alert, App, Button, Col, Flex, Form, Input, InputNumber, Modal, Row, Select, Typography } from 'antd'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BOOK_LINKS_MAX, BOOK_PAGES_MAX, BOOK_PARTS_MAX, BOOK_TEXT_MAX, BOOK_URL_MAX, createBook, replaceBookLinks, updateBook } from '../api/library'
import type { BookFieldsInput, BookLinkInput, LibraryBook, UpdateBookInput } from '../api/library'
import { getGrade, listGrades } from '../api/school'
import type { SchoolGrade, SchoolSection } from '../api/school'
import type { Subject } from '../api/subjects'
import { useLocalized } from '../i18n/useLocalized'
import { localizedLabel } from '../users/users.format'
import { isHttpsLink, libraryFailureMessage } from './library.format'

interface Values {
  titleAr: string
  titleEn?: string
  part?: number | null
  edition?: string
  curriculum?: string
  sourceName?: string
  sourceUrl?: string
  fileUrl?: string
  pageCount?: number | null
  rightsNote?: string
  notes?: string
}

interface LinkRow {
  key: number
  subjectId: string | undefined
  gradeId: string | undefined
  sectionId: string | null
}

const TEXT_FIELDS = ['edition', 'curriculum', 'sourceName', 'sourceUrl', 'fileUrl', 'rightsNote', 'notes'] as const
const NUMBER_FIELDS = ['part', 'pageCount'] as const

let linkSequence = 0
const nextKey = () => {
  linkSequence += 1
  return linkSequence
}

const blankToNull = (value: string | undefined) => {
  const trimmed = (value ?? '').trim()
  return trimmed === '' ? null : trimmed
}

function fieldsOf(values: Values): BookFieldsInput {
  const out: BookFieldsInput = {}
  for (const field of TEXT_FIELDS) out[field] = blankToNull(values[field])
  for (const field of NUMBER_FIELDS) out[field] = typeof values[field] === 'number' ? values[field] : null
  return out
}

function linkKey(link: { subjectId: string; gradeId: string; sectionId: string | null }) {
  return `${link.subjectId}|${link.gradeId}|${link.sectionId ?? '*'}`
}

export interface BookModalProps {
  /** null = a new book. */
  book: LibraryBook | null
  subjects: readonly Subject[]
  onSaved: (book: LibraryBook) => void
  onClose: () => void
}

export function BookModal({ book, subjects, onSaved, onClose }: BookModalProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { message } = App.useApp()
  const [form] = Form.useForm<Values>()
  const [grades, setGrades] = useState<SchoolGrade[]>([])
  const [sections, setSections] = useState<Record<string, SchoolSection[]>>({})
  const [links, setLinks] = useState<LinkRow[]>(() =>
    (book?.links ?? []).map((link) => ({ key: nextKey(), subjectId: link.subject.id, gradeId: link.grade.id, sectionId: link.section?.id ?? null })),
  )
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [showLinkErrors, setShowLinkErrors] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    listGrades(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setGrades(result.items)
      })
      .catch(() => undefined)
    return () => controller.abort()
  }, [])

  // The sections of every grade a link names, read once per grade.
  const gradeIds = useMemo(() => [...new Set(links.flatMap((link) => (link.gradeId ? [link.gradeId] : [])))], [links])
  useEffect(() => {
    const missing = gradeIds.filter((id) => !(id in sections))
    if (missing.length === 0) return
    const controller = new AbortController()
    for (const gradeId of missing) {
      getGrade(gradeId, controller.signal)
        .then((detail) => {
          if (!controller.signal.aborted) setSections((current) => ({ ...current, [gradeId]: detail.sections }))
        })
        .catch(() => undefined)
    }
    return () => controller.abort()
  }, [gradeIds, sections])

  const subjectOptions = subjects.map((subject) => ({ value: subject.id, label: localizedLabel(subject.name, language) }))
  const gradeOptions = grades.map((grade) => ({ value: grade.id, label: localizedLabel(grade.name, language) }))
  const updateLink = (key: number, patch: Partial<LinkRow>) => setLinks((list) => list.map((row) => (row.key === key ? { ...row, ...patch } : row)))
  const linkProblem = (row: LinkRow) => (!row.subjectId || !row.gradeId ? t('library.form.required') : null)
  const duplicateKeys = (() => {
    const seen = new Set<string>()
    const dup = new Set<string>()
    for (const row of links) {
      if (!row.subjectId || !row.gradeId) continue
      const key = linkKey({ subjectId: row.subjectId, gradeId: row.gradeId, sectionId: row.sectionId })
      if (seen.has(key)) dup.add(key)
      seen.add(key)
    }
    return dup
  })()

  const initialValues: Values = book
    ? {
        titleAr: book.title.ar,
        titleEn: book.title.en ?? '',
        part: book.part,
        edition: book.edition ?? '',
        curriculum: book.curriculum ?? '',
        sourceName: book.sourceName ?? '',
        sourceUrl: book.sourceUrl ?? '',
        fileUrl: book.fileUrl ?? '',
        pageCount: book.pageCount,
        rightsNote: book.rightsNote ?? '',
        notes: book.notes ?? '',
      }
    : { titleAr: '' }

  const submit = async (values: Values) => {
    setShowLinkErrors(true)
    if (links.some((row) => linkProblem(row) !== null) || duplicateKeys.size > 0) return
    const requested: BookLinkInput[] = links.map((row) => ({ subjectId: row.subjectId!, gradeId: row.gradeId!, sectionId: row.sectionId }))
    const titleEn = blankToNull(values.titleEn)
    const title = { ar: values.titleAr.trim(), ...(titleEn ? { en: titleEn } : {}) }
    setSaving(true)
    setFailure(null)
    try {
      if (!book) {
        onSaved(await createBook({ title, ...fieldsOf(values), links: requested }))
        message.success(t('library.saved'))
        return
      }
      // The smallest PATCH: only what differs from the stored book; the title as a whole.
      const fields = fieldsOf(values)
      const patch: UpdateBookInput = {}
      if (title.ar !== book.title.ar || (title.en ?? null) !== (book.title.en ?? null)) patch.title = { ...title, ...(book.title.tr ? { tr: book.title.tr } : {}) }
      for (const field of [...TEXT_FIELDS, ...NUMBER_FIELDS]) {
        if (fields[field] !== book[field]) (patch as Record<string, unknown>)[field] = fields[field]
      }
      let saved = book
      if (Object.keys(patch).length > 0) saved = await updateBook(book.id, patch)
      const stored = new Set(book.links.map((link) => linkKey({ subjectId: link.subject.id, gradeId: link.grade.id, sectionId: link.section?.id ?? null })))
      const wanted = new Set(requested.map((link) => linkKey({ subjectId: link.subjectId, gradeId: link.gradeId, sectionId: link.sectionId ?? null })))
      if (stored.size !== wanted.size || [...wanted].some((key) => !stored.has(key))) saved = await replaceBookLinks(book.id, requested)
      message.success(t('library.saved'))
      onSaved(saved)
    } catch (caught) {
      setFailure(libraryFailureMessage(caught, t))
    } finally {
      setSaving(false)
    }
  }

  const httpsRule = { validator: (_: unknown, value: string | undefined) => (!value || !value.trim() || isHttpsLink(value.trim()) ? Promise.resolve() : Promise.reject(new Error(t('library.form.httpsOnly')))) }
  const text = (name: keyof Values, label: string, max: number, extra: object = {}, ltr = false) => (
    <Form.Item name={name} label={label} rules={[{ max, message: t('library.form.tooLong', { max }) }]} {...extra}>
      <Input maxLength={max} dir={ltr ? 'ltr' : undefined} />
    </Form.Item>
  )

  return (
    <Modal
      open
      title={book ? t('library.form.editTitle') : t('library.form.createTitle')}
      onCancel={onClose}
      width={760}
      destroyOnHidden
      footer={[
        <Button key="cancel" onClick={onClose}>
          {t('library.form.cancel')}
        </Button>,
        <Button key="save" type="primary" loading={saving} onClick={() => form.submit()}>
          {t('library.form.save')}
        </Button>,
      ]}
    >
      <Form form={form} layout="vertical" initialValues={initialValues} onFinish={(values) => void submit(values)}>
        <Row gutter={12}>
          <Col xs={24} md={12}>
            <Form.Item
              name="titleAr"
              label={t('library.form.titleAr')}
              rules={[
                { required: true, whitespace: true, message: t('library.form.required') },
                { max: 200, message: t('library.form.tooLong', { max: 200 }) },
              ]}
            >
              <Input maxLength={200} />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            {text('titleEn', t('library.form.titleEn'), 200, {}, true)}
          </Col>
          <Col xs={12} md={6}>
            <Form.Item name="part" label={t('library.form.part')} rules={[{ type: 'integer', min: 1, max: BOOK_PARTS_MAX, message: t('library.form.integerRange', { min: 1, max: BOOK_PARTS_MAX }) }]}>
              <InputNumber min={1} max={BOOK_PARTS_MAX} precision={0} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col xs={12} md={6}>
            <Form.Item name="pageCount" label={t('library.form.pageCount')} rules={[{ type: 'integer', min: 1, max: BOOK_PAGES_MAX, message: t('library.form.integerRange', { min: 1, max: BOOK_PAGES_MAX }) }]}>
              <InputNumber min={1} max={BOOK_PAGES_MAX} precision={0} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            {text('edition', t('library.form.edition'), 100)}
          </Col>
          <Col xs={24} md={12}>
            {text('curriculum', t('library.form.curriculum'), 100, { extra: t('library.form.curriculumHint') })}
          </Col>
          <Col xs={24} md={12}>
            {text('sourceName', t('library.form.sourceName'), 200)}
          </Col>
          <Col xs={24}>
            <Form.Item name="sourceUrl" label={t('library.form.sourceUrl')} rules={[httpsRule, { max: BOOK_URL_MAX, message: t('library.form.tooLong', { max: BOOK_URL_MAX }) }]}>
              <Input dir="ltr" maxLength={BOOK_URL_MAX} placeholder="https://" />
            </Form.Item>
          </Col>
          <Col xs={24}>
            <Form.Item
              name="fileUrl"
              label={t('library.form.fileUrl')}
              extra={t('library.form.fileUrlHint')}
              rules={[httpsRule, { max: BOOK_URL_MAX, message: t('library.form.tooLong', { max: BOOK_URL_MAX }) }]}
            >
              <Input dir="ltr" maxLength={BOOK_URL_MAX} placeholder="https://" />
            </Form.Item>
          </Col>
          <Col xs={24}>
            <Form.Item name="rightsNote" label={t('library.form.rightsNote')} extra={t('library.form.rightsHint')} rules={[{ max: BOOK_TEXT_MAX, message: t('library.form.tooLong', { max: BOOK_TEXT_MAX }) }]}>
              <Input.TextArea rows={2} maxLength={BOOK_TEXT_MAX} />
            </Form.Item>
          </Col>
          <Col xs={24}>
            <Form.Item name="notes" label={t('library.form.notes')} rules={[{ max: BOOK_TEXT_MAX, message: t('library.form.tooLong', { max: BOOK_TEXT_MAX }) }]}>
              <Input.TextArea rows={2} maxLength={BOOK_TEXT_MAX} />
            </Form.Item>
          </Col>
        </Row>
      </Form>

      <Typography.Title level={5}>{t('library.form.links')}</Typography.Title>
      <Typography.Paragraph type="secondary">{t('library.form.linksHint')}</Typography.Paragraph>
      <Flex vertical gap={8}>
        {links.map((row, index) => {
          const problem = showLinkErrors ? linkProblem(row) : null
          const duplicate = row.subjectId && row.gradeId && duplicateKeys.has(linkKey({ subjectId: row.subjectId, gradeId: row.gradeId, sectionId: row.sectionId }))
          const sectionOptions = [
            { value: '', label: t('library.form.allSections') },
            ...(row.gradeId ? (sections[row.gradeId] ?? []) : []).map((section) => ({ value: section.id, label: localizedLabel(section.name, language) })),
          ]
          return (
            <div key={row.key} data-testid="book-link-row">
              <Flex gap={8} wrap align="center">
                <Select
                  aria-label={`${t('library.form.subject')} ${index + 1}`}
                  placeholder={t('library.form.subject')}
                  value={row.subjectId}
                  options={subjectOptions}
                  onChange={(value: string) => updateLink(row.key, { subjectId: value })}
                  status={problem && !row.subjectId ? 'error' : undefined}
                  showSearch={{ optionFilterProp: 'label' }}
                  style={{ flex: '1 1 180px', minWidth: 0 }}
                />
                <Select
                  aria-label={`${t('library.form.grade')} ${index + 1}`}
                  placeholder={t('library.form.grade')}
                  value={row.gradeId}
                  options={gradeOptions}
                  onChange={(value: string) => updateLink(row.key, { gradeId: value, sectionId: null })}
                  status={problem && !row.gradeId ? 'error' : undefined}
                  style={{ flex: '1 1 160px', minWidth: 0 }}
                />
                <Select
                  aria-label={`${t('library.form.section')} ${index + 1}`}
                  value={row.sectionId ?? ''}
                  options={sectionOptions}
                  disabled={!row.gradeId}
                  onChange={(value: string) => updateLink(row.key, { sectionId: value === '' ? null : value })}
                  style={{ flex: '1 1 140px', minWidth: 0 }}
                />
                <Button danger size="small" icon={<DeleteOutlined />} aria-label={`${t('library.form.removeLink')} ${index + 1}`} onClick={() => setLinks((list) => list.filter((other) => other.key !== row.key))} />
              </Flex>
              {problem ? <Typography.Text type="danger">{problem}</Typography.Text> : null}
              {duplicate ? <Typography.Text type="danger">{t('library.errors.links_invalid')}</Typography.Text> : null}
            </div>
          )
        })}
        <Button
          type="dashed"
          icon={<PlusOutlined />}
          style={{ alignSelf: 'flex-start' }}
          disabled={links.length >= BOOK_LINKS_MAX}
          onClick={() => setLinks((list) => [...list, { key: nextKey(), subjectId: undefined, gradeId: undefined, sectionId: null }])}
        >
          {t('library.form.addLink')}
        </Button>
        {failure ? <Alert type="error" showIcon title={failure} /> : null}
      </Flex>
    </Modal>
  )
}
