// TSK-097 (roadmap §4w, D-R219..D-R225) — the office's screens of the school year: closing a section's year (API-378/379),
// the students waiting for activation with their invoices (API-381/382) and the manual promotion (API-380). Every
// number, name and payment state is the server's; the screen computes no grade and no balance. Who passed is the
// preview's answer, and those students start chosen.
import { CheckCircleOutlined, DollarOutlined, FileSearchOutlined, LockOutlined, ReloadOutlined } from '@ant-design/icons'
import { Alert, App, Button, Descriptions, Flex, Form, Input, Modal, Skeleton, Space, Table, Tag, Tooltip, Typography } from 'antd'
import type { TableProps } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { ApiError } from '../api/client'
import { getInvoice } from '../api/invoices'
import type { Invoice } from '../api/invoices'
import { activateMembership, closeYear, getYearPreview, listWaiting } from '../api/school'
import type { SchoolSectionDetail, WaitingInvoice, WaitingMember, YearPaymentState, YearPreview, YearRecordSubject } from '../api/school'
import { useAuth } from '../auth/auth-context'
import { useLoad } from '../dashboard/useLoad'
import { useLocalized } from '../i18n/useLocalized'
import { RecordPaymentModal } from '../payments/RecordPaymentModal'
import { displayNameOf, formatDateTime, localizedLabel } from '../users/users.format'
import { LoadFailure } from './SchoolParts'
import { schoolFailureKey, sectionPagePath, transcriptPath } from './school.view'
import { YEAR_NAME_MAX, money, normalizeYearName, percentText } from './schoolYear.view'

const PAYMENT_COLORS: Readonly<Record<YearPaymentState, string>> = { unpaid: 'red', partial: 'gold', paid: 'green', not_required: 'default' }

export function PaymentTag({ state }: { state: YearPaymentState }) {
  const { t } = useTranslation()
  return <Tag color={PAYMENT_COLORS[state]}>{t(`school.year.payment.${state}`)}</Tag>
}

// --- Closing a year -------------------------------------------------------------------------

interface CloseYearModalProps {
  section: SchoolSectionDetail
  onClose: () => void
  /** The year closed: the section's classes and students changed. */
  onClosed: () => void
}

export function CloseYearModal({ section, onClose, onClosed }: CloseYearModalProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const preview = useLoad<YearPreview>(`school:year:${section.id}`, true, (signal) => getYearPreview(section.id, signal))
  return (
    <Modal open width={860} title={t('school.year.closeTitle', { name: `${localizedLabel(section.grade.name, language)} — ${localizedLabel(section.name, language)}` })} footer={null} onCancel={onClose} destroyOnHidden>
      {preview.error ? (
        <LoadFailure error={preview.error} onRetry={preview.retry} />
      ) : preview.data ? (
        <CloseYearBody key={section.id} sectionId={section.id} preview={preview.data} onCancel={onClose} onClosed={onClosed} />
      ) : (
        <Skeleton active paragraph={{ rows: 8 }} />
      )}
    </Modal>
  )
}

interface CloseYearBodyProps {
  sectionId: string
  preview: YearPreview
  onCancel: () => void
  onClosed: () => void
}

