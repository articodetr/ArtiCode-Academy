// «مدرستي» (MOD-21) — a student's own section: its grade and name and a card per subject taught in it, with the teacher
// by name, the published lessons and exams, and the student's progress (every number is the server's — GET
// /api/me/school, by ownership). The look is that of «دوراتي» (`learn/hub/hub.css`), which stays the page of the
// courses. A student in no section is told so and sent to «دوراتي».
// CH-0402: «مدرستي» is the one place of a school student's lessons, so a card also counts the lessons the subject's
// teacher adds to its class (MOD-06, API-101 — not cancelled), as the cards of «دوراتي» do (J-F81): «N دروس» is the
// curriculum lessons and the class lessons together, a subject without a curriculum lesson says «الحصص المباشرة: N»
// instead of «لم تُنشر دروس بعد» while its class has lessons, and the progress bar stays the curriculum's (the server's
// numbers). One read for the page; until it answers, or when it fails, a card counts its curriculum lessons alone.
// CH-0403 (the requester's spec of 2026-12-03): «مدرستي» works as «دوراتي» does — choosing a card (the card itself or
// its «فتح المادة») shows that subject's lessons, exams and grades BELOW the cards, on this page, and scrolls to them
// (`school/MySchoolSubjectPanel.tsx` — HubLessons on the subject's hidden course); the chosen card has the blue frame of
// a chosen course, one subject shows at a time, and another choice replaces it without leaving the page. The chosen
// subject lives in the address (`?subject=<id>`, plus `&course=…&lesson=…` while a lesson plays), so a reload, the
// browser's back and forward, and a shared link keep it; the former page of a subject (`/my-school/<id>`) redirects
// here (MySchoolSubjectRedirect). The card's progress follows the server's answers of the panel (a completed lesson).
// CH-0442: a guardian reads their children's «مدرستي» too — read-only. API-341 lists whom the caller may read
// (`students`); with more than one, or a child, a picker names them (`?student=<id>`). A child's cards show the child's
// progress, and a chosen subject opens ChildSubjectPanel (its class sessions and the child's grades) instead of the
// lessons, which open for the student alone.
import { ClockCircleOutlined, FileSearchOutlined, FileTextOutlined, PlayCircleOutlined, ReadOutlined, UserOutlined } from '@ant-design/icons'
import { Alert, Button, ConfigProvider, Segmented, Skeleton } from 'antd'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { getMyLearning } from '../api/learning'
import type { MyLearningCourse, ProgressCounts } from '../api/learning'
import { getMySchool } from '../api/school'
import type { MySchool, MySchoolStudent, MySchoolSubject } from '../api/school'
import { useAuth } from '../auth/auth-context'
import { useLoad } from '../dashboard/useLoad'
import type { Reloadable } from '../dashboard/useLoad'
import { useLocalized } from '../i18n/useLocalized'
import { enrollmentLessonCount } from '../learn/hub/classLessons.view'
import { followPanel } from '../learn/hub/hub.scroll'
import { HUB_ANTD_THEME } from '../learn/hub/hub.theme'
import { COURSE_PARAM, LESSON_PARAM } from '../learn/hub/hub.view'
import { useLearnerClassLessons } from '../lessons/useLearnerClassLessons'
import type { LearnerClassLessons } from '../lessons/useLearnerClassLessons'
import { SECTION_PARAM } from '../mySchool/mySchool.view'
import { ChildSubjectPanel } from '../school/ChildSubjectPanel'
import { MySchoolSubjectPanel } from '../school/MySchoolSubjectPanel'
import { PaymentTag } from '../school/SchoolYear'
import { money } from '../school/schoolYear.view'
import { STUDENT_PARAM, SUBJECT_PARAM, chosenSubjectOf, mySchoolRedirectPath, schoolFailureKey, transcriptPath } from '../school/school.view'
import { displayNameOf, localizedLabel } from '../users/users.format'
import '../publicCatalog/publicFonts.css'
import '../learn/learn.css'
import '../learn/hub/hub.css'
import '../school/mySchoolWaiting.css'

type Section = NonNullable<MySchool['section']>

