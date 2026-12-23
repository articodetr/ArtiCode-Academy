// «كيف تبدأ الدراسة؟» on the public home page: the four steps as the product works today — choose a program, sign in
// with the account the academy gives (or, only while the server says `selfRegistration: true`, one the visitor creates:
// the step then says so, since the academy is no longer the only source), enroll in a class (at once for a free program,
// after payment and the academy's approval for a paid one — MOD-19) and follow the lessons in «دوراتي». No figure,
// testimonial or name is shown.
// An ordered list drawn as four pins standing on one line (TSK-106) — the look the project's manager chose: a round
// sign with the step's icon and name, its tail coming down to a ring on the line, and «الخطوة 01» under the line with
// the step's words. Each pin has its own tone of the identity, the last one its red. The pins rise from the line one
// after another once the section is scrolled to (publicHome.css holds the motion); on a phone they stand two by two.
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

/** The pin on a grid of 200 × 292: a round head, a tail narrowing to a stem, and the ring that sits on the line (its
    centre is 278 down — `--pin-foot` in the stylesheet). The white face with the words lies over the head. */
function Pin() {
  return (
    <svg viewBox="0 0 200 292" className="public-home__pin-shape" aria-hidden="true" focusable="false">
      <path className="public-home__pin-body" d="M30.9 166.7A96 96 0 1 1 169.1 166.7C145.4 191.2 107 208 107 240V268H93V240C93 208 54.6 191.2 30.9 166.7Z" />
      <circle className="public-home__pin-halo" cx="100" cy="100" r="87" />
      <circle className="public-home__pin-node" cx="100" cy="278" r="9" />
    </svg>
  )
}

export function HomeSteps({ registrationOpen = false }: { registrationOpen?: boolean }) {
  const { t } = useTranslation()
  const { ref, shown } = useRevealOnScroll<HTMLOListElement>()
  const textOf = (key: (typeof STEPS)[number]['key']) =>
    key === 'signIn' && registrationOpen ? t('studentRegistration.entry.accountsNote') : t(`publicHome.steps.${key}.text`)
  return (
    <section id="start" className="public-home__section public-home__section--soft" aria-labelledby="public-home-steps">
      <div className="public-home__container">
        <HomeSectionHead id="public-home-steps" title={t('publicHome.steps.title')} text={t('publicHome.steps.subtitle')} />
        {/* An ordered list: a screen reader counts the items itself, so «الخطوة 01» is only a drawing. */}
        <ol ref={ref} role="list" className={`public-home__steps${shown ? ' public-home__steps--shown' : ''}`} data-testid="home-steps">
          {STEPS.map((step, index) => (
            <li key={step.key} className="public-home__step">
              <div className="public-home__pin">
                <Pin />
                <div className="public-home__pin-face">
                  <span className="public-home__pin-icon" aria-hidden="true">
                    {step.icon}
                  </span>
                  <Typography.Title level={3} className="public-home__step-title">
                    {t(`publicHome.steps.${step.key}.title`)}
                  </Typography.Title>
                </div>
              </div>
              <span className="public-home__step-label" aria-hidden="true">
                {t('publicHome.steps.label')} <bdi dir="ltr">{String(index + 1).padStart(2, '0')}</bdi>
              </span>
              <p className="public-home__step-text">{textOf(step.key)}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