function CloseYearBody({ sectionId, preview, onCancel, onClosed }: CloseYearBodyProps) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { message, modal } = App.useApp()
  const [form] = Form.useForm<{ name: string }>()
  // Those who passed every taught subject start chosen (D-R220).
  const [chosen, setChosen] = useState<string[]>(() => preview.students.filter((row) => row.passed).map((row) => row.student.id))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const last = preview.nextGrade === null
  const closed = new Set(preview.closedYears.map(normalizeYearName))
  const blocked = preview.blocker !== null
  type Row = YearPreview['students'][number]

  const failingText = (lines: YearRecordSubject[]) => lines.map((line) => localizedLabel(line.subject.name, language)).join('، ')

  const columns: TableProps<Row>['columns'] = [
    { title: t('school.students.name'), key: 'name', render: (_, row) => <bdi>{displayNameOf(row.student)}</bdi> },
    { title: t('school.year.average'), key: 'average', render: (_, row) => <bdi dir="ltr">{percentText(row.average)}</bdi> },
    {
      title: t('school.year.outcome'),
      key: 'outcome',
      render: (_, row) =>
        row.passed ? (
          <Tag color="green">{t('school.year.passed')}</Tag>
        ) : (
          <Flex vertical gap={2} align="flex-start">
            <Tag color="red">{t('school.year.notPassed')}</Tag>
            {row.failing.length > 0 ? <Typography.Text type="secondary">{t('school.year.failing', { names: failingText(row.failing) })}</Typography.Text> : null}
          </Flex>
        ),
    },
  ]

  const submit = async ({ name }: { name: string }) => {
    setError(null)
    const promoted = chosen.length
    const staying = preview.students.length - promoted
    const ok = await new Promise<boolean>((resolve) => {
      modal.confirm({
        title: t('school.year.confirmTitle', { name: normalizeYearName(name) }),
        content: last ? t('school.year.confirmLast', { completed: promoted, staying }) : t('school.year.confirmText', { promoted, staying }),
        okText: t('school.year.close'),
        okButtonProps: { danger: true },
        cancelText: t('common.cancel'),
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
      })
    })
    if (!ok) return
    setBusy(true)
    try {
      const result = await closeYear(sectionId, { name: normalizeYearName(name), promote: chosen })
      message.success(t('school.year.closed', { promoted: result.promoted, repeated: result.repeated, completed: result.completed, invoices: result.invoices }))
      onClosed()
    } catch (caught) {
      const text = t(schoolFailureKey(caught))
      if (caught instanceof ApiError && caught.code === 'year_name_taken') form.setFields([{ name: 'name', errors: [text] }])
      else setError(text)
      setBusy(false)
    }
  }

  return (
    <Flex vertical gap={16}>
      {preview.blocker ? <Alert type="error" showIcon title={t(`school.year.blocker.${preview.blocker}`)} /> : null}
      {error ? <Alert type="error" showIcon title={error} /> : null}
      <Descriptions bordered size="small" column={1}>
        <Descriptions.Item label={t('school.year.next')}>
          {last ? (
            <Typography.Text>{t('school.year.lastGrade')}</Typography.Text>
          ) : (
            <bdi>{`${localizedLabel(preview.nextGrade!.name, language)} — ${preview.nextSection ? localizedLabel(preview.nextSection.name, language) : t('school.year.noNextSection')}`}</bdi>
          )}
        </Descriptions.Item>
        {last ? null : (
          <Descriptions.Item label={t('school.year.fee')}>
            {preview.feePlan ? (
              <Space wrap>
                <bdi>{localizedLabel(preview.feePlan.name, language)}</bdi>
                <bdi dir="ltr">{money(preview.feePlan.total, preview.feePlan.currency, language)}</bdi>
                {preview.feePlan.isActive ? null : <Tag color="red">{t('school.year.planInactive')}</Tag>}
              </Space>
            ) : (
              <Typography.Text type="secondary">{t('school.year.free')}</Typography.Text>
            )}
          </Descriptions.Item>
        )}
        {preview.closedYears.length > 0 ? <Descriptions.Item label={t('school.year.closedYears')}>{preview.closedYears.join('، ')}</Descriptions.Item> : null}
      </Descriptions>
      <Form form={form} layout="vertical" requiredMark={false} initialValues={{ name: preview.suggestedName }} onFinish={(values) => void submit(values)} disabled={busy || blocked}>
        <Form.Item
          name="name"
          label={t('school.year.name')}
          extra={t('school.year.nameHint')}
          rules={[
            { required: true, whitespace: true, message: t('school.year.nameRequired') },
            { max: YEAR_NAME_MAX, message: t('school.form.tooLong', { max: YEAR_NAME_MAX }) },
            { validator: (_, value: string) => (value && closed.has(normalizeYearName(value)) ? Promise.reject(new Error(t('school.errors.year_name_taken'))) : Promise.resolve()) },
          ]}
        >
          <Input dir="auto" style={{ maxWidth: 240 }} />
        </Form.Item>
      </Form>
      <div>
        <Typography.Title level={5}>{t('school.year.students', { n: preview.students.length })}</Typography.Title>
        <Typography.Paragraph type="secondary">{last ? t('school.year.chooseLast') : t('school.year.choose')}</Typography.Paragraph>
        <Table<Row>
          size="small"
          rowKey={(row) => row.student.id}
          columns={columns}
          dataSource={preview.students}
          pagination={preview.students.length > 50 ? { pageSize: 50, showSizeChanger: false } : false}
          rowSelection={{ selectedRowKeys: chosen, onChange: (keys) => setChosen(keys.map(String)), getCheckboxProps: () => ({ disabled: busy || blocked }) }}
          scroll={{ x: true }}
          locale={{ emptyText: t('school.year.noStudents') }}
        />
      </div>
      <Typography.Text type="secondary" data-testid="year-summary">
        {last ? t('school.year.summaryLast', { completed: chosen.length, staying: preview.students.length - chosen.length }) : t('school.year.summary', { promoted: chosen.length, staying: preview.students.length - chosen.length })}
      </Typography.Text>
      <Flex justify="flex-end" gap={8}>
        <Button onClick={onCancel} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button type="primary" danger icon={<LockOutlined />} loading={busy} disabled={blocked} onClick={() => form.submit()}>
          {t('school.year.close')}
        </Button>
      </Flex>
    </Flex>
  )
}

// --- Waiting for activation --------------------------------------------------------------------

