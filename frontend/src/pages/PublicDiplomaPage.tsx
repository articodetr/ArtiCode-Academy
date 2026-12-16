// One diploma for visitors (CH-0458, D-R240): /explore/diplomas/:diplomaId, outside the app layout and without a
// sign-in — the public course page (PublicCoursePage) with a diploma in it. API-406 (no token, 60/min per IP): the
// diploma (name, text, cover, order rule, price), its courses in order — each with its own text, lessons and hours —
// and the batches taking students now (name, start day, whether a seat is free). Never a teacher, a batch code, a
// class or a count of students.
//
// «التحق بالدبلوم» shows only while a batch takes students with a free seat and, for a paid diploma, a usable price
// (`diplomaEnrollStateOf()` — the course rule with the batches as classes); otherwise «الالتحاق غير متاح حالياً» says
// why and the details stay readable. A visitor goes on to the signed-in diploma page (`/catalog/diplomas/:id`), where
// a student picks a batch and confirms (API-401) — nothing enrolls from here: while an account may be created
// (API-205) the button opens the two ways on (sign in / a new account), else it goes straight to the sign-in; the path
// travels as `?returnTo=` and in the router state. A signed-in user never sees this page: PublicOnly sends them to
// `/catalog/diplomas/:id`. A course of the series links to its public page (`/explore/:courseId`) only while it is
// published. `404 catalog_not_public` shows the calm «closed» page; any other 404 says the diploma is gone.
import { ArrowLeftOutlined, ArrowRightOutlined, LoginOutlined, OrderedListOutlined, ReadOutlined, UserAddOutlined } from '@ant-design/icons'
import { Alert, Button, Card, Flex, Modal, Skeleton, Tag, Typography } from 'antd'
import { useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'
import { usePublicAcademy } from '../academy/usePublicAcademy'
import { isCatalogNotPublic } from '../api/publicCatalog'
import { getPublicDiploma } from '../api/publicDiplomas'
import type { PublicDiplomaBatch, PublicDiplomaDetail } from '../api/publicDiplomas'
import { useLoad } from '../dashboard/useLoad'
import '../diplomas/diplomas.css'
import { diplomaPhotoOf } from '../diplomas/diplomas.view'
import { useLocalized } from '../i18n/useLocalized'
import { CatalogClosed } from '../publicCatalog/CatalogClosed'
import { CourseEnrollCard, CoursePageLayout } from '../publicCatalog/CoursePageLayout'
import type { CoursePageSection } from '../publicCatalog/CoursePageLayout'
import { DiplomaPriceText } from '../publicCatalog/PublicDiplomaCard'
import { accountCreationOpen, isPublicCourseGone, publicFailureKey } from '../publicCatalog/publicCatalog.view'
import {
  PUBLIC_DIPLOMAS_PAGE,
  diplomaAvailabilityKey,
  diplomaAvailabilityOf,
  diplomaBadgesOf,
  diplomaEnrollStateOf,
  diplomaJoinPath,
  diplomaLessonsOf,
  visitorDiplomaRegisterPath,
  visitorDiplomaSignInPath,
} from '../publicCatalog/publicDiplomas.view'
import { PublicOnly, PublicShell } from '../publicCatalog/PublicShell'
import { PublicTitle } from '../publicCatalog/PublicTitle'
import { formatDay, localizedLabel } from '../users/users.format'

export function PublicDiplomaPage() {
  const { diplomaId = '' } = useParams()
  return (
    <PublicOnly signedInTo={diplomaJoinPath(diplomaId)}>
      <PublicDiplomaFrame diplomaId={diplomaId} />
    </PublicOnly>
  )
}

/** Inside `PublicOnly`, so a signed-in user reads nothing; the shell gets this one reading of API-205. */
function PublicDiplomaFrame({ diplomaId }: { diplomaId: string }) {
  const academy = usePublicAcademy()
  return (
    <PublicShell academy={academy} bleed>
      <PublicDiploma diplomaId={diplomaId} accountsOpen={accountCreationOpen(academy.academy)} />
    </PublicShell>
  )
}

function PublicDiploma({ diplomaId, accountsOpen }: { diplomaId: string; accountsOpen: boolean }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const navigate = useNavigate()
  const loaded = useLoad<PublicDiplomaDetail>(`public-diplomas:detail:${diplomaId}`, true, (signal) => getPublicDiploma(diplomaId, signal))
  // The dialog of the two ways on (sign in / a new account), opened by «التحق بالدبلوم» while an account can be created.
  const [choosing, setChoosing] = useState(false)
  const back = <BackButton onClick={() => void navigate(PUBLIC_DIPLOMAS_PAGE)} />

  if (loaded.error && isCatalogNotPublic(loaded.error)) {
    return (
      <div className="course-page-state">
        <PublicTitle />
        <CatalogClosed registrationOpen={accountsOpen} />
      </div>
    )
  }

  const diploma = loaded.data
  if (!diploma) {
    return (
      <div className="course-page-state">
        <PublicTitle />
        {back}
        {loaded.error && isPublicCourseGone(loaded.error) ? (
          <Alert type="warning" showIcon title={t('diplomas.public.page.notFound')} />
        ) : loaded.error ? (
          <Alert
            type="error"
            showIcon
            title={t('diplomas.public.page.loadError')}
            description={t(publicFailureKey(loaded.error))}
            action={
              <Button size="small" onClick={loaded.retry}>
                {t('diplomas.public.list.retry')}
              </Button>
            }
          />
        ) : (
          <Card>
            <Skeleton active />
          </Card>
        )}
      </div>
    )
  }

  const name = localizedLabel(diploma.name, language)
  const description = diploma.description ? localizedLabel(diploma.description, language) : ''
  const availability = diplomaAvailabilityOf(diploma)
  const goOn = (path: string) => void navigate(path, { state: { from: diplomaJoinPath(diploma.id) } })

  const sections: CoursePageSection[] = [
    { id: 'diploma-courses', label: t('diplomas.catalog.page.coursesSection'), content: <DiplomaSeries diploma={diploma} /> },
    {
      id: 'diploma-how',
      label: t('diplomas.catalog.page.howSection'),
      content: (
        <ul className="course-page__text" style={{ margin: 0, paddingInlineStart: 20, lineHeight: 1.9 }}>
          <li>{diploma.sequential ? t('diplomas.catalog.page.howSequential') : t('diplomas.catalog.page.howFree')}</li>
          <li>{t('diplomas.catalog.page.howCertificate')}</li>
          <li>{t('diplomas.catalog.page.howPrior')}</li>
        </ul>
      ),
    },
  ]

  return (
    <>
      <PublicTitle page={name} />
      <div data-testid="public-diploma-page">
        <CoursePageLayout
          variant="public"
          title={name}
          back={back}
          badges={diplomaBadgesOf(diploma, t)}
          meta={`${t('diplomas.coursesCount', { count: diploma.courses.length })} · ${t('publicCatalog.card.lessons', { count: diplomaLessonsOf(diploma) })}`}
          summary={description || undefined}
          status={
            // A paid diploma without a usable price: the card's price and notice say why.
            availability !== 'priceUnavailable' ? (
              <span className={`course-availability course-availability--${availability}`}>
                <span className="course-availability__dot" aria-hidden="true" />
                {t(diplomaAvailabilityKey(availability, false))}
              </span>
            ) : null
          }
          aside={
            <DiplomaEnrollment
              diploma={diploma}
              accountsOpen={accountsOpen}
              onEnroll={() => {
                // Nobody can create an account here: straight to the sign-in.
                if (accountsOpen) setChoosing(true)
                else goOn(visitorDiplomaSignInPath(diploma.id))
              }}
            />
          }
          sections={sections}
          navLabel={name}
          bandPhoto={diplomaPhotoOf(diploma)}
        />
      </div>
      <EnrollChoiceModal
        open={choosing && accountsOpen}
        diplomaId={diploma.id}
        onClose={() => setChoosing(false)}
        onChoose={(path) => {
          setChoosing(false)
          goOn(path)
        }}
      />
    </>
  )
}

/** «التحق بالدبلوم» while an account can be created: «تسجيل الدخول» or «إنشاء حساب جديد», each with the diploma as `returnTo`. */
function EnrollChoiceModal({
  open,
  diplomaId,
  onClose,
  onChoose,
}: {
  open: boolean
  diplomaId: string
  onClose: () => void
  onChoose: (path: string) => void
}) {
  const { t } = useTranslation()
  const signIn = visitorDiplomaSignInPath(diplomaId)
  const register = visitorDiplomaRegisterPath(diplomaId)
  const follow = (path: string) => (event: MouseEvent<HTMLElement>) => {
    // A modified click (a new tab or window) is the browser's own.
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return
    event.preventDefault()
    onChoose(path)
  }
  return (
    <Modal open={open} title={t('diplomas.public.page.enrollTitle')} onCancel={onClose} footer={null} destroyOnHidden centered>
      <div data-testid="public-diploma-enroll-choice">
        <Typography.Paragraph type="secondary">{t('diplomas.public.page.signInOrRegisterNote')}</Typography.Paragraph>
        <Flex vertical gap={12}>
          <Button type="primary" size="large" block icon={<LoginOutlined />} href={signIn} onClick={follow(signIn)}>
            {t('publicCatalog.course.enrollChoice.signIn')}
          </Button>
          <Button size="large" block icon={<UserAddOutlined />} href={register} onClick={follow(register)}>
            {t('publicCatalog.course.enrollChoice.register')}
          </Button>
        </Flex>
      </div>
    </Modal>
  )
}

/** The way back to every diploma — the course page's own button, readable on the band. */
function BackButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  return (
    <button type="button" className="course-back" onClick={onClick}>
      <span className="course-back__icon" aria-hidden="true">
        {language === 'ar' ? <ArrowRightOutlined /> : <ArrowLeftOutlined />}
      </span>
      {t('diplomas.public.page.back')}
    </button>
  )
}

