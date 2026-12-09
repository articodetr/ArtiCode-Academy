// TSK-098 — create or edit a diploma (API-385/387): its name, description, cover, order rule and — for a holder of
// `fee_plans.manage` editing an existing diploma — its fee plan. The body is mounted per session (KI-049) and the
// smallest PATCH is sent; nothing is sent when nothing changed.
import { Alert, App, Form, Input, Modal, Select, Switch } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { createDiploma, updateDiploma } from '../api/diplomas'
import type { DiplomaDetail } from '../api/diplomas'
import type { FeePlan } from '../api/feePlans'
import { listFeePlans } from '../api/feePlans'
import { useAuth } from '../auth/auth-context'
import { useLoad } from '../dashboard/useLoad'
import { useLocalized } from '../i18n/useLocalized'
import { localizedLabel } from '../users/users.format'
import { DIPLOMA_KEYS, diplomaFailureKey, planDiplomaPatch } from './diplomas.view'
import type { DiplomaFormValues as Values } from './diplomas.view'

const NAME_MAX = 200
const DESCRIPTION_MAX = 2000

interface Props {
  /** null = a new diploma. */
  diploma: DiplomaDetail | null
  onClose: () => void
  onSaved: (diploma: DiplomaDetail) => void
}

export function DiplomaFormModal({ diploma, onClose, onSaved }: Props) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { message } = App.useApp()
  const { hasPermission } = useAuth()
  const [form] = Form.useForm<Values>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pricing = diploma !== null && hasPermission(DIPLOMA_KEYS.price)
  const plans = useLoad<{ items: FeePlan[] }>('diplomas:feePlans', pricing, (signal) => listFeePlans({}, signal))
  const planOptions = (plans.data?.items ?? [])
    .filter((plan) => plan.isActive || plan.id === diploma?.feePlan?.id)
    .map((plan) => ({ value: plan.id, label: `${localizedLabel(plan.name, language)}${plan.isActive ? '' : ` (${t('diplomas.form.planInactive')})`}` }))

  const submit = async (values: Values) => {
    setError(null)
    setSaving(true)
    try {
      if (diploma) {
        const patch = planDiplomaPatch(diploma, values, pricing)
        if (!patch) {
          message.info(t('diplomas.nothingChanged'))
          onClose()
          return
        }
        onSaved(await updateDiploma(diploma.id, patch))
      } else {
        const description = values.description?.trim()
        const cover = values.coverImageUrl?.trim()
        onSaved(
          await createDiploma({
            name: { ar: values.name.trim(), ...(values.nameEn?.trim() ? { en: values.nameEn.trim() } : {}) },
            ...(description ? { description: { ar: description } } : {}),
            ...(cover ? { coverImageUrl: cover } : {}),
            sequential: values.sequential,
          }),
        )
      }
      message.success(t('diplomas.saved'))
    } catch (failure) {
      setError(t(diplomaFailureKey(failure)))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      title={diploma ? t('diplomas.form.editTitle') : t('diplomas.form.createTitle')}
      okText={t('diplomas.form.save')}
      cancelText={t('diplomas.form.cancel')}
      confirmLoading={saving}
      onOk={() => form.submit()}
      onCancel={onClose}
      destroyOnHidden
    >
      {error ? <Alert type="error" showIcon title={error} style={{ marginBottom: 12 }} /> : null}
      <Form<Values>
        form={form}
        layout="vertical"
        onFinish={(values) => void submit(values)}
        initialValues={
          diploma
            ? {
                name: diploma.name.ar,
                nameEn: diploma.name.en ?? '',
                description: diploma.description?.ar ?? '',
                coverImageUrl: diploma.coverImageUrl ?? '',
                sequential: diploma.sequential,
                feePlanId: diploma.feePlan?.id ?? null,
              }
            : { sequential: true }
        }
      >
        <Form.Item
          name="name"
          label={t('diplomas.form.name')}
          rules={[
            { required: true, whitespace: true, message: t('diplomas.form.required') },
            { max: NAME_MAX, message: t('diplomas.form.tooLong', { max: NAME_MAX }) },
          ]}
        >
          <Input />
        </Form.Item>
        <Form.Item name="nameEn" label={t('diplomas.form.nameEn')} rules={[{ max: NAME_MAX, message: t('diplomas.form.tooLong', { max: NAME_MAX }) }]}>
          <Input dir="ltr" />
        </Form.Item>
        <Form.Item name="description" label={t('diplomas.form.description')} rules={[{ max: DESCRIPTION_MAX, message: t('diplomas.form.tooLong', { max: DESCRIPTION_MAX }) }]}>
          <Input.TextArea rows={3} />
        </Form.Item>
        <Form.Item
          name="coverImageUrl"
          label={t('diplomas.form.cover')}
          extra={t('diplomas.form.coverHint')}
          rules={[{ pattern: /^https:\/\/\S+$/, message: t('diplomas.form.badUrl') }]}
        >
          <Input dir="ltr" />
        </Form.Item>
        <Form.Item name="sequential" label={t('diplomas.form.sequential')} extra={t('diplomas.form.sequentialHint')} valuePropName="checked">
          <Switch />
        </Form.Item>
        {pricing ? (
          <Form.Item name="feePlanId" label={t('diplomas.form.price')} extra={t('diplomas.form.priceHint')} getValueFromEvent={(value?: string) => value ?? null}>
            <Select allowClear placeholder={t('diplomas.form.priceNone')} loading={plans.loading} options={planOptions} showSearch optionFilterProp="label" />
          </Form.Item>
        ) : null}
      </Form>
    </Modal>
  )
}
