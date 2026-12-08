// The five tabs of a section's page (MOD-21): overview, students, subjects, teachers and grades. Every number and name
// is the server's answer; a write hands its answer back to the page (`onChanged`) or asks it to read the section again
// (`onReload`). The server is the boundary — a missing key only hides a button or words why a tab is empty.
import { NextStepEmpty } from '../common/NextStepEmpty'
import { ArrowUpOutlined, CheckCircleOutlined, DeleteOutlined, FileExcelOutlined, FileSearchOutlined, FolderOpenOutlined, PauseCircleOutlined, PlusOutlined, SwapOutlined, TeamOutlined, UserAddOutlined, UserSwitchOutlined } from '@ant-design/icons'
import { Alert, App, Button, Card, Descriptions, Flex, Popconfirm, Skeleton, Space, Table, Tag, Typography } from 'antd'
import type { TableProps } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { getSectionResults, promoteStudents, removeSectionSubject, removeStudent, setSectionSubjectActive } from '../api/school'
import type { SchoolSectionDetail, SectionMember, SectionResultCell, SectionResults, SectionSubject } from '../api/school'
import { useAuth } from '../auth/auth-context'
import { StatusTag } from '../components/StatusTag'
import { useSubjects } from '../courses/useSubjects'
import { useLoad } from '../dashboard/useLoad'
import { useLocalized } from '../i18n/useLocalized'
import { displayNameOf, formatDateTime, localizedLabel } from '../users/users.format'
import { AddStudentsModal, AddSubjectModal, TeacherModal, TransferModal } from './SchoolPeopleModals'
import { ImportStudentsModal } from './ImportStudentsModal'
import { Count, LoadFailure } from './SchoolParts'
import { markText, schoolFailureKey, subjectPagePath, teachersOf, transcriptPath, withoutTeacher } from './school.view'

interface TabProps {
  section: SchoolSectionDetail
  /** The section and its grade are active: it takes new students and subjects. */
  open: boolean
  onChanged: (section: SchoolSectionDetail) => void
  onReload: () => void
}

function TeacherName({ link }: { link: SectionSubject }) {
  const { t } = useTranslation()
  return link.teacher ? <bdi>{displayNameOf(link.teacher)}</bdi> : <Tag color="gold">{t('school.subjects.noTeacher')}</Tag>
}

// --- Overview -----------------------------------------------------------------------

export function SectionOverviewTab({ section }: Pick<TabProps, 'section'>) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const missing = withoutTeacher(section)
  const active = section.subjects.filter((link) => link.isActive)
  return (
    <Flex vertical gap={16}>
      {missing.length > 0 ? (
        <Alert type="warning" showIcon title={t('school.overview.missingTeacher', { names: missing.map((link) => localizedLabel(link.subject.name, language)).join('، ') })} />
      ) : null}
      <Descriptions title={t('school.overview.info')} bordered size="small" column={{ xs: 1, md: 2 }}>
        <Descriptions.Item label={t('school.overview.grade')}>{localizedLabel(section.grade.name, language)}</Descriptions.Item>
        <Descriptions.Item label={t('school.overview.section')}>{localizedLabel(section.name, language)}</Descriptions.Item>
        <Descriptions.Item label={t('school.overview.status')}>
          <StatusTag value={section.isActive ? 'active' : 'inactive'} />
        </Descriptions.Item>
        <Descriptions.Item label={t('school.overview.createdAt')}>{formatDateTime(section.createdAt, language)}</Descriptions.Item>
        <Descriptions.Item label={t('school.stats.students')}>{section.counts.students}</Descriptions.Item>
        <Descriptions.Item label={t('school.stats.subjects')}>{section.counts.subjects}</Descriptions.Item>
      </Descriptions>
      <div>
        <Typography.Title level={5}>{t('school.overview.subjects')}</Typography.Title>
        {active.length === 0 ? (
          <Typography.Text type="secondary">{t('school.overview.noSubjects')}</Typography.Text>
        ) : (
          <Descriptions bordered size="small" column={1}>
            {active.map((link) => (
              <Descriptions.Item key={link.id} label={localizedLabel(link.subject.name, language)}>
                <TeacherName link={link} />
              </Descriptions.Item>
            ))}
          </Descriptions>
        )}
      </div>
    </Flex>
  )
}

