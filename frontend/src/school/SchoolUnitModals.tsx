// Creating and editing a grade and a section (MOD-21): the name, an optional description of a grade, and the state.
// Each modal is mounted per session, so its form starts from the server's values (KI-049); an edit sends the smallest
// PATCH and nothing when nothing changed. Deactivating asks first, because it stops the subjects under the unit.
import { Alert, App, Form, Input, Modal, Select, Skeleton, Switch } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { listFeePlans } from '../api/feePlans'
import type { FeePlan } from '../api/feePlans'
import { SCHOOL_TEXT_MAX, createGrade, createSection, updateGrade, updateSection } from '../api/school'
import type { SchoolGrade, SchoolGradeDetail, SchoolSectionDetail, SchoolSectionRef } from '../api/school'
import { useAuth } from '../auth/auth-context'
import type { SubjectsState } from '../courses/useSubjects'
import { useLoad } from '../dashboard/useLoad'
import { useLocalized } from '../i18n/useLocalized'
import { localizedLabel } from '../users/users.format'
import { isNameTaken, planGradePatch, planSectionPatch, schoolFailureKey } from './school.view'
import type { GradeFormValues } from './school.view'

/** Asks before a unit is deactivated; resolves true to go on. */
function useConfirmDeactivation() {
  const { t } = useTranslation()
  const { modal } = App.useApp()
  return (unit: 'grades' | 'sections', name: string) =>
    new Promise<boolean>((resolve) => {
      modal.confirm({
        title: t(`school.${unit}.deactivateTitle`, { name }),
        content: t(`school.${unit}.deactivateText`),
        okText: t('school.grades.deactivate'),
        okButtonProps: { danger: true },
        cancelText: t('common.cancel'),
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
      })
    })
}

function useNameRules() {
  const { t } = useTranslation()
  return [
    { required: true, whitespace: true, message: t('school.form.nameRequired') },
    { max: SCHOOL_TEXT_MAX, message: t('school.form.tooLong', { max: SCHOOL_TEXT_MAX }) },
  ]
}

interface GradeModalProps {
  /** The grade to edit; null creates one. */
  grade: SchoolGrade | SchoolGradeDetail | null
  onClose: () => void
  onSaved: (grade: SchoolGrade) => void
}

export function GradeModal({ grade, onClose, onSaved }: GradeModalProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { message } = App.useApp()
  const confirmDeactivation = useConfirmDeactivation()
  const nameRules = useNameRules()
  const [form] = Form.useForm<GradeFormValues>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // TSK-097 (D-R221): an existing grade's fee plan — what a promotion into it invoices; `fee_plans.manage` sets it.
  const { hasPermission } = useAuth()
  const pricing = grade !== null && hasPermission('fee_plans.manage')
  const plans = useLoad<{ items: FeePlan[] }>('school:feePlans', pricing, (signal) => listFeePlans({}, signal))
  const planOptions = (plans.data?.items ?? [])
    .filter((plan) => plan.isActive || plan.id === grade?.feePlanId)
    .map((plan) => ({ value: plan.id, label: `${localizedLabel(plan.name, language)}${plan.isActive ? '' : ` (${t('school.grades.planInactive')})`}` }))

  const submit = async (values: GradeFormValues) => {
    setError(null)
    const patch = grade ? planGradePatch(grade, values) : null
    if (grade && !patch) {
      message.info(t('school.form.nothingChanged'))
      onClose()
      return
    }
    if (grade && patch?.isActive === false && !(await confirmDeactivation('grades', localizedLabel(grade.name, language)))) return
    setSaving(true)
    try {
      const description = values.description?.trim()
      const saved =
        grade && patch
          ? await updateGrade(grade.id, patch)
          : await createGrade({ name: { ar: values.name.trim() }, ...(description ? { description: { ar: description } } : {}), ...(values.isActive ? {} : { isActive: false }) })
      message.success(grade ? t('school.form.saved') : t('school.grades.created', { name: localizedLabel(saved.name, language) }))
      onSaved(saved)
    } catch (caught) {
      const text = t(schoolFailureKey(caught))
      if (isNameTaken(caught)) form.setFields([{ name: 'name', errors: [text] }])
      else setError(text)
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      title={grade ? t('school.grades.editTitle', { name: localizedLabel(grade.name, language) }) : t('school.grades.createTitle')}
      okText={grade ? t('common.save') : t('school.grades.create')}
      cancelText={t('common.cancel')}
      onOk={() => form.submit()}
      onCancel={onClose}
      confirmLoading={saving}
    >
      {error ? <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} /> : null}
      <Form
        form={form}
        layout="vertical"
        requiredMark={false}
        initialValues={
          grade
            ? { name: grade.name.ar, description: grade.description?.ar ?? '', isActive: grade.isActive, ...(pricing ? { feePlanId: grade.feePlanId ?? null } : {}) }
            : { name: '', description: '', isActive: true }
        }
        onFinish={(values) => void submit(values)}
        disabled={saving}
      >
        <Form.Item name="name" label={t('school.form.name')} rules={nameRules}>
          <Input placeholder={t('school.grades.placeholder')} autoFocus />
        </Form.Item>
        <Form.Item name="description" label={t('school.form.description')} rules={[{ max: SCHOOL_TEXT_MAX, message: t('school.form.tooLong', { max: SCHOOL_TEXT_MAX }) }]}>
          <Input.TextArea rows={2} />
        </Form.Item>
        {pricing ? (
          <Form.Item name="feePlanId" label={t('school.grades.feePlan')} extra={t('school.grades.feePlanHint')} getValueFromEvent={(value?: string) => value ?? null}>
            <Select allowClear placeholder={t('school.grades.feePlanNone')} loading={plans.loading} options={planOptions} showSearch optionFilterProp="label" />
          </Form.Item>
        ) : null}
        <Form.Item name="isActive" label={t('school.form.active')} valuePropName="checked" extra={t('school.form.activeHint')}>
          <Switch />
        </Form.Item>
      </Form>
    </Modal>
  )
}

