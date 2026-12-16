// TSK-098 — the students and requests of one diploma (API-396..API-398): the state, the invoice's payment state from
// the server, and the actions — approve (the server refuses it with payment_required until the invoice is paid, so the
// button follows its `approvable`), reject with a required reason, withdraw with an optional one — plus adding a
// student to a batch and each student's transcript. `enrollments.manage` acts here.
import { FileTextOutlined, UserAddOutlined } from '@ant-design/icons'
import { Alert, App, Button, Card, Empty, Form, Input, Modal, Select, Space, Table, Tag, Tooltip, Typography } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { actOnDiplomaEnrollment, addDiplomaStudent, listDiplomaEnrollments } from '../api/diplomas'
import type { DiplomaDetail, DiplomaEnrollment, DiplomaEnrollmentAction, DiplomaEnrollmentStatus } from '../api/diplomas'
import { StudentPicker } from '../classes/ClassPickers'
import { useLoad } from '../dashboard/useLoad'
import { useLocalized } from '../i18n/useLocalized'
import { money } from '../school/schoolYear.view'
import { displayNameOf, formatDateTime } from '../users/users.format'
import { diplomaFailureKey, ENROLLMENT_STATUS_COLORS, transcriptPath } from './diplomas.view'

const REASON_MAX = 500
const STATUSES: readonly DiplomaEnrollmentStatus[] = ['pending', 'active', 'completed', 'withdrawn', 'cancelled']

interface Props {
  diploma: DiplomaDetail
  editable: boolean
  /** Counts on the batches change with every action — the page re-reads the diploma. */
  onChanged: () => void
}

export function DiplomaStudentsPanel({ diploma, editable, onChanged }: Props) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { message, modal } = App.useApp()
  const [status, setStatus] = useState<DiplomaEnrollmentStatus | 'all'>('all')
  const [reasonFor, setReasonFor] = useState<{ row: DiplomaEnrollment; action: 'reject' | 'withdraw' } | null>(null)
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const list = useLoad<{ items: DiplomaEnrollment[] }>(`diplomas:students:${diploma.id}:${status}`, true, (signal) => listDiplomaEnrollments({ diplomaId: diploma.id, status }, signal))

  const run = async (row: DiplomaEnrollment, action: DiplomaEnrollmentAction, reason?: string) => {
    setError(null)
    try {
      await actOnDiplomaEnrollment(row.id, action, reason)
      message.success(t(`diplomas.students.done.${action}`))
      list.retry()
      onChanged()
      return true
    } catch (failure) {
      setError(t(diplomaFailureKey(failure)))
      return false
    }
  }

  const approve = (row: DiplomaEnrollment) =>
    modal.confirm({
      title: `${t('diplomas.students.approve')} — ${displayNameOf(row.student)}`,
      okText: t('diplomas.students.approve'),
      cancelText: t('diplomas.form.cancel'),
      onOk: () => run(row, 'approve'),
    })

  const enrollmentBatches = diploma.batches.filter((batch) => batch.status === 'open' || batch.status === 'running')

  return (
    <Card
      title={t('diplomas.students.title')}
      extra={
        <Space wrap>
          <Select<DiplomaEnrollmentStatus | 'all'>
            aria-label={t('diplomas.students.filter')}
            value={status}
            onChange={setStatus}
            style={{ minWidth: 170 }}
            options={[{ value: 'all', label: t('diplomas.students.all') }, ...STATUSES.map((value) => ({ value, label: t(`diplomas.students.status.${value}`) }))]}
          />
          {editable ? (
            <Button icon={<UserAddOutlined />} disabled={enrollmentBatches.length === 0} onClick={() => setAdding(true)}>
              {t('diplomas.students.add')}
            </Button>
          ) : null}
        </Space>
      }
    >
      {/* CH-0458: «إضافة طالب» is off until a batch takes students — say where that is done. */}
      {editable && enrollmentBatches.length === 0 ? (
        <Alert type="info" showIcon title={t('diplomas.students.addHint')} style={{ marginBottom: 12 }} data-testid="diploma-add-hint" />
      ) : null}
      {error ? <Alert type="error" showIcon title={error} closable onClose={() => setError(null)} style={{ marginBottom: 12 }} /> : null}
      {list.error ? <Alert type="error" showIcon title={t(diplomaFailureKey(list.error))} style={{ marginBottom: 12 }} /> : null}
      <Table<DiplomaEnrollment>
        rowKey="id"
        loading={list.loading}
        dataSource={list.data?.items ?? []}
        pagination={{ pageSize: 25, hideOnSinglePage: true }}
        scroll={{ x: true }}
        locale={{ emptyText: <Empty description={t('diplomas.students.empty')} /> }}
        columns={[
          { key: 'student', title: t('diplomas.students.student'), render: (_, row) => <bdi>{displayNameOf(row.student)}</bdi> },
          { key: 'batch', title: t('diplomas.students.batch'), render: (_, row) => row.batch.name },
          { key: 'status', title: t('diplomas.columns.status'), render: (_, row) => <Tag color={ENROLLMENT_STATUS_COLORS[row.status]}>{t(`diplomas.students.status.${row.status}`)}</Tag> },
          {
            key: 'payment',
            title: t('diplomas.students.payment'),
            render: (_, row) =>
              row.invoice ? (
                <Space orientation="vertical" size={0}>
                  <span>{t(`diplomas.students.paymentState.${row.invoice.paymentState}`)}</span>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    <bdi>{`${money(row.invoice.paid, row.invoice.currency, language)} / ${money(row.invoice.total, row.invoice.currency, language)}`}</bdi>
                  </Typography.Text>
                </Space>
              ) : (
                '—'
              ),
          },
          { key: 'requestedAt', title: t('diplomas.students.requestedAt'), render: (_, row) => formatDateTime(row.requestedAt, language) },
          {
            key: 'actions',
            title: '',
            render: (_, row) => (
              <Space wrap size={4}>
                {editable && row.status === 'pending' ? (
                  <>
                    <Tooltip title={row.approvable ? undefined : t('diplomas.students.approveHint')}>
                      <Button size="small" type="primary" disabled={!row.approvable} onClick={() => approve(row)}>
                        {t('diplomas.students.approve')}
                      </Button>
                    </Tooltip>
                    <Button size="small" danger onClick={() => setReasonFor({ row, action: 'reject' })}>
                      {t('diplomas.students.reject')}
                    </Button>
                  </>
                ) : null}
                {editable && row.status === 'active' ? (
                  <Button size="small" onClick={() => setReasonFor({ row, action: 'withdraw' })}>
                    {t('diplomas.students.withdraw')}
                  </Button>
                ) : null}
                {row.status !== 'pending' && row.status !== 'cancelled' ? (
                  <Button size="small" icon={<FileTextOutlined />} href={transcriptPath(row.id)} target="_blank" rel="noopener">
                    {t('diplomas.students.transcript')}
                  </Button>
                ) : null}
              </Space>
            ),
          },
        ]}
      />
      {reasonFor ? (
        <ReasonModal
          action={reasonFor.action}
          onClose={() => setReasonFor(null)}
          onSubmit={async (reason) => {
            if (await run(reasonFor.row, reasonFor.action, reason)) setReasonFor(null)
          }}
        />
      ) : null}
      {adding ? (
        <AddStudentModal
          batches={enrollmentBatches}
          onClose={() => setAdding(false)}
          onAdded={() => {
            setAdding(false)
            list.retry()
            onChanged()
          }}
        />
      ) : null}
    </Card>
  )
}

