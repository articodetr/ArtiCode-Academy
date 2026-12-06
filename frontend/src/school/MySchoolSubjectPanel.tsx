// One subject of the student's own section (MOD-21), shown below the subject cards of «مدرستي» since CH-0403 — the way
// «دوراتي» shows a course below its cards — in place of the subject's own page (`/my-school/<id>`, which now redirects
// to `/my-school?subject=<id>`). Two tabs:
// - «الدروس والاختبارات»: the lessons panel of «دوراتي» (HubLessons) on the subject's hidden course — its title
//   «دروس: <المادة>», the levels, «الكل / المباشرة / المسجلة», «تابع من حيث توقفت», the lesson playing in its popup with
//   its completion, the lessons the teacher adds to the class (API-101, the page's one read), and «اختبارات المادة»;
// - «درجاتي»: the student's own scores and final grade in this subject (API-129 narrowed to its class).
// The subject's name heads each tab; its teacher, description and progress are on its card above. The server answers a
// student about their own section alone (API-341) and their own enrollment alone (API-229/230).
import { Alert, Button, Card, Flex, Skeleton, Tabs } from 'antd'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { MyLearningCourse, ProgressCounts } from '../api/learning'
import { listMyGrades } from '../api/myGrades'
import type { MyGradeItem } from '../api/myGrades'
import type { MySchoolSubject } from '../api/school'
import { useLoad } from '../dashboard/useLoad'
import { FinalGrade, GradeComponents } from '../grades/MyGradeParts'
import { useLocalized } from '../i18n/useLocalized'
import { CurriculumTermsProvider } from '../curriculum/CurriculumTermsProvider'
import { HubLessons } from '../learn/hub/HubLessons'
import { enrollmentLessonsOf } from '../learn/hub/classLessons.view'
import type { LearnerClassLessons } from '../lessons/useLearnerClassLessons'
import { localizedLabel } from '../users/users.format'

export interface MySchoolSubjectPanelProps {
  subject: MySchoolSubject
  /** The student's own enrollment in the subject's hidden course (API-229, `relation: self`). */
  course: MyLearningCourse
  /** The page's one read of the learner's class lessons (API-101). */
  lessons: LearnerClassLessons
  /** The course's counts as the server last answered them: the subject's card follows them. */
  onProgress: (courseId: string, counts: ProgressCounts) => void
}

export function MySchoolSubjectPanel({ subject, course, lessons, onProgress }: MySchoolSubjectPanelProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  // A finished exam may have brought a score: «درجاتي» reads again the next time it opens.
  const [gradesVersion, setGradesVersion] = useState(0)
  const examClosed = useCallback(() => setGradesVersion((version) => version + 1), [])
  const name = localizedLabel(subject.subject.name, language)
  // The panel and the player name the subject, not the long name of its hidden course.
  const shownCourse: MyLearningCourse = { ...course, course: { ...course.course, name: subject.subject.name } }

  return (
    <div className="hub-subject" data-testid={`my-school-panel-${subject.id}`}>
      <Tabs
        items={[
          {
            key: 'lessons',
            label: t('school.mySchool.tabs.lessons'),
            children: (
              // D-R212: a school subject's levels are its units («الوحدة الأولى»).
              <CurriculumTermsProvider term="unit">
                <HubLessons
                  course={shownCourse}
                  onProgress={onProgress}
                  onExamClosed={examClosed}
                  schoolSubject
                  classLessons={{
                    items: enrollmentLessonsOf(lessons.items, course.class.id, course.student.id),
                    pending: !lessons.settled,
                    failed: lessons.failed,
                    onRetry: lessons.reload,
                  }}
                />
              </CurriculumTermsProvider>
            ),
          },
          {
            key: 'grades',
            label: t('school.mySchool.tabs.grades'),
            children: (
              <section className="hub-panel" aria-label={`${t('school.mySchool.tabs.grades')}: ${name}`}>
                <div className="hub-panel__head">
                  <h2 className="hub-panel__title">
                    <span>{t('school.mySchool.tabs.grades')}:</span> <span className="hub-gold">{name}</span>
                  </h2>
                </div>
                <SubjectGrades key={gradesVersion} classId={course.class.id} studentId={course.student.id} />
              </section>
            ),
          },
        ]}
      />
    </div>
  )
}

/** The student's scores and final grade in the subject (API-129 narrowed to its class) — also a guardian's child's. */
export function SubjectGrades({ classId, studentId }: { classId: string; studentId: string }) {
  const { t } = useTranslation()
  const grades = useLoad<MyGradeItem | null>(`school:grades:${classId}:${studentId}`, true, (signal) =>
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
