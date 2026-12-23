// The academy's public home page (/home — PORTAL-04, #208): who the
// academy is and what it teaches, for anybody, signed in or not — no
// `PublicOnly` here: a signed-in learner finds «مدرستي», staff the dashboard.
// API-205 (`/api/academy/public`, read once here and handed to the shell) gives
// the name, the logo and whether the catalog is public; API-236 the programs and
// the figures; API-405 the published diplomas (CH-0458). The section that fails fails alone. No figure, testimonial,
// teacher name, partner or contact detail the server does not send is stated (the testimonials wait for real ones). The
// one exception is asked for by the project's manager (TSK-100): samples, each labelled as a sample, until real ones
// can be managed (homeSamples.ts holds their switch) — sample news, and since TSK-112 sample diplomas in the place of the
// academy's own while it has published none (they replaced the sample school classes: the manager's «الفصول» →
// «الدبلومات», with «البرامج» → «الدورات» in the page's words). `/` stays the protected dashboard.
// The page lays out full-width bands (`bleed`) under the header of every public page. Since TSK-100 it follows the
// owner's Tawasul site: a slider of four pictures with the academy's figures, «لماذا …؟» in four numbered cards
// (TSK-104), the courses, the diplomas, the news, the four steps, the certificate and the closing strip.
// Since TSK-108 the opening is one wide picture card with the words over its lower part (HomeHero; TSK-105 had stood
// the words beside two upright frames) — it is still that slider, with the same four places for a picture.
// The row of round signs that stood under the opening («إلى أين تريد؟») is gone (TSK-107, the manager's request): the
// header's links lead to the parts of the page, and each part keeps its `id`.
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router'
import { usePublicAcademy } from '../academy/usePublicAcademy'
import { canCreateAccount } from '../api/academy'
import { useAuth } from '../auth/auth-context'
import { PublicShell } from '../publicCatalog/PublicShell'
import { PublicTitle } from '../publicCatalog/PublicTitle'
import { useBrandName } from '../publicCatalog/useBrandName'
import { viewerOf } from '../publicCatalog/publicViewer'
import { HomeAbout } from '../publicHome/HomeAbout'
import { HomeCallToAction } from '../publicHome/HomeCallToAction'
import { HomeCertificate } from '../publicHome/HomeCertificate'
import { HomeDiplomas } from '../publicHome/HomeDiplomas'
import { HomeHero } from '../publicHome/HomeHero'
import { HomeNews } from '../publicHome/HomeNews'
import { HomePrograms } from '../publicHome/HomePrograms'
import { HomeTestimonials } from '../publicHome/HomeRealContent'
import { HomeSteps } from '../publicHome/HomeSteps'
import { HomeImagesContext } from '../publicHome/homeImagesContext'
import { HOME_SAMPLES_ON } from '../publicHome/homeSamples'
import { catalogOpenOf, homeProgramsPath } from '../publicHome/publicHome.view'
import { useHomePrograms } from '../publicHome/useHomePrograms'
import '../publicHome/publicHome.css'

export function PublicHomePage() {
  const { t } = useTranslation()
  const academy = usePublicAcademy()
  const programs = useHomePrograms()
  const { status, user, hasPermission } = useAuth()
  const viewer = viewerOf(status, user)
  const name = useBrandName(academy)
  const knownName = academy.academy ? name : ''
  const catalogOpen = catalogOpenOf(programs.state, academy.academy)
  const programsPath = homeProgramsPath(viewer, catalogOpen, hasPermission('courses.read'))
  // Only the server's `true`: the page then stops saying that accounts come from the administration alone.
  const registrationOpen = canCreateAccount(academy.academy)
  const { hash, key } = useLocation()
  const programsState = programs.state

  // A part of the page (`/home#about`), from this page or another: the router does not scroll to a hash. Asked again
  // once the programs have loaded, because their cards move the sections down. Glides there on a page already standing,
  // unless the viewer asks for less motion.
  useEffect(() => {
    if (!hash) return
    const calm = programsState === 'loading' || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    document.getElementById(hash.slice(1))?.scrollIntoView?.({ behavior: calm ? 'auto' : 'smooth' })
  }, [hash, key, programsState])

  return (
    <PublicShell academy={academy} catalogOpen={catalogOpen} bleed>
      {/* The tab shows the academy's name while the page is open, and the description speaks in its name. */}
      <PublicTitle description={knownName ? t('publicHome.meta.descriptionNamed', { name: knownName }) : t('publicHome.meta.description')} />
      {/* The four pictures follow the same reading: the academy's own (Settings → Homepage Images) or the defaults. */}
      <HomeImagesContext value={academy}>
        <div className="public-home">
          <HomeHero name={knownName} nameLoading={academy.loading} viewer={viewer} catalogOpen={catalogOpen} stats={programs.stats} registrationOpen={registrationOpen} />
          <HomeAbout name={knownName} programsPath={programsPath} />
          <HomePrograms programs={programs} viewer={viewer} />
          {/* CH-0458, TSK-112: the published diplomas, beside the courses — or the sample ones while there is none. */}
          <HomeDiplomas viewer={viewer} />
          {HOME_SAMPLES_ON ? <HomeNews /> : null}
          <HomeSteps registrationOpen={registrationOpen} />
          <HomeCertificate />
          <HomeTestimonials items={[]} />
          {/* The closing strip invites to enroll, so it needs a course that takes a learner now. */}
          <HomeCallToAction viewer={viewer} catalogOpen={catalogOpen} hasPrograms={programs.state === 'ready' && programs.joinable} />
        </div>
      </HomeImagesContext>
    </PublicShell>
  )
}
