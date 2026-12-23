// «كيف تبدأ الدراسة؟» on the public home page: the four steps as the product works today — choose a program, sign in
// with the account the academy gives (or, only while the server says `selfRegistration: true`, one the visitor creates:
// the step then says so, since the academy is no longer the only source), enroll in a class (at once for a free program,
// after payment and the academy's approval for a paid one — MOD-19) and follow the lessons in «دوراتي». No figure,
// testimonial or name is shown.
// Drawn as four banners in a row (TSK-111) — the third look the project's manager chose, after the pins of TSK-106 and
// the staircase of TSK-109: every step starts at an upright line in its own tone; from that line a rounded banner says
// «الخطوة 01» and ends in a raised white disc with the step's icon, inside a ring of the same tone; past the ring the
// banner runs on until it meets the start of the next step. Under the banner come the step's name and its words. The
// tones are the identity's, from a pale grey to its red. The banner is for the eye only (`aria-hidden`): the steps are an
// ordered list, so a screen reader counts them itself. They come in one after another once the section is scrolled to;
// the shapes, the row ends on narrower screens and the motion are in publicHome.css.
import { CompassOutlined, LoginOutlined, ReadOutlined, UsergroupAddOutlined } from '@ant-design/icons'
import { Typography } from 'antd'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { HomeSectionHead } from './HomeSectionHead'
import { useRevealOnScroll } from './useRevealOnScroll'

const STEPS: { key: 'choose' | 'signIn' | 'enroll' | 'learn'; icon: ReactNode }[] = [
  { key: 'choose', icon: <CompassOutlined /> },
  { key: 'signIn', icon: <LoginOutlined /> },
  { key: 'enroll', icon: <UsergroupAddOutlined /> },
  { key: 'learn', icon: <ReadOutlined /> },
]

export function HomeSteps({ registrationOpen = false }: { registrationOpen?: boolean }) {
  const { t } = useTranslation()
  const { ref, shown } = useRevealOnScroll<HTMLOListElement>()
  const textOf = (key: (typeof STEPS)[number]['key']) =>
    key === 'signIn' && registrationOpen ? t('studentRegistration.entry.accountsNote') : t(`publicHome.steps.${key}.text`)
  return (
    <section id="start" className="public-home__section public-home__section--soft" aria-labelledby="public-home-steps">
      <div className="public-home__container">
        <HomeSectionHead id="public-home-steps" title={t('publicHome.steps.title')} text={t('publicHome.steps.subtitle')} />
        <ol
          ref={ref}
          role="list"
          className={`public-home__steps${shown ? ' public-home__steps--shown' : ''}`}
          data-testid="home-steps"
        >
          {STEPS.map((step, index) => (
            <li key={step.key} className="public-home__step">
              {/* The banner: «الخطوة 01» on its band, then the disc in its ring. The list already counts the steps. */}
              <div className="public-home__step-banner" aria-hidden="true">
                <span className="public-home__step-label">
                  {t('publicHome.steps.label')} <bdi dir="ltr">{String(index + 1).padStart(2, '0')}</bdi>
                </span>
                <span className="public-home__step-ring">
                  <span className="public-home__step-disc">{step.icon}</span>
                </span>
              </div>
              <Typography.Title level={3} className="public-home__step-title">
                {t(`publicHome.steps.${step.key}.title`)}
              </Typography.Title>
              <p className="public-home__step-text">{textOf(step.key)}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
