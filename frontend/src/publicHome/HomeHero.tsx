// The opening of the public home page. Since TSK-108 (the look the project's manager chose): ONE wide rounded card that a
// picture fills — the built-in first one carries the product's name in large letters behind a teacher who stands at a
// table of learners — and, over the lower part of the card on a shade, the words in white: a small pill and a large
// title at the reading start, a line of text and the viewer's actions at the reading end. Below 992 px the picture
// stands whole and the words follow it on the page's own ground. Under the card: the academy's own figures at the
// reading start and the controls of the slider at the reading end.
// It is still the slider of TSK-100 (useHeroSlider): four slides, one for each picture of Settings → Homepage Images —
// the welcome in the academy's name (API-205 — a generic one while the name is unknown, a skeleton while it loads), then
// what studying here is like: the content, the class with its teachers, the follow-up at home. Every sentence is true of
// the product as it works today. The words of all the slides lie in one grid cell, so the opening keeps one height; a
// slide that does not show is `inert`.
// The actions are the viewer's, whatever the slide, and stand once: a visitor of an open catalog gets «استعرض
// البرامج», of a closed one «تسجيل الدخول», nothing until it is known whether the catalog is open (no button that
// flashes and flips) — and, only while the server says `selfRegistration: true`, the way to create an account beside
// it; a learner gets «دوراتي» and the signed-in catalog; staff the dashboard; nothing while the session is restored.
// The figures are the server's (homeStatsOf) and stand nowhere else on the page: none before they are read, none
// without a published course, and a zero figure is left out.
import {
  AppstoreOutlined,
  CaretRightOutlined,
  CompassOutlined,
  DashboardOutlined,
  LeftOutlined,
  LoginOutlined,
  PauseOutlined,
  RightOutlined,
  UserAddOutlined,
} from '@ant-design/icons'
import { Button, Skeleton, Typography } from 'antd'
import { useRef } from 'react'
import type { KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { useLocalized } from '../i18n/useLocalized'
import { programsPathFor } from '../publicCatalog/publicViewer'
import type { PublicViewer } from '../publicCatalog/publicViewer'
import { HomeImage } from './HomeImage'
import { HERO_FRAME } from './homeImageSlots'
import type { HomeImageKey } from './homeImageSlots'
import { formatHomeStat } from './publicHome.view'
import type { HomeStats } from './publicHome.view'
import { slideAt, swipeStep, useHeroSlider } from './useHeroSlider'

const FIGURES = ['programs', 'lessons', 'hours', 'openClasses'] as const

const SLIDES: readonly { key: 'welcome' | 'content' | 'class' | 'followUp'; place: HomeImageKey }[] = [
  { key: 'welcome', place: 'heroStudent' },
  { key: 'content', place: 'aboutLearners' },
  { key: 'class', place: 'whyClassroom' },
  { key: 'followUp', place: 'promoTraining' },
]

type SlideKey = (typeof SLIDES)[number]['key']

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
  const { language } = useLocalized()
  const rtl = language === 'ar'
  const slider = useHeroSlider(SLIDES.length)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const step = (by: number) => slider.go(slideAt(slider.index, by, SLIDES.length))
  const titleOf = (key: SlideKey) => (key === 'welcome' ? t('publicHome.hero.title') : t(`publicHome.hero.slides.${key}.title`))
  const placeOf = (index: number) => t('publicHome.hero.slider.position', { number: index + 1, total: SLIDES.length, title: titleOf(SLIDES[index]!.key) })

  /** The arrow keys on the controls: towards the reading end is «next». */
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    step((event.key === 'ArrowLeft') === rtl ? 1 : -1)
  }

  return (
    <section
      className="public-home__hero"
      aria-roledescription={t('publicHome.hero.slider.role')}
      aria-label={t('publicHome.hero.slider.label')}
      onPointerEnter={(event) => event.pointerType === 'mouse' && slider.hold(true)}
      onPointerLeave={(event) => event.pointerType === 'mouse' && slider.hold(false)}
      // The keyboard's focus holds it, so nothing moves under the reader; a click does not.
      onFocus={(event) => event.target.matches(':focus-visible') && slider.hold(true)}
      onBlur={() => slider.hold(false)}
      onTouchStart={(event) => {
        const finger = event.touches.length === 1 ? event.touches[0] : undefined
        touch.current = finger ? { x: finger.clientX, y: finger.clientY } : null
      }}
      onTouchEnd={(event) => {
        const start = touch.current
        const end = event.changedTouches[0]
        touch.current = null
        if (!start || !end) return
        const by = swipeStep(end.clientX - start.x, end.clientY - start.y, rtl)
        if (by !== 0) step(by)
      }}
    >
      <div className="public-home__container public-home__hero-inner">
        <div className="public-home__hero-card">
          {/* The pictures of the slides lie on one another and fill the card. */}
          <div className="public-home__hero-pictures">
            {SLIDES.map((slide, index) => (
              <div
                key={slide.key}
                className={index === slider.picture ? 'public-home__hero-figure public-home__hero-figure--shown' : 'public-home__hero-figure'}
                // Without a box a lazy picture is not fetched.
                hidden={!slider.wanted(index)}
              >
                <HomeImage
                  place={slide.place}
                  alt=""
                  width={HERO_FRAME.width}
                  height={HERO_FRAME.height}
                  decoding="async"
                  loading={index === 0 ? 'eager' : 'lazy'}
                  fetchPriority={index === 0 ? 'high' : 'low'}
                  // The transparent pixel that stands in while API-205 loads is not the picture yet.
                  onLoad={(event) => !event.currentTarget.src.startsWith('data:') && slider.arrived(index)}
                />
              </div>
            ))}
          </div>

          <div className="public-home__hero-words">
            <div className="public-home__slides">
              {SLIDES.map((slide, index) => {
                const shown = index === slider.index
                return (
                  <div
                    key={slide.key}
                    className={shown ? 'public-home__slide public-home__slide--shown' : 'public-home__slide'}
                    data-slide={slide.key}
                    role="group"
                    aria-roledescription={t('publicHome.hero.slider.slide')}
                    aria-label={t('publicHome.hero.slider.count', { number: index + 1, total: SLIDES.length })}
                    aria-hidden={!shown}
                    inert={!shown}
                  >
                    <div className="public-home__hero-head">
                      {slide.key === 'welcome' ? (
                        // The welcome: a skeleton stands in while the name loads.
                        <div className="public-home__hero-eyebrow" aria-busy={nameLoading || undefined}>
                          {nameLoading ? (
                            <Skeleton.Input active size="small" className="public-home__welcome-skeleton" />
                          ) : (
                            <bdi dir="auto">{name ? t('publicHome.hero.welcomeNamed', { name }) : t('publicHome.hero.welcome')}</bdi>
                          )}
                        </div>
                      ) : (
                        <div className="public-home__hero-eyebrow">{t(`publicHome.hero.slides.${slide.key}.eyebrow`)}</div>
                      )}
                      <Typography.Title level={slide.key === 'welcome' ? 1 : 2} className="public-home__hero-title">
                        {titleOf(slide.key)}
                      </Typography.Title>
                    </div>
                    <p className="public-home__hero-subtitle">{slide.key === 'welcome' ? t('publicHome.hero.subtitle') : t(`publicHome.hero.slides.${slide.key}.text`)}</p>
                  </div>
                )
              })}
            </div>

            <HeroActions viewer={viewer} catalogOpen={catalogOpen} registrationOpen={registrationOpen} />
          </div>
        </div>

        <div className="public-home__hero-foot">
          {stats ? <HeroFigures stats={stats} /> : null}

          <div className="public-home__slider" role="group" aria-label={t('publicHome.hero.slider.controls')} onKeyDown={onKeyDown}>
            <button type="button" className="public-home__slider-arrow public-home__slider-arrow--previous" aria-label={t('publicHome.hero.slider.previous')} onClick={() => step(-1)}>
              {rtl ? <RightOutlined aria-hidden="true" /> : <LeftOutlined aria-hidden="true" />}
            </button>
            <span className="public-home__slider-dots">
              {SLIDES.map((slide, index) => (
                <button key={slide.key} type="button" aria-label={placeOf(index)} aria-current={index === slider.index} onClick={() => slider.go(index)} />
              ))}
            </span>
            {slider.canPlay ? (
              <button type="button" className="public-home__slider-play" aria-label={t(slider.playing ? 'publicHome.hero.slider.pause' : 'publicHome.hero.slider.play')} onClick={slider.toggle}>
                {slider.playing ? <PauseOutlined aria-hidden="true" /> : <CaretRightOutlined aria-hidden="true" />}
              </button>
            ) : null}
            <button type="button" className="public-home__slider-arrow public-home__slider-arrow--next" aria-label={t('publicHome.hero.slider.next')} onClick={() => step(1)}>
              {rtl ? <LeftOutlined aria-hidden="true" /> : <RightOutlined aria-hidden="true" />}
            </button>
            {/* Said when the viewer moves it, never while it moves by itself. */}
            <span className="public-home__sr-only" role="status">
              {slider.moving ? '' : placeOf(slider.index)}
            </span>
          </div>
        </div>
      </div>
    </section>
  )
}

