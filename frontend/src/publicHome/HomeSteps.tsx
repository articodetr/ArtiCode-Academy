import { BarChartOutlined, DesktopOutlined, RocketOutlined, SearchOutlined } from '@ant-design/icons'
import { Typography } from 'antd'
import { useTranslation } from 'react-i18next'
import { HomeSectionHead } from './HomeSectionHead'
import { useRevealOnScroll } from './useRevealOnScroll'

const STEPS = [
  { key: 'choose', Icon: DesktopOutlined },
  { key: 'signIn', Icon: RocketOutlined },
  { key: 'enroll', Icon: BarChartOutlined },
  { key: 'learn', Icon: SearchOutlined },
] as const

// Each column is 178 units wide. The connector reaches into the next column, following
// its curved divider. CSS hides the connector at the end of each row.
function StepRibbon({ index, Icon }: { index: number; Icon: typeof DesktopOutlined }) {
  const { t } = useTranslation()
  return (
    <div className="public-home__step-ribbon" aria-hidden="true">
      <svg className="public-home__step-shape" viewBox="0 0 178 104" fill="currentColor" focusable="false">
        <path d="M16 0V26a30.5 30.5 0 0 0 0 52V81" fill="none" stroke="currentColor" strokeWidth="3.5" />
        <path d="M32 31H110V73H32a21 21 0 0 1 0-42Z" />
        <path className="public-home__step-link" d="M154 22Q163 31 173 31H183a34 34 0 0 0 0 42H173Q163 73 154 82a45 45 0 0 0 0-60Z" />
        <path d="M95 23a41.7 41.7 0 1 1 0 58h5a38.3 38.3 0 1 0 0-58Z" />
      </svg>
      <span className="public-home__step-label">
        {t('publicHome.steps.label')} <bdi dir="ltr">{String(index + 1).padStart(2, '0')}</bdi>
      </span>
      <span className="public-home__step-disc">
        <Icon />
      </span>
    </div>
  )
}

export function HomeSteps({ registrationOpen = false }: { registrationOpen?: boolean }) {
  const { t } = useTranslation()
  const { ref, shown } = useRevealOnScroll<HTMLOListElement>()
  const textOf = (key: (typeof STEPS)[number]['key']) =>
    key === 'signIn' && registrationOpen ? t('studentRegistration.entry.accountsNote') : t(`publicHome.steps.${key}.text`)

  return (
    <section
      id="start"
      className="public-home__section public-home__section--soft public-home__section--steps"
      aria-labelledby="public-home-steps"
    >
      <div className="public-home__container">
        <HomeSectionHead id="public-home-steps" title={t('publicHome.steps.title')} text={t('publicHome.steps.subtitle')} />
        <ol ref={ref} role="list" className={`public-home__steps${shown ? ' public-home__steps--shown' : ''}`} data-testid="home-steps">
          {STEPS.map(({ key, Icon }, index) => (
            <li key={key} className="public-home__step">
              <StepRibbon index={index} Icon={Icon} />
              <Typography.Title level={3} className="public-home__step-title">
                {t(`publicHome.steps.${key}.title`)}
              </Typography.Title>
              <p className="public-home__step-text">{textOf(key)}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
