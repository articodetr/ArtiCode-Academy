// One subject of a section (MOD-21), where it is taught: its lessons (the curriculum editor of its hidden course —
// texts, videos, images, files, order, publishing), its exams with their questions, attempts and marks, its students,
// their progress, its gradebook and its live sessions — the screens of the courses, on this section's own course and
// class. The office opens it from the section (`source="office"`), its teacher from «موادي الدراسية»
// (`source="teacher"`); the server answers 404 to anyone else. There is no homework tab. A stopped subject is read only.
// Unsaved lesson edits hold a navigation away, as in the course drawer (KI-055).
import { Alert, Card, Skeleton, Table, Tabs } from 'antd'
import type { TableProps } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams, useSearchParams } from 'react-router'
import { getClass } from '../api/classes'
import type { AcademyClass } from '../api/classes'
import { listEnrollments } from '../api/enrollments'
import type { Enrollment } from '../api/enrollments'
import { getSectionSubject } from '../api/school'
import type { SectionSubject } from '../api/school'
import { useAuth } from '../auth/auth-context'
import { ClassExamsTab } from '../classes/ClassExamsTab'
import { ClassLessonsTab } from '../classes/ClassLessonsTab'
import { NavigationBlocker } from '../common/NavigationBlocker'
import { useUnsavedChangesGuard } from '../common/useUnsavedChangesGuard'
import { StatusTag } from '../components/StatusTag'
import { CurriculumTab } from '../curriculum/CurriculumTab'
import { useLoad } from '../dashboard/useLoad'
import { ClassGradebookTab } from '../grades/ClassGradebookTab'
import { useLocalized } from '../i18n/useLocalized'
import { ClassLearningProgressTab } from '../learningProgress/ClassLearningProgressTab'
import { ClassExerciseResultsTab } from '../lessonBlocks/ClassExerciseResultsTab'
import { LoadFailure, SchoolHeading } from '../school/SchoolParts'
import { SCHOOL_PAGE_PATH, TAB_PARAM, TEACHING_PAGE_PATH, gradePagePath, sectionPagePath, tabOf } from '../school/school.view'
import { displayNameOf, formatDateTime, localizedLabel } from '../users/users.format'

const TABS = ['lessons', 'exams', 'students', 'progress', 'exerciseResults', 'grades', 'sessions'] as const
/** A section is not limited by seats, so its roster is read in full, page by page. */
const ROSTER_PAGE = 100
const ROSTER_PAGES_MAX = 20

interface SectionSubjectPageProps {
  source: 'office' | 'teacher'
}

interface Opened {
  link: SectionSubject
  cls: AcademyClass
}

export function SectionSubjectPage({ source }: SectionSubjectPageProps) {
  const { sectionSubjectId = '' } = useParams()
  return <SubjectPage key={sectionSubjectId} id={sectionSubjectId} source={source} />
}

function SubjectPage({ id, source }: { id: string; source: 'office' | 'teacher' }) {
  const { t } = useTranslation()
  const read = useLoad<Opened>(`school:subject:${id}`, true, async (signal) => {
    const link = await getSectionSubject(id, signal)
    return { link, cls: await getClass(link.classId, signal) }
  })
  const home = source === 'teacher' ? { title: t('school.teaching.title'), to: TEACHING_PAGE_PATH } : { title: t('school.title'), to: SCHOOL_PAGE_PATH }

  if (read.data) return <SubjectContent {...read.data} source={source} home={home} />
  return (
    <>
      <SchoolHeading title="…" crumbs={[home, { title: '…' }]} />
      {read.error ? <LoadFailure error={read.error} goneText={t('school.workspace.notFound')} onRetry={read.retry} /> : <Skeleton active paragraph={{ rows: 8 }} />}
    </>
  )
}

