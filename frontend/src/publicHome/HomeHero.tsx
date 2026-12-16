// The opening of the public home page (TSK-099): the hero picture over the whole width (Settings → Homepage Images,
// «heroStudent»), darkened towards its foot, and on it — as in our earlier sites — a welcome line in the academy's
// name (API-205 — a generic welcome while the name is unknown, a skeleton while it loads), the heading, a line about
// how learning works here, the actions the viewer may take, and the academy's own figures in a glass card.
// One main action per viewer, so the page never repeats itself: a visitor of an
// open catalog gets the search box whose button is «استعرض البرامج» (an empty box
// opens the whole catalog), a visitor of a closed one «تسجيل الدخول», and nothing
// until it is known whether the catalog is open (no button that flashes and
// flips); a learner gets «دوراتي» and the signed-in catalog; staff the dashboard;
// nothing while the session is restored. The visitor's line that accounts come
// from the academy stays here; only while the server says `selfRegistration: true`
// it says a visitor can create one, with a quiet link in that same line — never a
// second button beside «استعرض البرامج».
// The figures are the server's (homeStatsOf) and stand nowhere else on the page: no card before they are read, none
// without a published course, and a zero figure is left out.
import { AppstoreOutlined, CompassOutlined, DashboardOutlined, LoginOutlined, SearchOutlined } from '@ant-design/icons'
import { Button, Input, Skeleton, Typography } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { PUBLIC_SEARCH_MAX_LENGTH } from '../publicCatalog/publicCatalog.view'
import { programsPathFor } from '../publicCatalog/publicViewer'
import type { PublicViewer } from '../publicCatalog/publicViewer'
import { HomeImage } from './HomeImage'
import { formatHomeStat } from './publicHome.view'
import type { HomeStats } from './publicHome.view'

const FIGURES = ['programs', 'lessons', 'hours', 'openClasses'] as const

export function HomeHero({
  name,
  nameLoading,
  viewer,
  catalogOpen,
  stats,
  registrationOpen = false,
}: {
  name: string
  nameLoading: boolean
  viewer: PublicViewer
  catalogOpen: boolean | null
  stats: HomeStats | null
  registrationOpen?: boolean
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const visitorBrowses = viewer === 'visitor' && catalogOpen === true
  const visitorSignsIn = viewer === 'visitor' && catalogOpen === false

  return (
    <section className="public-home__hero" aria-labelledby="public-home-title">
      <div className="public-home__hero-figure">
        <HomeImage place="heroStudent" alt="" width={1600} height={900} decoding="async" fetchPriority="high" />
      </div>
      <div className="public-home__container public-home__hero-grid">
        <div className="public-home__hero-text">
          {/* The welcome: a skeleton stands in while the name loads. */}
          <div className="public-home__welcome-slot" aria-busy={nameLoading || undefined}>
            {nameLoading ? (
              <Skeleton.Input active size="small" className="public-home__welcome-skeleton" />
            ) : (
              <p className="public-home__welcome">
                <bdi dir="auto">{name ? t('publicHome.hero.welcomeNamed', { name }) : t('publicHome.hero.welcome')}</bdi>
              </p>
            )}
          </div>
          <Typography.Title level={1} id="public-home-title" className="public-home__hero-title">
            {t('publicHome.hero.title')}
          </Typography.Title>
          <p className="public-home__hero-subtitle">{t('publicHome.hero.subtitle')}</p>
          {visitorBrowses ? <HeroSearch /> : null}
          <div className={visitorBrowses ? 'public-home__hero-actions public-home__hero-actions--empty' : 'public-home__hero-actions'}>
            {viewer === 'learner' ? (
              <>
                <Button type="primary" size="large" icon={<AppstoreOutlined />} onClick={() => navigate('/my-classes')}>
                  {t('publicHome.hero.mySchool')}
                </Button>
                <Button size="large" className="public-home__glass-button" icon={<CompassOutlined />} onClick={() => navigate(programsPathFor(viewer))}>
                  {t('publicHome.hero.browse')}
                </Button>
              </>
            ) : null}
            {viewer === 'staff' ? (
              <Button type="primary" size="large" icon={<DashboardOutlined />} onClick={() => navigate('/')}>
                {t('publicHome.hero.dashboard')}
              </Button>
            ) : null}
            {visitorSignsIn ? (
              <Button type="primary" size="large" icon={<LoginOutlined />} onClick={() => navigate('/login')}>
                {t('publicHome.hero.signIn')}
              </Button>
            ) : null}
          </div>
          {viewer === 'visitor' ? (
            registrationOpen ? (
              <p className="public-home__hero-note">
                {t('studentRegistration.entry.accountsNote')}{' '}
                <Link to="/register" className="public-register-link" data-testid="home-register">
                  {t('studentRegistration.entry.createAccount')}
                </Link>
              </p>
            ) : (
              <p className="public-home__hero-note">{t('publicHome.hero.accountsNote')}</p>
            )
          ) : null}
        </div>
        {stats ? <HeroFigures stats={stats} /> : null}
      </div>
    </section>
  )
}

/** The figures of the published courses, on glass over the picture; zero figures are left out. */
function HeroFigures({ stats }: { stats: HomeStats }) {
  const { t } = useTranslation()
  return (
    <section className="public-home__figures" aria-label={t('publicHome.stats.title')} data-testid="home-stats">
      <dl>
        {FIGURES.filter((key) => stats[key] > 0).map((key) => (
          <div key={key}>
            <dt>{t(`publicHome.stats.${key}`)}</dt>
            <dd>
              <bdi dir="ltr">{formatHomeStat(stats[key], stats.partial)}</bdi>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/** The visitor's way into the catalog: the words typed travel in the address of /explore (`?q=`), nothing typed opens all of it. */
function HeroSearch() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [value, setValue] = useState('')

  return (
    <form
      role="search"
      className="public-home__search"
      onSubmit={(event) => {
        event.preventDefault()
        const q = value.trim().slice(0, PUBLIC_SEARCH_MAX_LENGTH)
        navigate(q ? `/explore?${new URLSearchParams({ q }).toString()}` : '/explore')
      }}
    >
      <Input
        size="large"
        variant="borderless"
        value={value}
        maxLength={PUBLIC_SEARCH_MAX_LENGTH}
        prefix={<SearchOutlined aria-hidden="true" className="public-home__search-icon" />}
        placeholder={t('publicCatalog.list.searchPlaceholder')}
        aria-label={t('publicCatalog.list.searchLabel')}
        onChange={(event) => setValue(event.target.value)}
      />
      <Button type="primary" size="large" htmlType="submit">
        {t('publicHome.hero.browse')}
      </Button>
    </form>
  )
}
