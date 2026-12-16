// One diploma of the public pages (CH-0458, D-R240) — on /home («الدبلومات») and /explore/diplomas: the markup and look
// of the public course card (PublicCourseCard), so a diploma sits beside the programs as one of them. The picture is the
// diploma's own cover, else its first course's (`diplomaPhotoOf()`), with the badges «دبلوم», «N دورات» and the hours;
// then the name (a real link stretched over the card, as on a course card), two lines of its text, its courses in
// order, the price and whether a batch takes students now. The server's values only (API-405): never a teacher, a
// batch code or a count of students. Without `href` the card is a plain preview.
import { OrderedListOutlined, ReadOutlined } from '@ant-design/icons'
import { Typography } from 'antd'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { PublicDiploma } from '../api/publicDiplomas'
import { diplomaPhotoOf } from '../diplomas/diplomas.view'
import { useLocalized } from '../i18n/useLocalized'
import { formatMoney } from '../payments/payments.format'
import { localizedLabel } from '../users/users.format'
import { PublicCardActions } from './PublicCardActions'
import { CardMedia, Fact } from './PublicCourseCard'
import { diplomaAvailabilityKey, diplomaAvailabilityOf, diplomaBadgesOf, diplomaLessonsOf } from './publicDiplomas.view'

/** «مجاني», the amount (left to right inside Arabic), or «السعر غير متاح حالياً» — a paid diploma never reads as free. */
export function DiplomaPriceText({ diploma }: { diploma: Pick<PublicDiploma, 'pricing' | 'price'> }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const kind = diploma.pricing === 'free' ? 'free' : diploma.price ? 'amount' : 'unavailable'
  return (
    <span className={`public-price public-price--${kind}`} data-testid="public-diploma-price">
      {kind === 'free' ? (
        t('diplomas.public.card.free')
      ) : kind === 'unavailable' ? (
        t('diplomas.public.card.priceUnavailable')
      ) : (
        <bdi dir="ltr">{formatMoney(diploma.price!.amount, diploma.price!.currency, language)}</bdi>
      )}
    </span>
  )
}

export function PublicDiplomaCard({ diploma, href, headingLevel = 3 }: { diploma: PublicDiploma; href: string | null; headingLevel?: 2 | 3 }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const availability = diplomaAvailabilityOf(diploma)
  const name = localizedLabel(diploma.name, language)
  const series = diploma.courses.map((course) => localizedLabel(course.name, language)).join(language === 'ar' ? ' ← ' : ' → ')

  return (
    <article data-testid={`public-diploma-${diploma.id}`} className={href !== null ? 'public-card public-card--link' : 'public-card'}>
      <CardMedia id={diploma.id} url={diplomaPhotoOf(diploma)} badges={diplomaBadgesOf(diploma, t)} />
      <div className="public-card__body">
        <Typography.Title level={headingLevel} className="public-card__title">
          {href !== null ? (
            <Link to={href} className="public-card__link" title={name}>
              {name}
            </Link>
          ) : (
            name
          )}
        </Typography.Title>
        {diploma.description ? (
          <Typography.Paragraph ellipsis={{ rows: 2 }} className="public-card__summary">
            {localizedLabel(diploma.description, language)}
          </Typography.Paragraph>
        ) : null}
        <ul className="public-card__facts">
          <Fact icon={<OrderedListOutlined />}>{diploma.sequential ? t('diplomas.sequential') : t('diplomas.freeOrder')}</Fact>
          <Fact icon={<ReadOutlined />}>{t('publicCatalog.card.lessons', { count: diplomaLessonsOf(diploma) })}</Fact>
        </ul>
        {series ? (
          <Typography.Paragraph ellipsis={{ rows: 2 }} type="secondary" className="public-card__summary" data-testid="public-diploma-series">
            {series}
          </Typography.Paragraph>
        ) : null}
        <div className="public-card__status">
          <DiplomaPriceText diploma={diploma} />
          {/* A paid diploma without a usable price: the price already says why nobody can join. */}
          {availability !== 'priceUnavailable' ? (
            <span className={`public-card__availability public-card__availability--${availability}`}>
              <span className="public-card__dot" aria-hidden="true" />
              {t(diplomaAvailabilityKey(availability, true))}
            </span>
          ) : null}
        </div>
      </div>
      <PublicCardActions href={href} label={t('diplomas.public.card.view')} />
    </article>
  )
}
