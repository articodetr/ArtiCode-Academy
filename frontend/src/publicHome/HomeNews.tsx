// «آخر الأخبار» on the public home page (`/home#news`, TSK-100): sample news (homeSamples.ts), the newest large and the
// others beside it — the stories of the media page of the owner's Tawasul site. An item opens its full text in a window.
// The server holds no news yet, so nothing here is the academy's own, and the section says so.
import { ArrowLeftOutlined, ArrowRightOutlined } from '@ant-design/icons'
import { Typography } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocalized } from '../i18n/useLocalized'
import { formatDay } from '../users/users.format'
import { HomeSampleDialog } from './HomeSampleDialog'
import { HomeSectionHead } from './HomeSectionHead'
import { SAMPLE_NEWS } from './homeSamples'
import type { SampleNews } from './homeSamples'

export function HomeNews() {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const [shown, setShown] = useState<SampleNews>(SAMPLE_NEWS[0]!)
  const [open, setOpen] = useState(false)
  const textOf = (key: SampleNews['key'], part: 'category' | 'title' | 'summary' | 'body') => t(`publicHomeSamples.news.items.${key}.${part}`)
  const meta = (item: SampleNews) => (
    <div className="public-home__news-meta">
      <span>{textOf(item.key, 'category')}</span>
      <time dateTime={item.day}>{formatDay(item.day, language)}</time>
    </div>
  )

  return (
    <section id="news" className="public-home__section" aria-labelledby="public-home-news" data-testid="home-news">
      <div className="public-home__container">
        <HomeSectionHead id="public-home-news" title={t('publicHomeSamples.news.title')} text={t('publicHomeSamples.news.subtitle')} badge={t('publicHomeSamples.badge')} />
        <ul className="public-home__news">
          {SAMPLE_NEWS.map((item) => (
            <li key={item.key} className="public-home__news-item">
              <div className="public-home__news-picture">
                <img src={item.image} alt="" width={640} height={440} loading="lazy" decoding="async" />
              </div>
              <div className="public-home__news-words">
                {meta(item)}
                <Typography.Title level={3}>{textOf(item.key, 'title')}</Typography.Title>
                <p>{textOf(item.key, 'summary')}</p>
                {/* The button's area covers the whole card. */}
                <button
                  type="button"
                  aria-label={`${t('publicHomeSamples.news.read')}: ${textOf(item.key, 'title')}`}
                  onClick={() => {
                    setShown(item)
                    setOpen(true)
                  }}
                >
                  {t('publicHomeSamples.news.read')}
                  {language === 'ar' ? <ArrowLeftOutlined aria-hidden="true" /> : <ArrowRightOutlined aria-hidden="true" />}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <HomeSampleDialog open={open} title={textOf(shown.key, 'title')} image={shown.image} note={t('publicHomeSamples.news.note')} onClose={() => setOpen(false)}>
        {meta(shown)}
        <p>{textOf(shown.key, 'body')}</p>
      </HomeSampleDialog>
    </section>
  )
}
