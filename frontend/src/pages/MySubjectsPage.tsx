// «موادي الدراسية» (MOD-21) — a teacher's own subjects of the school, by ownership (GET /api/me/school/teaching): the
// subjects taught now whose class they teach, grouped by grade and section, each opening its page. Read only: the
// office decides who teaches what.
import { FileDoneOutlined, FolderOpenOutlined, PlayCircleOutlined, TeamOutlined } from '@ant-design/icons'
import { Button, Card, Empty, Skeleton, Typography } from 'antd'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { listMyTeaching } from '../api/school'
import { PageHeader } from '../components/PageHeader'
import { useLoad } from '../dashboard/useLoad'
import { useLocalized } from '../i18n/useLocalized'
import { Count, LoadFailure } from '../school/SchoolParts'
import { groupBySection, teachingSubjectPath } from '../school/school.view'
import { localizedLabel } from '../users/users.format'
import '../school/school.css'

export function MySubjectsPage() {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const navigate = useNavigate()
  const teaching = useLoad('school:teaching', true, (signal) => listMyTeaching(signal).then((list) => list.items))

  return (
    <>
      <PageHeader title={t('school.teaching.title')} subtitle={t('school.teaching.subtitle')} />
      {teaching.error ? (
        <LoadFailure error={teaching.error} onRetry={teaching.retry} />
      ) : teaching.loading ? (
        <Skeleton active paragraph={{ rows: 6 }} />
      ) : (teaching.data ?? []).length === 0 ? (
        <Empty description={t('school.teaching.empty')} />
      ) : (
        groupBySection(teaching.data ?? []).map((group) => (
          <section key={group.sectionId} className="school-group" data-testid={`teaching-section-${group.sectionId}`}>
            <Typography.Title level={4}>
              <bdi>{`${localizedLabel(group.section.grade.name, language)} — ${localizedLabel(group.section.name, language)}`}</bdi>
            </Typography.Title>
            <div className="school-grid">
              {group.subjects.map((link) => {
                const name = localizedLabel(link.subject.name, language)
                return (
                  <Card key={link.id} size="small" className="school-card" data-testid={`teaching-${link.id}`}>
                    <Typography.Title level={5} style={{ margin: 0 }}>
                      <bdi>{name}</bdi>
                    </Typography.Title>
                    <div className="school-card__counts">
                      <Count kind="students" count={link.stats.students} icon={<TeamOutlined aria-hidden />} />
                      <Count kind="lessons" count={link.stats.lessons} icon={<PlayCircleOutlined aria-hidden />} />
                      <Count kind="exams" count={link.stats.exams} icon={<FileDoneOutlined aria-hidden />} />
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
          </section>
        ))
      )}
    </>
  )
}
