// One subject of the student's own section (MOD-21): its name and teacher, its published lessons with their videos and
// files (the lessons panel of «دوراتي» — HubLessons — on the subject's hidden course), its exams with the student's own
// results, the live sessions of its class, and «درجاتي» — the student's own scores and final grade in this subject
// (API-129). Opened from «مدرستي»; the server answers a student about their own section alone.
import { ArrowLeftOutlined, ArrowRightOutlined, UserOutlined } from '@ant-design/icons'
import { Alert, Button, Card, ConfigProvider, Flex, Skeleton, Tabs } from 'antd'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import type { MyLearningCourse, ProgressCounts } from '../api/learning'
import { getMyLearning } from '../api/learning'
import { listMyGrades } from '../api/myGrades'
import type { MyGradeItem } from '../api/myGrades'
import { getMySchool } from '../api/school'
import type { MySchoolSubject } from '../api/school'
import { useLoad } from '../dashboard/useLoad'
import { FinalGrade, GradeComponents } from '../grades/MyGradeParts'
import { useLocalized } from '../i18n/useLocalized'
import { HubLessons } from '../learn/hub/HubLessons'
import { enrollmentLessonsOf } from '../learn/hub/classLessons.view'
import { HUB_ANTD_THEME } from '../learn/hub/hub.theme'
import { useLearnerClassLessons } from '../lessons/useLearnerClassLessons'
import { MY_SCHOOL_PAGE_PATH, schoolFailureKey } from '../school/school.view'
import { displayNameOf, localizedLabel } from '../users/users.format'
import '../publicCatalog/publicFonts.css'
import '../learn/learn.css'
import '../learn/hub/hub.css'

interface Opened {
  subject: MySchoolSubject
  course: MyLearningCourse
}

/** The subject of the caller's section and their own enrollment in its course; null when it is not one of theirs. */
async function readSubject(id: string, signal: AbortSignal): Promise<Opened | null> {
  const [school, learning] = await Promise.all([getMySchool(signal), getMyLearning(signal, 'only')])
  const subject = school.subjects.find((item) => item.id === id)
  const course = subject && learning.items.find((item) => item.relation === 'self' && item.class.id === subject.classId)
  return subject && course ? { subject, course } : null
}

export function MySchoolSubjectPage() {
  const { subjectId = '' } = useParams()
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const read = useLoad<Opened | null>(`school:mine:${subjectId}`, true, (signal) => readSubject(subjectId, signal))
  const back = (
    <Button icon={i18n.dir() === 'rtl' ? <ArrowRightOutlined aria-hidden /> : <ArrowLeftOutlined aria-hidden />} onClick={() => void navigate(MY_SCHOOL_PAGE_PATH)}>
      {t('school.mySchool.back')}
    </Button>
  )

  return (
    <ConfigProvider theme={HUB_ANTD_THEME}>
      <div className="hub-sessions">
        <div style={{ marginBottom: 16 }}>{back}</div>
        {read.error ? (
          <Alert
            type="error"
            showIcon
            title={t('school.loadError')}
            description={t(schoolFailureKey(read.error))}
            action={
              <Button size="small" onClick={read.retry}>
                {t('school.retry')}
              </Button>
            }
          />
        ) : read.loading ? (
          <Skeleton active paragraph={{ rows: 8 }} />
        ) : read.data ? (
          <SubjectContent key={read.data.subject.id} {...read.data} />
        ) : (
          <div className="hub-empty" data-testid="my-school-subject-gone">
            <p>{t('school.mySchool.notFound')}</p>
          </div>
        )}
      </div>
    </ConfigProvider>
  )
}

function SubjectContent({ subject, course }: Opened) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const lessons = useLearnerClassLessons()
  const [counts, setCounts] = useState<ProgressCounts>(course.progress)
  // A finished exam may have brought a score: «درجاتي» reads again the next time it opens.
  const [gradesVersion, setGradesVersion] = useState(0)
  const onProgress = useCallback((_courseId: string, next: ProgressCounts) => setCounts(next), [])
  const name = localizedLabel(subject.subject.name, language)
  const description = subject.subject.description ? localizedLabel(subject.subject.description, language) : null
  const teacher = subject.teacher ? displayNameOf(subject.teacher) : t('school.subjects.noTeacher')
  // The panel and the player name the subject, not the long name of its hidden course.
  const shownCourse: MyLearningCourse = { ...course, course: { ...course.course, name: subject.subject.name } }

  return (
    <>
      <header className="hub-header">
        <div className="hub-header__info">
          <h1 className="hub-header__title">
            <bdi>{name}</bdi>
          </h1>
          <p className="hub-header__text">
            <UserOutlined aria-hidden /> {t('school.mySchool.teacher', { name: teacher })}
          </p>
          {description ? <p className="hub-header__text">{description}</p> : null}
        </div>
        <div className="hub-stats">
          <div className="hub-stat">
            <div>
              <strong className="hub-stat__value" data-testid="my-school-subject-progress">
                {counts.percent === null ? '—' : t('learn.progress.percent', { percent: counts.percent })}
              </strong>
              <span className="hub-stat__label">{t('school.mySchool.progress')}</span>
            </div>
          </div>
        </div>
      </header>
      <Tabs
        items={[
          {
            key: 'lessons',
            label: t('school.mySchool.tabs.lessons'),
            children: (
              <HubLessons
                course={shownCourse}
                onProgress={onProgress}
                onExamClosed={() => setGradesVersion((version) => version + 1)}
                schoolSubject
                classLessons={{
                  items: enrollmentLessonsOf(lessons.items, course.class.id, course.student.id),
                  pending: !lessons.settled,
                  failed: lessons.failed,
                  onRetry: lessons.reload,
                }}
              />
            ),
          },
          { key: 'grades', label: t('school.mySchool.tabs.grades'), children: <SubjectGrades key={gradesVersion} classId={course.class.id} studentId={course.student.id} /> },
        ]}
      />
    </>
  )
}

/** The student's own scores and final grade in the subject (API-129 narrowed to its class). */
function SubjectGrades({ classId, studentId }: { classId: string; studentId: string }) {
  const { t } = useTranslation()
  const grades = useLoad<MyGradeItem | null>(`school:grades:${classId}`, true, (signal) =>
    listMyGrades({ classId, studentId }, signal).then((list) => list.items.find((item) => item.class.id === classId && item.student.id === studentId) ?? null),
  )
  if (grades.loading) return <Skeleton active paragraph={{ rows: 4 }} />
  if (grades.error) {
    return (
      <Alert
        type="error"
        showIcon
        title={t('school.mySchool.grades.error')}
        action={
          <Button size="small" onClick={grades.retry}>
            {t('school.retry')}
          </Button>
        }
      />
    )
  }
  const item = grades.data
  if (!item || (item.components.length === 0 && item.final === null)) {
    return (
      <div className="hub-empty">
        <p>{t('school.mySchool.grades.empty')}</p>
      </div>
    )
  }
  return (
    <Card size="small" data-testid="my-school-grades">
      <Flex vertical gap={16}>
        <FinalGrade final={item.final} />
        <GradeComponents item={item} />
      </Flex>
    </Card>
  )
}
