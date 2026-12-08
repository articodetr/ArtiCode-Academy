// TSK-098 (roadmap §4x) — «الدبلومات» for the office: every diploma with its courses, batches, price and state
// (API-384). A row opens the diploma's page (/diplomas/:id), where its courses, batches and students are managed.
// `courses.manage` creates a diploma; a holder of `classes.manage` or `enrollments.manage` alone opens the list to
// reach the batches and the students.
import { PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import { Alert, Button, Card, Empty, Space, Table, Tag } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { listDiplomas } from '../api/diplomas'
import type { Diploma } from '../api/diplomas'
import { useAuth } from '../auth/auth-context'
import { PageHeader } from '../components/PageHeader'
import { useLoad } from '../dashboard/useLoad'
import { DiplomaCover } from '../diplomas/DiplomaCover'
import { DiplomaFormModal } from '../diplomas/DiplomaFormModal'
import { DIPLOMA_KEYS, DIPLOMA_STATUS_COLORS, diplomaFailureKey } from '../diplomas/diplomas.view'
import { useLocalized } from '../i18n/useLocalized'
import { money } from '../school/schoolYear.view'
import { localizedLabel } from '../users/users.format'

export function DiplomasPage() {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const navigate = useNavigate()
  const { hasPermission } = useAuth()
  const [creating, setCreating] = useState(false)
  const list = useLoad<{ items: Diploma[] }>('diplomas:list', true, (signal) => listDiplomas(signal))
  const open = (id: string) => void navigate(`/diplomas/${encodeURIComponent(id)}`)

  return (
    <>
      <PageHeader
        title={t('diplomas.title')}
        subtitle={t('diplomas.subtitle')}
        extra={
          <Space>
            <Button icon={<ReloadOutlined />} onClick={list.retry} aria-label={t('diplomas.refresh')} />
            {hasPermission(DIPLOMA_KEYS.diplomas) ? (
              <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreating(true)}>
                {t('diplomas.create')}
              </Button>
            ) : null}
          </Space>
        }
      />
      {list.error ? (
        <Alert
          type="error"
          showIcon
          title={t('diplomas.loadError')}
          description={t(diplomaFailureKey(list.error))}
          action={<Button size="small" onClick={list.retry}>{t('diplomas.retry')}</Button>}
          style={{ marginBottom: 16 }}
        />
      ) : null}
      <Card>
        <Table<Diploma>
          rowKey="id"
          loading={list.loading}
          dataSource={list.data?.items ?? []}
          pagination={false}
          scroll={{ x: true }}
          locale={{ emptyText: <Empty description={t('diplomas.empty')} /> }}
          onRow={(row) => ({ onClick: () => open(row.id), style: { cursor: 'pointer' } })}
          columns={[
            {
              key: 'name',
              title: t('diplomas.columns.name'),
              render: (_, row) => (
                <Space size={12} align="center">
                  <DiplomaCover id={row.id} diploma={row} ratio="4 / 3" style={{ width: 64, borderRadius: 6, flex: 'none' }} />
                  <Space orientation="vertical" size={0}>
                    <a
                      href={`/diplomas/${row.id}`}
                      onClick={(event) => {
                        event.preventDefault()
                        open(row.id)
                      }}
                    >
                      {localizedLabel(row.name, language)}
                    </a>
                    <bdi dir="ltr" style={{ color: 'var(--ant-color-text-secondary)', fontSize: 12 }}>
                      {row.code}
                    </bdi>
                  </Space>
                </Space>
              ),
            },
            {
              key: 'courses',
              title: t('diplomas.columns.courses'),
              render: (_, row) => (
                <Space size={4} wrap>
                  <span>{t('diplomas.coursesCount', { count: row.courses.length })}</span>
                  <Tag>{row.sequential ? t('diplomas.sequential') : t('diplomas.freeOrder')}</Tag>
                </Space>
              ),
            },
            { key: 'batches', title: t('diplomas.columns.batches'), render: (_, row) => row.batchCount },
            {
              key: 'price',
              title: t('diplomas.columns.price'),
              render: (_, row) => (row.feePlan ? <bdi>{money(row.feePlan.total, row.feePlan.currency, language)}</bdi> : t('diplomas.free')),
            },
            { key: 'status', title: t('diplomas.columns.status'), render: (_, row) => <Tag color={DIPLOMA_STATUS_COLORS[row.status]}>{t(`diplomas.status.${row.status}`)}</Tag> },
          ]}
        />
      </Card>
      {creating ? (
        <DiplomaFormModal
          diploma={null}
          onClose={() => setCreating(false)}
          onSaved={(created) => {
            setCreating(false)
            open(created.id)
          }}
        />
      ) : null}
    </>
  )
}
