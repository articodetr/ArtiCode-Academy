// «من نحن» on the public home page (`/home#about`): «لماذا <الأكاديمية>؟» answered in four numbered cards (TSK-104) — a tall
// numeral half behind each white card, a sign, a title and one line, and a pointer from each card to the next: the look
// the project's manager chose. Every card is something the platform does today; no accreditation, partner, rating or
// number of students is claimed: the server holds none. The cards come into view one after another once the section is
// scrolled to (publicHome.css holds the motion). The numerals are drawn here, so they look the same on every device,
// whatever fonts it has.
import { HomeOutlined, ReadOutlined, SafetyCertificateOutlined, TeamOutlined } from '@ant-design/icons'
import { Typography } from 'antd'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { HomeSectionHead } from './HomeSectionHead'

const REASONS: { key: 'content' | 'teachers' | 'certificates' | 'family'; icon: ReactNode }[] = [
  { key: 'content', icon: <ReadOutlined /> },
  { key: 'teachers', icon: <TeamOutlined /> },
  { key: 'certificates', icon: <SafetyCertificateOutlined /> },
  { key: 'family', icon: <HomeOutlined /> },
]

// Tall block numerals on a grid of 100 × 200, 36 thick: 1 and 4 are filled shapes, 2 and 3 one thick line each.
const SHAPE = { fill: 'currentColor', fillRule: 'evenodd' } as const
const LINE = { fill: 'none', stroke: 'currentColor', strokeWidth: 36 } as const
const NUMERALS: { d: string; line?: true }[] = [
  { d: 'M46 0H82V200H46V36L14 66V32Z' },
  { d: 'M18 68V50A32 32 0 0 1 82 50V72C82 98 66 108 50 124L18 156V182H100', line: true },
  { d: 'M18 62V50A32 32 0 0 1 82 50V70C82 86 74 96 58 99H44M58 99C74 102 82 112 82 130V150A32 32 0 0 1 18 150V138', line: true },
  { d: 'M56 0H92V126H100V160H92V200H56V160H0V128L50 0ZM56 126V70L34 126Z' },
]

export function HomeAbout({ name, programsPath }: { name: string; programsPath: string | null }) {
  const { t } = useTranslation()
  const list = useRef<HTMLOListElement | null>(null)
  // Where nothing can tell that the section came into view (an old browser), the cards simply stand there.
  const [shown, setShown] = useState(() => typeof IntersectionObserver === 'undefined')

  useEffect(() => {
    const node = list.current
    if (shown || !node) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        setShown(true)
        observer.disconnect()
      },
      { threshold: 0.15 },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [shown])

  return (
    <section id="about" className="public-home__section public-home__about" aria-labelledby="public-home-about">
      <div className="public-home__container">
        <HomeSectionHead
          id="public-home-about"
          title={name ? t('publicHome.about.titleNamed', { name }) : t('publicHome.about.title')}
          text={t('publicHome.about.text')}
          action={programsPath ? { label: t('publicHome.about.action'), path: programsPath } : null}
        />
        {/* An ordered list: the numerals are its drawing, and a screen reader counts the items itself. */}
        <ol ref={list} role="list" className={`public-home__reasons${shown ? ' public-home__reasons--shown' : ''}`} data-testid="home-reasons">
          {REASONS.map((reason, index) => (
            <li key={reason.key} className="public-home__reason">
              <span className="public-home__reason-number" aria-hidden="true">
                <svg viewBox="0 0 100 200" focusable="false">
                  <path d={NUMERALS[index]!.d} {...(NUMERALS[index]!.line ? LINE : SHAPE)} />
                </svg>
              </span>
              <div className="public-home__reason-card">
                <span className="public-home__reason-icon" aria-hidden="true">
                  {reason.icon}
                </span>
                <Typography.Title level={3}>{t(`publicHome.about.points.${reason.key}.title`)}</Typography.Title>
                <p>{t(`publicHome.about.points.${reason.key}.text`)}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