export function MySchoolPage() {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const studentId = params.get(STUDENT_PARAM) ?? undefined
  const school = useLoad<MySchool>(`school:mine:${studentId ?? ''}`, true, (signal) => getMySchool(signal, studentId))

  // An address of the former «مدرستي» (its sections moved to «دوراتي» in J-F61): «طلباتي» and the others are there.
  if (params.has(SECTION_PARAM)) return <Navigate to={{ pathname: '/my-classes', search: params.toString() }} replace />

  return (
    <ConfigProvider theme={HUB_ANTD_THEME}>
      <div className="hub-sessions">
        {school.error ? (
          <Alert
            type="error"
            showIcon
            title={t('school.loadError')}
            description={t(schoolFailureKey(school.error))}
            action={
              <Button size="small" onClick={school.retry}>
                {t('school.retry')}
              </Button>
            }
          />
        ) : school.data ? (
          <SchoolContent school={school.data} />
        ) : (
          <Skeleton active paragraph={{ rows: 6 }} />
        )}
      </div>
    </ConfigProvider>
  )
}

/**
 * The former page of one subject, `/my-school/<id>[?…]` (CH-0402 and before — bookmarks, shared links, the lesson
 * notifications resolved by /my-lessons): «مدرستي» with that subject chosen, every other parameter kept (CH-0403).
 */
export function MySchoolSubjectRedirect() {
  const { subjectId = '' } = useParams()
  const { search } = useLocation()
  return <Navigate to={mySchoolRedirectPath(subjectId, search)} replace />
}

function SchoolContent({ school }: { school: MySchool }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const roles = user?.roles ?? []
  const { section, subjects, student, students } = school
  const child = student?.relation === 'child'
  // Only whoever may read more than their own section (a guardian) chooses whose «مدرستي» to see.
  const picker = students.length > 1 || students.some((row) => row.relation === 'child') ? <StudentPicker students={students} current={student} /> : null
  if (!student && students.length > 0) {
    // A `?student=` that names nobody the caller may read.
    return (
      <>
        {picker}
        <div className="hub-empty" data-testid="my-school-student-gone">
          <p>{t('school.mySchool.guardian.notFound')}</p>
        </div>
      </>
    )
  }
  if (!section || !student) {
    // A guardian who is not a student themselves waits for a child's section, not for their own.
    const guardian = !roles.includes('student') && roles.includes('guardian')
    return (
      <div className="hub-empty" data-testid="my-school-empty">
        <h1>{t(guardian ? 'school.mySchool.guardian.empty' : 'school.mySchool.empty')}</h1>
        <p>{t(guardian ? 'school.mySchool.guardian.emptyHint' : 'school.mySchool.emptyHint')}</p>
        <Button type="primary" onClick={() => void navigate('/my-classes')}>
          {t('school.mySchool.toCourses')}
        </Button>
      </div>
    )
  }
  return (
    <>
      {picker}
      <SectionContent key={student.id} section={section} subjects={subjects} student={student} childView={child} />
    </>
  )
}

/** Whose «مدرستي» shows: the caller and each child the server listed (`?student=<id>`; the subject and lesson go). */
function StudentPicker({ students, current }: { students: readonly MySchoolStudent[]; current: MySchoolStudent | null }) {
  const { t } = useTranslation()
  const [, setParams] = useSearchParams()
  const choose = (id: string) =>
    setParams((previous) => {
      const next = new URLSearchParams(previous)
      next.set(STUDENT_PARAM, id)
      next.delete(SUBJECT_PARAM)
      next.delete(COURSE_PARAM)
      next.delete(LESSON_PARAM)
      return next
    })
  return (
    <div className="hub-section-head" data-testid="my-school-students">
      <h2>{t('school.mySchool.guardian.student')}</h2>
      <Segmented
        value={current?.id ?? ''}
        onChange={(value) => choose(String(value))}
        options={students.map((row) => ({ value: row.id, label: row.relation === 'self' ? t('school.mySchool.guardian.self') : displayNameOf(row) }))}
      />
    </div>
  )
}

interface SectionContentProps {
  section: Section
  subjects: readonly MySchoolSubject[]
  /** Whose section this is: the caller, or a guardian's child (read-only). */
  student: MySchoolStudent
  childView: boolean
}

