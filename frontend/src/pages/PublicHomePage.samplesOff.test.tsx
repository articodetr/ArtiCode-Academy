// TEST-412 (TSK-100) — HOME_SAMPLES_ON = false: no sample is left on the home page, and no link leads to one.
import { screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { ACADEMY_PUBLIC_PATH } from '../api/academy'
import { PUBLIC_CATALOG_PATH } from '../api/publicCatalog'
import { ar } from '../i18n/ar'
import { makePublicAcademy } from '../test/academy'
import { jsonResponse, mockFetch } from '../test/http'
import { makePublicList } from '../test/publicCatalog'
import { renderWithProviders } from '../test/render'
import { PublicHomePage } from './PublicHomePage'

vi.mock('../publicHome/homeSamples', async (importOriginal) => ({ ...(await importOriginal<typeof import('../publicHome/homeSamples')>()), HOME_SAMPLES_ON: false }))

it('takes the sample classes and news away with their links, and keeps the rest of the page', async () => {
  mockFetch((url) => {
    if (url === ACADEMY_PUBLIC_PATH) return jsonResponse(200, makePublicAcademy({ catalogPublic: true }))
    if (url.startsWith(PUBLIC_CATALOG_PATH)) return jsonResponse(200, makePublicList())
    return jsonResponse(404, { statusCode: 404, message: 'x' })
  })
  renderWithProviders(<PublicHomePage />, { route: '/home' })
  await within(await screen.findByTestId('home-programs')).findByText('أساسيات بايثون')

  for (const id of ['home-classes', 'home-news']) expect(screen.queryByTestId(id)).not.toBeInTheDocument()
  expect(screen.queryByText(ar.publicHomeSamples.badge)).not.toBeInTheDocument()
  for (const part of ['classes', 'news']) expect(document.querySelector(`a[href="/home#${part}"]`), part).toBeNull()
  for (const part of ['about', 'programs', 'start', 'certificate']) expect(document.getElementById(part), part).not.toBeNull()
})
