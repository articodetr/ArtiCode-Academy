// UX-03 (D-R215): the teacher's home starts with «موادي» — a card per school subject they teach now (API-343, by
// ownership: subject, grade and section, students, published lessons), each opening the subject's page. Nothing shows
// for a teacher without a school subject (one who teaches training courses only) or when the academy offers courses
// only (UX-02). No homework count: since 20261126141500_teacher_without_assignments the teacher role holds no
// assignments key and the teacher's home shows nothing of the assignments (DashboardPage.test).
import { FolderOpenOutlined, PlayCircleOutlined, TeamOutlined } from '@ant-design/icons'
import { Button, Card, Skeleton, Typography } from 'antd'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { listMyTeaching } from '../api/school'
import type { SectionSubject } from '../api/school'
import { useLocalized } from '../i18n/useLocalized'
import { Count, LoadFailure } from '../school/SchoolParts'
import { teachingSubjectPath } from '../school/school.view'
import { localizedLabel } from '../users/users.format'
import { useLoad } from './useLoad'
import '../school/school.css'

/** The space below the cards, kept only while there is something to show. */
const SPACED = { marginBottom: 16 } as const

export function TeacherSubjects() {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const navigate = useNavigate()
  const teaching = useLoad<SectionSubject[]>('school:teaching', true, (signal) => listMyTeaching(signal).then((list) => list.items))

  if (teaching.error)
    return (
      <div style={SPACED}>
        <LoadFailure error={teaching.error} onRetry={teaching.retry} />
      </div>
    )
  if (teaching.loading) return <Skeleton active paragraph={{ rows: 2 }} style={SPACED} />
  const subjects = teaching.data ?? []
  if (subjects.length === 0) return null

  return (
    <Card title={t('dashboard.homes.teacherSubjects')} extra={<Link to="/my-subjects">{t('dashboard.homes.allSubjects')}</Link>} data-testid="home-teacher-subjects" style={SPACED}>
      <div className="school-grid">
        {subjects.map((link) => {
          const name = localizedLabel(link.subject.name, language)
          return (
            <Card key={link.id} size="small" className="school-card" data-testid={`home-subject-${link.id}`}>
              <Typography.Title level={5} style={{ margin: 0 }}>
                <bdi>{name}</bdi>
              </Typography.Title>
              <Typography.Text type="secondary">
                <bdi>{`${localizedLabel(link.section.grade.name, language)} — ${localizedLabel(link.section.name, language)}`}</bdi>
              </Typography.Text>
              <div className="school-card__counts">
                <Count kind="students" count={link.stats.students} icon={<TeamOutlined aria-hidden />} />
                <Count kind="lessons" count={link.stats.lessonsPublished} icon={<PlayCircleOutlined aria-hidden />} />
              </div>
              <div className="school-card__actions">
                <Button type="primary" size="small" icon={<FolderOpenOutlined />} aria-label={`${t('school.teaching.open')}: ${name}`} onClick={() => void navigate(teachingSubjectPath(link.id))}>
                  {t('school.teaching.open')}
                </Button>
              </div>
            </Card>
          )
        })}
      </div>
    </Card>
  )
}
