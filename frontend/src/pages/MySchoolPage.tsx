// «مدرستي» (MOD-21) — a student's own section: its grade and name and a card per subject taught in it, with the teacher
// by name, the published lessons and exams, and the student's progress (every number is the server's — GET
// /api/me/school, by ownership). A card opens the subject's page. The look is that of «دوراتي» (`learn/hub/hub.css`),
// which stays the page of the courses. A student in no section is told so and sent to «دوراتي».
// CH-0402: «مدرستي» is the one place of a school student's lessons, so a card also counts the lessons the subject's
// teacher adds to its class (MOD-06, API-101 — not cancelled), as the cards of «دوراتي» do (J-F81): «N دروس» is the
// curriculum lessons and the class lessons together, a subject without a curriculum lesson says «الحصص المباشرة: N»
// instead of «لم تُنشر دروس بعد» while its class has lessons, and the progress bar stays the curriculum's (the server's
// numbers). One read for the page; until it answers, or when it fails, a card counts its curriculum lessons alone.
import { FileTextOutlined, PlayCircleOutlined, ReadOutlined, UserOutlined } from '@ant-design/icons'
import { Alert, Button, ConfigProvider, Skeleton } from 'antd'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { getMySchool } from '../api/school'
import type { MySchool, MySchoolSubject } from '../api/school'
import { useAuth } from '../auth/auth-context'
import { useLoad } from '../dashboard/useLoad'
import { useLocalized } from '../i18n/useLocalized'
import { enrollmentLessonCount } from '../learn/hub/classLessons.view'
import { HUB_ANTD_THEME } from '../learn/hub/hub.theme'
import { useLearnerClassLessons } from '../lessons/useLearnerClassLessons'
import { SECTION_PARAM } from '../mySchool/mySchool.view'
import { mySchoolSubjectPath, schoolFailureKey } from '../school/school.view'
import { displayNameOf, localizedLabel } from '../users/users.format'
import '../publicCatalog/publicFonts.css'
import '../learn/learn.css'
import '../learn/hub/hub.css'

type Section = NonNullable<MySchool['section']>

export function MySchoolPage() {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const school = useLoad<MySchool>('school:mine', true, getMySchool)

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

function SchoolContent({ school }: { school: MySchool }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { section, subjects } = school
  if (!section) {
    return (
      <div className="hub-empty" data-testid="my-school-empty">
        <h1>{t('school.mySchool.empty')}</h1>
        <p>{t('school.mySchool.emptyHint')}</p>
        <Button type="primary" onClick={() => void navigate('/my-classes')}>
          {t('school.mySchool.toCourses')}
        </Button>
      </div>
    )
  }
  return <SectionContent section={section} subjects={subjects} />
}

function SectionContent({ section, subjects }: { section: Section; subjects: readonly MySchoolSubject[] }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { user } = useAuth()
  // The student's own class lessons (API-101 also lists a guardian's children's): those of their own enrollments.
  const lessons = useLearnerClassLessons()
  const classLessonsOf = (subject: MySchoolSubject) => (lessons.settled && user ? enrollmentLessonCount(lessons.items, subject.classId, user.id) : 0)
  const total = (pick: (subject: MySchoolSubject) => number) => subjects.reduce((sum, subject) => sum + pick(subject), 0)
  return (
    <>
      <header className="hub-header">
        <div className="hub-header__info">
          <h1 className="hub-header__title">
            <ReadOutlined aria-hidden /> {t('school.mySchool.title')}
          </h1>
          <p className="hub-header__text" data-testid="my-school-section">
            <bdi>{`${localizedLabel(section.gradeName, language)} — ${localizedLabel(section.name, language)}`}</bdi>
          </p>
        </div>
        <div className="hub-stats">
          <Stat value={subjects.length} label={t('school.stats.subjects')} />
          <Stat value={total((subject) => subject.lessonsPublished + classLessonsOf(subject))} label={t('school.workspace.tabs.lessons')} testId="my-school-stat-lessons" />
          <Stat value={total((subject) => subject.exams)} label={t('school.workspace.tabs.exams')} />
        </div>
      </header>
      {!section.isActive ? (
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
              <SubjectCard key={subject.id} item={subject} classLessons={classLessonsOf(subject)} />
            ))}
          </div>
        </>
      )}
    </>
  )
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

function SubjectCard({ item, classLessons }: { item: MySchoolSubject; classLessons: number }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const name = localizedLabel(item.subject.name, language)
  const description = item.subject.description ? localizedLabel(item.subject.description, language) : null
  const percent = item.progress.percent ?? 0
  return (
    <article className="hub-card" data-testid={`my-school-subject-${item.id}`}>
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
      {item.lessonsPublished > 0 ? (
        <div className="hub-progress">
          <div className="hub-progress__text">
            <span>{t('school.mySchool.progress')}</span>
            <span>
              <bdi dir="ltr">
                {item.progress.completed} / {item.progress.required}
              </bdi>{' '}
              ({t('learn.progress.percent', { percent })})
            </span>
          </div>
          <div className="hub-progress__bar" role="progressbar" aria-label={`${t('school.mySchool.progress')}: ${name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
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
        <Link className="hub-card__browse" to={mySchoolSubjectPath(item.id)} aria-label={t('school.mySchool.openSubject', { name })}>
          {t('school.mySchool.open')}
        </Link>
      </div>
    </article>
  )
}