// --- Students ------------------------------------------------------------------------

export function SectionStudentsTab({ section, open, onChanged, onReload }: TabProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { message, modal } = App.useApp()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('enrollments.manage')
  const [selected, setSelected] = useState<string[]>([])
  const [adding, setAdding] = useState(false)
  // UX-07 (D-R217): new student accounts from an Excel or CSV file, placed here at once.
  const mayImport = canManage && hasPermission('users.create')
  const [importing, setImporting] = useState(false)
  const [moving, setMoving] = useState<string[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const contact = section.students.some((member) => member.student.email !== null)

  const changed = (next: SchoolSectionDetail) => {
    setAdding(false)
    setMoving(null)
    setSelected([])
    onChanged(next)
  }

  const remove = async (studentId: string) => {
    setBusy(studentId)
    try {
      changed(await removeStudent(section.id, studentId))
      message.success(t('school.students.removed'))
    } catch (caught) {
      message.error(t(schoolFailureKey(caught)))
    } finally {
      setBusy(null)
    }
  }

  // TSK-097 (D-R222): a student who repeated the year is promoted by hand — waiting in the next grade, with an invoice.
  const promote = (studentIds: string[]) =>
    modal.confirm({
      title: t('school.year.promoteTitle', { n: studentIds.length }),
      content: t('school.year.promoteText'),
      okText: t('school.year.promote'),
      cancelText: t('common.cancel'),
      onOk: async () => {
        try {
          const result = await promoteStudents(section.id, studentIds)
          message.success(t('school.year.promoted', { n: result.promoted, section: `${localizedLabel(result.toSection.grade.name, language)} — ${localizedLabel(result.toSection.name, language)}` }))
          setSelected([])
          onReload()
        } catch (caught) {
          message.error(t(schoolFailureKey(caught)))
        }
      },
    })

  const columns: TableProps<SectionMember>['columns'] = [
    {
      title: t('school.students.name'),
      key: 'name',
      render: (_, row) => (
        <Space size={6} wrap>
          <bdi>{displayNameOf(row.student)}</bdi>
          <Link to={transcriptPath(row.student.id)} aria-label={`${t('school.transcript.open')}: ${displayNameOf(row.student)}`} title={t('school.transcript.open')}>
            <FileSearchOutlined aria-hidden />
          </Link>
        </Space>
      ),
    },
    ...(contact ? [{ title: t('school.students.email'), key: 'email', render: (_: unknown, row: SectionMember) => <bdi dir="ltr">{row.student.email ?? '—'}</bdi> }] : []),
    { title: t('school.students.joinedAt'), key: 'joinedAt', render: (_, row) => formatDateTime(row.joinedAt, language) },
    ...(canManage
      ? [
          {
            title: t('common.actions'),
            key: 'actions',
            render: (_: unknown, row: SectionMember) => {
              const name = displayNameOf(row.student)
              return (
                <Space size={4} wrap>
                  <Button size="small" icon={<SwapOutlined />} aria-label={`${t('school.students.transferOne')}: ${name}`} disabled={busy !== null} onClick={() => setMoving([row.student.id])}>
                    {t('school.students.transferOne')}
                  </Button>
                  <Popconfirm
                    title={t('school.students.removeConfirm', { name })}
                    okText={t('school.students.remove')}
                    okButtonProps={{ danger: true }}
                    cancelText={t('common.cancel')}
                    onConfirm={() => remove(row.student.id)}
                  >
                    <Button size="small" danger loading={busy === row.student.id} aria-label={`${t('school.students.remove')}: ${name}`}>
                      {t('school.students.remove')}
                    </Button>
                  </Popconfirm>
                </Space>
              )
            },
          },
        ]
      : []),
  ]

  return (
    <Flex vertical gap={12}>
      <Flex justify="space-between" align="center" wrap gap={8}>
        <Count kind="students" count={section.students.length} icon={<TeamOutlined aria-hidden />} />
        {canManage ? (
          <Space wrap>
            {selected.length > 0 ? (
              <>
                <Typography.Text type="secondary">{t('school.students.selected', { n: selected.length })}</Typography.Text>
                <Button icon={<SwapOutlined />} onClick={() => setMoving(selected)}>
                  {t('school.students.transfer')}
                </Button>
                <Button icon={<ArrowUpOutlined />} onClick={() => promote(selected)}>
                  {t('school.year.promote')}
                </Button>
              </>
            ) : null}
            {mayImport ? (
              <Button icon={<FileExcelOutlined />} disabled={!open} onClick={() => setImporting(true)}>
                {t('school.import.open')}
              </Button>
            ) : null}
            <Button type="primary" icon={<UserAddOutlined />} disabled={!open} onClick={() => setAdding(true)}>
              {t('school.students.add')}
            </Button>
          </Space>
        ) : null}
      </Flex>
      <Table<SectionMember>
        rowKey={(row) => row.student.id}
        columns={columns}
        dataSource={section.students}
        pagination={section.students.length > 50 ? { pageSize: 50, showSizeChanger: false } : false}
        rowSelection={canManage ? { selectedRowKeys: selected, onChange: (keys) => setSelected(keys.map(String)), preserveSelectedRowKeys: true } : undefined}
        scroll={{ x: true }}
        locale={{
          // UX-08: an empty section offers to add its students.
          emptyText: canManage ? (
            <NextStepEmpty description={t('school.students.emptyNext')} actions={[{ label: t('school.students.add'), icon: <UserAddOutlined />, disabled: !open, onClick: () => setAdding(true) }]} />
          ) : (
            t('school.students.empty')
          ),
        }}
      />
      {adding ? <AddStudentsModal section={section} onClose={() => setAdding(false)} onSaved={changed} /> : null}
      {importing ? (
        <ImportStudentsModal
          section={section}
          onClose={() => setImporting(false)}
          onImported={(next) => {
            if (next) onChanged(next)
          }}
        />
      ) : null}
      {moving ? <TransferModal section={section} studentIds={moving} onClose={() => setMoving(null)} onSaved={changed} /> : null}
    </Flex>
  )
}

// --- Subjects ---------------------------------------------------------------------------

export function SectionSubjectsTab({ section, open, onReload }: TabProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { message, modal } = App.useApp()
  const navigate = useNavigate()
  const subjects = useSubjects()
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)

  const run = async (link: SectionSubject, write: () => Promise<unknown>, done: string) => {
    setBusy(link.id)
    try {
      await write()
      message.success(t(done))
    } catch (caught) {
      message.error(t(schoolFailureKey(caught)))
    } finally {
      setBusy(null)
      onReload()
    }
  }

  const deactivate = (link: SectionSubject) =>
    modal.confirm({
      title: t('school.subjects.deactivateTitle', { name: localizedLabel(link.subject.name, language) }),
      content: t('school.subjects.deactivateText'),
      okText: t('school.subjects.deactivate'),
      okButtonProps: { danger: true },
      cancelText: t('common.cancel'),
      onOk: () => run(link, () => setSectionSubjectActive(link.id, false), 'school.subjects.deactivated'),
    })

  return (
    <Flex vertical gap={16}>
      <Flex justify="flex-end">
        <Button type="primary" icon={<PlusOutlined />} disabled={!open} onClick={() => setAdding(true)}>
          {t('school.subjects.add')}
        </Button>
      </Flex>
      {section.subjects.length === 0 ? (
        <NextStepEmpty description={t('school.subjects.emptyNext')} actions={[{ label: t('school.subjects.add'), icon: <PlusOutlined />, disabled: !open, onClick: () => setAdding(true) }]} />
      ) : (
        <div className="school-grid">
          {section.subjects.map((link) => {
            const name = localizedLabel(link.subject.name, language)
            // Only a subject that holds nothing can be removed; the server decides (the progress is not counted here).
            const empty = link.stats.lessons === 0 && link.stats.exams === 0
            return (
              <Card key={link.id} size="small" className={`school-card${link.isActive ? '' : ' school-card--inactive'}`} data-testid={`section-subject-${link.id}`}>
                <div className="school-card__head">
                  <div className="school-card__title">
                    <Typography.Text strong>
                      <bdi>{name}</bdi>
                    </Typography.Text>
                    <div>
                      <TeacherName link={link} />
                    </div>
                  </div>
                  {link.isActive ? null : <Tag>{t('school.subjects.inactive')}</Tag>}
                </div>
                <div className="school-card__counts">
                  <Count kind="lessons" count={link.stats.lessons} />
                  <Count kind="exams" count={link.stats.exams} />
                </div>
                <div className="school-card__actions">
                  <Button size="small" type="primary" icon={<FolderOpenOutlined />} onClick={() => void navigate(subjectPagePath(link.id))}>
                    {t('school.subjects.open')}
                  </Button>
                  {link.isActive ? (
                    <Button size="small" icon={<PauseCircleOutlined />} loading={busy === link.id} aria-label={`${t('school.subjects.deactivate')}: ${name}`} onClick={() => deactivate(link)} />
                  ) : (
                    <Button
                      size="small"
                      icon={<CheckCircleOutlined />}
                      loading={busy === link.id}
                      onClick={() => void run(link, () => setSectionSubjectActive(link.id, true), 'school.subjects.activated')}
                    >
                      {t('school.subjects.activate')}
                    </Button>
                  )}
                  {empty ? (
                    <Popconfirm
                      title={t('school.subjects.removeConfirm', { name })}
                      okText={t('school.subjects.remove')}
                      okButtonProps={{ danger: true }}
                      cancelText={t('common.cancel')}
                      onConfirm={() => run(link, () => removeSectionSubject(link.id), 'school.subjects.removed')}
                    >
                      <Button size="small" danger icon={<DeleteOutlined />} aria-label={`${t('school.subjects.remove')}: ${name}`} disabled={busy !== null} />
                    </Popconfirm>
                  ) : null}
                </div>
              </Card>
            )
          })}
        </div>
      )}
      {adding ? (
        <AddSubjectModal
          target={{ kind: 'section', section }}
          subjects={subjects}
          onClose={() => setAdding(false)}
          onAdded={() => {
            setAdding(false)
            onReload()
          }}
        />
      ) : null}
    </Flex>
  )
}

