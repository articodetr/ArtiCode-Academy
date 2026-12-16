// «من نحن» on the public home page (`/home#about`, TSK-099): what learning here is like, told by three large pictures
// instead of lists of icons — the content, the class with its teachers, and the follow-up at home. The panels stack:
// each stops under the header while the next one slides over it (position: sticky — no script; a phone, a low window
// and a viewer who asks for less motion get them one under the other). Every sentence is true of the product as it
// works today; none claims an accreditation, a partner, a rating or a number of students, which the server does not
// hold. The pictures are three of the four of Settings → Homepage Images. The one button is in the head, never in a
// panel: a panel can lie under the next one, and the focus must not land on something covered.
import { ArrowLeftOutlined, ArrowRightOutlined } from '@ant-design/icons'
import { Button, Typography } from 'antd'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { useLocalized } from '../i18n/useLocalized'
import { HomeImage } from './HomeImage'
import type { HomeImageKey } from './homeImageSlots'

const PANELS: { key: 'content' | 'class' | 'followUp'; place: HomeImageKey }[] = [
  { key: 'content', place: 'aboutLearners' },
  { key: 'class', place: 'whyClassroom' },
  { key: 'followUp', place: 'promoTraining' },
]

export function HomeStory({ programsPath }: { programsPath: string | null }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { language } = useLocalized()
  return (
    <section id="about" className="public-home__story" aria-labelledby="public-home-about">
      <div className="public-home__container">
        <div className="public-home__story-head">
          <Typography.Title level={2} id="public-home-about" className="public-home__section-title">
            {t('publicHome.about.title')}
          </Typography.Title>
          <div>
            <p className="public-home__section-subtitle">{t('publicHome.about.text')}</p>
            {programsPath ? (
              <Button
                size="large"
                className="public-home__glass-button"
                icon={language === 'ar' ? <ArrowLeftOutlined /> : <ArrowRightOutlined />}
                iconPlacement="end"
                onClick={() => navigate(programsPath)}
              >
                {t('publicHome.about.action')}
              </Button>
            ) : null}
          </div>
        </div>
        <ul className="public-home__panels">
          {PANELS.map((panel) => (
            <li key={panel.key} className="public-home__panel">
              <HomeImage place={panel.place} alt="" width={1200} height={640} loading="lazy" decoding="async" />
              <div className="public-home__panel-text">
                <Typography.Title level={3} className="public-home__panel-title">
                  {t(`publicHome.about.panels.${panel.key}.title`)}
                </Typography.Title>
                <p>{t(`publicHome.about.panels.${panel.key}.text`)}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
