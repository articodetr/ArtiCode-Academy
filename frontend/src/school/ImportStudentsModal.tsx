// UX-07 (D-R216..D-R218): imports students from an Excel (.xlsx) or CSV file into one section. The file is read in the
// browser (sheetFile.ts), every row is checked and shown first (studentImport.ts); the admin then imports the rows
// that have no problem: each becomes a new student account in the «مدعو» state (API-014 — no password; the invitation
// link is issued later from «المستخدمون», as for any account) and all of them are placed in the section (`placeStudents`, in batches of SCHOOL_STUDENTS_BATCH_MAX).
// A row the server refuses (an e-mail already in use…) is listed with its reason and changes nothing else.
import { DownloadOutlined, InboxOutlined } from '@ant-design/icons'
import { Alert, Button, Modal, Progress, Table, Tag, Typography, Upload } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../api/client'
import { SCHOOL_STUDENTS_BATCH_MAX, placeStudents } from '../api/school'
import type { SchoolSectionDetail } from '../api/school'
import { createUser } from '../api/users'
import type { LocalizedLabel } from '../api/users'
import { useLocalized } from '../i18n/useLocalized'
import { describeUsersFailure, failureMessage } from '../users/users.errors'
import { localizedLabel } from '../users/users.format'
import { SheetFileError, readSheetFile, SHEET_FILE_MAX_BYTES } from './sheetFile'
import { IMPORT_FIELDS, IMPORT_ROWS_MAX, createInputOf, planImport, randomSuffix, templateCsv } from './studentImport'
import type { ImportPlan, ImportRow } from './studentImport'
import { schoolFailureKey } from './school.view'

/** Accounts created at once: quick enough for a class list, gentle on the server. */
const PARALLEL = 3

export interface ImportTarget {
  id: string
  name: LocalizedLabel
  grade: { name: LocalizedLabel }
}

interface ImportStudentsModalProps {
  section: ImportTarget
  onClose: () => void
  /** After an import that changed something: the section as the last placement answered (null when none was placed). */
  onImported: (section: SchoolSectionDetail | null) => void
}

interface Failure {
  line: number
  name: string
  reason: string
}

interface Outcome {
  created: number
  placed: number
  failures: Failure[]
  /** The accounts were created but placing them failed: they wait in «المستخدمون» to be placed by hand. */
  placementError: string | null
}

