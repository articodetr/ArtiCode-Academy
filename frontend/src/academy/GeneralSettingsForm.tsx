// The real "general" tab of /settings (MOD-02/MOD-14 minimum — ADR-044):
// reads GET /api/academy for everyone who reaches the screen and saves the
// smallest PATCH /api/academy for holders of `academy.settings.manage`. Local
// rules mirror the server (academy.validation.ts); the server stays the boundary.
// Since J-F02 the same form also edits the weekly schedule (`settings.scheduling`,
// MOD-02-T03) and saves it in the same single PATCH; since J-F51 the prefix of
// the certificate serials too (`settings.certificates.serialPrefix`, D-R51), and
// since MOD-20 the playback share that completes a video or audio lesson
// (`settings.learning.videoCompletionPercent`, D-R134) and the public catalog
// switch (`settings.catalog.publicBrowsing`, D-R138).
import { ReloadOutlined } from '@ant-design/icons'
import { Alert, App, AutoComplete, Button, Card, Checkbox, Flex, Form, Input, InputNumber, Radio, Select, Skeleton, Space, Switch, Typography } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ACADEMY_LOCALES, ACADEMY_OFFERINGS, updateAcademy } from '../api/academy'
import type { Academy } from '../api/academy'
import { useAuth } from '../auth/auth-context'
import { useLocalized } from '../i18n/useLocalized'
import { formatDateTime } from '../users/users.format'
import { E164_PATTERN } from '../users/users.validation'
import { describeAcademyFailure, failureMessage } from './academy.errors'
import { planAcademyPatch, settingsFormValuesOf } from './academy.patch'
import type { GeneralSettingsFormValues } from './academy.patch'
import {
  DEFAULT_CERTIFICATE_SERIAL_PREFIX,
  DEFAULT_VIDEO_COMPLETION_PERCENT,
  exampleSerial,
  isSerialPrefixInput,
  isVideoCompletionInput,
  orderedWeekdays,
  SERIAL_PREFIX_MAX_LENGTH,
  VIDEO_COMPLETION_MAX,
  VIDEO_COMPLETION_MIN,
  WEEKDAY_KEYS,
  WEEKDAYS,
} from './academy.settings'
import { isCurrencyCode, isHttpUrl, isIanaTimeZone, matchTimeZones, normaliseCurrency, TIME_ZONE_MAX_LENGTH } from './academy.validation'
import { MANAGE_ACADEMY_SETTINGS_PERMISSION } from './academy.policy'
import { useAcademy } from './useAcademy'

export function GeneralSettingsForm() {
  const { t } = useTranslation()
  const { hasPermission } = useAuth()
  const canManage = hasPermission(MANAGE_ACADEMY_SETTINGS_PERMISSION)
  const state = useAcademy()

  const failure = state.error ? describeAcademyFailure(state.error) : null

  return (
    <Card style={{ maxWidth: 720 }}>
      {failure ? (
        <Alert
          type="error"
          showIcon
          message={t('settings.loadFailed')}
          description={failureMessage(t, failure)}
          action={
            <Button size="small" icon={<ReloadOutlined />} onClick={state.reload} loading={state.loading}>
              {t('settings.retry')}
            </Button>
          }
          style={{ marginBottom: 16 }}
        />
      ) : null}
      {state.academy ? (
        <AcademyForm
          // Remounting on every server version keeps the form equal to what the server holds.
          key={`${state.academy.id}:${state.academy.updatedAt}`}
          academy={state.academy}
          canManage={canManage}
          onSaved={state.replace}
        />
      ) : state.loading ? (
        <Skeleton active paragraph={{ rows: 6 }} data-testid="settings-loading" />
      ) : null}
    </Card>
  )
}

interface AcademyFormProps {
  academy: Academy
  canManage: boolean
  onSaved: (academy: Academy) => void
}