/** The students waiting for activation — the whole school's, or one section's. */
export function WaitingList({ sectionId, onActivated }: { sectionId?: string; onActivated?: () => void }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { message } = App.useApp()
  const { hasPermission } = useAuth()
  const mayManage = hasPermission('classes.manage') && hasPermission('enrollments.manage')
  const mayRecord = hasPermission('payments.record')
  const [version, setVersion] = useState(0)
  const waiting = useLoad<{ items: WaitingMember[] }>(`school:waiting:${sectionId ?? ''}:${version}`, mayManage, (signal) => listWaiting(sectionId, signal))
  const [busy, setBusy] = useState<string | null>(null)
  const [paying, setPaying] = useState<Invoice | null>(null)
  const reload = () => setVersion((value) => value + 1)

  if (!mayManage) return <Alert type="info" showIcon title={t('school.year.waiting.noPermission')} />
  if (waiting.error) return <LoadFailure error={waiting.error} onRetry={waiting.retry} />
  if (!waiting.data) return <Skeleton active paragraph={{ rows: 4 }} />

  const activate = async (row: WaitingMember) => {
    setBusy(row.membershipId)
    try {
      await activateMembership(row.membershipId)
      message.success(t('school.year.waiting.activated', { name: displayNameOf(row.student) }))
      onActivated?.()
    } catch (caught) {
      message.error(t(schoolFailureKey(caught)))
    } finally {
      setBusy(null)
      reload()
    }
  }

  const pay = async (invoice: WaitingInvoice) => {
    setBusy(invoice.id)
    try {
      setPaying(await getInvoice(invoice.id))
    } catch (caught) {
      message.error(t(schoolFailureKey(caught)))
    } finally {
      setBusy(null)
    }
  }

  const columns: TableProps<WaitingMember>['columns'] = [
    {
      title: t('school.students.name'),
      key: 'name',
      render: (_, row) => (
        <Space size={4} wrap>
          <bdi>{displayNameOf(row.student)}</bdi>
          <Link to={transcriptPath(row.student.id)} aria-label={`${t('school.transcript.open')}: ${displayNameOf(row.student)}`}>
            <FileSearchOutlined aria-hidden />
          </Link>
        </Space>
      ),
    },
    ...(sectionId
      ? []
      : [
          {
            title: t('school.year.waiting.section'),
            key: 'section',
            render: (_: unknown, row: WaitingMember) => <Link to={sectionPagePath(row.section.id, 'waiting')}>{`${localizedLabel(row.section.grade.name, language)} — ${localizedLabel(row.section.name, language)}`}</Link>,
          },
        ]),
    { title: t('school.year.waiting.since'), key: 'since', render: (_, row) => formatDateTime(row.since, language) },
    {
      title: t('school.year.waiting.invoice'),
      key: 'invoice',
      render: (_, row) =>
        row.invoice ? (
          <Flex vertical gap={2} align="flex-start">
            <Space size={4} wrap>
              {row.invoice.number ? <bdi dir="ltr">{row.invoice.number}</bdi> : null}
              <PaymentTag state={row.invoice.paymentState} />
            </Space>
            {row.invoice.paymentState === 'unpaid' || row.invoice.paymentState === 'partial' ? (
              <Typography.Text type="secondary">{t('school.year.waiting.balance', { amount: money(row.invoice.balance, row.invoice.currency, language) })}</Typography.Text>
            ) : null}
          </Flex>
        ) : (
          <Tag>{t('school.year.payment.free')}</Tag>
        ),
    },
    {
      title: t('common.actions'),
      key: 'actions',
      render: (_, row) => {
        const owing = row.invoice !== null && row.invoice.status === 'issued' && (row.invoice.paymentState === 'unpaid' || row.invoice.paymentState === 'partial')
        const name = displayNameOf(row.student)
        return (
          <Space size={4} wrap>
            {owing && mayRecord ? (
              <Button size="small" icon={<DollarOutlined />} loading={busy === row.invoice!.id} disabled={busy !== null} onClick={() => void pay(row.invoice!)} aria-label={`${t('school.year.waiting.pay')}: ${name}`}>
                {t('school.year.waiting.pay')}
              </Button>
            ) : null}
            <Tooltip title={row.activatable ? undefined : t('school.year.waiting.notPaid')}>
              <Button size="small" type="primary" icon={<CheckCircleOutlined />} loading={busy === row.membershipId} disabled={!row.activatable || busy !== null} onClick={() => void activate(row)} aria-label={`${t('school.year.waiting.activate')}: ${name}`}>
                {t('school.year.waiting.activate')}
              </Button>
            </Tooltip>
          </Space>
        )
      },
    },
  ]

  return (
    <Flex vertical gap={12}>
      <Flex justify="space-between" align="center" wrap gap={8}>
        <Typography.Text type="secondary">{t('school.year.waiting.hint')}</Typography.Text>
        <Button icon={<ReloadOutlined />} onClick={reload}>
          {t('school.year.waiting.refresh')}
        </Button>
      </Flex>
      <Table<WaitingMember>
        rowKey="membershipId"
        columns={columns}
        dataSource={waiting.data.items}
        pagination={waiting.data.items.length > 50 ? { pageSize: 50, showSizeChanger: false } : false}
        scroll={{ x: true }}
        locale={{ emptyText: t('school.year.waiting.empty') }}
      />
      <RecordPaymentModal
        invoice={paying}
        onClose={() => setPaying(null)}
        onRecorded={() => {
          setPaying(null)
          reload()
        }}
        onStale={reload}
      />
    </Flex>
  )
}