export function ImportStudentsModal({ section, onClose, onImported }: ImportStudentsModalProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const [fileName, setFileName] = useState<string | null>(null)
  const [plan, setPlan] = useState<ImportPlan | null>(null)
  const [readError, setReadError] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const [done, setDone] = useState(0)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const target = `${localizedLabel(section.grade.name, language)} — ${localizedLabel(section.name, language)}`
  const ready = plan && !plan.missingName ? plan.rows.filter((row) => row.problems.length === 0) : []
  const withProblems = plan ? plan.rows.filter((row) => row.problems.length > 0) : []

  const read = async (file: File) => {
    setReadError(null)
    setPlan(null)
    setOutcome(null)
    setFileName(file.name)
    try {
      setPlan(planImport(await readSheetFile(file)))
    } catch (caught) {
      setReadError(t(`school.import.fileErrors.${caught instanceof SheetFileError ? caught.reason : 'unreadable'}`, { mb: SHEET_FILE_MAX_BYTES / 1024 / 1024 }))
    }
  }

  const downloadTemplate = () => {
    const names = Object.fromEntries(IMPORT_FIELDS.map((field) => [field, t(`school.import.fields.${field}`)])) as Record<(typeof IMPORT_FIELDS)[number], string>
    const url = URL.createObjectURL(new Blob([templateCsv(names)], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'students.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  /** One account; a generated username that is taken is drawn again once. */
  const createOne = async (row: ImportRow): Promise<string> => {
    try {
      return (await createUser(createInputOf(row))).id
    } catch (caught) {
      if (row.generatedUsername && caught instanceof ApiError && caught.code === 'username_in_use') {
        const retry = { ...row, values: { ...row.values, username: `student-${randomSuffix()}` } }
        return (await createUser(createInputOf(retry))).id
      }
      throw caught
    }
  }

  const run = async () => {
    setRunning(true)
    setDone(0)
    const created: string[] = []
    const failures: Failure[] = []
    let next = 0
    const worker = async () => {
      while (next < ready.length) {
        const row = ready[next]!
        next += 1
        try {
          created.push(await createOne(row))
        } catch (caught) {
          failures.push({ line: row.line, name: row.values.fullName, reason: failureMessage(t, describeUsersFailure(caught)) })
        }
        setDone((value) => value + 1)
      }
    }
    await Promise.all(Array.from({ length: Math.min(PARALLEL, ready.length) }, worker))
    let placed = 0
    let placementError: string | null = null
    let last: SchoolSectionDetail | null = null
    for (let at = 0; at < created.length; at += SCHOOL_STUDENTS_BATCH_MAX) {
      const batch = created.slice(at, at + SCHOOL_STUDENTS_BATCH_MAX)
      try {
        last = await placeStudents(section.id, batch)
        placed += batch.length
      } catch (caught) {
        placementError = t(schoolFailureKey(caught))
        break
      }
    }
    failures.sort((a, b) => a.line - b.line)
    setOutcome({ created: created.length, placed, failures, placementError })
    setRunning(false)
    if (created.length > 0) onImported(last)
  }

  const problemTags = (row: ImportRow) =>
    row.problems.map((problem) => (
      <Tag key={problem} color="red">
        {t(`school.import.problems.${problem}`)}
      </Tag>
    ))

  let body
  if (outcome) {
    body = (
      <>
        <Alert
          type={outcome.failures.length === 0 && !outcome.placementError ? 'success' : 'warning'}
          showIcon
          title={t('school.import.result', { created: outcome.created, placed: outcome.placed })}
          description={t('school.import.resultHint')}
          style={{ marginBottom: 12 }}
        />
        {outcome.placementError ? <Alert type="error" showIcon title={t('school.import.placementFailed', { message: outcome.placementError })} style={{ marginBottom: 12 }} /> : null}
        {outcome.failures.length > 0 ? (
          <Table<Failure>
            size="small"
            rowKey="line"
            dataSource={outcome.failures}
            pagination={outcome.failures.length > 10 ? { pageSize: 10, showSizeChanger: false } : false}
            columns={[
              { title: t('school.import.line'), dataIndex: 'line', width: 70 },
              { title: t('school.import.fields.fullName'), key: 'name', render: (_, row) => <bdi>{row.name}</bdi> },
              { title: t('school.import.reason'), dataIndex: 'reason' },
            ]}
          />
        ) : null}
      </>
    )
  } else if (running) {
    body = (
      <div aria-live="polite">
        <Typography.Paragraph>{t('school.import.running', { done, total: ready.length })}</Typography.Paragraph>
        <Progress percent={ready.length === 0 ? 100 : Math.round((done / ready.length) * 100)} />
      </div>
    )
  } else {
    body = (
      <>
        <Typography.Paragraph type="secondary">{t('school.import.hint', { max: IMPORT_ROWS_MAX })}</Typography.Paragraph>
        <Button icon={<DownloadOutlined />} onClick={downloadTemplate} style={{ marginBottom: 12 }}>
          {t('school.import.template')}
        </Button>
        <Upload.Dragger
          accept=".xlsx,.csv,.txt"
          multiple={false}
          showUploadList={false}
          beforeUpload={(file) => {
            void read(file)
            return false
          }}
        >
          <p className="ant-upload-drag-icon">
            <InboxOutlined />
          </p>
          <p className="ant-upload-text">{fileName ?? t('school.import.drop')}</p>
          <p className="ant-upload-hint">{t('school.import.dropHint')}</p>
        </Upload.Dragger>
        {readError ? <Alert type="error" showIcon title={readError} style={{ marginTop: 12 }} /> : null}
        {plan?.missingName ? <Alert type="error" showIcon title={t('school.import.missingName')} style={{ marginTop: 12 }} /> : null}
        {plan && !plan.missingName ? (
          <div style={{ marginTop: 12 }} data-testid="import-preview">
            <Typography.Paragraph strong>{t('school.import.summary', { ready: ready.length, problems: withProblems.length })}</Typography.Paragraph>
            {plan.truncated ? <Alert type="warning" showIcon title={t('school.import.truncated', { max: IMPORT_ROWS_MAX })} style={{ marginBottom: 8 }} /> : null}
            <Table<ImportRow>
              size="small"
              rowKey="line"
              dataSource={plan.rows}
              scroll={{ x: true }}
              pagination={plan.rows.length > 10 ? { pageSize: 10, showSizeChanger: false } : false}
              rowClassName={(row) => (row.problems.length > 0 ? 'school-import__bad' : '')}
              columns={[
                { title: t('school.import.line'), dataIndex: 'line', width: 60 },
                { title: t('school.import.fields.fullName'), key: 'fullName', render: (_, row) => <bdi>{row.values.fullName || '—'}</bdi> },
                {
                  title: t('school.import.account'),
                  key: 'account',
                  render: (_, row) => (
                    <bdi dir="ltr">
                      {row.values.email || row.values.username}
                      {row.generatedUsername ? <Typography.Text type="secondary"> ({t('school.import.generated')})</Typography.Text> : null}
                    </bdi>
                  ),
                },
                { title: t('school.import.fields.studentNumber'), key: 'number', render: (_, row) => <bdi dir="ltr">{row.values.studentNumber || '—'}</bdi> },
                { title: t('school.import.status'), key: 'status', render: (_, row) => (row.problems.length > 0 ? problemTags(row) : <Tag color="green">{t('school.import.ok')}</Tag>) },
              ]}
            />
          </div>
        ) : null}
      </>
    )
  }

  return (
    <Modal
      open
      width={820}
      title={t('school.import.title', { name: target })}
      closable={!running}
      mask={{ closable: false }}
      keyboard={!running}
      onCancel={running ? undefined : onClose}
      footer={
        outcome ? (
          <Button type="primary" onClick={onClose}>
            {t('school.import.close')}
          </Button>
        ) : (
          [
            <Button key="cancel" disabled={running} onClick={onClose}>
              {t('common.cancel')}
            </Button>,
            <Button key="import" type="primary" loading={running} disabled={ready.length === 0} onClick={() => void run()}>
              {t('school.import.submit', { n: ready.length })}
            </Button>,
          ]
        )
      }
    >
      {body}
    </Modal>
  )
}
