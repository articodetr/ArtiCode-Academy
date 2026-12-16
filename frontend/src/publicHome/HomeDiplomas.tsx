// «الدبلومات» on the public home page (CH-0458, D-R240), right after «البرامج التعليمية» and in its look: up to six
// published diplomas of API-405 as cards, and «كل الدبلومات» beside the heading. A diploma the office publishes shows here for
// anybody, signed in or not, while the academy opens its catalog to visitors — the courses' rule (D-R138).
// The section shows only with something to show: while it loads, when the academy has no published diploma, keeps its
// catalog closed (`catalog_not_public`) or the read fails, it renders nothing — the programs section above already
// explains a closed catalog, and an academy without diplomas has no empty band on its home page.
// Where a card leads follows who looks (`diplomaPathFor()`): a visitor the public diploma page, a learner the signed-in
// one (where a batch is joined), staff the office's diploma — only for a holder of one of its keys
// (`mayOpenDiplomas()`); without one the cards are a plain preview with no «كل الدبلومات», so nobody lands on a 403.
import { useTranslation } from 'react-i18next'
import { listPublicDiplomas } from '../api/publicDiplomas'
import type { PublicDiploma } from '../api/publicDiplomas'
import { useAuth } from '../auth/auth-context'
import { useLoad } from '../dashboard/useLoad'
import { mayOpenDiplomas } from '../diplomas/diplomas.view'
import { PublicDiplomaCard } from '../publicCatalog/PublicDiplomaCard'
import { HOME_DIPLOMAS_MAX } from '../publicCatalog/publicDiplomas.view'
import { diplomaPathFor, diplomasPathFor } from '../publicCatalog/publicViewer'
import type { PublicViewer } from '../publicCatalog/publicViewer'
import { HomeSectionHead } from './HomeSectionHead'

export function HomeDiplomas({ viewer }: { viewer: PublicViewer }) {
  const { t } = useTranslation()
  const { hasPermission } = useAuth()
  const loaded = useLoad<{ items: PublicDiploma[] }>('public-diplomas:home', true, (signal) => listPublicDiplomas(signal))
  const items = (loaded.data?.items ?? []).slice(0, HOME_DIPLOMAS_MAX)
  if (items.length === 0) return null

  const canOpen = viewer !== 'pending' && (viewer !== 'staff' || mayOpenDiplomas(hasPermission))
  const hrefOf = (diplomaId: string) => (canOpen ? diplomaPathFor(viewer, diplomaId) : null)

  return (
    <section className="public-home__section public-home__section--after" aria-labelledby="public-home-diplomas" data-testid="home-diplomas">
      <div className="public-home__container">
        <HomeSectionHead
          id="public-home-diplomas"
          title={t('diplomas.public.home.title')}
          text={t('diplomas.public.home.subtitle')}
          action={canOpen ? { label: t('diplomas.public.home.all'), path: diplomasPathFor(viewer) } : null}
        />
        <div className="public-home__courses">
          {items.map((diploma) => (
            <PublicDiplomaCard key={diploma.id} diploma={diploma} href={hrefOf(diploma.id)} />
          ))}
        </div>
      </div>
    </section>
  )
}
