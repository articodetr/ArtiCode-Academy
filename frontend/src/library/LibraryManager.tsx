// «مكتبة المناهج» (MOD-22) — the office's tab of «الفصول الدراسية» (`classes.manage`): the central list of textbooks
// (API-350..356: add by hand, review, link to subjects × grades × a section, publish, archive, delete an unused one),
// the coverage of the school's taught subjects by a published book (API-357 — where no approved book exists, D-R187)
// and the import of a book from an approved source as a draft (API-358/359 — linked to its own grade only). Every
// value is the server's; a write re-reads the three parts.
import { BookOutlined, CloudDownloadOutlined, DeleteOutlined, EditOutlined, LinkOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import { Alert, App, Button, Empty, Flex, Input, Popconfirm, Segmented, Select, Space, Switch, Table, Tag, Tooltip, Typography } from 'antd'
import type { TableColumnsType } from 'antd'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BOOK_STATUSES, changeBookStatus, deleteBook, getCatalog, getCoverage, importCatalogBook, listBooks } from '../api/library'
import type { BookAction, BookStatus, CatalogEntry, CoverageRow, LibraryBook } from '../api/library'
import { useSubjects } from '../courses/useSubjects'
import { useLoad } from '../dashboard/useLoad'
import { useLocalized } from '../i18n/useLocalized'
import { localizedLabel } from '../users/users.format'
import { BookModal } from './BookModal'
import { allowedBookActions } from './library.actions'
import { bookLabel, libraryFailureMessage } from './library.format'
import './library.css'

type Part = 'books' | 'coverage' | 'catalog'

const STATUS_COLORS: Record<BookStatus, string> = { draft: 'gold', published: 'green', archived: 'default' }

export function LibraryManager() {
  const { t } = useTranslation()
  const [part, setPart] = useState<Part>('books')
  // Moved by every write, so the three parts read again.
  const [version, setVersion] = useState(0)
  const changed = () => setVersion((value) => value + 1)

  return (
    <Flex vertical gap={16} className="library-manager">
      <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
        {t('library.intro')}
      </Typography.Paragraph>
      <Segmented<Part>
        value={part}
        onChange={setPart}
        options={[
          { value: 'books', label: t('library.sections.books') },
          { value: 'coverage', label: t('library.sections.coverage') },
          { value: 'catalog', label: t('library.sections.catalog') },
        ]}
      />
      {part === 'books' ? <BooksPart version={version} onChanged={changed} /> : null}
      {part === 'coverage' ? <CoveragePart version={version} /> : null}
      {part === 'catalog' ? <CatalogPart version={version} onChanged={changed} /> : null}
    </Flex>
  )
}

// --- The books ------------------------------------------------------------------------------------------------

