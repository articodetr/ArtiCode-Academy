// TSK-098 — the diplomas' grid of «استكشف الدبلومات» (/catalog/diplomas, API-399), apart from the courses' catalog: each published diploma as a card —
// its name, price, «N دورات», order rule and text — that opens the diploma's own page (/catalog/diplomas/:id), where
// its courses are laid out in order and a batch is joined (CatalogDiplomaPage). A diploma the student already holds
// says so and leads to «دبلوماتي». Hidden when there is no published diploma.
import { Alert, Button, Card, Col, Empty, Row, Skeleton, Space, Tag, Typography } from 'antd'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { listCatalogDiplomas } from '../api/diplomas'
import type { CatalogDiploma } from '../api/diplomas'
import { coverSrc } from '../catalog/catalog.view'
import { useLoad } from '../dashboard/useLoad'
import { useLocalized } from '../i18n/useLocalized'
import { money } from '../school/schoolYear.view'
import { localizedLabel } from '../users/users.format'
import { catalogDiplomaPath } from './diplomas.view'

export function CatalogDiplomas() {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const navigate = useNavigate()
  const list = useLoad<{ items: CatalogDiploma[] }>('diplomas:catalog', true, (signal) => listCatalogDiplomas(signal))
  const items = list.data?.items ?? []

  if (list.error) return <Alert type="warning" showIcon title={t('diplomas.catalog.loadError')} style={{ marginBottom: 16 }} />
  if (list.loading && !list.data) return <Skeleton active />
  if (items.length === 0) return <Empty description={t('diplomas.explore.empty')} />

  return (
    <section aria-label={t('diplomas.explore.title')}>
      <Row gutter={[16, 16]}>
        {items.map((diploma) => {
          const cover = coverSrc(diploma.coverImageUrl)
          const open = () => void navigate(catalogDiplomaPath(diploma.id))
          return (
            <Col key={diploma.id} xs={24} md={12} xl={8}>
              <Card
                hoverable
                onClick={open}
                data-testid={`catalog-diploma-${diploma.id}`}
                cover={cover ? <img src={cover} alt="" style={{ aspectRatio: '16 / 7', objectFit: 'cover' }} /> : undefined}
              >
                <Space orientation="vertical" size={8} style={{ width: '100%' }}>
                  <Typography.Title level={5} style={{ margin: 0 }}>
                    {localizedLabel(diploma.name, language)}
                  </Typography.Title>
                  <Space wrap size={4}>
                    <Tag color={diploma.feePlan ? 'gold' : 'green'}>
                      {diploma.feePlan ? <bdi>{money(diploma.feePlan.total, diploma.feePlan.currency, language)}</bdi> : t('diplomas.free')}
                    </Tag>
                    <Tag>{t('diplomas.catalog.page.series', { count: diploma.courses.length })}</Tag>
                    <Tag>{diploma.sequential ? t('diplomas.sequential') : t('diplomas.freeOrder')}</Tag>
                    {diploma.myEnrollmentId ? <Tag color="blue">{t('diplomas.catalog.enrolled')}</Tag> : null}
                  </Space>
                  {diploma.description ? (
                    <Typography.Paragraph type="secondary" ellipsis={{ rows: 2 }} style={{ margin: 0 }}>
                      {localizedLabel(diploma.description, language)}
                    </Typography.Paragraph>
                  ) : null}
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {diploma.courses.map((course) => localizedLabel(course.name, language)).join(language === 'ar' ? ' ← ' : ' → ')}
                  </Typography.Text>
                  <Button
                    type="primary"
                    onClick={(event) => {
                      event.stopPropagation()
                      open()
                    }}
                  >
                    {t('diplomas.catalog.view')}
                  </Button>
                </Space>
              </Card>
            </Col>
          )
        })}
      </Row>
    </section>
  )
}
