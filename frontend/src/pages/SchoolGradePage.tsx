// One grade of the school (MOD-21): its sections as cards — add (starting with the grade's subjects), edit, manage and
// delete an unused one — and its subjects, with adding one to every section at once.
import { BookOutlined, DeleteOutlined, EditOutlined, PlusOutlined, SettingOutlined, TeamOutlined, UserOutlined } from '@ant-design/icons'
import { Alert, App, Button, Card, Empty, Flex, Popconfirm, Skeleton, Statistic, Tag, Typography } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { deleteSection, getGrade } from '../api/school'
import type { SchoolGradeDetail, SchoolSection } from '../api/school'
import { StatusTag } from '../components/StatusTag'
import { useSubjects } from '../courses/useSubjects'
import { useLoad } from '../dashboard/useLoad'
import { useLocalized } from '../i18n/useLocalized'
import { AddSubjectModal } from '../school/SchoolPeopleModals'
import { Count, LoadFailure, SchoolHeading } from '../school/SchoolParts'
import { CreateSectionModal, EditSectionModal, GradeModal } from '../school/SchoolUnitModals'
import { SCHOOL_PAGE_PATH, schoolFailureKey, sectionPagePath } from '../school/school.view'
import { localizedLabel } from '../users/users.format'
import '../school/school.css'

type Dialog = { kind: 'grade' } | { kind: 'newSection' } | { kind: 'section'; section: SchoolSection } | { kind: 'subject' }

export function SchoolGradePage() {
  const { gradeId = '' } = useParams()
  const { t } = useTranslation()
  const { language } = useLocalized()
  const grade = useLoad<SchoolGradeDetail>(`school:grade:${gradeId}`, true, (signal) => getGrade(gradeId, signal))
  // The last answer stays on screen while the page reads the grade again after a write.
  const [last, setLast] = useState<SchoolGradeDetail | null>(null)
  if (grade.data && grade.data !== last) setLast(grade.data)
  const shown = grade.data ?? (last?.id === gradeId && !grade.error ? last : null)
  const name = shown ? localizedLabel(shown.name, language) : '…'

  return (
    <>
      {shown ? (
        <GradeContent grade={shown} onReload={grade.retry} />
      ) : (
        <>
          <SchoolHeading title={name} crumbs={[{ title: t('school.title'), to: SCHOOL_PAGE_PATH }, { title: name }]} />
          {grade.error ? <LoadFailure error={grade.error} goneText={t('school.grade.notFound')} onRetry={grade.retry} /> : <Skeleton active paragraph={{ rows: 6 }} />}
        </>
      )}
    </>
  )
}