// --- Teachers ----------------------------------------------------------------------------

export function SectionTeachersTab({ section, onReload }: TabProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { hasPermission } = useAuth()
  const mayAssign = hasPermission('classes.teachers.assign') && hasPermission('users.read')
  const [editing, setEditing] = useState<SectionSubject | null>(null)
  const teachers = teachersOf(section)

  const columns: TableProps<SectionSubject>['columns'] = [
    { title: t('school.subjects.subject'), key: 'subject', render: (_, row) => <bdi>{localizedLabel(row.subject.name, language)}</bdi> },
    { title: t('school.teachers.field'), key: 'teacher', render: (_, row) => <TeacherName link={row} /> },
    ...(mayAssign
      ? [
          {
            title: t('common.actions'),
            key: 'actions',
            render: (_: unknown, row: SectionSubject) => (
              <Button size="small" icon={<UserSwitchOutlined />} aria-label={`${t(row.teacher ? 'school.teachers.change' : 'school.teachers.assign')}: ${localizedLabel(row.subject.name, language)}`} onClick={() => setEditing(row)}>
                {t(row.teacher ? 'school.teachers.change' : 'school.teachers.assign')}
              </Button>
            ),
          },
        ]
      : []),
  ]

  return (
    <Flex vertical gap={16}>
      <Alert type="info" showIcon title={mayAssign ? t('school.teachers.hint') : t('school.teachers.noPermission')} />
      <Table<SectionSubject>
        rowKey="id"
        columns={columns}
        dataSource={section.subjects.filter((link) => link.isActive)}
        pagination={false}
        scroll={{ x: true }}
        locale={{ emptyText: t('school.subjects.empty') }}
      />
      {teachers.length > 0 ? (
        <div>
          <Typography.Title level={5}>{t('school.teachers.byTeacher')}</Typography.Title>
          <div className="school-grid">
            {teachers.map((teacher) => (
              <Card key={teacher.userId} size="small" className="school-card">
                <Typography.Text strong>
                  <bdi>{teacher.name}</bdi>
                </Typography.Text>
                <Flex wrap gap={4}>
                  {teacher.subjects.map((link) => (
                    <Tag key={link.id}>{localizedLabel(link.subject.name, language)}</Tag>
                  ))}
                </Flex>
              </Card>
            ))}
          </div>
        </div>
      ) : null}
      {editing ? (
        <TeacherModal
          link={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            onReload()
          }}
        />
      ) : null}
    </Flex>
  )
}

