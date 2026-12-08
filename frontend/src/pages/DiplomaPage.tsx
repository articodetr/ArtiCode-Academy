// TSK-098 (roadmap §4x) — one diploma for the office (API-386): its details and state, then three tabs — the ordered
// courses (`courses.manage`), the batches (`classes.manage`) and the students and requests (`enrollments.manage`).
// Each tab reads the server's answer only; after a write the diploma is read again.
import { ArrowLeftOutlined, ArrowRightOutlined, DeleteOutlined, EditOutlined } from '@ant-design/icons'
import { Alert, App, Button, Card, Descriptions, Skeleton, Space, Tabs, Tag, Typography } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { changeDiplomaStatus, deleteDiploma, getDiploma } from '../api/diplomas'
import type { DiplomaAction, DiplomaDetail } from '../api/diplomas'
import { useAuth } from '../auth/auth-context'
import { PageHeader } from '../components/PageHeader'
import { DiplomaCover } from '../diplomas/DiplomaCover'
import { useLoad } from '../dashboard/useLoad'
import { DiplomaBatchesPanel } from '../diplomas/DiplomaBatchesPanel'
import { DiplomaCoursesPanel } from '../diplomas/DiplomaCoursesPanel'
import { DiplomaFormModal } from '../diplomas/DiplomaFormModal'
import { DiplomaStudentsPanel } from '../diplomas/DiplomaStudentsPanel'
import { DIPLOMA_KEYS, DIPLOMA_STATUS_COLORS, diplomaFailureKey, isDiplomaGone } from '../diplomas/diplomas.view'
import { useLocalized } from '../i18n/useLocalized'
import { money } from '../school/schoolYear.view'
import { localizedLabel } from '../users/users.format'

export function DiplomaPage() {
  const { diplomaId = '' } = useParams()
  const { t, i18n } = useTranslation()
  const { language } = useLocalized()
  const navigate = useNavigate()
  const { message, modal } = App.useApp()
  const { hasPermission } = useAuth()
  const [version, setVersion] = useState(0)
  // The open tab lives in the address: a re-read after a write shows the skeleton and remounts the tabs, which would
  // otherwise fall back to the first one.
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') ?? 'courses'
  const [editing, setEditing] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const loaded = useLoad<DiplomaDetail>(`diplomas:one:${diplomaId}:${version}`, true, (signal) => getDiploma(diplomaId, signal))
  const reload = () => setVersion((value) => value + 1)
  const manages = hasPermission(DIPLOMA_KEYS.diplomas)
  const back = (
    <Button icon={i18n.dir() === 'rtl' ? <ArrowRightOutlined /> : <ArrowLeftOutlined />} onClick={() => void navigate('/diplomas')}>
      {t('diplomas.back')}
    </Button>
  )

  if (loaded.error) {
    return (
      <>
        <PageHeader title={t('diplomas.title')} extra={back} />
        <Alert
          type={isDiplomaGone(loaded.error) ? 'warning' : 'error'}
          showIcon
          title={isDiplomaGone(loaded.error) ? t('diplomas.notFound') : t(diplomaFailureKey(loaded.error))}
          action={isDiplomaGone(loaded.error) ? undefined : <Button size="small" onClick={loaded.retry}>{t('diplomas.retry')}</Button>}
        />
      </>
    )
  }
  const diploma = loaded.data
  if (!diploma) {
    return (
      <>
        <PageHeader title={t('diplomas.title')} extra={back} />
        <Card>
          <Skeleton active paragraph={{ rows: 6 }} />
        </Card>
      </>
    )
  }

  const act = (action: DiplomaAction) => {
    setActionError(null)
    changeDiplomaStatus(diploma.id, action).then(
      () => {
        message.success(t('diplomas.saved'))
        reload()
      },
      (failure: unknown) => setActionError(t(diplomaFailureKey(failure))),
    )
  }
  const remove = () =>
    modal.confirm({
      title: t('diplomas.deleteConfirm', { name: localizedLabel(diploma.name, language) }),
      okText: t('diplomas.actions.delete'),
      okButtonProps: { danger: true },
      cancelText: t('diplomas.form.cancel'),
      onOk: async () => {
        try {
          await deleteDiploma(diploma.id)
          void navigate('/diplomas')
        } catch (failure) {
          setActionError(t(diplomaFailureKey(failure)))
        }
      },
    })

  return (
    <>
      <PageHeader
        title={localizedLabel(diploma.name, language)}
        subtitle={diploma.description ? localizedLabel(diploma.description, language) : undefined}
        extra={
          <Space wrap>
            {back}
            {manages ? (
              <>
                <Button icon={<EditOutlined />} onClick={() => setEditing(true)}>
                  {t('diplomas.form.editTitle')}
                </Button>
                {diploma.allowedActions.map((action) => (
                  <Button key={action} type={action === 'publish' ? 'primary' : 'default'} onClick={() => act(action)}>
                    {t(`diplomas.actions.${action}`)}
                  </Button>
                ))}
                {diploma.status === 'draft' && diploma.batchCount === 0 ? (
                  <Button danger icon={<DeleteOutlined />} onClick={remove}>
                    {t('diplomas.actions.delete')}
                  </Button>
                ) : null}
              </>
            ) : null}
          </Space>
        }
      />
      {actionError ? <Alert type="error" showIcon title={actionError} closable onClose={() => setActionError(null)} style={{ marginBottom: 16 }} /> : null}
      <Card style={{ marginBottom: 16 }} cover={<DiplomaCover id={diploma.id} diploma={diploma} ratio="16 / 3" />}>
        <Descriptions size="small" column={{ xs: 1, sm: 2, md: 4 }}>
          <Descriptions.Item label={t('diplomas.columns.status')}>
            <Tag color={DIPLOMA_STATUS_COLORS[diploma.status]}>{t(`diplomas.status.${diploma.status}`)}</Tag>
          </Descriptions.Item>
          <Descriptions.Item label={t('diplomas.columns.order')}>{diploma.sequential ? t('diplomas.sequential') : t('diplomas.freeOrder')}</Descriptions.Item>
          <Descriptions.Item label={t('diplomas.columns.price')}>
            {diploma.feePlan ? <bdi>{money(diploma.feePlan.total, diploma.feePlan.currency, language)}</bdi> : t('diplomas.free')}
          </Descriptions.Item>
          <Descriptions.Item label="#">
            <Typography.Text copyable={{ text: diploma.code }}>
              <bdi dir="ltr">{diploma.code}</bdi>
            </Typography.Text>
          </Descriptions.Item>
        </Descriptions>
      </Card>
      <Tabs
        activeKey={tab}
        onChange={(key) => setParams(key === 'courses' ? {} : { tab: key }, { replace: true })}
        items={[
          { key: 'courses', label: t('diplomas.tabs.courses'), children: <DiplomaCoursesPanel key={diploma.updatedAt} diploma={diploma} editable={manages} onSaved={reload} /> },
          { key: 'batches', label: t('diplomas.tabs.batches'), children: <DiplomaBatchesPanel diploma={diploma} editable={hasPermission(DIPLOMA_KEYS.batches)} onChanged={reload} /> },
          ...(hasPermission(DIPLOMA_KEYS.students)
            ? [{ key: 'students', label: t('diplomas.tabs.students'), children: <DiplomaStudentsPanel diploma={diploma} editable onChanged={reload} /> }]
            : []),
        ]}
      />
      {editing ? (
        <DiplomaFormModal
          diploma={diploma}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false)
            reload()
          }}
        />
      ) : null}
    </>
  )
}
