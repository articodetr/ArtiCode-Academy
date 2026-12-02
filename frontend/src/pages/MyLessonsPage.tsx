// «دروسي» — a guardian's list of their children's class lessons (MOD-06 — J-F11; J-F67; CH-0402).
// Since CH-0402 «دروسي» has left the student's interface: for a student it repeated «مدرستي» and «دوراتي» (the same
// school and course lessons merged in one list), so a student's lessons are per subject in «مدرستي» (/my-school), per
// course in «دوراتي» (/my-classes) and by date in «الجدول الزمني» (/schedule), and the router sends a student who
// opens /my-lessons to the resolver `lessons/StudentLessonsRedirect.tsx`.
// This page is what a guardian follows: every lesson of their children's classes, newest first, in the look of a
// course's lessons panel — `lessons/MyLessonsFeed.tsx` on GET /api/me/lessons (API-101 — ownership, `relation: child`
// while they hold the `guardian` role), which waits for the academy's zone (the shared API-035 reading), as /lessons
// does. A guardian follows and never studies (API-230 refuses a child's course), so the page reads no learning
// workspace. The page reads no query parameter of its own.
import { Card, ConfigProvider } from 'antd'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../components/PageHeader'
import { useMyClasses } from '../enrollments/useMyClasses'
import { HUB_ANTD_THEME } from '../learn/hub/hub.theme'
import '../publicCatalog/publicFonts.css'
import '../learn/hub/hub.css'
import { MyLessonsFeed } from '../lessons/MyLessonsFeed'
import { useAcademyZone } from '../lessons/useAcademyZone'

/** A guardian's page: their children's lessons, newest first. */
function ChildrenLessons() {
  const { t } = useTranslation()
  const zone = useAcademyZone()
  const myClasses = useMyClasses()
  return (
    <>
      <PageHeader title={t('myLessons.title')} subtitle={t('myLessons.subtitle')} />
      {/* Keyed by the zone, so «today» is always the academy's day of the reading on screen. */}
      {zone.settled ? <MyLessonsFeed key={zone.timeZone} dayZone={zone.timeZone} myClasses={myClasses} /> : <Card loading />}
    </>
  )
}

export function MyLessonsPage() {
  return (
    <ConfigProvider theme={HUB_ANTD_THEME}>
      <div className="hub hub-sessions">
        <ChildrenLessons />
      </div>
    </ConfigProvider>
  )
}
