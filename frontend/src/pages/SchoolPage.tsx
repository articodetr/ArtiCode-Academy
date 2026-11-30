// «الفصول الدراسية» (MOD-21) — the office's first step into the school: its counts, the grades as cards (add, edit,
// order, manage, delete an empty one) and, beside them, the subjects list every section draws from. A grade opens its
// sections, a section its subjects, students, teachers and grades. `classes.manage`; the subjects need
// `courses.manage` too (the key every write of /api/subjects requires).
import { ApartmentOutlined, ArrowDownOutlined, ArrowUpOutlined, BookOutlined, DeleteOutlined, EditOutlined, PlusOutlined, SettingOutlined, TeamOutlined, UserOutlined } from '@ant-design/icons'
import { App, Button, Card, Empty, Popconfirm, Skeleton, Statistic, Tabs, Typography } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router'
import { deleteGrade, getSchoolOverview, listGrades, moveGrade } from '../api/school'
import type { SchoolGrade, SchoolOverview } from '../api/school'
import { useAuth } from '../auth/auth-context'
import { PageHeader } from '../components/PageHeader'
import { StatusTag } from '../components/StatusTag'
import { SubjectsManager } from '../courses/SubjectsManager'
import { useSubjects } from '../courses/useSubjects'
import { useLoad } from '../dashboard/useLoad'
import { useLocalized } from '../i18n/useLocalized'
import { Count, LoadFailure } from '../school/SchoolParts'
import { GradeModal } from '../school/SchoolUnitModals'
import { TAB_PARAM, gradePagePath, schoolFailureKey, tabOf } from '../school/school.view'
import { localizedLabel } from '../users/users.format'
import '../school/school.css'

const TABS = ['grades', 'subjects'] as const

export function SchoolPage() {
  const { t } = useTranslation()
  const { hasPermission } = useAuth()
  const [params, setParams] = useSearchParams()
  const managesSubjects = hasPermission('courses.manage')
  const tab = managesSubjects ? tabOf(params.get(TAB_PARAM), TABS) : 'grades'
  // Moved by every write of either tab, so the counts above follow.
  const [version, setVersion] = useState(0)
  const changed = () => setVersion((value) => value + 1)
  const overview = useLoad<SchoolOverview>(`school:overview:${version}`, true, getSchoolOverview)

  return (
    <>
      <PageHeader title={t('school.title')} subtitle={t('school.subtitle')} />
      <OverviewStats overview={overview.data} loading={overview.loading} />
      {managesSubjects ? (
        <Tabs
          activeKey={tab}
          onChange={(key) => setParams(key === 'grades' ? {} : { [TAB_PARAM]: key }, { replace: true })}
          items={[
            { key: 'grades', label: t('school.tabs.grades'), children: <GradesTab onChanged={changed} /> },
            { key: 'subjects', label: t('school.tabs.subjects'), children: <SubjectsTab onChanged={changed} /> },
          ]}
        />
      ) : (
        <GradesTab onChanged={changed} />
      )}
    </>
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
        <Card key={stat.key} size="small" data-testid={`school-stat-${stat.key}`}>
          {/* A failed read shows a dash: the counts are extra, the cards below have their own error. */}
          <Statistic title={t(`school.stats.${stat.key}`)} value={stat.value ?? '—'} loading={loading && overview === null} prefix={stat.icon} />
        </Card>
      ))}
    </div>
  )
}

function SubjectsTab({ onChanged }: { onChanged: () => void }) {
  const state = useSubjects()
  return <SubjectsManager state={state} onChanged={onChanged} />
}

function GradesTab({ onChanged }: { onChanged: () => void }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { message } = App.useApp()
  const navigate = useNavigate()
  const grades = useLoad('school:grades', true, (signal) => listGrades(signal).then((list) => list.items))
  // The list a move answered, until the next read.
  const [moved, setMoved] = useState<SchoolGrade[] | null>(null)
  const [editing, setEditing] = useState<SchoolGrade | 'new' | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const items = moved ?? grades.data ?? []

  const reload = () => {
    setMoved(null)
    grades.retry()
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

  return (
    <>
      <div className="school-card__actions" style={{ justifyContent: 'flex-end', marginBottom: 16 }}>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing('new')}>
          {t('school.grades.add')}
        </Button>
      </div>
      {grades.error && !moved ? (
        <LoadFailure error={grades.error} onRetry={grades.retry} />
      ) : grades.loading && !moved ? (
        <Skeleton active paragraph={{ rows: 5 }} />
      ) : items.length === 0 ? (
        <Empty description={t('school.grades.empty')} />
      ) : (
        <div className="school-grid">
          {items.map((grade, index) => {
            const name = localizedLabel(grade.name, language)
            const description = grade.description ? localizedLabel(grade.description, language) : null
            return (
              <Card key={grade.id} size="small" className={`school-card${grade.isActive ? '' : ' school-card--inactive'}`} data-testid={`grade-${grade.id}`}>
                <div className="school-card__head">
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
                </div>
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
    </>
  )
}