interface CreateSectionModalProps {
  grade: SchoolGradeDetail
  /** The subjects list; the new section starts with those its grade already teaches. */
  subjects: SubjectsState
  onClose: () => void
  onCreated: (section: SchoolSectionDetail) => void
}

export function CreateSectionModal({ grade, subjects, onClose, onCreated }: CreateSectionModalProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { message } = App.useApp()
  const nameRules = useNameRules()
  const [form] = Form.useForm<{ name: string; subjectIds: string[] }>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const loading = subjects.loading && subjects.subjects.length === 0
  // Only active subjects can be added. Without the list (it could not be read) the grade's own are offered.
  const usable = subjects.subjects.length > 0 ? subjects.subjects.filter((subject) => subject.isActive) : grade.subjects
  const known = new Map(usable.map((subject) => [subject.id, subject.name]))

  const submit = async (values: { name: string; subjectIds: string[] }) => {
    setError(null)
    setSaving(true)
    try {
      const created = await createSection({ gradeId: grade.id, name: { ar: values.name.trim() }, ...(values.subjectIds.length > 0 ? { subjectIds: values.subjectIds } : {}) })
      message.success(t('school.sections.created', { name: localizedLabel(created.name, language) }))
      onCreated(created)
    } catch (caught) {
      const text = t(schoolFailureKey(caught))
      if (isNameTaken(caught)) form.setFields([{ name: 'name', errors: [text] }])
      else setError(text)
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      title={t('school.sections.createTitle', { grade: localizedLabel(grade.name, language) })}
      okText={t('school.sections.create')}
      okButtonProps={{ disabled: loading }}
      cancelText={t('common.cancel')}
      onOk={() => form.submit()}
      onCancel={onClose}
      confirmLoading={saving}
    >
      {error ? <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} /> : null}
      {loading ? (
        <Skeleton active paragraph={{ rows: 3 }} />
      ) : (
        <Form
          form={form}
          layout="vertical"
          requiredMark={false}
          initialValues={{ name: '', subjectIds: grade.subjects.map((subject) => subject.id).filter((id) => known.has(id)) }}
          onFinish={(values) => void submit(values)}
          disabled={saving}
        >
          <Form.Item name="name" label={t('school.form.name')} rules={nameRules}>
            <Input placeholder={t('school.sections.placeholder')} autoFocus />
          </Form.Item>
          <Form.Item name="subjectIds" label={t('school.sections.subjects')} extra={t('school.sections.subjectsHint')}>
            <Select
              mode="multiple"
              allowClear
              showSearch={{ optionFilterProp: 'label' }}
              options={[...known].map(([value, name]) => ({ value, label: localizedLabel(name, language) }))}
            />
          </Form.Item>
        </Form>
      )}
    </Modal>
  )
}

interface EditSectionModalProps {
  section: SchoolSectionRef
  onClose: () => void
  onSaved: (section: SchoolSectionDetail) => void
}

export function EditSectionModal({ section, onClose, onSaved }: EditSectionModalProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { message } = App.useApp()
  const confirmDeactivation = useConfirmDeactivation()
  const nameRules = useNameRules()
  const [form] = Form.useForm<{ name: string; isActive: boolean }>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const name = localizedLabel(section.name, language)

  const submit = async (values: { name: string; isActive: boolean }) => {
    setError(null)
    const patch = planSectionPatch(section, values)
    if (!patch) {
      message.info(t('school.form.nothingChanged'))
      onClose()
      return
    }
    if (patch.isActive === false && !(await confirmDeactivation('sections', name))) return
    setSaving(true)
    try {
      const saved = await updateSection(section.id, patch)
      message.success(t('school.form.saved'))
      onSaved(saved)
    } catch (caught) {
      const text = t(schoolFailureKey(caught))
      if (isNameTaken(caught)) form.setFields([{ name: 'name', errors: [text] }])
      else setError(text)
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      title={t('school.sections.editTitle', { name })}
      okText={t('common.save')}
      cancelText={t('common.cancel')}
      onOk={() => form.submit()}
      onCancel={onClose}
      confirmLoading={saving}
    >
      {error ? <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} /> : null}
      <Form
        form={form}
        layout="vertical"
        requiredMark={false}
        initialValues={{ name: section.name.ar, isActive: section.isActive }}
        onFinish={(values) => void submit(values)}
        disabled={saving}
      >
        <Form.Item name="name" label={t('school.form.name')} rules={nameRules}>
          <Input placeholder={t('school.sections.placeholder')} autoFocus />
        </Form.Item>
        <Form.Item name="isActive" label={t('school.form.active')} valuePropName="checked" extra={t('school.form.activeHint')}>
          <Switch />
        </Form.Item>
      </Form>
    </Modal>
  )
}
