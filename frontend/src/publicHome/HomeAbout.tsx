// «من نحن» on the public home page (`/home#about`): «لماذا <الأكاديمية>؟» answered in six short points, each a round sign on
// a path that rises and falls — «لماذا تواصل؟» on the owner's Tawasul site (TSK-100) — and the way to the programs for
// whoever may browse them. Every point is something the platform does today; no accreditation, partner, rating or number
// of students is claimed: the server holds none. Below a desktop's width the points stand beside their signs in a list.
import { FileProtectOutlined, FormOutlined, LineChartOutlined, PlaySquareOutlined, SmileOutlined, TeamOutlined } from '@ant-design/icons'
import { Typography } from 'antd'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { HomeSectionHead } from './HomeSectionHead'

const POINTS: { key: 'content' | 'teachers' | 'progress' | 'exams' | 'certificates' | 'family'; icon: ReactNode }[] = [
  { key: 'content', icon: <PlaySquareOutlined /> },
  { key: 'teachers', icon: <TeamOutlined /> },
  { key: 'progress', icon: <LineChartOutlined /> },
  { key: 'exams', icon: <FormOutlined /> },
  { key: 'certificates', icon: <FileProtectOutlined /> },
  { key: 'family', icon: <SmileOutlined /> },
]

export function HomeAbout({ name, programsPath }: { name: string; programsPath: string | null }) {
  const { t } = useTranslation()
  return (
    <section id="about" className="public-home__section public-home__about" aria-labelledby="public-home-about">
      <div className="public-home__container">
        <HomeSectionHead
          id="public-home-about"
          title={name ? t('publicHome.about.titleNamed', { name }) : t('publicHome.about.title')}
          text={t('publicHome.about.text')}
          action={programsPath ? { label: t('publicHome.about.action'), path: programsPath } : null}
        />
        <ul className="public-home__points">
          {POINTS.map((point) => (
            <li key={point.key} className="public-home__point">
              <span className="public-home__point-sign" aria-hidden="true">
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" focusable="false">
                  <path d="M0 100 L100 0" />
                </svg>
                <span>{point.icon}</span>
              </span>
              <div className="public-home__point-words">
                <Typography.Title level={3}>{t(`publicHome.about.points.${point.key}.title`)}</Typography.Title>
                <p>{t(`publicHome.about.points.${point.key}.text`)}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
