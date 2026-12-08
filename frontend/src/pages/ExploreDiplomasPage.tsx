// TSK-098 — «استكشف الدبلومات» (/catalog/diplomas): the published diplomas on their own page, apart from the courses'
// catalog — a diploma is a series of courses with one transcript and one certificate, not a course. Each card opens the
// diploma's page (CatalogDiplomaPage), where its courses are laid out in order and a batch is joined.
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../components/PageHeader'
import { CatalogDiplomas } from '../diplomas/CatalogDiplomas'

export function ExploreDiplomasPage() {
  const { t } = useTranslation()
  return (
    <>
      <PageHeader title={t('diplomas.explore.title')} subtitle={t('diplomas.explore.subtitle')} />
      <CatalogDiplomas />
    </>
  )
}
