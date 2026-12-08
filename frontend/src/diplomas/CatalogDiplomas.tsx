// TSK-098 — the «الدبلومات» section at the top of the learner's catalog (API-399): each published diploma with its
// courses in order, its price and its open batches with the seats left; joining a batch (API-401) behind a
// confirmation that says whether an invoice follows. A diploma the student already holds leads to «دبلوماتي».
// Hidden when there is no published diploma. Joining needs the `student` role (a guardian only reads).
import { Alert, App, Button, Card, Col, Collapse, List, Row, Space, Tag, Typography } from 'antd'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { joinDiplomaBatch, listCatalogDiplomas } from '../api/diplomas'
import type { CatalogBatch, CatalogDiploma } from '../api/diplomas'
import { useAuth } from '../auth/auth-context'
import { coverSrc } from '../catalog/catalog.view'
import { useLoad } from '../dashboard/useLoad'
import { useLocalized } from '../i18n/useLocalized'
import { money } from '../school/schoolYear.view'
import { formatDay, localizedLabel } from '../users/users.format'
import { diplomaFailureKey } from './diplomas.view'

export function CatalogDiplomas() {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const navigate = useNavigate()
  const { message, modal } = App.useApp()
  const { user } = useAuth()
  const canJoin = user?.roles.includes('student') ?? false
  const list = useLoad<{ items: CatalogDiploma[] }>('diplomas:catalog', true, (signal) => listCatalogDiplomas(signal))
  const items = list.data?.items ?? []

  if (list.error) return <Alert type="warning" showIcon title={t('diplomas.catalog.loadError')} style={{ marginBottom: 16 }} />
  if (items.length === 0) return null

  const join = (diploma: CatalogDiploma, batch: CatalogBatch) =>
    modal.confirm({
      title: t('diplomas.catalog.joinConfirm', { diploma: localizedLabel(diploma.name, language), batch: batch.name }),
      content: diploma.feePlan ? t('diplomas.catalog.joinPaid', { amount: money(diploma.feePlan.total, diploma.feePlan.currency, language) }) : t('diplomas.catalog.joinFree'),
      okText: t('diplomas.catalog.join'),
      cancelText: t('diplomas.form.cancel'),
      onOk: async () => {
        try {
          await joinDiplomaBatch(batch.id)
          message.success(t('diplomas.catalog.joined'))
          void navigate('/my-diplomas')
        } catch (failure) {
          message.error(t(diplomaFailureKey(failure)))
          list.retry()
        }
      },
    })

  return (
    <section id="diplomas" aria-label={t('diplomas.catalog.title')} style={{ marginBottom: 24 }}>
      <Typography.Title level={4} style={{ marginBottom: 4 }}>
        {t('diplomas.catalog.title')}
      </Typography.Title>
      <Typography.Paragraph type="secondary">{t('diplomas.catalog.subtitle')}</Typography.Paragraph>
      <Row gutter={[16, 16]}>
        {items.map((diploma) => {
          const cover = coverSrc(diploma.coverImageUrl)
          return (
            <Col key={diploma.id} xs={24} md={12} xl={8}>
              <Card data-testid={`catalog-diploma-${diploma.id}`} cover={cover ? <img src={cover} alt="" style={{ aspectRatio: '16 / 7', objectFit: 'cover' }} /> : undefined}>
                <Space orientation="vertical" size={8} style={{ width: '100%' }}>
                  <Typography.Title level={5} style={{ margin: 0 }}>
                    {localizedLabel(diploma.name, language)}
                  </Typography.Title>
                  <Space wrap size={4}>
                    <Tag color={diploma.feePlan ? 'gold' : 'green'}>
                      {diploma.feePlan ? <bdi>{money(diploma.feePlan.total, diploma.feePlan.currency, language)}</bdi> : t('diplomas.free')}
                    </Tag>
                    <Tag>{t('diplomas.coursesCount', { count: diploma.courses.length })}</Tag>
                    <Tag>{diploma.sequential ? t('diplomas.sequential') : t('diplomas.freeOrder')}</Tag>
                  </Space>
                  {diploma.description ? (
                    <Typography.Paragraph type="secondary" ellipsis={{ rows: 2 }} style={{ margin: 0 }}>
                      {localizedLabel(diploma.description, language)}
                    </Typography.Paragraph>
                  ) : null}
                  <Collapse
                    size="small"
                    items={[
                      {
                        key: 'courses',
                        label: t('diplomas.catalog.showCourses'),
                        children: (
                          <ol style={{ margin: 0, paddingInlineStart: 20 }}>
                            {diploma.courses.map((course) => (
                              <li key={course.id}>{localizedLabel(course.name, language)}</li>
                            ))}
                          </ol>
                        ),
                      },
                    ]}
                  />
                  {diploma.myEnrollmentId ? (
                    <Button type="link" style={{ paddingInline: 0 }} onClick={() => void navigate('/my-diplomas')}>
                      {t('diplomas.catalog.enrolled')}
                    </Button>
                  ) : diploma.batches.length === 0 ? (
                    <Typography.Text type="secondary">{t('diplomas.catalog.noBatch')}</Typography.Text>
                  ) : (
                    <List
                      size="small"
                      dataSource={diploma.batches}
                      renderItem={(batch) => {
                        const full = batch.seatsLeft === 0
                        return (
                          <List.Item
                            actions={
                              canJoin
                                ? [
                                    <Button key="join" type="primary" size="small" disabled={full} onClick={() => join(diploma, batch)}>
                                      {t('diplomas.catalog.join')}
                                    </Button>,
                                  ]
                                : []
                            }
                          >
                            <Space orientation="vertical" size={0}>
                              <span>{batch.name}</span>
                              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                                {t('diplomas.batches.startsOn', { date: formatDay(batch.startsOn, language) })}
                                {batch.seatsLeft !== null ? ` · ${t('diplomas.catalog.seatsLeft', { count: batch.seatsLeft })}` : ''}
                              </Typography.Text>
                            </Space>
                          </List.Item>
                        )
                      }}
                    />
                  )}
                </Space>
              </Card>
            </Col>
          )
        })}
      </Row>
    </section>
  )
}
