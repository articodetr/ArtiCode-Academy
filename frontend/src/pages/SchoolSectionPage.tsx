// One section of a grade (MOD-21) in five tabs — overview, students, subjects, teachers, grades. The open tab lives in
// the address (`?tab=`), so a reload keeps it. The section is read once; a write answers with it or has it read again.
import { EditOutlined, LockOutlined } from '@ant-design/icons'
import { Alert, Button, Card, Skeleton, Space, Statistic, Tabs } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams, useSearchParams } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { getSection } from '../api/school'
import type { SchoolSectionDetail } from '../api/school'
import { StatusTag } from '../components/StatusTag'
import { useLoad } from '../dashboard/useLoad'
import { useLocalized } from '../i18n/useLocalized'
import { LoadFailure, SchoolHeading } from '../school/SchoolParts'
import { EditSectionModal } from '../school/SchoolUnitModals'
import { CloseYearModal, WaitingList } from '../school/SchoolYear'
import { mayCloseYear } from '../school/schoolYear.view'
import { SectionOverviewTab, SectionResultsTab, SectionStudentsTab, SectionSubjectsTab, SectionTeachersTab } from '../school/SectionTabs'
import { SCHOOL_PAGE_PATH, SECTION_TABS, TAB_PARAM, gradePagePath, tabOf } from '../school/school.view'
import { localizedLabel } from '../users/users.format'

export function SchoolSectionPage() {
  const { sectionId = '' } = useParams()
  // A fresh page per section: nothing of the previous one is kept.
  return <SectionPage key={sectionId} sectionId={sectionId} />
}

function SectionPage({ sectionId }: { sectionId: string }) {
  const { t } = useTranslation()
  const read = useLoad<SchoolSectionDetail>(`school:section:${sectionId}`, true, (signal) => getSection(sectionId, signal))
  // What the page shows: the last read, or the answer of a write since. Kept while the section is read again.
  const [shown, setShown] = useState<SchoolSectionDetail | null>(null)
  const [seen, setSeen] = useState<SchoolSectionDetail | null>(null)
  if (read.data && read.data !== seen) {
    setSeen(read.data)
    setShown(read.data)
  }

  if (shown && !read.error) return <SectionContent section={shown} onChanged={setShown} onReload={read.retry} />
  return (
    <>
      <SchoolHeading title="…" crumbs={[{ title: t('school.title'), to: SCHOOL_PAGE_PATH }, { title: '…' }]} />
      {read.error ? <LoadFailure error={read.error} goneText={t('school.sections.notFound')} onRetry={read.retry} /> : <Skeleton active paragraph={{ rows: 6 }} />}
    </>
  )
}

interface SectionContentProps {
  section: SchoolSectionDetail
  onChanged: (section: SchoolSectionDetail) => void
  onReload: () => void
}

function SectionContent({ section, onChanged, onReload }: SectionContentProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const [params, setParams] = useSearchParams()
  const [editing, setEditing] = useState(false)
  // TSK-097: «إغلاق العام» for whoever may close it (API-379's keys).
  const { hasPermission } = useAuth()
  const [closingYear, setClosingYear] = useState(false)
  const tab = tabOf(params.get(TAB_PARAM), SECTION_TABS)
  const name = localizedLabel(section.name, language)
  const gradeName = localizedLabel(section.grade.name, language)
  const open = section.isActive && section.grade.isActive
  const shared = { section, open, onChanged, onReload }

  return (
    <div className="school-admin">
      <SchoolHeading
        title={`${gradeName} — ${name}`}
        crumbs={[{ title: t('school.title'), to: SCHOOL_PAGE_PATH }, { title: gradeName, to: gradePagePath(section.grade.id) }, { title: name }]}
        tags={<StatusTag value={open ? 'active' : 'inactive'} />}
        extra={
          <Space wrap>
            {mayCloseYear(hasPermission) ? (
              <Button icon={<LockOutlined />} onClick={() => setClosingYear(true)}>
                {t('school.year.closeButton')}
              </Button>
            ) : null}
            <Button icon={<EditOutlined />} onClick={() => setEditing(true)}>
              {t('common.edit')}
            </Button>
          </Space>
        }
      />
      {section.grade.isActive ? null : <Alert type="warning" showIcon title={t('school.grade.inactive')} style={{ marginBottom: 16 }} />}
      {section.isActive ? null : <Alert type="warning" showIcon title={t('school.sections.inactive')} style={{ marginBottom: 16 }} />}
      <div className="school-stats school-detail-stats">
        {(['students', 'subjects', 'teachers'] as const).map((key) => <Card className="school-stat-card" key={key}><Statistic title={t(`school.stats.${key}`)} value={section.counts[key]} /></Card>)}
      </div>
      <Card className="school-admin-panel">
        <Tabs
          activeKey={tab}
          onChange={(key) => setParams(key === SECTION_TABS[0] ? {} : { [TAB_PARAM]: key }, { replace: true })}
          // A tab is read when it is opened, and again the next time: the grades follow what the teachers record.
          destroyOnHidden
          items={[
            { key: 'overview', label: t('school.sections.tabs.overview'), children: <SectionOverviewTab section={section} /> },
            { key: 'students', label: `${t('school.sections.tabs.students')} (${section.counts.students})`, children: <SectionStudentsTab {...shared} /> },
            { key: 'waiting', label: t('school.year.waiting.tab'), children: <WaitingList sectionId={section.id} onActivated={onReload} /> },
            { key: 'subjects', label: `${t('school.sections.tabs.subjects')} (${section.counts.subjects})`, children: <SectionSubjectsTab {...shared} /> },
            { key: 'teachers', label: `${t('school.sections.tabs.teachers')} (${section.counts.teachers})`, children: <SectionTeachersTab {...shared} /> },
            { key: 'results', label: t('school.sections.tabs.results'), children: <SectionResultsTab section={section} /> },
          ]}
        />
      </Card>
      {closingYear ? (
        <CloseYearModal
          section={section}
          onClose={() => setClosingYear(false)}
          onClosed={() => {
            setClosingYear(false)
            onReload()
          }}
        />
      ) : null}
      {editing ? (
        <EditSectionModal
          section={section}
          onClose={() => setEditing(false)}
          onSaved={(saved) => {
            setEditing(false)
            onChanged(saved)
          }}
        />
      ) : null}
    </div>
  )
}
