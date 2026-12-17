// A section of the page's design that waits for real content: students' words.
// The server holds none, and the page never makes a person's words up, so it
// renders nothing until it is handed real items (a future API or a reviewed
// content source) — no heading, no empty frame.
import { Typography } from 'antd'
import { useTranslation } from 'react-i18next'

export interface HomeTestimonial {
  id: string
  name: string
  quote: string
  photoUrl?: string
}

export function HomeTestimonials({ items }: { items: readonly HomeTestimonial[] }) {
  const { t } = useTranslation()
  if (items.length === 0) return null
  return (
    <section className="public-home__section public-home__section--soft" aria-labelledby="public-home-testimonials" data-testid="home-testimonials">
      <div className="public-home__container">
        <div className="public-home__section-head">
          <Typography.Title level={2} id="public-home-testimonials" className="public-home__section-title">
            {t('publicHome.testimonials.title')}
          </Typography.Title>
        </div>
        <ul className="public-home__cards">
          {items.map((item) => (
            <li key={item.id} className="public-home__quote">
              <blockquote>{item.quote}</blockquote>
              <span className="public-home__quote-person">
                {item.photoUrl ? <img src={item.photoUrl} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" /> : null}
                <bdi dir="auto">{item.name}</bdi>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