function AcademyForm({ academy, canManage, onSaved }: AcademyFormProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { message } = App.useApp()
  const [form] = Form.useForm<GeneralSettingsFormValues>()
  const [saving, setSaving] = useState(false)
  const [timeZoneQuery, setTimeZoneQuery] = useState('')
  // The year of the example serial under the prefix field, read once per form session.
  const [year] = useState(() => new Date().getFullYear())

  const submit = async (values: GeneralSettingsFormValues) => {
    const body = planAcademyPatch(academy, values)
    if (!body) {
      message.info(t('settings.nothingChanged'))
      return
    }
    setSaving(true)
    try {
      const saved = await updateAcademy(body)
      onSaved(saved)
      message.success(t('settings.saved'))
    } catch (error) {
      message.error(failureMessage(t, describeAcademyFailure(error)))
    } finally {
      setSaving(false)
    }
  }

  const timeZoneOptions = matchTimeZones(timeZoneQuery).map((zone) => ({ value: zone }))
  // The working days follow the chosen first day of the week (Sunday while it is not set).
  const weekStartsOn = Form.useWatch('weekStartsOn', form)
  const dayLabel = (day: number) => t(`settings.weekdays.${WEEKDAY_KEYS[day]}`)
  const firstDayOptions = WEEKDAYS.map((day) => ({ value: day, label: dayLabel(day) }))
  const workingDayOptions = orderedWeekdays(weekStartsOn).map((day) => ({ value: day, label: dayLabel(day) }))
  // The hint shows the first serial of this year with the prefix typed so far (the default one until it is valid).
  const serialPrefix = Form.useWatch('serialPrefix', form)

  return (
    <Form<GeneralSettingsFormValues> form={form} layout="vertical" initialValues={settingsFormValuesOf(academy)} onFinish={submit} disabled={!canManage || saving}>
      {!canManage ? <Alert type="info" showIcon message={t('settings.readOnlyHint')} style={{ marginBottom: 16 }} /> : null}

      <Form.Item label={t('settings.slug')} htmlFor="academy-slug">
        <Input id="academy-slug" value={academy.slug} dir="ltr" readOnly />
      </Form.Item>
      <Form.Item name="nameAr" label={t('settings.academyNameAr')} rules={[{ required: true, whitespace: true, message: t('settings.validation.nameArRequired') }, { max: 200 }]}>
        <Input />
      </Form.Item>
      <Form.Item hidden name="nameEn" label={t('settings.academyNameEn')} rules={[{ max: 200 }]}>
        <Input dir="ltr" />
      </Form.Item>
      <Form.Item name="nameTr" label={t('settings.academyNameTr')} rules={[{ max: 200 }]}>
        <Input dir="ltr" />
      </Form.Item>
      <Form.Item
        name="logoUrl"
        label={t('settings.logoUrl')}
        // The server keeps any http(s) URL, but the header loads an http: logo only on an http: page (mixed content — J-F24).
        extra={t('settings.logoHint')}
        rules={[{ validator: (_, value: string | undefined) => (!value?.trim() || isHttpUrl(value.trim()) ? Promise.resolve() : Promise.reject(new Error(t('settings.validation.url')))) }]}
      >
        <Input dir="ltr" placeholder="https://" />
      </Form.Item>
      <Form.Item name="defaultLocale" label={t('settings.defaultLanguage')} rules={[{ required: true }]}>
        <Select options={ACADEMY_LOCALES.map((code) => ({ value: code, label: t(`users.locales.${code}`) }))} />
      </Form.Item>
      <Form.Item
        name="timezone"
        label={t('settings.timezone')}
        rules={[
          { required: true, whitespace: true },
          { validator: (_, value: string | undefined) => (!value?.trim() || isIanaTimeZone(value.trim()) ? Promise.resolve() : Promise.reject(new Error(t('settings.validation.timezone')))) },
        ]}
      >
        <AutoComplete options={timeZoneOptions} onSearch={setTimeZoneQuery} maxLength={TIME_ZONE_MAX_LENGTH} placeholder="Asia/Riyadh" style={{ direction: 'ltr' }} />
      </Form.Item>
      <Form.Item
        name="currency"
        label={t('settings.currency')}
        normalize={(value: string | undefined) => (value ?? '').toUpperCase()}
        rules={[
          { required: true, whitespace: true },
          { validator: (_, value: string | undefined) => (!value?.trim() || isCurrencyCode(normaliseCurrency(value)) ? Promise.resolve() : Promise.reject(new Error(t('settings.validation.currency')))) },
        ]}
      >
        <Input dir="ltr" maxLength={3} placeholder="SAR" style={{ maxWidth: 120 }} />
      </Form.Item>
      <Form.Item name="contactEmail" label={t('settings.contactEmail')} rules={[{ type: 'email', message: t('settings.validation.email') }, { max: 320 }]}>
        <Input dir="ltr" type="email" />
      </Form.Item>
      <Form.Item
        name="contactPhone"
        label={t('settings.contactPhone')}
        rules={[{ validator: (_, value: string | undefined) => (!value?.trim() || E164_PATTERN.test(value.trim()) ? Promise.resolve() : Promise.reject(new Error(t('settings.validation.phone')))) }]}
      >
        <Input dir="ltr" placeholder="+966500000000" />
      </Form.Item>

      {/* UX-02 (D-R214): what the academy offers decides what the menus and the home pages show. */}
      <Typography.Title level={5} style={{ marginTop: 8 }}>
        {t('settings.offering.title')}
      </Typography.Title>
      <Typography.Paragraph type="secondary">{t('settings.offering.intro')}</Typography.Paragraph>
      <Form.Item name="offering" label={t('settings.offering.label')}>
        <Radio.Group name="academy-offering" optionType="button" options={ACADEMY_OFFERINGS.map((kind) => ({ value: kind, label: t(`settings.offering.kinds.${kind}`) }))} />
      </Form.Item>

      <Typography.Title level={5} style={{ marginTop: 8 }}>
        {t('settings.scheduling.title')}
      </Typography.Title>
      <Typography.Paragraph type="secondary">{t('settings.scheduling.intro')}</Typography.Paragraph>
      <Form.Item name="weekStartsOn" label={t('settings.scheduling.weekStartsOn')}>
        <Select allowClear placeholder={t('settings.scheduling.notSet')} options={firstDayOptions} style={{ maxWidth: 240 }} />
      </Form.Item>
      <Form.Item name="workingDays" label={t('settings.scheduling.workingDays')} extra={t('settings.scheduling.workingDaysHint')}>
        <Checkbox.Group options={workingDayOptions} />
      </Form.Item>

      <Typography.Title level={5} style={{ marginTop: 8 }}>
        {t('certificates.settings.title')}
      </Typography.Title>
      <Typography.Paragraph type="secondary">{t('certificates.settings.intro')}</Typography.Paragraph>
      <Form.Item
        name="serialPrefix"
        label={t('certificates.settings.serialPrefix')}
        extra={
          // An example of the format only (V3 D2): the sequence continues the year's counter, shared by every prefix
          // (D-R53), so the next number is not 00001 once the year has certificates. The example is one left-to-right
          // unit on one line — it wrapped as «-CERT / 2026-00001» inside the Arabic sentence.
          <>
            {t('certificates.settings.hint')} {t('certificates.settings.sequenceNote')} {t('certificates.settings.example')}{' '}
            <bdi dir="ltr" style={{ whiteSpace: 'nowrap' }} data-testid="serial-example">
              {exampleSerial(serialPrefix, year)}
            </bdi>
          </>
        }
        normalize={(value: string | undefined) => (value ?? '').toUpperCase()}
        rules={[
          { validator: (_, value: string | undefined) => (isSerialPrefixInput(value) ? Promise.resolve() : Promise.reject(new Error(t('certificates.settings.invalid')))) },
        ]}
      >
        <Input dir="ltr" maxLength={SERIAL_PREFIX_MAX_LENGTH} placeholder={DEFAULT_CERTIFICATE_SERIAL_PREFIX} style={{ maxWidth: 200 }} />
      </Form.Item>

      <Typography.Title level={5} style={{ marginTop: 8 }}>
        {t('settings.learning.title')}
      </Typography.Title>
      <Typography.Paragraph type="secondary">{t('settings.learning.intro')}</Typography.Paragraph>
      <Form.Item
        name="videoCompletionPercent"
        label={t('settings.learning.videoCompletionPercent')}
        extra={t('settings.learning.videoCompletionHint', { min: VIDEO_COMPLETION_MIN, max: VIDEO_COMPLETION_MAX, default: DEFAULT_VIDEO_COMPLETION_PERCENT })}
        rules={[
          {
            validator: (_, value: unknown) =>
              isVideoCompletionInput(value)
                ? Promise.resolve()
                : Promise.reject(new Error(t('settings.learning.invalid', { min: VIDEO_COMPLETION_MIN, max: VIDEO_COMPLETION_MAX }))),
          },
        ]}
      >
        {/* No min/max/precision: antd would change a typed value silently on blur — the rule above refuses it instead. */}
        <InputNumber<number> placeholder={String(DEFAULT_VIDEO_COMPLETION_PERCENT)} suffix="%" style={{ maxWidth: 160, width: '100%' }} />
      </Form.Item>

      <Typography.Title level={5} style={{ marginTop: 8 }}>
        {t('settings.catalog.title')}
      </Typography.Title>
      <Typography.Paragraph type="secondary">{t('settings.catalog.intro')}</Typography.Paragraph>
      <Form.Item name="publicBrowsing" label={t('settings.catalog.publicBrowsing')} valuePropName="checked">
        <Switch />
      </Form.Item>

      <Flex justify="space-between" align="center" wrap gap={12}>
        <Typography.Text type="secondary">{t('settings.lastUpdated', { date: formatDateTime(academy.updatedAt, language) })}</Typography.Text>
        {canManage ? (
          <Space>
            <Button type="primary" htmlType="submit" loading={saving}>
              {t('common.save')}
            </Button>
          </Space>
        ) : null}
      </Flex>
    </Form>
  )
}
