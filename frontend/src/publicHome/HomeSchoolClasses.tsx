// «الفصول الدراسية» on the public home page (`/home#classes`, TSK-100): sample school classes (homeSamples.ts) as photo
// cards, the words over the foot of the picture — the cards of «مجالات عملنا» on the owner's Tawasul site. A card opens
// a window with the class's stage, days, time and subjects. Nothing here comes from the server, and the section says so.
import { ArrowLeftOutlined, ArrowRightOutlined } from '@ant-design/icons'
import { Typography } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocalized } from '../i18n/useLocalized'
import { HomeSampleDialog } from './HomeSampleDialog'
import { HomeSectionHead } from './HomeSectionHead'
import { SAMPLE_CLASSES } from './homeSamples'
import type { SampleClass } from './homeSamples'

export function HomeSchoolClasses() {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const [shown, setShown] = useState<SampleClass>(SAMPLE_CLASSES[0]!)
  const [open, setOpen] = useState(false)
  const textOf = (key: SampleClass['key'], part: 'title' | 'stage' | 'summary' | 'days' | 'time') => t(`publicHomeSamples.classes.items.${key}.${part}`)

  return (
    <section id="classes" className="public-home__section public-home__section--soft" aria-labelledby="public-home-classes" data-testid="home-classes">
      <div className="public-home__container">
        <HomeSectionHead id="public-home-classes" title={t('publicHomeSamples.classes.title')} text={t('publicHomeSamples.classes.subtitle')} badge={t('publicHomeSamples.badge')} />
        <ul className="public-home__classes">
          {SAMPLE_CLASSES.map((item) => (
            <li key={item.key} className="public-home__class">
              <img src={item.image} alt="" width={720} height={720} loading="lazy" decoding="async" />
              <div className="public-home__class-words">
                <span className="public-home__class-stage">{textOf(item.key, 'stage')}</span>
                <Typography.Title level={3}>{textOf(item.key, 'title')}</Typography.Title>
                <p>{textOf(item.key, 'summary')}</p>
                {/* The button's area covers the whole card. */}
                <button
                  type="button"
                  aria-label={`${t('publicHomeSamples.classes.details')}: ${textOf(item.key, 'title')}`}
                  onClick={() => {
                    setShown(item)
                    setOpen(true)
                  }}
                >
                  {t('publicHomeSamples.classes.details')}
                  {language === 'ar' ? <ArrowLeftOutlined aria-hidden="true" /> : <ArrowRightOutlined aria-hidden="true" />}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <HomeSampleDialog open={open} title={textOf(shown.key, 'title')} image={shown.image} note={t('publicHomeSamples.classes.note')} onClose={() => setOpen(false)}>
        <p>{textOf(shown.key, 'summary')}</p>
        <dl className="public-dialog__facts">
          <div>
            <dt>{t('publicHomeSamples.classes.stage')}</dt>
            <dd>{textOf(shown.key, 'stage')}</dd>
          </div>
          <div>
            <dt>{t('publicHomeSamples.classes.days')}</dt>
            <dd>{textOf(shown.key, 'days')}</dd>
          </div>
          <div>
            <dt>{t('publicHomeSamples.classes.time')}</dt>
            <dd>
              <bdi dir="ltr">{textOf(shown.key, 'time')}</bdi>
            </dd>
          </div>
          <div>
            <dt>{t('publicHomeSamples.classes.seats')}</dt>
            <dd>{t('publicHomeSamples.classes.seatsValue', { count: shown.students })}</dd>
          </div>
        </dl>
        <strong className="public-dialog__label">{t('publicHomeSamples.classes.subjects')}</strong>
        <ul className="public-dialog__tags">
          {shown.subjects.map((subject) => (
            <li key={subject}>{t(`publicHomeSamples.classes.subjectNames.${subject}`)}</li>
          ))}
        </ul>
      </HomeSampleDialog>
    </section>
  )
}
