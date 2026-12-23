// «الدبلومات» as samples on the public home page (TSK-112, the manager's request: «الفصول» → «الدبلومات»): while the
// academy has published no diploma of its own, HomeDiplomas shows these sample diplomas (homeSamples.ts) in its place, as
// photo cards with the words over the foot of the picture — the cards TSK-100 drew for the sample school classes, whose
// class names they keep (`public-home__class*`). A card opens a window with the diploma's field, length, batch size and
// courses. Nothing here comes from the server, and the section says so.
import { ArrowLeftOutlined, ArrowRightOutlined } from '@ant-design/icons'
import { Typography } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocalized } from '../i18n/useLocalized'
import { HomeSampleDialog } from './HomeSampleDialog'
import { HomeSectionHead } from './HomeSectionHead'
import { SAMPLE_DIPLOMAS } from './homeSamples'
import type { SampleDiploma } from './homeSamples'

export function HomeSampleDiplomas() {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const [shown, setShown] = useState<SampleDiploma>(SAMPLE_DIPLOMAS[0]!)
  const [open, setOpen] = useState(false)
  const textOf = (key: SampleDiploma['key'], part: 'title' | 'field' | 'summary' | 'duration') => t(`publicHomeSamples.diplomas.items.${key}.${part}`)

  return (
    <section className="public-home__section public-home__section--soft" aria-labelledby="public-home-sample-diplomas" data-testid="home-sample-diplomas">
      <div className="public-home__container">
        <HomeSectionHead
          id="public-home-sample-diplomas"
          title={t('publicHomeSamples.diplomas.title')}
          text={t('publicHomeSamples.diplomas.subtitle')}
          badge={t('publicHomeSamples.badge')}
        />
        <ul className="public-home__classes">
          {SAMPLE_DIPLOMAS.map((item) => (
            <li key={item.key} className="public-home__class">
              <img src={item.image} alt="" width={720} height={720} loading="lazy" decoding="async" />
              <div className="public-home__class-words">
                <span className="public-home__class-stage">{textOf(item.key, 'field')}</span>
                <Typography.Title level={3}>{textOf(item.key, 'title')}</Typography.Title>
                <p>{textOf(item.key, 'summary')}</p>
                {/* The button's area covers the whole card. */}
                <button
                  type="button"
                  aria-label={`${t('publicHomeSamples.diplomas.details')}: ${textOf(item.key, 'title')}`}
                  onClick={() => {
                    setShown(item)
                    setOpen(true)
                  }}
                >
                  {t('publicHomeSamples.diplomas.details')}
                  {language === 'ar' ? <ArrowLeftOutlined aria-hidden="true" /> : <ArrowRightOutlined aria-hidden="true" />}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <HomeSampleDialog open={open} title={textOf(shown.key, 'title')} image={shown.image} note={t('publicHomeSamples.diplomas.note')} onClose={() => setOpen(false)}>
        <p>{textOf(shown.key, 'summary')}</p>
        <dl className="public-dialog__facts">
          <div>
            <dt>{t('publicHomeSamples.diplomas.field')}</dt>
            <dd>{textOf(shown.key, 'field')}</dd>
          </div>
          <div>
            <dt>{t('publicHomeSamples.diplomas.duration')}</dt>
            <dd>{textOf(shown.key, 'duration')}</dd>
          </div>
          <div>
            <dt>{t('publicHomeSamples.diplomas.courseCount')}</dt>
            <dd>{t('publicHomeSamples.diplomas.courseCountValue', { count: shown.courses.length })}</dd>
          </div>
          <div>
            <dt>{t('publicHomeSamples.diplomas.seats')}</dt>
            <dd>{t('publicHomeSamples.diplomas.seatsValue', { count: shown.students })}</dd>
          </div>
        </dl>
        <strong className="public-dialog__label">{t('publicHomeSamples.diplomas.courses')}</strong>
        <ul className="public-dialog__tags">
          {shown.courses.map((course) => (
            <li key={course}>{t(`publicHomeSamples.diplomas.courseNames.${course}`)}</li>
          ))}
        </ul>
      </HomeSampleDialog>
    </section>
  )
}