// --- Grades --------------------------------------------------------------------------------

function ResultCell({ cell }: { cell: SectionResultCell | undefined }) {
  const { t } = useTranslation()
  if (!cell || (cell.exams === 0 && cell.final === null)) return <Typography.Text type="secondary">{t('school.results.none')}</Typography.Text>
  return (
    <Flex vertical gap={2} align="flex-start">
      {cell.exams > 0 ? (
        <span>
          <bdi dir="ltr">
            {markText(cell.score)} / {markText(cell.maxScore)}
          </bdi>{' '}
          {cell.percent !== null ? <Typography.Text type="secondary"><bdi dir="ltr">({markText(cell.percent)}%)</bdi></Typography.Text> : null}
        </span>
      ) : null}
      {cell.final ? <Tag color={cell.final.isPass ? 'green' : 'red'}>{t('school.results.final', { percent: markText(cell.final.percent) })}</Tag> : null}
    </Flex>
  )
}

export function SectionResultsTab({ section }: Pick<TabProps, 'section'>) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { hasPermission } = useAuth()
  const allowed = hasPermission('grades.read_all')
  const results = useLoad<SectionResults>(`school:results:${section.id}:${section.updatedAt}`, allowed, (signal) => getSectionResults(section.id, signal))

  if (!allowed) return <Alert type="info" showIcon title={t('school.results.noPermission')} />
  if (results.error) return <LoadFailure error={results.error} onRetry={results.retry} />
  if (!results.data) return <Skeleton active paragraph={{ rows: 5 }} />
  const { subjects, students } = results.data
  type Row = SectionResults['students'][number]
  const columns: TableProps<Row>['columns'] = [
    {
      title: t('school.results.student'),
      key: 'student',
      render: (_, row) => (
        <Flex vertical align="flex-start">
          <bdi>{displayNameOf(row.student)}</bdi>
          {row.isMember ? null : <Tag>{t('school.results.left')}</Tag>}
        </Flex>
      ),
    },
    ...subjects.map((subject, index) => ({
      title: (
        <Space size={4}>
          <bdi>{localizedLabel(subject.subject.name, language)}</bdi>
          {subject.isActive ? null : <Tag>{t('school.subjects.inactive')}</Tag>}
        </Space>
      ),
      key: subject.id,
      render: (_: unknown, row: Row) => <ResultCell cell={row.results[index]} />,
    })),
  ]
  return (
    <Flex vertical gap={12}>
      <Typography.Text type="secondary">{t('school.results.hint')}</Typography.Text>
      <Table<Row>
        className="school-results"
        rowKey={(row) => row.student.id}
        columns={columns}
        dataSource={students}
        pagination={students.length > 50 ? { pageSize: 50, showSizeChanger: false } : false}
        scroll={{ x: true }}
        locale={{ emptyText: t('school.results.empty') }}
      />
    </Flex>
  )
}