function SectionContent({ section, subjects, student, childView }: SectionContentProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  // TSK-097 (D-R223): promoted and not activated yet — the new grade shows nothing until the office activates them.
  const waiting = section.status === 'waiting'
  // The class lessons of the shown student's enrollments (API-101 lists a guardian's children's too).
  const lessons = useLearnerClassLessons()
  const classLessonsOf = (subject: MySchoolSubject) => (lessons.settled ? enrollmentLessonCount(lessons.items, subject.classId, student.id) : 0)
  const total = (pick: (subject: MySchoolSubject) => number) => subjects.reduce((sum, subject) => sum + pick(subject), 0)
  const showSubjects = section.isActive && subjects.length > 0
  const selected = showSubjects ? chosenSubjectOf(subjects, params) : null
  // A `?subject=` that names none of the student's subjects (another section's, or one no longer taught).
  const unknownSubject = showSubjects && selected === null && params.has(SUBJECT_PARAM)
  // The counts of each subject's course as the panel last read them (a completed lesson moves its card's progress).
  const [live, setLive] = useState<Readonly<Record<string, ProgressCounts>>>({})
  const onProgress = useCallback((courseId: string, counts: ProgressCounts) => {
    setLive((previous) => (previous[courseId] === counts ? previous : { ...previous, [courseId]: counts }))
  }, [])

  // The student's enrollments in the subjects' hidden courses (API-229 `school=only`): read once a subject is first
  // chosen, then shared while the student moves between subjects.
  const [learningWanted, setLearningWanted] = useState(false)
  // A child's lessons do not open for a guardian (API-229 is the caller's own): nothing to read for them.
  if (selected && !learningWanted && !childView) setLearningWanted(true)
  const learning = useLoad<MyLearningCourse[]>('mySchool:learning:only', learningWanted, (signal) => getMyLearning(signal, 'only').then((answer) => answer.items))

  const [reveal, setReveal] = useState(0)
  const panelRef = useRef<HTMLDivElement>(null)
  // After a choice, scroll to the panel's start (followPanel() of hub.scroll.ts — as «دوراتي» does).
  useEffect(() => {
    if (reveal === 0) return
    return followPanel(panelRef.current)
  }, [reveal])
  // An address that names a subject (a reload, a shared link, an old subject page or a lesson notification) brings its
  // panel into view once it shows, as a click on its card does; the cards stay above.
  const arrivedOnSubject = useRef(params.has(SUBJECT_PARAM) || params.has(COURSE_PARAM))
  const selectedId = selected?.id ?? null
  useEffect(() => {
    if (!arrivedOnSubject.current || selectedId === null) return
    arrivedOnSubject.current = false
    return followPanel(panelRef.current)
  }, [selectedId])

  const selectSubject = (subjectId: string) => {
    // The teacher may have added a lesson since the page was read (J-F81).
    lessons.reload()
    if (subjectId !== selected?.id || !params.has(SUBJECT_PARAM)) {
      setParams((previous) => {
        const next = new URLSearchParams(previous)
        next.set(SUBJECT_PARAM, subjectId)
        // The lesson and the course of the previous subject go with it.
        next.delete(COURSE_PARAM)
        next.delete(LESSON_PARAM)
        return next
      })
    }
    setReveal((count) => count + 1)
  }

  return (
    <>
      <header className="hub-header">
        <div className="hub-header__info">
          <h1 className="hub-header__title">
            <ReadOutlined aria-hidden /> {t('school.mySchool.title')}
          </h1>
          <p className="hub-header__text" data-testid="my-school-section">
            <bdi>{`${childView ? `${displayNameOf(student)} — ` : ''}${localizedLabel(section.gradeName, language)} — ${localizedLabel(section.name, language)}`}</bdi>
          </p>
          <Button className="my-school-transcript" icon={<FileSearchOutlined />} onClick={() => void navigate(transcriptPath(student.id))}>
            {t('school.transcript.open')}
          </Button>
        </div>
        <div className="hub-stats">
          <Stat value={subjects.length} label={t('school.stats.subjects')} />
          <Stat value={total((subject) => subject.lessonsPublished + classLessonsOf(subject))} label={t('school.workspace.tabs.lessons')} testId="my-school-stat-lessons" />
          <Stat value={total((subject) => subject.exams)} label={t('school.workspace.tabs.exams')} />
        </div>
      </header>
      {waiting ? (
        <WaitingNotice section={section} student={student} childView={childView} />
      ) : !section.isActive ? (
        <div className="hub-empty">
          <p>{t('school.mySchool.inactive')}</p>
        </div>
      ) : subjects.length === 0 ? (
        <div className="hub-empty">
          <p>{t('school.mySchool.noSubjects')}</p>
        </div>
      ) : (
        <>
          <div className="hub-section-head">
            <h2>{t('school.mySchool.heading')}</h2>
          </div>
          <div className="hub-grid">
            {subjects.map((subject) => (
              <SubjectCard
                key={subject.id}
                item={subject}
                classLessons={classLessonsOf(subject)}
                counts={live[subject.courseId] ?? null}
                active={subject.id === selected?.id}
                childView={childView}
                onSelect={() => selectSubject(subject.id)}
              />
            ))}
          </div>
        </>
      )}

      <div ref={panelRef} className="hub-panel-anchor">
        {selected && childView ? (
          <ChildSubjectPanel key={selected.id} subject={selected} child={student} />
        ) : selected ? (
          <ChosenSubject key={selected.id} subject={selected} learning={learning} lessons={lessons} onProgress={onProgress} />
        ) : unknownSubject ? (
          <div className="hub-empty" data-testid="my-school-subject-gone">
            <p>{t('school.mySchool.notFound')}</p>
          </div>
        ) : null}
      </div>
    </>
  )
}

