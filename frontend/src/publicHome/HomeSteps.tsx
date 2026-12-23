// «كيف تبدأ الدراسة؟» on the public home page: the four steps as the product works today — choose a program, sign in
// with the account the academy gives (or, only while the server says `selfRegistration: true`, one the visitor creates:
// the step then says so, since the academy is no longer the only source), enroll in a class (at once for a free program,
// after payment and the academy's approval for a paid one — MOD-19) and follow the lessons in «دوراتي». No figure,
// testimonial or name is shown.
// Drawn as a staircase that climbs (TSK-109) — the look the project's manager chose after the pins of TSK-106: every
// step is a folded ribbon, a face with one round corner and its darker fold going down behind it, one rise above the
// step before; small climbers stand on the steps, and the last step is an arrow pointing up. Under each step come its
// number, its name and its words. The tones are the identity's, from a pale grey to its red. The drawing is for the eye
// only (`aria-hidden`); the steps themselves are an ordered list, laid under the drawing on a wide screen and as a plain
// list below it on a phone. The steps rise one after another once the section is scrolled to (publicHome.css).
import { CompassOutlined, LoginOutlined, ReadOutlined, UsergroupAddOutlined } from '@ant-design/icons'
import { Typography } from 'antd'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { HomeSectionHead } from './HomeSectionHead'
import { useRevealOnScroll } from './useRevealOnScroll'

type Pose = 'point' | 'run' | 'flag'

const STEPS: { key: 'choose' | 'signIn' | 'enroll' | 'learn'; icon: ReactNode; climber?: Pose }[] = [
  { key: 'choose', icon: <CompassOutlined />, climber: 'point' },
  { key: 'signIn', icon: <LoginOutlined />, climber: 'run' },
  { key: 'enroll', icon: <UsergroupAddOutlined />, climber: 'flag' },
  // The last step is the arrow: nobody stands on its point.
  { key: 'learn', icon: <ReadOutlined /> },
]

/** The limbs of a climber on a grid of 48 × 56, feet on the bottom edge, facing the way the page is read in English
    (the stylesheet turns them round in Arabic): one looks ahead and points, one runs, one has planted a flag. */
const LIMBS: Record<Pose, { head: [number, number]; lines: string; pole?: string; flag?: string }> = {
  point: { head: [20, 8], lines: 'M20 18V36M20 36L14 53M20 36L26 53M20 22L36 14M20 22L13 33' },
  run: { head: [31, 10], lines: 'M28 19L20 35M27 22L36 26L40 20M27 22L17 22L12 28M20 35L31 40L28 53M20 35L11 43L4 41' },
  flag: { head: [15, 10], lines: 'M15 20V37M15 37L10 53M15 37L20 53M15 24L27 26M15 24L9 34', pole: 'M29 5V54', flag: 'M30 6H46L42 12L46 18H30Z' },
}

function Climber({ pose }: { pose: Pose }) {
  const { head, lines, pole, flag } = LIMBS[pose]
  return (
    <svg viewBox="0 0 48 56" className="public-home__climber" data-pose={pose} focusable="false">
      <circle className="public-home__climber-fill" cx={head[0]} cy={head[1]} r="6" />
      <path className="public-home__climber-limbs" d={lines} />
      {pole ? <path className="public-home__climber-pole" d={pole} /> : null}
      {flag ? <path className="public-home__climber-fill" d={flag} /> : null}
    </svg>
  )
}

export function HomeSteps({ registrationOpen = false }: { registrationOpen?: boolean }) {
  const { t } = useTranslation()
  const { ref, shown } = useRevealOnScroll<HTMLDivElement>()
  const textOf = (key: (typeof STEPS)[number]['key']) =>
    key === 'signIn' && registrationOpen ? t('studentRegistration.entry.accountsNote') : t(`publicHome.steps.${key}.text`)
  return (
    <section
      id="start"
      className="public-home__section public-home__section--soft public-home__section--stairs"
      aria-labelledby="public-home-steps"
    >
      <div className="public-home__container">
        <HomeSectionHead id="public-home-steps" title={t('publicHome.steps.title')} text={t('publicHome.steps.subtitle')} />
        <div ref={ref} className={`public-home__stairs${shown ? ' public-home__stairs--shown' : ''}`} data-testid="home-stairs">
          {/* The drawing. A step is a face and, towards the next step, its fold; the last one is the arrow. */}
          <div className="public-home__stair-art" aria-hidden="true">
            {STEPS.map((step, index) => {
              const goal = index === STEPS.length - 1
              return (
                <div key={step.key} className={`public-home__stair${goal ? ' public-home__stair--goal' : ''}`}>
                  <span className={goal ? 'public-home__stair-head' : 'public-home__stair-fold'} />
                  <span className="public-home__stair-face">{step.icon}</span>
                  {step.climber ? <Climber pose={step.climber} /> : null}
                </div>
              )
            })}
          </div>
          {/* An ordered list: a screen reader counts the items itself, so «01» is only a drawing. */}
          <ol role="list" className="public-home__steps" data-testid="home-steps">
            {STEPS.map((step, index) => (
              <li key={step.key} className="public-home__step">
                <bdi dir="ltr" className="public-home__step-number" aria-hidden="true">
                  {String(index + 1).padStart(2, '0')}
                </bdi>
                <Typography.Title level={3} className="public-home__step-title">
                  {t(`publicHome.steps.${step.key}.title`)}
                </Typography.Title>
                <p className="public-home__step-text">{textOf(step.key)}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}
