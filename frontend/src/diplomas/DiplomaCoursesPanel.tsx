// TSK-098 — the ordered course list of a diploma (API-388): published courses from the catalog, moved up and down,
// added and removed locally, then saved as ONE PUT of the whole list only when it differs. A course a batch has used
// cannot leave (the server answers course_in_use). Only `courses.manage` edits it.
import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined } from '@ant-design/icons'
import { Alert, App, Button, Card, Empty, List, Space, Tag, Typography } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { replaceDiplomaCourses } from '../api/diplomas'
import type { DiplomaDetail } from '../api/diplomas'
import type { LocalizedLabel } from '../api/users'
import { CoursePicker } from '../classes/ClassPickers'
import { useLocalized } from '../i18n/useLocalized'
import { localizedLabel } from '../users/users.format'
import { diplomaFailureKey, moveCourse, sameOrder } from './diplomas.view'

interface CourseLine {
  id: string
  code: string
  name: LocalizedLabel
  lessonCount: number | null
}

interface Props {
  diploma: DiplomaDetail
  editable: boolean
  onSaved: (diploma: DiplomaDetail) => void
}

export function DiplomaCoursesPanel({ diploma, editable, onSaved }: Props) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { message } = App.useApp()
  const stored = diploma.courses.map((course) => course.id)
  const [known, setKnown] = useState<Map<string, CourseLine>>(
    () => new Map(diploma.courses.map((course) => [course.id, { id: course.id, code: course.code, name: course.name, lessonCount: course.lessonCount }])),
  )
  const [ids, setIds] = useState<string[]>(stored)
  // RemoteSelect keeps the label of what was chosen, so the picker is mounted afresh after each pick: it empties again.
  const [pickerKey, setPickerKey] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dirty = !sameOrder(ids, stored)

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      const saved = await replaceDiplomaCourses(diploma.id, ids)
      message.success(t('diplomas.saved'))
      onSaved(saved)
    } catch (failure) {
      setError(t(diplomaFailureKey(failure)))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card title={t('diplomas.courses.title')}>
      <Typography.Paragraph type="secondary">{t('diplomas.courses.hint')}</Typography.Paragraph>
      {error ? <Alert type="error" showIcon title={error} style={{ marginBottom: 12 }} /> : null}
      {editable ? (
        <Space.Compact style={{ width: '100%', maxWidth: 520, marginBottom: 12 }}>
          <CoursePicker
            key={pickerKey}
            status="published"
            value={undefined}
            placeholder={t('diplomas.courses.add')}
            aria-label={t('diplomas.courses.add')}
            style={{ flex: 1 }}
            onChange={(value, item) => {
              setPickerKey((current) => current + 1)
              if (!value || !item || ids.includes(value)) return
              setKnown((current) => new Map(current).set(value, { id: value, code: item.code, name: item.name, lessonCount: null }))
              setIds((current) => [...current, value])
            }}
          />
        </Space.Compact>
      ) : null}
      {ids.length === 0 ? (
        <Empty description={t('diplomas.courses.empty')} />
      ) : (
        <List
          bordered
          dataSource={ids}
          renderItem={(id, index) => {
            const course = known.get(id)
            return (
              <List.Item
                actions={
                  editable
                    ? [
                        <Button key="up" size="small" icon={<ArrowUpOutlined />} aria-label={t('diplomas.courses.up')} disabled={index === 0} onClick={() => setIds(moveCourse(ids, index, -1))} />,
                        <Button
                          key="down"
                          size="small"
                          icon={<ArrowDownOutlined />}
                          aria-label={t('diplomas.courses.down')}
                          disabled={index === ids.length - 1}
                          onClick={() => setIds(moveCourse(ids, index, 1))}
                        />,
                        <Button key="remove" size="small" danger icon={<DeleteOutlined />} aria-label={t('diplomas.courses.remove')} onClick={() => setIds(ids.filter((other) => other !== id))} />,
                      ]
                    : []
                }
              >
                <Space wrap>
                  <Tag>{index + 1}</Tag>
                  <span>{course ? localizedLabel(course.name, language) : id}</span>
                  {course ? (
                    <bdi dir="ltr" style={{ color: 'var(--ant-color-text-secondary)', fontSize: 12 }}>
                      {course.code}
                    </bdi>
                  ) : null}
                  {course?.lessonCount !== null && course?.lessonCount !== undefined ? (
                    <Tag color={course.lessonCount > 0 ? 'default' : 'orange'}>{t('diplomas.courses.lessons', { count: course.lessonCount })}</Tag>
                  ) : null}
                </Space>
              </List.Item>
            )
          }}
        />
      )}
      {editable ? (
        <Space style={{ marginTop: 12 }} wrap>
          <Button type="primary" disabled={!dirty} loading={saving} onClick={() => void save()}>
            {t('diplomas.courses.save')}
          </Button>
          {dirty ? <Typography.Text type="warning">{t('diplomas.courses.unsaved')}</Typography.Text> : null}
        </Space>
      ) : null}
    </Card>
  )
}
