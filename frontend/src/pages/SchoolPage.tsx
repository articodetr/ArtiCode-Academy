// «الفصول الدراسية» (MOD-21) — the office's first step into the school: its counts, the grades as cards (add, edit,
// order, manage, delete an empty one) and, beside them, the subjects list every section draws from. A grade opens its
// sections, a section its subjects, students, teachers and grades. `classes.manage`; the subjects need
// `courses.manage` too (the key every write of /api/subjects requires).
import { NextStepEmpty } from '../common/NextStepEmpty'
import { AppstoreOutlined, ApartmentOutlined, ArrowDownOutlined, ArrowUpOutlined, BookOutlined, BarsOutlined, DeleteOutlined, EditOutlined, PlusOutlined, SearchOutlined, SettingOutlined, TeamOutlined, UserOutlined } from '@ant-design/icons'
import { App, Button, Card, Empty, Input, Popconfirm, Select, Skeleton, Statistic, Table, Tabs, Tooltip, Typography } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router'
import { deleteGrade, getSchoolOverview, listGrades, moveGrade } from '../api/school'
import type { SchoolGrade, SchoolOverview } from '../api/school'
import { useAuth } from '../auth/auth-context'
import { StatusTag } from '../components/StatusTag'
import { SubjectsManager } from '../courses/SubjectsManager'
import { useSubjects } from '../courses/useSubjects'
import { useLoad } from '../dashboard/useLoad'
import { useLocalized } from '../i18n/useLocalized'
import { Count, LoadFailure, SchoolHeading } from '../school/SchoolParts'
import { LibraryManager } from '../library/LibraryManager'
import { GradeModal } from '../school/SchoolUnitModals'
import { SchoolSetupPanel } from '../school/SchoolSetupPanel'
import { WaitingList } from '../school/SchoolYear'
import { TAB_PARAM, gradePagePath, schoolFailureKey, tabOf } from '../school/school.view'
import { localizedLabel } from '../users/users.format'
import '../school/school.css'

const TABS = ['grades', 'subjects', 'waiting', 'library'] as const

export function SchoolPage() {
  const { t } = useTranslation()
  const { hasPermission } = useAuth()
  const [params, setParams] = useSearchParams()
  const managesSubjects = hasPermission('courses.manage')
  const requested = tabOf(params.get(TAB_PARAM), TABS)
  // The subjects need `courses.manage`; the library (MOD-22) belongs to whoever builds the school.
  const tab = requested === 'subjects' && !managesSubjects ? 'grades' : requested
  // Moved by every write of either tab, so the counts above follow.
  const [version, setVersion] = useState(0)
  const changed = () => setVersion((value) => value + 1)
  const overview = useLoad<SchoolOverview>(`school:overview:${version}`, true, getSchoolOverview)

  return (
    <div className="school-admin">
      <SchoolHeading title={t('school.title')} subtitle={t('school.subtitle')} crumbs={[{ title: t('school.title') }]} />
      <OverviewStats overview={overview.data} loading={overview.loading} />
      {/* UX-07 (D-R216): «أنشئ مدرستك» — shown once the overview is read, folded when every step is done. */}
      {overview.data ? (
        <SchoolSetupPanel overview={overview.data} onOpenSubjects={managesSubjects ? () => setParams({ [TAB_PARAM]: 'subjects' }, { replace: true }) : null} onChanged={changed} />
      ) : null}
      <Tabs
        className="school-admin-tabs"
        activeKey={tab}
        onChange={(key) => setParams(key === 'grades' ? {} : { [TAB_PARAM]: key }, { replace: true })}
        items={[
          { key: 'grades', label: t('school.tabs.grades'), children: <GradesTab refresh={version} onChanged={changed} /> },
          ...(managesSubjects ? [{ key: 'subjects', label: t('school.tabs.subjects'), children: <SubjectsTab onChanged={changed} /> }] : []),
          // TSK-097: every promoted student waiting for activation, across the school.
          ...(hasPermission('enrollments.manage') ? [{ key: 'waiting', label: t('school.year.waiting.tab'), children: <WaitingList onActivated={changed} /> }] : []),
          { key: 'library', label: t('library.tab'), children: <LibraryManager /> },
        ]}
      />
    </div>
  )
}