function DiplomaFact({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="course-facts__row">
      <dt>
        <span className="course-facts__icon" aria-hidden="true">
          {icon}
        </span>
        {label}
      </dt>
      <dd>{children}</dd>
    </div>
  )
}

function DiplomaEnrollment({ diploma, accountsOpen, onEnroll }: { diploma: PublicDiplomaDetail; accountsOpen: boolean; onEnroll: () => void }) {
  const { t } = useTranslation()
  const enrollState = diplomaEnrollStateOf(diploma)

  return (
    <CourseEnrollCard courseId={diploma.id} coverUrl={diplomaPhotoOf(diploma)} testId="public-diploma-enroll-card">
      <dl className="course-facts">
        <DiplomaFact icon={<ReadOutlined />} label={t('diplomas.catalog.page.courses')}>
          {t('diplomas.coursesCount', { count: diploma.courses.length })}
        </DiplomaFact>
        <DiplomaFact icon={<OrderedListOutlined />} label={t('diplomas.catalog.page.order')}>
          {diploma.sequential ? t('diplomas.sequential') : t('diplomas.freeOrder')}
        </DiplomaFact>
      </dl>
      <div className="course-enroll__price">
        <span className="course-enroll__price-label">{t('diplomas.catalog.page.price')}</span>
        <DiplomaPriceText diploma={diploma} />
      </div>
      {diploma.batches.length > 0 ? <DiplomaBatches batches={diploma.batches} /> : null}
      {enrollState === 'enrollable' ? (
        <div className="course-enroll__action" data-testid="public-diploma-enroll">
          <div className="course-enroll__buttons">
            <Button type="primary" size="large" icon={<LoginOutlined />} onClick={onEnroll} aria-haspopup={accountsOpen ? 'dialog' : undefined}>
              {t('diplomas.public.page.enroll')}
            </Button>
          </div>
          <p className="course-enroll__note" data-testid="public-diploma-enroll-note">
            {t(accountsOpen ? 'diplomas.public.page.signInOrRegisterNote' : 'diplomas.public.page.signInNote')}
          </p>
          {diploma.pricing === 'paid' ? <p className="course-enroll__note">{t('diplomas.public.page.paidNote')}</p> : null}
        </div>
      ) : (
        <Alert
          data-testid="public-diploma-not-enrollable"
          type="info"
          showIcon
          title={t('diplomas.public.page.notEnrollableTitle')}
          description={t(`diplomas.public.page.notEnrollable.${enrollState}`)}
        />
      )}
      <div className="course-enroll__code">
        <bdi dir="ltr">{diploma.code}</bdi>
      </div>
    </CourseEnrollCard>
  )
}

