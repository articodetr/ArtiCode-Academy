// One subject of a guardian's child's section (MOD-21, CH-0442), shown below the subject cards of «مدرستي» as the
// student's own panel is (MySchoolSubjectPanel) — read-only: the lessons themselves open for the student alone (the
// learner routes API-229..234 answer the caller's own enrollment only, D-R139), so a parent follows the subject through
// two tabs:
// - «الحصص»: the class lessons of the subject for that child, with the child's attendance (API-101 — «دروسي», already
//   a guardian's read; the same list as a class page of «دوراتي»);
// - «الدرجات»: the child's scores and final grade in the subject (API-129 narrowed to its class and child).
// The progress, the teacher and the description are on the subject's card above (API-341 with `studentId`).
import { Card, Tabs } from 'antd'
import { useTranslation } from 'react-i18next'
import type { MySchoolStudent, MySchoolSubject } from '../api/school'
import { useMyClasses } from '../enrollments/useMyClasses'
import { useLocalized } from '../i18n/useLocalized'
import { MyLessonsList } from '../lessons/MyLessonsList'
import { useAcademyZone } from '../lessons/useAcademyZone'
import { displayNameOf, localizedLabel } from '../users/users.format'
import { SubjectGrades } from './MySchoolSubjectPanel'

export interface ChildSubjectPanelProps {
  subject: MySchoolSubject
  child: MySchoolStudent
}

export function ChildSubjectPanel({ subject, child }: ChildSubjectPanelProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const zone = useAcademyZone()
  const myClasses = useMyClasses()
  const name = localizedLabel(subject.subject.name, language)
  const childName = displayNameOf(child)

  const heading = (label: string) => (
    <div className="hub-panel__head">
      <h2 className="hub-panel__title">
        <span>{label}:</span> <span className="hub-accent">{name}</span>
      </h2>
    </div>
  )

  return (
    <div className="hub-subject" data-testid={`my-school-child-panel-${subject.id}`}>
      <p className="hub-card__note" data-testid="my-school-child-note">
        {t('school.mySchool.guardian.readOnly', { name: childName })}
      </p>
      <Tabs
        items={[
          {
            key: 'sessions',
            label: t('school.mySchool.guardian.tabs.sessions'),
            children: (
              <section className="hub-panel" aria-label={`${t('school.mySchool.guardian.tabs.sessions')}: ${name}`}>
                {heading(t('school.mySchool.guardian.tabs.sessions'))}
                {zone.settled && !myClasses.loading ? (
                  <MyLessonsList key={`${subject.classId}:${child.id}:${zone.timeZone}`} dayZone={zone.timeZone} myClasses={myClasses} classId={subject.classId} initialStudentId={child.id} />
                ) : (
                  <Card loading />
                )}
              </section>
            ),
          },
          {
            key: 'grades',
            label: t('school.mySchool.guardian.tabs.grades'),
            children: (
              <section className="hub-panel" aria-label={`${t('school.mySchool.guardian.tabs.grades')}: ${name}`}>
                {heading(t('school.mySchool.guardian.tabs.grades'))}
                <SubjectGrades classId={subject.classId} studentId={child.id} />
              </section>
            ),
          },
        ]}
      />
    </div>
  )
}
