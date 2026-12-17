// The row under the opening of the public home page (TSK-100), after the countries under «أين نعمل» on the owner's
// Tawasul site: one round sign for each part of the page, which takes the viewer to it (`/home#…` — PublicHomePage
// scrolls there), and beside them the way to all the programs, for whoever may browse them (`programsPath`).
import { AppstoreOutlined, CompassOutlined, NotificationOutlined, SafetyCertificateOutlined, StarOutlined, TeamOutlined } from '@ant-design/icons'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { HOME_SAMPLES_ON } from './homeSamples'

const PLACES: { key: 'about' | 'programs' | 'classes' | 'news' | 'start' | 'certificate'; icon: ReactNode; sample?: boolean }[] = [
  { key: 'about', icon: <StarOutlined /> },
  { key: 'programs', icon: <AppstoreOutlined /> },
  { key: 'classes', icon: <TeamOutlined />, sample: true },
  { key: 'news', icon: <NotificationOutlined />, sample: true },
  { key: 'start', icon: <CompassOutlined /> },
  { key: 'certificate', icon: <SafetyCertificateOutlined /> },
]

export function HomeShortcuts({ programsPath }: { programsPath: string | null }) {
  const { t } = useTranslation()
  return (
    <nav className="public-home__container public-home__shortcuts" aria-label={t('publicHome.shortcuts.label')} data-testid="home-shortcuts">
      <div className="public-home__shortcuts-head">
        <span className="public-home__shortcuts-title">{t('publicHome.shortcuts.title')}</span>
        {programsPath ? <Link to={programsPath}>{t('publicHome.programs.all')}</Link> : null}
      </div>
      <ul>
        {PLACES.filter((place) => HOME_SAMPLES_ON || !place.sample).map((place) => (
          <li key={place.key}>
            <Link to={`/home#${place.key}`}>
              <span className="public-home__shortcut-sign" aria-hidden="true">
                {place.icon}
              </span>
              {t(`publicHome.shortcuts.${place.key}`)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
