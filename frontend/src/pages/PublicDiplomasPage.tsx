// The published diplomas for visitors (CH-0458, D-R240): /explore/diplomas, outside the app layout and without a
// sign-in — the look of /explore (PublicCatalogPage) with the diploma cards of the home page. API-405 (no token, 60/min
// per IP) gives every published diploma at once (no search, no pages: an academy has a handful). A closed catalog
// (`404 catalog_not_public`) shows the calm «closed» panel with the sign-in; a signed-in learner goes (replace) to the
// signed-in diplomas (/catalog/diplomas), anyone else home — `PublicOnly`, as for the courses.
import { DisconnectOutlined, InboxOutlined, LockOutlined, LoginOutlined, ReloadOutlined } from '@ant-design/icons'
import { Breadcrumb, Button, Col, Row, Skeleton, Typography } from 'antd'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { usePublicAcademy } from '../academy/usePublicAcademy'
import { isCatalogNotPublic } from '../api/publicCatalog'
import { listPublicDiplomas } from '../api/publicDiplomas'
import type { PublicDiploma } from '../api/publicDiplomas'
import { useLoad } from '../dashboard/useLoad'
import { PublicDiplomaCard } from '../publicCatalog/PublicDiplomaCard'
import { accountCreationOpen, publicFailureKey } from '../publicCatalog/publicCatalog.view'
import { publicDiplomaPath } from '../publicCatalog/publicDiplomas.view'
import { PublicOnly, PublicShell } from '../publicCatalog/PublicShell'
import { PublicTitle } from '../publicCatalog/PublicTitle'
import { HomeNotice } from '../publicHome/HomeNotice'
import '../publicHome/publicHome.css'
import '../publicCatalog/publicExplore.css'

const SKELETON_CARDS = 3

export function PublicDiplomasPage() {
  return (
    <PublicOnly signedInTo="/catalog/diplomas">
      <PublicDiplomasFrame />
    </PublicOnly>
  )
}

function PublicDiplomasFrame() {
  const academy = usePublicAcademy()
  return (
    <PublicShell academy={academy} bleed>
      <PublicDiplomasList registrationOpen={accountCreationOpen(academy.academy)} />
    </PublicShell>
  )
}

function PublicDiplomasList({ registrationOpen }: { registrationOpen: boolean }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const list = useLoad<{ items: PublicDiploma[] }>('public-diplomas:list', true, (signal) => listPublicDiplomas(signal))
  const closed = Boolean(list.error && isCatalogNotPublic(list.error))
  const items = list.data?.items ?? []

  return (
    <div className="public-explore" data-testid="public-diplomas-page">
      <PublicTitle page={t('diplomas.public.list.tabTitle')} />
      <section className="public-explore__head" aria-labelledby="public-diplomas-title">
        <div className="public-explore__container public-explore__head-inner">
          <Breadcrumb
            className="public-explore__breadcrumb"
            aria-label={t('publicCatalog.list.breadcrumbLabel')}
            items={[{ title: <Link to="/home">{t('publicCatalog.header.homeLink')}</Link> }, { title: <span aria-current="page">{t('diplomas.public.list.breadcrumb')}</span> }]}
          />
          <Typography.Title level={1} id="public-diplomas-title" className="public-explore__title">
            {t('diplomas.public.list.title')}
          </Typography.Title>
          {closed ? null : <p className="public-explore__subtitle">{t('diplomas.public.list.subtitle')}</p>}
        </div>
      </section>

      <section className="public-explore__results" aria-labelledby="public-diplomas-title">
        <div className="public-explore__container">
          {closed ? (
            <HomeNotice
              testId="catalog-closed"
              tone="info"
              icon={<LockOutlined />}
              title={t('publicCatalog.closed.title')}
              text={t(registrationOpen ? 'studentRegistration.entry.accountsNote' : 'publicCatalog.closed.text')}
              action={
                <>
                  <Button type="primary" icon={<LoginOutlined />} onClick={() => navigate('/login')}>
                    {t('publicCatalog.closed.signIn')}
                  </Button>
                  {registrationOpen ? (
                    <Link to="/register" className="public-register-link">
                      {t('studentRegistration.entry.createAccount')}
                    </Link>
                  ) : null}
                </>
              }
            />
          ) : list.error ? (
            <HomeNotice
              tone="error"
              icon={<DisconnectOutlined />}
              title={t('diplomas.public.list.loadError')}
              text={t(publicFailureKey(list.error))}
              action={
                <Button icon={<ReloadOutlined />} onClick={list.retry}>
                  {t('diplomas.public.list.retry')}
                </Button>
              }
            />
          ) : list.loading && !list.data ? (
            <Row gutter={[24, 24]} aria-busy="true">
              {Array.from({ length: SKELETON_CARDS }, (_, index) => (
                <Col key={index} xs={24} sm={12} lg={8}>
                  <div className="public-card public-card--skeleton">
                    <div className="public-card__media public-explore__skeleton-media" />
                    <div className="public-card__body">
                      <Skeleton active title={{ width: '70%' }} paragraph={{ rows: 2 }} />
                    </div>
                  </div>
                </Col>
              ))}
            </Row>
          ) : items.length === 0 ? (
            <HomeNotice tone="neutral" icon={<InboxOutlined />} title={t('diplomas.public.list.emptyTitle')} text={t('diplomas.public.list.empty')} />
          ) : (
            <Row gutter={[24, 24]} className="public-explore__grid">
              {items.map((diploma) => (
                <Col key={diploma.id} xs={24} sm={12} lg={8}>
                  <PublicDiplomaCard diploma={diploma} href={publicDiplomaPath(diploma.id)} headingLevel={2} />
                </Col>
              ))}
            </Row>
          )}
        </div>
      </section>
    </div>
  )
}