function ReasonModal({ action, onClose, onSubmit }: { action: 'reject' | 'withdraw'; onClose: () => void; onSubmit: (reason: string | undefined) => Promise<void> }) {
  const { t } = useTranslation()
  const [form] = Form.useForm<{ reason?: string }>()
  const [saving, setSaving] = useState(false)
  const required = action === 'reject'
  return (
    <Modal
      open
      title={required ? t('diplomas.students.reasonTitle') : t('diplomas.students.withdrawTitle')}
      okText={required ? t('diplomas.students.reject') : t('diplomas.students.withdraw')}
      okButtonProps={{ danger: true }}
      cancelText={t('diplomas.form.cancel')}
      confirmLoading={saving}
      onOk={() => form.submit()}
      onCancel={onClose}
      destroyOnHidden
    >
      {required ? null : <Typography.Paragraph type="secondary">{t('diplomas.students.withdrawHint')}</Typography.Paragraph>}
      <Form
        form={form}
        layout="vertical"
        onFinish={async (values) => {
          setSaving(true)
          try {
            await onSubmit(values.reason?.trim() || undefined)
          } finally {
            setSaving(false)
          }
        }}
      >
        <Form.Item
          name="reason"
          label={required ? t('diplomas.students.reason') : t('diplomas.students.reasonOptional')}
          rules={[
            ...(required ? [{ required: true, whitespace: true, message: t('diplomas.errors.rejection_reason_required') }] : []),
            { max: REASON_MAX, message: t('diplomas.form.tooLong', { max: REASON_MAX }) },
          ]}
        >
          <Input.TextArea rows={3} />
        </Form.Item>
      </Form>
    </Modal>
  )
}

function AddStudentModal({ batches, onClose, onAdded }: { batches: DiplomaDetail['batches']; onClose: () => void; onAdded: () => void }) {
  const { t } = useTranslation()
  const { message } = App.useApp()
  const [form] = Form.useForm<{ batchId: string; studentId: string }>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <Modal
      open
      title={t('diplomas.students.addTitle')}
      okText={t('diplomas.students.add')}
      cancelText={t('diplomas.form.cancel')}
      confirmLoading={saving}
      onOk={() => form.submit()}
      onCancel={onClose}
      destroyOnHidden
    >
      {error ? <Alert type="error" showIcon title={error} style={{ marginBottom: 12 }} /> : null}
      <Form
        form={form}
        layout="vertical"
        initialValues={{ batchId: batches[0]?.id }}
        onFinish={async (values) => {
          setSaving(true)
          setError(null)
          try {
            await addDiplomaStudent(values.batchId, values.studentId)
            message.success(t('diplomas.students.done.add'))
            onAdded()
          } catch (failure) {
            setError(t(diplomaFailureKey(failure)))
          } finally {
            setSaving(false)
          }
        }}
      >
        <Form.Item name="batchId" label={t('diplomas.students.batch')} rules={[{ required: true, message: t('diplomas.form.required') }]}>
          <Select options={batches.map((batch) => ({ value: batch.id, label: batch.name }))} />
        </Form.Item>
        <Form.Item name="studentId" label={t('diplomas.students.student')} rules={[{ required: true, message: t('diplomas.form.required') }]}>
          <StudentPicker />
        </Form.Item>
      </Form>
    </Modal>
  )
}
