// TSK-098 — the batches of a diploma (API-391..API-395): each with its start day, seats, students, pending requests
// and one class per course with its teacher; the state actions the server allows (open, start, complete, cancel)
// behind a confirmation; a new batch and a teachers change through one modal. `classes.manage` acts here.
import { PlusOutlined, TeamOutlined } from '@ant-design/icons'
import { Alert, App, Button, Card, Descriptions, Empty, Form, Input, InputNumber, Modal, Space, Table, Tag, Typography } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { changeBatchStatus, createBatch, replaceBatchTeachers } from '../api/diplomas'
import type { Batch, BatchAction, BatchClass, DiplomaDetail } from '../api/diplomas'
import { TeacherPicker } from '../classes/ClassPickers'
import { useLocalized } from '../i18n/useLocalized'
import { displayNameOf, formatDay, localizedLabel } from '../users/users.format'
import { BATCH_STATUS_COLORS, diplomaFailureKey } from './diplomas.view'

const BATCH_NAME_MAX = 120

interface Props {
  diploma: DiplomaDetail
  editable: boolean
  onChanged: () => void
}

export function DiplomaBatchesPanel({ diploma, editable, onChanged }: Props) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { message, modal } = App.useApp()
  const [editing, setEditing] = useState<Batch | 'new' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const courseName = (courseId: string) => {
    const course = diploma.courses.find((row) => row.id === courseId)
    return course ? localizedLabel(course.name, language) : courseId
  }

  const act = (batch: Batch, action: BatchAction) => {
    modal.confirm({
      title: t(`diplomas.batches.actionConfirm.${action}`, { name: batch.name }),
      okText: t(`diplomas.batches.actions.${action}`),
      cancelText: t('diplomas.form.cancel'),
      okButtonProps: { danger: action === 'cancel' },
      onOk: async () => {
        setError(null)
        try {
          await changeBatchStatus(batch.id, action)
          message.success(t('diplomas.saved'))
          onChanged()
        } catch (failure) {
          setError(t(diplomaFailureKey(failure)))
        }
      },
    })
  }

  return (
    <Card
      title={t('diplomas.batches.title')}
      extra={
        editable && diploma.status === 'published' && diploma.courses.length > 0 ? (
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing('new')}>
            {t('diplomas.batches.create')}
          </Button>
        ) : null
      }
    >
      <Typography.Paragraph type="secondary">{t('diplomas.batches.hint')}</Typography.Paragraph>
      {editable && diploma.status !== 'published' ? <Alert type="info" showIcon title={t('diplomas.batches.needsPublish')} style={{ marginBottom: 12 }} /> : null}
      {error ? <Alert type="error" showIcon title={error} closable onClose={() => setError(null)} style={{ marginBottom: 12 }} /> : null}
      {diploma.batches.length === 0 ? (
        <Empty description={t('diplomas.batches.empty')} />
      ) : (
        <Space orientation="vertical" size={16} style={{ width: '100%' }}>
          {diploma.batches.map((batch) => (
            <Card
              key={batch.id}
              type="inner"
              data-testid={`batch-${batch.id}`}
              title={
                <Space wrap>
                  <span>{batch.name}</span>
                  <bdi dir="ltr" style={{ color: 'var(--ant-color-text-secondary)', fontSize: 12 }}>
                    {batch.code}
                  </bdi>
                  <Tag color={BATCH_STATUS_COLORS[batch.status]}>{t(`diplomas.batches.status.${batch.status}`)}</Tag>
                </Space>
              }
              extra={
                editable ? (
                  <Space wrap>
                    {batch.allowedActions.map((action) => (
                      <Button key={action} size="small" danger={action === 'cancel'} onClick={() => act(batch, action)}>
                        {t(`diplomas.batches.actions.${action}`)}
                      </Button>
                    ))}
                    {batch.status !== 'completed' && batch.status !== 'cancelled' ? (
                      <Button size="small" icon={<TeamOutlined />} onClick={() => setEditing(batch)}>
                        {t('diplomas.batches.changeTeachers')}
                      </Button>
                    ) : null}
                  </Space>
                ) : null
              }
            >
              <Descriptions size="small" column={{ xs: 1, sm: 2, md: 4 }} style={{ marginBottom: 12 }}>
                <Descriptions.Item label={t('diplomas.batches.form.startsOn')}>{formatDay(batch.startsOn, language)}</Descriptions.Item>
                <Descriptions.Item label={t('diplomas.batches.seats')}>{batch.capacity ?? t('diplomas.batches.seatsUnlimited')}</Descriptions.Item>
                <Descriptions.Item label={t('diplomas.batches.enrolled')}>{batch.enrolled}</Descriptions.Item>
                <Descriptions.Item label={t('diplomas.batches.pending')}>{batch.pending}</Descriptions.Item>
              </Descriptions>
              <Table<BatchClass>
                size="small"
                rowKey="classId"
                pagination={false}
                scroll={{ x: true }}
                dataSource={batch.classes}
                columns={[
                  { key: 'course', title: t('diplomas.columns.courses'), render: (_, row) => courseName(row.courseId) },
                  {
                    key: 'class',
                    title: '#',
                    render: (_, row) => (
                      <bdi dir="ltr" style={{ fontSize: 12 }}>
                        {row.classCode}
                      </bdi>
                    ),
                  },
                  { key: 'teacher', title: t('diplomas.batches.teacher'), render: (_, row) => (row.teacher ? displayNameOf(row.teacher) : <Typography.Text type="secondary">{t('diplomas.batches.noTeacher')}</Typography.Text>) },
                  { key: 'students', title: t('diplomas.batches.enrolled'), render: (_, row) => row.students },
                ]}
              />
            </Card>
          ))}
        </Space>
      )}
      {editing ? (
        <BatchModal
          diploma={diploma}
          batch={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            onChanged()
          }}
        />
      ) : null}
    </Card>
  )
}

