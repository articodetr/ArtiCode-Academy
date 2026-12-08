// UX-07 (D-R216): «أنشئ مدرستك» — a panel at the top of «الفصول الدراسية» that walks a new school through its five
// steps (grades → sections → subjects → teachers → students) with the next one highlighted. Every step opens the form
// that already does it: a new grade here, a grade's or a section's page for the rest, and the student import from an
// Excel or CSV file (ImportStudentsModal). It reads only the overview the page already holds; once every step is done
// it folds into one «دليل إعداد المدرسة» button that opens it again.
import { CheckCircleFilled, FileExcelOutlined, PlusOutlined, RightOutlined } from '@ant-design/icons'
import { Button, Card, Flex, Steps, Typography } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import type { SchoolOverview, SchoolSectionRef } from '../api/school'
import { useAuth } from '../auth/auth-context'
import { useLocalized } from '../i18n/useLocalized'
import { localizedLabel } from '../users/users.format'
import { ImportStudentsModal } from './ImportStudentsModal'
import { isSectionRef, setupStateOf, SETUP_STEPS } from './schoolSetup'
import type { SetupStep } from './schoolSetup'
import { GradeModal } from './SchoolUnitModals'
import { gradePagePath, sectionPagePath } from './school.view'

interface SchoolSetupPanelProps {
  overview: SchoolOverview
  /** Opens the page's «المواد الدراسية» tab (the subjects list every section draws from). */
  onOpenSubjects: (() => void) | null
  onChanged: () => void
}

export function SchoolSetupPanel({ overview, onOpenSubjects, onChanged }: SchoolSetupPanelProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { hasPermission } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [addingGrade, setAddingGrade] = useState(false)
  const [importing, setImporting] = useState<SchoolSectionRef | null>(null)
  const state = setupStateOf(overview)

  const modals = (
    <>
      {addingGrade ? (
        <GradeModal
          grade={null}
          onClose={() => setAddingGrade(false)}
          onSaved={() => {
            setAddingGrade(false)
            onChanged()
          }}
        />
      ) : null}
      {importing ? <ImportStudentsModal section={importing} onClose={() => setImporting(null)} onImported={() => onChanged()} /> : null}
    </>
  )

  if (state.current === null && !open) {
    return (
      <Flex justify="end" style={{ marginBottom: 12 }}>
        <Button icon={<CheckCircleFilled style={{ color: 'var(--ant-color-success, #52c41a)' }} />} onClick={() => setOpen(true)}>
          {t('school.setup.reopen')}
        </Button>
        {modals}
      </Flex>
    )
  }

  const nameOf = (step: SetupStep) => {
    if (!step.first) return ''
    return isSectionRef(step.first) ? `${localizedLabel(step.first.grade.name, language)} — ${localizedLabel(step.first.name, language)}` : localizedLabel(step.first.name, language)
  }

  const actions = (step: SetupStep) => {
    const first = step.first
    switch (step.key) {
      case 'grades':
        return (
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setAddingGrade(true)}>
            {t('school.grades.add')}
          </Button>
        )
      case 'sections':
        return first ? (
          <Button type="primary" icon={<RightOutlined />} onClick={() => void navigate(gradePagePath(first.id))}>
            {t('school.setup.actions.sections', { name: nameOf(step) })}
          </Button>
        ) : null
      case 'subjects':
        return (
          <>
            {overview.subjects === 0 && onOpenSubjects ? (
              <Button type="primary" icon={<PlusOutlined />} onClick={onOpenSubjects}>
                {t('school.setup.actions.subjectsList')}
              </Button>
            ) : null}
            {first ? (
              <Button type={overview.subjects === 0 ? 'default' : 'primary'} icon={<RightOutlined />} onClick={() => void navigate(sectionPagePath(first.id, 'subjects'))}>
                {t('school.setup.actions.subjects', { name: nameOf(step) })}
              </Button>
            ) : null}
          </>
        )
      case 'teachers':
        return (
          <>
            {first ? (
              <Button type="primary" icon={<RightOutlined />} onClick={() => void navigate(sectionPagePath(first.id, 'teachers'))}>
                {t('school.setup.actions.teachers', { name: nameOf(step) })}
              </Button>
            ) : null}
            {hasPermission('users.read') ? <Button onClick={() => void navigate('/users')}>{t('school.setup.actions.users')}</Button> : null}
          </>
        )
      case 'students':
        return first && isSectionRef(first) ? (
          <>
            {hasPermission('users.create') && hasPermission('enrollments.manage') ? (
              <Button type="primary" icon={<FileExcelOutlined />} onClick={() => setImporting(first)}>
                {t('school.setup.actions.import', { name: nameOf(step) })}
              </Button>
            ) : null}
            <Button icon={<RightOutlined />} onClick={() => void navigate(sectionPagePath(first.id, 'students'))}>
              {t('school.setup.actions.students')}
            </Button>
          </>
        ) : null
    }
  }

  const current = state.steps.find((step) => step.key === state.current) ?? null
  const doneCount = state.steps.filter((step) => step.done).length

  return (
    <Card className="school-setup" data-testid="school-setup" style={{ marginBottom: 16 }}>
      <Flex justify="space-between" align="start" wrap gap={8}>
        <div>
          <Typography.Title level={4} style={{ margin: 0 }}>
            {t('school.setup.title')}
          </Typography.Title>
          <Typography.Text type="secondary">{t('school.setup.progress', { done: doneCount, total: SETUP_STEPS.length })}</Typography.Text>
        </div>
        {state.current === null ? <Button onClick={() => setOpen(false)}>{t('school.setup.hide')}</Button> : null}
      </Flex>
      <Steps
        style={{ marginTop: 16 }}
        size="small"
        responsive
        current={current ? SETUP_STEPS.indexOf(current.key) : SETUP_STEPS.length}
        items={state.steps.map((step) => ({
          title: t(`school.setup.steps.${step.key}.title`),
          status: step.done ? 'finish' : step.key === state.current ? 'process' : 'wait',
        }))}
      />
      {current ? (
        <div className="school-setup__now" data-testid={`setup-step-${current.key}`} style={{ marginTop: 16 }}>
          <Typography.Paragraph strong style={{ marginBottom: 4 }}>
            {t(`school.setup.steps.${current.key}.title`)}
          </Typography.Paragraph>
          <Typography.Paragraph type="secondary">
            {t(`school.setup.steps.${current.key}.hint`)}
            {current.missing > 1 ? ` ${t('school.setup.remaining', { n: current.missing })}` : ''}
          </Typography.Paragraph>
          <Flex wrap gap={8}>
            {actions(current)}
          </Flex>
        </div>
      ) : (
        <Typography.Paragraph style={{ marginTop: 16, marginBottom: 0 }}>{t('school.setup.complete')}</Typography.Paragraph>
      )}
      {modals}
    </Card>
  )
}
