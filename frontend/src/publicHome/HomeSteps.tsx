// «كيف تبدأ الدراسة؟» on the public home page: the three steps as the product
// works today — choose a program, sign in with the account the academy gives (or,
// only while the server says `selfRegistration: true`, one the visitor creates:
// the step then says so, since the academy is no longer the only source), enroll
// in a class (at once for a free program, after payment and the academy's approval
// for a paid one — MOD-19) and follow the lessons in «دوراتي». No figure,
// testimonial or name is shown.
// An ordered list drawn as an arcade (TSK-099): three pointed doorways on one floor, each more lit than the one before,
// joined by a dotted path; on a phone the doorways stand beside their words, one under the other.
import { CompassOutlined, LoginOutlined, ReadOutlined } from '@ant-design/icons'
import { Typography } from 'antd'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { HomeSectionHead } from './HomeSectionHead'

const STEPS: { key: 'choose' | 'signIn' | 'learn'; icon: ReactNode }[] = [
  { key: 'choose', icon: <CompassOutlined /> },
  { key: 'signIn', icon: <LoginOutlined /> },
  { key: 'learn', icon: <ReadOutlined /> },
]

/** A pointed arch (two arcs whose centres are three quarters of the span away) with a second line inside it. */
function Doorway() {
  return (
    <svg viewBox="0 0 200 236" className="public-home__door-arch" aria-hidden="true" focusable="false">
      <path className="public-home__door-fill" d="M4 236V148A146 146 0 0 1 100 9A146 146 0 0 1 196 148V236Z" />
      <path className="public-home__door-line" d="M16 236V150A132 132 0 0 1 100 25A132 132 0 0 1 184 150V236" />
    </svg>
  )
}

export function HomeSteps({ registrationOpen = false }: { registrationOpen?: boolean }) {
  const { t } = useTranslation()
  const textOf = (key: (typeof STEPS)[number]['key']) =>
    key === 'signIn' && registrationOpen ? t('studentRegistration.entry.accountsNote') : t(`publicHome.steps.${key}.text`)
  return (
    <section id="start" className="public-home__section public-home__section--soft" aria-labelledby="public-home-steps">
      <div className="public-home__container">
        <HomeSectionHead id="public-home-steps" title={t('publicHome.steps.title')} text={t('publicHome.steps.subtitle')} />
        <ol className="public-home__steps">
          {STEPS.map((step, index) => (
            <li key={step.key} className="public-home__step">
              <span className="public-home__door" aria-hidden="true">
                <Doorway />
                <span className="public-home__door-number">{index + 1}</span>
                <span className="public-home__door-icon">{step.icon}</span>
              </span>
              <div className="public-home__step-body">
                <Typography.Title level={3} className="public-home__step-title">
                  {t(`publicHome.steps.${step.key}.title`)}
                </Typography.Title>
                <p>{textOf(step.key)}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