interface BatchValues {
  name: string
  /** YYYY-MM-DD from the native date input. */
  startsOn: string
  capacity?: number | null
  teachers: Record<string, string | undefined>
}

function BatchModal({ diploma, batch, onClose, onSaved }: { diploma: DiplomaDetail; batch: Batch | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { message } = App.useApp()
  const [form] = Form.useForm<BatchValues>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const teacherOf = (courseId: string) => batch?.classes.find((row) => row.courseId === courseId)?.teacher?.id

  const submit = async (values: BatchValues) => {
    setSaving(true)
    setError(null)
    try {
      if (batch) {
        const changed = diploma.courses
          .map((course) => ({ courseId: course.id, teacherUserId: values.teachers?.[course.id] ?? null }))
          .filter((entry) => entry.teacherUserId !== (teacherOf(entry.courseId) ?? null))
        if (changed.length === 0) {
          message.info(t('diplomas.nothingChanged'))
          onClose()
          return
        }
        await replaceBatchTeachers(batch.id, changed)
      } else {
        await createBatch(diploma.id, {
          name: values.name.trim(),
          startsOn: values.startsOn,
          ...(values.capacity ? { capacity: values.capacity } : {}),
          teachers: diploma.courses.flatMap((course) => (values.teachers?.[course.id] ? [{ courseId: course.id, teacherUserId: values.teachers[course.id]! }] : [])),
        })
      }
      message.success(t('diplomas.saved'))
      onSaved()
    } catch (failure) {
      setError(t(diplomaFailureKey(failure)))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      title={batch ? t('diplomas.batches.form.teachersTitle') : t('diplomas.batches.form.title')}
      okText={t('diplomas.form.save')}
      cancelText={t('diplomas.form.cancel')}
      confirmLoading={saving}
      onOk={() => form.submit()}
      onCancel={onClose}
      destroyOnHidden
    >
      {error ? <Alert type="error" showIcon title={error} style={{ marginBottom: 12 }} /> : null}
      <Form<BatchValues>
        form={form}
        layout="vertical"
        onFinish={(values) => void submit(values)}
        initialValues={{ teachers: Object.fromEntries(diploma.courses.map((course) => [course.id, teacherOf(course.id)])) }}
      >
        {batch ? null : (
          <>
            <Form.Item
              name="name"
              label={t('diplomas.batches.form.name')}
              rules={[
                { required: true, whitespace: true, message: t('diplomas.form.required') },
                { max: BATCH_NAME_MAX, message: t('diplomas.form.tooLong', { max: BATCH_NAME_MAX }) },
              ]}
            >
              <Input />
            </Form.Item>
            <Form.Item name="startsOn" label={t('diplomas.batches.form.startsOn')} rules={[{ required: true, message: t('diplomas.form.required') }]}>
              <Input type="date" dir="ltr" />
            </Form.Item>
            <Form.Item name="capacity" label={t('diplomas.batches.form.capacity')} extra={t('diplomas.batches.form.capacityHint')}>
              <InputNumber min={1} max={10000} precision={0} style={{ width: '100%' }} />
            </Form.Item>
          </>
        )}
        {diploma.courses.map((course) => (
          <Form.Item key={course.id} name={['teachers', course.id]} label={t('diplomas.batches.form.teacherOf', { course: localizedLabel(course.name, language) })}>
            <TeacherPicker allowClear placeholder={t('diplomas.batches.noTeacher')} />
          </Form.Item>
        ))}
      </Form>
    </Modal>
  )
}
