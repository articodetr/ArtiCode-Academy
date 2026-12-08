// UX-03 (D-R215): the learner's home starts with «مدرستي» (API-341, by ownership). A student sees the subjects of their
// section with their progress, each opening the subject in «مدرستي»; a guardian sees one card per child — the child's
// grade and section and their subjects — opening that child's «مدرستي». With the home's switch on one student, only
// that student's subjects show. Nothing shows when there is nothing of the school to show (no section, no child in one)
// or when the academy offers courses only (UX-02, in LearnerHome).
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getMySchool } from '../api/school'
import { useLocalized } from '../i18n/useLocalized'
import { MY_SCHOOL_PAGE_PATH } from '../school/school.view'
import { localizedLabel } from '../users/users.format'
import { mySchoolLink, schoolsToShow } from './homes.data'
import type { SchoolOf } from './homes.data'
import { Panel } from './LearnerPanel'
import { useLoad } from './useLoad'

/**
 * Every student whose school the caller reads, each with their own answer: the first read names them all (self first,
 * then the children), then one read per other student. `only` narrows it to one of them (the home's switch).
 */
async function loadSchools(only: string | undefined, signal: AbortSignal): Promise<SchoolOf[]> {
  const first = await getMySchool(signal, only)
  const students = only ? first.students.filter((student) => student.id === only) : first.students
  return Promise.all(
    students.map(async (student) => ({ student, school: first.student?.id === student.id ? first : await getMySchool(signal, student.id) })),
  )
}

export function LearnerSchool({ studentId }: { studentId: string | undefined }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const schools = useLoad<SchoolOf[]>(`learner:school:${studentId ?? 'all'}`, true, (signal) => loadSchools(studentId, signal))
  // A failure or the first read leaves the home as it was: the school is one part of it, never a blocker.
  const shown = schoolsToShow(schools.data ?? [])
  if (shown.length === 0) return null

  return (
    <Panel title={t('dashboard.homes.mySchool')} extra={<Link to={MY_SCHOOL_PAGE_PATH}>{t('dashboard.homes.openSchool')}</Link>} className="lh-school">
      {shown.map(({ student, school }) => {
        const section = school.section!
        const where = `${localizedLabel(section.gradeName, language)} — ${localizedLabel(section.name, language)}`
        return (
          <div key={student.id} className="lh-school__student" data-testid={`home-school-${student.id}`}>
            {student.relation === 'child' || shown.length > 1 ? (
              <h3 className="lh-school__name">
                <Link to={mySchoolLink(student)}>
                  <bdi>{student.relation === 'self' ? t('dashboard.learner.me') : student.displayName || student.fullName}</bdi>
                </Link>
                <small>
                  <bdi>{where}</bdi>
                </small>
              </h3>
            ) : (
              <p className="db-muted">
                <bdi>{where}</bdi>
              </p>
            )}
            {school.subjects.length === 0 ? (
              <p className="db-muted">{t('dashboard.homes.noSubjects')}</p>
            ) : (
              <ul className="lh-school__subjects">
                {school.subjects.map((subject) => (
                  <li key={subject.id}>
                    <Link to={mySchoolLink(student, subject.id)} className="lh-school__subject">
                      <span className="lh-school__subject-name">
                        <bdi>{localizedLabel(subject.subject.name, language)}</bdi>
                      </span>
                      <small className="db-muted">
                        {subject.progress.percent === null ? t('dashboard.homes.noProgress') : t('dashboard.homes.progress', { percent: subject.progress.percent })}
                      </small>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )
      })}
    </Panel>
  )
}