/** What the viewer may do from here; the row keeps its height while that is still unknown, so nothing moves when it appears. */
function HeroActions({ viewer, catalogOpen, registrationOpen }: { viewer: PublicViewer; catalogOpen: boolean | null; registrationOpen: boolean }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  return (
    <div className="public-home__hero-actions">
      {viewer === 'visitor' && catalogOpen === true ? (
        <Button type="primary" size="large" icon={<CompassOutlined />} onClick={() => navigate(programsPathFor(viewer))}>
          {t('publicHome.hero.browse')}
        </Button>
      ) : null}
      {viewer === 'visitor' && catalogOpen === false ? (
        <Button type="primary" size="large" icon={<LoginOutlined />} onClick={() => navigate('/login')}>
          {t('publicHome.hero.signIn')}
        </Button>
      ) : null}
      {viewer === 'visitor' && registrationOpen ? (
        <Link to="/register" className="public-home__hero-second" data-testid="home-register">
          <span className="public-home__hero-second-sign" aria-hidden="true">
            <UserAddOutlined />
          </span>
          {t('studentRegistration.entry.createAccount')}
        </Link>
      ) : null}
      {viewer === 'learner' ? (
        <>
          <Button type="primary" size="large" icon={<AppstoreOutlined />} onClick={() => navigate('/my-classes')}>
            {t('publicHome.hero.mySchool')}
          </Button>
          <Button type="text" size="large" className="public-home__hero-second" icon={<CompassOutlined />} onClick={() => navigate(programsPathFor(viewer))}>
            {t('publicHome.hero.browse')}
          </Button>
        </>
      ) : null}
      {viewer === 'staff' ? (
        <Button type="primary" size="large" icon={<DashboardOutlined />} onClick={() => navigate('/')}>
          {t('publicHome.hero.dashboard')}
        </Button>
      ) : null}
    </div>
  )
}

/** The figures of the published courses in one line, each number before its word («7 برامج»); zero figures are left out. */
function HeroFigures({ stats }: { stats: HomeStats }) {
  const { t } = useTranslation()
  return (
    <section className="public-home__figures" aria-label={t('publicHome.stats.title')} data-testid="home-stats">
      <dl>
        {FIGURES.filter((key) => stats[key] > 0).map((key) => (
          <div key={key} data-figure={key}>
            <dt>{t(`publicHome.stats.${key}`, { count: stats[key] })}</dt>
            <dd>
              <bdi dir="ltr">{formatHomeStat(stats[key], stats.partial)}</bdi>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