function GradeContent({ grade, onReload }: { grade: SchoolGradeDetail; onReload: () => void }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { message } = App.useApp()
  const navigate = useNavigate()
  const subjects = useSubjects()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const name = localizedLabel(grade.name, language)
  const close = () => setDialog(null)
  const saved = () => {
    close()
    onReload()
  }

  const remove = async (section: SchoolSection) => {
    setBusy(section.id)
    try {
      await deleteSection(section.id)
      message.success(t('school.sections.deleted'))
    } catch (caught) {
      message.error(t(schoolFailureKey(caught)))
    } finally {
      setBusy(null)
      onReload()
    }
  }

  return (
    <div className="school-admin">
      <SchoolHeading
        title={name}
        subtitle={grade.description ? localizedLabel(grade.description, language) : null}
        crumbs={[{ title: t('school.title'), to: SCHOOL_PAGE_PATH }, { title: name }]}
        tags={<StatusTag value={grade.isActive ? 'active' : 'inactive'} />}
        extra={
          <>
            <Button icon={<EditOutlined />} onClick={() => setDialog({ kind: 'grade' })}>
              {t('common.edit')}
            </Button>
            <Button icon={<BookOutlined />} disabled={!grade.isActive || !grade.sections.some((section) => section.isActive)} onClick={() => setDialog({ kind: 'subject' })}>
              {t('school.grade.addSubject')}
            </Button>
            <Button type="primary" icon={<PlusOutlined />} disabled={!grade.isActive} onClick={() => setDialog({ kind: 'newSection' })}>
              {t('school.grade.addSection')}
            </Button>
          </>
        }
      />
      {grade.isActive ? null : <Alert type="warning" showIcon title={t('school.grade.inactive')} style={{ marginBottom: 16 }} />}

      <div className="school-stats school-detail-stats">
        {(['sections', 'students', 'subjects'] as const).map((key) => <Card className="school-stat-card" key={key}><Statistic title={t(`school.stats.${key}`)} value={grade.counts[key]} /></Card>)}
      </div>
      <Card className="school-admin-panel school-grade-subjects"><Flex wrap gap={8} align="center">
        <Typography.Text strong>{t('school.grade.subjects')}:</Typography.Text>
        {grade.subjects.length === 0 ? <Typography.Text type="secondary">{t('school.grade.noSubjects')}</Typography.Text> : null}
        {grade.subjects.map((subject) => (
          <Tag key={subject.id} color="purple">
            <bdi>{localizedLabel(subject.name, language)}</bdi>
          </Tag>
        ))}
      </Flex></Card>

      <Typography.Title level={4}>{t('school.grade.sections')}</Typography.Title>
      {grade.sections.length === 0 ? (
        <Empty description={t('school.grade.empty')} />
      ) : (
        <div className="school-grid">
          {grade.sections.map((section) => {
            const label = localizedLabel(section.name, language)
            return (
              <Card key={section.id} size="small" className={`school-card${section.isActive ? '' : ' school-card--inactive'}`} data-testid={`section-${section.id}`}>
                <div className="school-card__head">
                  <span className="school-unit-icon" aria-hidden><TeamOutlined /></span>
                  <Typography.Title level={5} style={{ margin: 0 }} className="school-card__title">
                    <bdi>{label}</bdi>
                  </Typography.Title>
                  <StatusTag value={section.isActive ? 'active' : 'inactive'} />
                </div>
                <div className="school-card__counts">
                  <Count kind="students" count={section.counts.students} icon={<TeamOutlined aria-hidden />} />
                  <Count kind="subjects" count={section.counts.subjects} icon={<BookOutlined aria-hidden />} />
                  <Count kind="teachers" count={section.counts.teachers} icon={<UserOutlined aria-hidden />} />
                </div>
                <div className="school-card__actions">
                  <Button type="primary" size="small" icon={<SettingOutlined />} aria-label={`${t('school.sections.manage')}: ${label}`} onClick={() => void navigate(sectionPagePath(section.id))}>
                    {t('school.sections.manage')}
                  </Button>
                  <Button size="small" icon={<EditOutlined />} aria-label={`${t('common.edit')}: ${label}`} onClick={() => setDialog({ kind: 'section', section })}>
                    {t('common.edit')}
                  </Button>
                  {/* Offered to a section that looks unused; the server refuses one that ever had a student. */}
                  {section.counts.students === 0 && section.counts.subjects === 0 ? (
                    <Popconfirm
                      title={t('school.sections.deleteConfirm', { name: label })}
                      okText={t('school.sections.delete')}
                      okButtonProps={{ danger: true }}
                      cancelText={t('common.cancel')}
                      onConfirm={() => remove(section)}
                    >
                      <Button size="small" danger icon={<DeleteOutlined />} aria-label={`${t('school.sections.delete')}: ${label}`} loading={busy === section.id} />
                    </Popconfirm>
                  ) : null}
                </div>
              </Card>
            )
          })}
        </div>
      )}

      {dialog?.kind === 'grade' ? <GradeModal grade={grade} onClose={close} onSaved={saved} /> : null}
      {dialog?.kind === 'newSection' ? <CreateSectionModal grade={grade} subjects={subjects} onClose={close} onCreated={saved} /> : null}
      {dialog?.kind === 'section' ? <EditSectionModal section={dialog.section} onClose={close} onSaved={saved} /> : null}
      {dialog?.kind === 'subject' ? <AddSubjectModal target={{ kind: 'grade', grade }} subjects={subjects} onClose={close} onAdded={saved} /> : null}
    </div>
  )
}