function OverviewStats({ overview, loading }: { overview: SchoolOverview | null; loading: boolean }) {
  const { t } = useTranslation()
  const stats = [
    { key: 'grades', value: overview?.grades, icon: <ApartmentOutlined /> },
    { key: 'sections', value: overview?.sections, icon: <ApartmentOutlined /> },
    { key: 'students', value: overview?.students, icon: <TeamOutlined /> },
    { key: 'teachers', value: overview?.teachers, icon: <UserOutlined /> },
    { key: 'subjects', value: overview?.subjects, icon: <BookOutlined /> },
  ] as const
  return (
    <div className="school-stats">
      {stats.map((stat) => (
        <Card key={stat.key} className="school-stat-card" data-testid={`school-stat-${stat.key}`}>
          {/* A failed read shows a dash: the counts are extra, the cards below have their own error. */}
          <span className="school-stat-icon" aria-hidden>{stat.icon}</span>
          <Statistic title={t(`school.stats.${stat.key}`)} value={stat.value ?? '—'} loading={loading && overview === null} />
        </Card>
      ))}
    </div>
  )
}

function SubjectsTab({ onChanged }: { onChanged: () => void }) {
  const state = useSubjects()
  return <SubjectsManager state={state} onChanged={onChanged} />
}

function GradesTab({ refresh, onChanged }: { refresh: number; onChanged: () => void }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { message } = App.useApp()
  const navigate = useNavigate()
  // `refresh` follows every write of the page (the setup panel's new grade included), so the cards follow too.
  const grades = useLoad(`school:grades:${refresh}`, true, (signal) => listGrades(signal).then((list) => list.items))
  // The list a move answered, until the next read.
  const [moved, setMoved] = useState<SchoolGrade[] | null>(null)
  const [editing, setEditing] = useState<SchoolGrade | 'new' | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const items = moved ?? grades.data ?? []
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [view, setView] = useState<'grid' | 'list'>('grid')
  const visible = items.filter((grade) => {
    const matches = Object.values(grade.name).some((name) => name?.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
    return matches && (status === 'all' || grade.isActive === (status === 'active'))
  })

  const reload = () => {
    setMoved(null)
    // The page's next `refresh` reads the grades again.
    onChanged()
  }

  const move = async (grade: SchoolGrade, direction: 'up' | 'down') => {
    setBusy(grade.id)
    try {
      setMoved((await moveGrade(grade.id, direction)).items)
    } catch (caught) {
      message.error(t(schoolFailureKey(caught)))
      reload()
    } finally {
      setBusy(null)
    }
  }

  const remove = async (grade: SchoolGrade) => {
    setBusy(grade.id)
    try {
      await deleteGrade(grade.id)
      message.success(t('school.grades.deleted'))
    } catch (caught) {
      message.error(t(schoolFailureKey(caught)))
    } finally {
      setBusy(null)
      reload()
    }
  }

  const actions = (grade: SchoolGrade) => {
    const name = localizedLabel(grade.name, language)
    const index = items.findIndex((item) => item.id === grade.id)
    return (
      <div className="school-card__actions">
        <Button type="primary" size="small" icon={<SettingOutlined />} aria-label={`${t('school.grades.manage')}: ${name}`} onClick={() => void navigate(gradePagePath(grade.id))}>
          {t('school.grades.manage')}
        </Button>
        <Button size="small" icon={<EditOutlined />} aria-label={`${t('common.edit')}: ${name}`} onClick={() => setEditing(grade)}>
          {t('common.edit')}
        </Button>
        <Button size="small" icon={<ArrowUpOutlined />} aria-label={t('school.grades.moveUp', { name })} disabled={busy !== null || index === 0} onClick={() => void move(grade, 'up')} />
        <Button
          size="small"
          icon={<ArrowDownOutlined />}
          aria-label={t('school.grades.moveDown', { name })}
          disabled={busy !== null || index === items.length - 1}
          onClick={() => void move(grade, 'down')}
        />
        {grade.counts.sections === 0 ? (
          <Popconfirm
            title={t('school.grades.deleteConfirm', { name })}
            okText={t('school.grades.delete')}
            okButtonProps={{ danger: true }}
            cancelText={t('common.cancel')}
            onConfirm={() => remove(grade)}
          >
            <Button size="small" danger icon={<DeleteOutlined />} aria-label={`${t('school.grades.delete')}: ${name}`} disabled={busy !== null} />
          </Popconfirm>
        ) : null}
      </div>
    )
  }

  return (
    <Card className="school-admin-panel">
      <div className="school-toolbar">
        <div className="school-toolbar__filters">
          <Input allowClear prefix={<SearchOutlined />} placeholder={t('school.ui.searchGrades')} aria-label={t('school.ui.searchGrades')} value={query} onChange={(event) => setQuery(event.target.value)} />
          <Select aria-label={t('school.ui.filterStatus')} value={status} onChange={setStatus} options={[
            { value: 'all', label: t('school.ui.allStatuses') },
            { value: 'active', label: t('labels.active') },
            { value: 'inactive', label: t('labels.inactive') },
          ]} />
        </div>
        <div className="school-toolbar__actions">
          <Tooltip title={t('school.ui.grid')}><Button aria-label={t('school.ui.grid')} aria-pressed={view === 'grid'} type={view === 'grid' ? 'primary' : 'default'} icon={<AppstoreOutlined />} onClick={() => setView('grid')} /></Tooltip>
          <Tooltip title={t('school.ui.list')}><Button aria-label={t('school.ui.list')} aria-pressed={view === 'list'} type={view === 'list' ? 'primary' : 'default'} icon={<BarsOutlined />} onClick={() => setView('list')} /></Tooltip>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing('new')}>{t('school.grades.add')}</Button>
        </div>
      </div>
      {grades.error && !moved ? (
        <LoadFailure error={grades.error} onRetry={grades.retry} />
      ) : grades.loading && !moved ? (
        <Skeleton active paragraph={{ rows: 5 }} />
      ) : items.length === 0 ? (
        <NextStepEmpty title={t('school.grades.emptyTitle')} description={t('school.grades.empty')} actions={[{ label: t('school.grades.add'), icon: <PlusOutlined />, onClick: () => setEditing('new') }]} />
      ) : visible.length === 0 ? (
        <Empty description={t('school.ui.noMatches')} />
      ) : view === 'list' ? (
        <Table<SchoolGrade> rowKey="id" dataSource={visible} pagination={visible.length > 10 ? { pageSize: 10, showSizeChanger: false } : false} scroll={{ x: 760 }} columns={[
          { title: t('school.tabs.grades'), key: 'name', render: (_, row) => <bdi>{localizedLabel(row.name, language)}</bdi> },
          ...(['sections', 'students', 'subjects'] as const).map((key) => ({ title: t(`school.stats.${key}`), key, render: (_: unknown, row: SchoolGrade) => row.counts[key] })),
          { title: t('school.ui.filterStatus'), key: 'status', render: (_, row) => <StatusTag value={row.isActive ? 'active' : 'inactive'} /> },
          { title: t('common.actions'), key: 'actions', render: (_, row) => actions(row) },
        ]} />
      ) : (
        <div className="school-grid">
          {visible.map((grade) => {
            const name = localizedLabel(grade.name, language)
            const description = grade.description ? localizedLabel(grade.description, language) : null
            return (
              <Card key={grade.id} size="small" className={`school-card${grade.isActive ? '' : ' school-card--inactive'}`} data-testid={`grade-${grade.id}`}>
                <div className="school-card__head">
                  <span className="school-unit-icon" aria-hidden><ApartmentOutlined /></span>
                  <div className="school-card__title">
                    <Typography.Title level={5} style={{ margin: 0 }}>
                      <bdi>{name}</bdi>
                    </Typography.Title>
                    {description ? <Typography.Text type="secondary">{description}</Typography.Text> : null}
                  </div>
                  <StatusTag value={grade.isActive ? 'active' : 'inactive'} />
                </div>
                <div className="school-card__counts">
                  <Count kind="sections" count={grade.counts.sections} icon={<ApartmentOutlined aria-hidden />} />
                  <Count kind="students" count={grade.counts.students} icon={<TeamOutlined aria-hidden />} />
                  <Count kind="subjects" count={grade.counts.subjects} icon={<BookOutlined aria-hidden />} />
                </div>
                {actions(grade)}
              </Card>
            )
          })}
        </div>
      )}
      {editing ? (
        <GradeModal
          key={editing === 'new' ? 'new' : editing.id}
          grade={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            reload()
          }}
        />
      ) : null}
    </Card>
  )
}