/** TSK-097: the waiting notice — where the student was promoted, what is due, and the way to the transcript. */
function WaitingNotice({ section, student, childView }: { section: Section; student: MySchoolStudent; childView: boolean }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const navigate = useNavigate()
  const where = `${localizedLabel(section.gradeName, language)} — ${localizedLabel(section.name, language)}`
  const payment = section.payment
  const owing = payment !== null && (payment.paymentState === 'unpaid' || payment.paymentState === 'partial')
  return (
    <div className="hub-empty my-school-waiting" data-testid="my-school-waiting">
      <ClockCircleOutlined className="my-school-waiting__icon" aria-hidden />
      <h2>{t(childView ? 'school.mySchool.waiting.titleChild' : 'school.mySchool.waiting.title', { name: displayNameOf(student), where })}</h2>
      <p>{t(owing ? 'school.mySchool.waiting.payFirst' : 'school.mySchool.waiting.soon')}</p>
      {payment ? (
        <div className="my-school-waiting__payment" data-testid="my-school-waiting-payment">
          <p>
            <PaymentTag state={payment.paymentState} />
            {payment.number ? (
              <>
                {' '}
                {t('school.mySchool.waiting.invoice')} <bdi dir="ltr">{payment.number}</bdi>
              </>
            ) : null}
          </p>
          <p>
            {t('school.mySchool.waiting.total')}: <bdi dir="ltr">{money(payment.total, payment.currency, language)}</bdi>
            {' · '}
            {t('school.mySchool.waiting.paid')}: <bdi dir="ltr">{money(payment.paid, payment.currency, language)}</bdi>
          </p>
          {owing ? (
            <p className="my-school-waiting__due">
              {t('school.mySchool.waiting.due')}: <bdi dir="ltr">{money(payment.balance, payment.currency, language)}</bdi>
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="my-school-waiting__actions">
        <Button type="primary" icon={<FileSearchOutlined />} onClick={() => void navigate(transcriptPath(student.id))}>
          {t('school.transcript.open')}
        </Button>
        {owing ? <Button onClick={() => void navigate('/payments')}>{t('school.mySchool.waiting.invoices')}</Button> : null}
      </div>
    </div>
  )
}

/** The student's own enrollment in the subject's hidden course (API-229 `school=only`), then its panel. */
interface ChosenSubjectProps {
  subject: MySchoolSubject
  learning: Reloadable<MyLearningCourse[]>
  lessons: LearnerClassLessons
  onProgress: (courseId: string, counts: ProgressCounts) => void
}

function ChosenSubject({ subject, learning, lessons, onProgress }: ChosenSubjectProps) {
  const { t } = useTranslation()
  if (learning.error) {
    return (
      <Alert
        type="error"
        showIcon
        title={t('school.loadError')}
        description={t(schoolFailureKey(learning.error))}
        action={
          <Button size="small" onClick={learning.retry}>
            {t('school.retry')}
          </Button>
        }
      />
    )
  }
  if (!learning.data) return <Skeleton active paragraph={{ rows: 8 }} />
  const course = learning.data.find((item) => item.relation === 'self' && item.class.id === subject.classId)
  if (!course) {
    return (
      <div className="hub-empty" data-testid="my-school-subject-gone">
        <p>{t('school.mySchool.notFound')}</p>
      </div>
    )
  }
  return <MySchoolSubjectPanel subject={subject} course={course} lessons={lessons} onProgress={onProgress} />
}

function Stat({ value, label, testId }: { value: number; label: string; testId?: string }) {
  return (
    <div className="hub-stat">
      <div>
        <strong className="hub-stat__value" data-testid={testId}>
          {value}
        </strong>
        <span className="hub-stat__label">{label}</span>
      </div>
    </div>
  )
}

interface SubjectCardProps {
  item: MySchoolSubject
  classLessons: number
  /** The subject's course counts as its panel last read them; null = API-341's own. */
  counts: ProgressCounts | null
  /** The subject whose lessons show below the cards. */
  active: boolean
  /** A guardian's child's card: «تقدّم الطالب» instead of «تقدّمك». */
  childView: boolean
  onSelect: () => void
}

function SubjectCard({ item, classLessons, counts, active, childView, onSelect }: SubjectCardProps) {
  const progressLabel = childView ? 'school.mySchool.guardian.progress' : 'school.mySchool.progress'
  const { t } = useTranslation()
  const { language } = useLocalized()
  const name = localizedLabel(item.subject.name, language)
  const description = item.subject.description ? localizedLabel(item.subject.description, language) : null
  // The panel's latest answer when there is one (a lesson completed below the cards), else API-341's.
  const progress = counts ? { percent: counts.percent, completed: counts.completedRequired, required: counts.required } : item.progress
  const hasCurriculum = counts ? counts.total > 0 : item.lessonsPublished > 0
  const percent = progress.percent ?? 0
  return (
    <article className={`hub-card${active ? ' is-active' : ''}`} data-testid={`my-school-subject-${item.id}`}>
      {/* The whole card chooses the subject (as a card of «دوراتي»); the button below sits above it. */}
      <button type="button" className="hub-card__select" aria-pressed={active} aria-label={t('school.mySchool.select', { name })} onClick={onSelect} />
      <div className="hub-card__top">
        <span className="hub-card__icon">
          <ReadOutlined aria-hidden />
        </span>
        <span className="hub-card__badges">
          <span className="hub-badge hub-badge--kind" data-testid={`my-school-lessons-${item.id}`}>
            <PlayCircleOutlined aria-hidden /> {t('school.counts.lessons', { count: item.lessonsPublished + classLessons })}
          </span>
          <span className="hub-badge hub-badge--kind">
            <FileTextOutlined aria-hidden /> {t('school.counts.exams', { count: item.exams })}
          </span>
        </span>
      </div>
      <h3 className="hub-card__name">{name}</h3>
      <p className="hub-card__teacher">
        <UserOutlined aria-hidden /> <span>{item.teacher ? displayNameOf(item.teacher) : t('school.subjects.noTeacher')}</span>
      </p>
      {description ? <p className="hub-card__note">{description}</p> : null}
      {hasCurriculum ? (
        <div className="hub-progress">
          <div className="hub-progress__text">
            <span>{t(progressLabel)}</span>
            <span data-testid={`my-school-progress-${item.id}`}>
              <bdi dir="ltr">
                {progress.completed} / {progress.required}
              </bdi>{' '}
              ({t('learn.progress.percent', { percent })})
            </span>
          </div>
          <div className="hub-progress__bar" role="progressbar" aria-label={`${t(progressLabel)}: ${name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
            <div className="hub-progress__fill" style={{ inlineSize: `${percent}%` }} />
          </div>
        </div>
      ) : classLessons > 0 ? (
        <p className="hub-card__note" data-testid={`my-school-class-lessons-${item.id}`}>
          {t('school.mySchool.classLessons', { n: classLessons })}
        </p>
      ) : (
        <p className="hub-card__note">{t('school.mySchool.noLessons')}</p>
      )}
      <div className="hub-card__actions">
        <button type="button" className="hub-card__browse" aria-label={t('school.mySchool.openSubject', { name })} onClick={onSelect}>
          {t('school.mySchool.open')}
        </button>
      </div>
    </article>
  )
}