function BooksPart({ version, onChanged }: { version: number; onChanged: () => void }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { message } = App.useApp()
  const { subjects } = useSubjects()
  const [status, setStatus] = useState<BookStatus | undefined>(undefined)
  const [subjectId, setSubjectId] = useState<string | undefined>(undefined)
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<{ book: LibraryBook | null; key: number } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const query = { status, subjectId, q: search.trim() || undefined }
  const books = useLoad(`library:books:${version}:${JSON.stringify(query)}`, true, (signal) => listBooks(query, signal))
  const filtered = status !== undefined || subjectId !== undefined || search.trim() !== ''

  const act = async (book: LibraryBook, action: BookAction | 'delete') => {
    setBusy(book.id)
    try {
      if (action === 'delete') await deleteBook(book.id)
      else await changeBookStatus(book.id, action)
      message.success(t('library.saved'))
      onChanged()
    } catch (caught) {
      message.error(libraryFailureMessage(caught, t))
      onChanged()
    } finally {
      setBusy(null)
    }
  }

  const columns: TableColumnsType<LibraryBook> = [
    {
      key: 'title',
      title: t('library.columns.title'),
      render: (_, book) => (
        <Flex vertical gap={2}>
          <Typography.Text strong>
            <bdi dir="auto">{bookLabel(book, language, t)}</bdi>
          </Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {[book.curriculum, book.edition, book.importKey ? t('library.imported') : t('library.addedByHand')].filter(Boolean).join(' · ')}
          </Typography.Text>
        </Flex>
      ),
    },
    {
      key: 'links',
      title: t('library.columns.links'),
      render: (_, book) =>
        book.links.length === 0 ? (
          <Typography.Text type="secondary">{t('library.noLinks')}</Typography.Text>
        ) : (
          <Flex wrap gap={4}>
            {book.links.map((link) => (
              <Tag key={link.id} bordered={false}>
                {localizedLabel(link.subject.name, language)} · {localizedLabel(link.grade.name, language)}
                {link.section ? ` · ${localizedLabel(link.section.name, language)}` : ''}
              </Tag>
            ))}
          </Flex>
        ),
    },
    {
      key: 'source',
      title: t('library.columns.source'),
      render: (_, book) => (
        <Space size={8} wrap>
          {book.fileUrl ? (
            <a href={book.fileUrl} target="_blank" rel="noopener noreferrer">
              <BookOutlined aria-hidden /> {t('library.actions.open')}
            </a>
          ) : null}
          {book.sourceUrl ? (
            <a href={book.sourceUrl} target="_blank" rel="noopener noreferrer">
              <LinkOutlined aria-hidden /> {t('library.actions.openSource')}
            </a>
          ) : null}
        </Space>
      ),
    },
    { key: 'status', title: t('library.columns.status'), render: (_, book) => <Tag color={STATUS_COLORS[book.status]}>{t(`library.status.${book.status}`)}</Tag> },
    { key: 'lessons', title: t('library.columns.lessons'), render: (_, book) => t('library.lessonCount', { count: book.lessonCount }) },
    {
      key: 'actions',
      title: t('library.columns.actions'),
      render: (_, book) => (
        <Space size={4} wrap>
          <Button size="small" icon={<EditOutlined />} onClick={() => setEditing({ book, key: Date.now() })}>
            {t('library.actions.edit')}
          </Button>
          {allowedBookActions(book.status).map((action) =>
            action === 'publish' || action === 'unpublish' || action === 'archive' ? (
              <Popconfirm key={action} title={t(`library.confirm.${action}`)} okText={t(`library.actions.${action}`)} onConfirm={() => act(book, action)}>
                <Button size="small" type={action === 'publish' ? 'primary' : 'default'} loading={busy === book.id}>
                  {t(`library.actions.${action}`)}
                </Button>
              </Popconfirm>
            ) : (
              <Button key={action} size="small" loading={busy === book.id} onClick={() => void act(book, action)}>
                {t(`library.actions.${action}`)}
              </Button>
            ),
          )}
          <Popconfirm title={t('library.confirm.delete')} okText={t('library.actions.delete')} okButtonProps={{ danger: true }} onConfirm={() => act(book, 'delete')} disabled={book.lessonCount > 0}>
            <Tooltip title={book.lessonCount > 0 ? t('library.errors.book_in_use') : undefined}>
              <Button size="small" danger icon={<DeleteOutlined />} disabled={book.lessonCount > 0} aria-label={t('library.actions.delete')} />
            </Tooltip>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  return (
    <Flex vertical gap={12}>
      <Flex gap={8} wrap align="center">
        <Input.Search allowClear placeholder={t('library.filters.search')} aria-label={t('library.filters.search')} onSearch={setSearch} style={{ maxWidth: 280 }} maxLength={100} />
        <Select
          aria-label={t('library.filters.status')}
          value={status ?? ''}
          onChange={(value: string) => setStatus(value === '' ? undefined : (value as BookStatus))}
          options={[{ value: '', label: t('library.filters.allStatuses') }, ...BOOK_STATUSES.map((value) => ({ value, label: t(`library.status.${value}`) }))]}
          style={{ minWidth: 160 }}
        />
        <Select
          aria-label={t('library.filters.subject')}
          value={subjectId ?? ''}
          onChange={(value: string) => setSubjectId(value === '' ? undefined : value)}
          options={[{ value: '', label: t('library.filters.allSubjects') }, ...subjects.map((subject) => ({ value: subject.id, label: localizedLabel(subject.name, language) }))]}
          style={{ minWidth: 180 }}
        />
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing({ book: null, key: Date.now() })}>
          {t('library.actions.add')}
        </Button>
      </Flex>
      {books.error ? <Alert type="error" showIcon title={libraryFailureMessage(books.error, t)} action={<Button size="small" onClick={books.retry}>{t('school.retry')}</Button>} /> : null}
      <Table<LibraryBook>
        rowKey="id"
        size="middle"
        loading={books.loading}
        columns={columns}
        dataSource={books.data?.items ?? []}
        pagination={false}
        scroll={{ x: true }}
        locale={{ emptyText: <Empty description={filtered ? t('library.noMatches') : t('library.empty')} /> }}
      />
      {editing ? (
        <BookModal
          key={editing.key}
          book={editing.book}
          subjects={subjects}
          onSaved={() => {
            setEditing(null)
            onChanged()
          }}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </Flex>
  )
}

// --- The coverage ----------------------------------------------------------------------------------------------

const COVERAGE_COLORS = { covered: 'green', partial: 'orange', missing: 'red' } as const

function CoveragePart({ version }: { version: number }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const coverage = useLoad(`library:coverage:${version}`, true, getCoverage)
  const columns: TableColumnsType<CoverageRow> = [
    { key: 'grade', title: t('library.coverage.columns.grade'), render: (_, row) => localizedLabel(row.grade.name, language) },
    { key: 'subject', title: t('library.coverage.columns.subject'), render: (_, row) => localizedLabel(row.subject.name, language) },
    { key: 'sections', title: t('library.coverage.columns.sections'), render: (_, row) => t('library.coverage.sections', { covered: row.coveredSections, total: row.sections }) },
    { key: 'books', title: t('library.coverage.columns.books'), render: (_, row) => t('library.coverage.books', { published: row.publishedBooks, draft: row.draftBooks }) },
    { key: 'status', title: t('library.coverage.columns.status'), render: (_, row) => <Tag color={COVERAGE_COLORS[row.status]}>{t(`library.coverage.status.${row.status}`)}</Tag> },
    {
      key: 'catalog',
      title: t('library.coverage.columns.catalog'),
      render: (_, row) => (row.catalogBooks > 0 ? t('library.coverage.catalog', { count: row.catalogBooks }) : t('library.coverage.catalogNone')),
    },
  ]
  return (
    <Flex vertical gap={12}>
      <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
        {t('library.coverage.intro')}
      </Typography.Paragraph>
      {coverage.error ? <Alert type="error" showIcon title={libraryFailureMessage(coverage.error, t)} action={<Button size="small" onClick={coverage.retry}>{t('school.retry')}</Button>} /> : null}
      <Table<CoverageRow>
        rowKey={(row) => `${row.grade.id}:${row.subject.id}`}
        size="middle"
        loading={coverage.loading}
        columns={columns}
        dataSource={coverage.data?.items ?? []}
        pagination={false}
        scroll={{ x: true }}
        locale={{ emptyText: <Empty description={t('library.coverage.empty')} /> }}
      />
    </Flex>
  )
}

// --- Import from an approved source ----------------------------------------------------------------------------

function CatalogPart({ version, onChanged }: { version: number; onChanged: () => void }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { message } = App.useApp()
  const { subjects } = useSubjects()
  const catalog = useLoad(`library:catalog:${version}`, true, getCatalog)
  const [onlyMatched, setOnlyMatched] = useState(true)
  // The subjects the office picked per entry; absent = the server's matches.
  const [picked, setPicked] = useState<Record<string, string[]>>({})
  const [importing, setImporting] = useState<string | null>(null)
  const subjectOptions = useMemo(() => subjects.filter((subject) => subject.isActive).map((subject) => ({ value: subject.id, label: localizedLabel(subject.name, language) })), [subjects, language])
  const pickedOf = (entry: CatalogEntry) => picked[entry.key] ?? entry.subjects.flatMap((subject) => (subject.match ? [subject.match.id] : []))
  const items = (catalog.data?.items ?? []).filter((entry) => !onlyMatched || entry.grade.match !== null)

  const importEntry = async (entry: CatalogEntry) => {
    if (!entry.grade.match) return
    const gradeId = entry.grade.match.id
    setImporting(entry.key)
    try {
      await importCatalogBook({ key: entry.key, links: pickedOf(entry).map((subjectId) => ({ subjectId, gradeId })) })
      message.success(t('library.catalog.imported'))
      onChanged()
    } catch (caught) {
      message.error(libraryFailureMessage(caught, t))
      onChanged()
    } finally {
      setImporting(null)
    }
  }

  const columns: TableColumnsType<CatalogEntry> = [
    {
      key: 'title',
      title: t('library.columns.title'),
      render: (_, entry) => (
        <Flex vertical gap={2}>
          <Typography.Text strong>
            <bdi dir="auto">{language === 'en' ? entry.title.en : entry.title.ar}</bdi>
          </Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {entry.pageCount ? t('library.catalog.pages', { count: entry.pageCount }) : t('library.catalog.pagesUnknown')} ·{' '}
            <a href={entry.fileUrl} target="_blank" rel="noopener noreferrer">
              {t('library.catalog.file')}
            </a>
          </Typography.Text>
        </Flex>
      ),
    },
    {
      key: 'grade',
      title: t('library.catalog.grade'),
      render: (_, entry) =>
        entry.grade.match ? (
          localizedLabel(entry.grade.match.name, language)
        ) : (
          <Typography.Text type="warning">{t('library.catalog.noGrade')}</Typography.Text>
        ),
    },
    {
      key: 'subjects',
      title: t('library.catalog.subjects'),
      render: (_, entry) =>
        entry.imported ? (
          entry.subjects.map((subject) => subject.label).join(' · ')
        ) : (
          <Select
            mode="multiple"
            aria-label={`${t('library.catalog.subjects')} — ${entry.title.ar}`}
            placeholder={t('library.catalog.pickSubjects')}
            value={pickedOf(entry)}
            options={subjectOptions}
            disabled={!entry.grade.match}
            onChange={(value: string[]) => setPicked((current) => ({ ...current, [entry.key]: value }))}
            style={{ minWidth: 220 }}
          />
        ),
    },
    {
      key: 'action',
      title: t('library.columns.actions'),
      render: (_, entry) =>
        entry.imported ? (
          <Tag color={STATUS_COLORS[entry.imported.status]}>{t('library.catalog.importedAs', { status: t(`library.status.${entry.imported.status}`) })}</Tag>
        ) : (
          <Button
            size="small"
            type="primary"
            icon={<CloudDownloadOutlined />}
            disabled={!entry.grade.match || pickedOf(entry).length === 0}
            loading={importing === entry.key}
            onClick={() => void importEntry(entry)}
          >
            {t('library.actions.import')}
          </Button>
        ),
    },
  ]

  return (
    <Flex vertical gap={12}>
      <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
        {t('library.catalog.intro')}
      </Typography.Paragraph>
      {(catalog.data?.sources ?? []).map((source) => (
        <Alert
          key={source.key}
          type="info"
          showIcon
          title={
            <a href={source.pageUrl} target="_blank" rel="noopener noreferrer">
              {t('library.catalog.source', { name: language === 'en' ? source.name.en : source.name.ar, date: source.checkedOn })}
            </a>
          }
          description={t('library.catalog.rights', { note: source.rightsNote })}
        />
      ))}
      <Flex gap={8} align="center" justify="space-between" wrap>
        <Space size={6}>
          <Switch size="small" checked={onlyMatched} onChange={setOnlyMatched} aria-label={t('library.catalog.onlyMatchedGrades')} />
          <Typography.Text>{t('library.catalog.onlyMatchedGrades')}</Typography.Text>
        </Space>
        <Button size="small" icon={<ReloadOutlined />} onClick={catalog.retry}>
          {t('library.actions.refresh')}
        </Button>
      </Flex>
      {catalog.error ? <Alert type="error" showIcon title={libraryFailureMessage(catalog.error, t)} /> : null}
      <Table<CatalogEntry> rowKey="key" size="middle" loading={catalog.loading} columns={columns} dataSource={items} pagination={false} scroll={{ x: true }} />
    </Flex>
  )
}