function SubjectContent({ link, cls, source, home }: Opened & { source: 'office' | 'teacher'; home: { title: string; to: string } }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { hasPermission } = useAuth()
  const [params, setParams] = useSearchParams()
  const [unsaved, setUnsaved] = useState(false)
  // Moved when a live session adds an exam, so the exams tab reads its list anew.
  const [examsVersion, setExamsVersion] = useState(0)
  const { holdNavigation } = useUnsavedChangesGuard(unsaved, () => setUnsaved(false))
  const subject = localizedLabel(link.subject.name, language)
  const section = localizedLabel(link.section.name, language)
  const grade = localizedLabel(link.section.grade.name, language)
  const teacher = link.teacher ? displayNameOf(link.teacher) : t('school.subjects.noTeacher')
  // API-226 answers its own teacher and `courses.manage`; the office without that key (the seeded staff) gets 404.
  const readsLessons = hasPermission('courses.read') && (source === 'teacher' || hasPermission('courses.manage'))
  const items = [
    { key: 'lessons', label: t('school.workspace.tabs.lessons'), children: <CurriculumTab courseId={link.courseId} courseName={link.subject.name} onUnsavedChange={setUnsaved} withBooks />, allowed: readsLessons },
    { key: 'exams', label: t('school.workspace.tabs.exams'), children: <ClassExamsTab key={examsVersion} cls={cls} />, allowed: hasPermission('exams.read') },
    { key: 'students', label: `${t('school.workspace.tabs.students')} (${cls.enrolledCount})`, children: <SubjectRoster classId={cls.id} />, allowed: hasPermission('enrollments.read') },
    { key: 'progress', label: t('school.workspace.tabs.progress'), children: <ClassLearningProgressTab cls={cls} />, allowed: hasPermission('enrollments.read') },
    // TSK-089 (local): how the section answered the lessons' exercises (API-381) — read as the progress tab is.
    { key: 'exerciseResults', label: t('exercises.results.tab'), children: <ClassExerciseResultsTab cls={cls} />, allowed: hasPermission('enrollments.read') },
    { key: 'grades', label: t('school.workspace.tabs.grades'), children: <ClassGradebookTab cls={cls} />, allowed: hasPermission('grades.read_all') },
    {
      key: 'sessions',
      label: t('school.workspace.tabs.sessions'),
      children: <ClassLessonsTab cls={cls} onExamsChanged={() => setExamsVersion((version) => version + 1)} />,
      allowed: hasPermission('lessons.read'),
    },
  ].filter((item) => item.allowed)
  const allowed = TABS.filter((key) => items.some((item) => item.key === key))

  return (
    <>
      <NavigationBlocker when={unsaved} onBlocked={holdNavigation} />
      <SchoolHeading
        title={subject}
        subtitle={`${grade} — ${section} · ${t('school.workspace.teacher')}: ${teacher}`}
        tags={<StatusTag value={link.isTaught ? 'active' : 'inactive'} />}
        crumbs={
          source === 'teacher'
            ? [home, { title: `${grade} — ${section} — ${subject}` }]
            : [home, { title: grade, to: gradePagePath(link.section.grade.id) }, { title: section, to: sectionPagePath(link.section.id, 'subjects') }, { title: subject }]
        }
      />
      {link.isTaught ? null : <Alert type="warning" showIcon title={t('school.workspace.inactive')} style={{ marginBottom: 16 }} />}
      <Card>
        {allowed.length > 0 ? (
          <Tabs
            activeKey={tabOf(params.get(TAB_PARAM), allowed)}
            onChange={(key) => setParams(key === allowed[0] ? {} : { [TAB_PARAM]: key }, { replace: true })}
            items={items.map(({ key, label, children }) => ({ key, label, children }))}
          />
        ) : null}
      </Card>
    </>
  )
}

async function readRoster(classId: string, signal: AbortSignal): Promise<Enrollment[]> {
  const items: Enrollment[] = []
  let cursor: string | undefined
  for (let page = 0; page < ROSTER_PAGES_MAX; page += 1) {
    const list = await listEnrollments(classId, { status: 'active', limit: ROSTER_PAGE, cursor }, signal)
    items.push(...list.items)
    if (!list.nextCursor) break
    cursor = list.nextCursor
  }
  return items
}

/** The students of the subject, read only: they join and leave with the section. */
function SubjectRoster({ classId }: { classId: string }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const roster = useLoad(`school:roster:${classId}`, true, (signal) => readRoster(classId, signal))
  if (roster.error) return <LoadFailure error={roster.error} onRetry={roster.retry} />
  const columns: TableProps<Enrollment>['columns'] = [
    { title: '#', key: 'number', width: 56, render: (_, _row, index) => index + 1 },
    { title: t('school.students.name'), key: 'name', render: (_, row) => <bdi>{displayNameOf(row.student)}</bdi> },
    { title: t('school.students.joinedAt'), key: 'joinedAt', render: (_, row) => formatDateTime(row.activatedAt ?? row.enrolledAt, language) },
  ]
  return (
    <Table<Enrollment>
      rowKey="id"
      columns={columns}
      dataSource={roster.data ?? []}
      loading={roster.loading}
      pagination={false}
      scroll={{ x: true }}
      locale={{ emptyText: t('school.workspace.rosterEmpty') }}
    />
  )
}