/** The batches taking students now: the name, the start day (or «بدأت») and «مكتملة» for one without a free seat. */
function DiplomaBatches({ batches }: { batches: readonly PublicDiplomaBatch[] }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  return (
    <div data-testid="public-diploma-batches" style={{ marginBlock: 12 }}>
      <Typography.Text strong>{t('diplomas.public.page.batches')}</Typography.Text>
      <ul style={{ listStyle: 'none', margin: '6px 0 0', padding: 0 }}>
        {batches.map((batch, index) => (
          <li key={index} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingBlock: 4 }}>
            <span>
              <bdi>{batch.name}</bdi>
              <Typography.Text type="secondary" style={{ display: 'block', fontSize: 12 }}>
                {batch.status === 'running' ? t('diplomas.public.page.running') : t('diplomas.public.page.startsOn', { date: formatDay(batch.startsOn, language) })}
              </Typography.Text>
            </span>
            {batch.hasFreeSeat ? null : <Tag>{t('diplomas.public.page.batchFull')}</Tag>}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** The courses in their order, each with its text, lessons and hours, and a link to its public page while published. */
function DiplomaSeries({ diploma }: { diploma: PublicDiplomaDetail }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  return (
    <ol className="course-outline__lessons" data-testid="public-diploma-series" style={{ margin: 0 }}>
      {diploma.courses.map((course) => (
        <li key={course.id} className="course-outline__lesson" style={{ alignItems: 'flex-start' }}>
          <span className="course-outline__title">
            <span className="course-outline__number" aria-hidden="true">
              <bdi dir="ltr">{course.position}</bdi>
            </span>
            <span>
              <strong>{localizedLabel(course.name, language)}</strong>
              {course.description ? (
                <Typography.Paragraph type="secondary" ellipsis={{ rows: 3 }} style={{ margin: '4px 0 0' }}>
                  {localizedLabel(course.description, language)}
                </Typography.Paragraph>
              ) : null}
              <span style={{ display: 'block', marginTop: 4 }}>
                {course.published ? (
                  <Link to={`/explore/${encodeURIComponent(course.id)}`}>{t('diplomas.catalog.page.openCourse')}</Link>
                ) : (
                  <Typography.Text type="secondary">{t('diplomas.public.page.noCoursePage')}</Typography.Text>
                )}
              </span>
            </span>
          </span>
          <span className="course-outline__info">
            <span>{t('publicCatalog.card.lessons', { count: course.lessonCount })}</span>
            {course.durationHours ? <span>{t('publicCatalog.card.hours', { count: course.durationHours })}</span> : null}
          </span>
        </li>
      ))}
    </ol>
  )
}
