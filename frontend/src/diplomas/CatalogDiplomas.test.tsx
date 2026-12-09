import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ar } from '../i18n/ar'
import { makeCatalogDiploma } from '../test/diplomas'
import { jsonResponse, mockFetch } from '../test/http'
import { LocationProbe } from '../test/LocationProbe'
import { makeAuth, makeUser, renderWithProviders } from '../test/render'
import { CatalogDiplomas } from './CatalogDiplomas'

const student = makeAuth({ user: makeUser({ id: 'st-1', role: 'student', roles: ['student'], permissions: ['courses.read'] }) })

describe('CatalogDiplomas (TSK-098)', () => {
  it('says so when no diploma is published', async () => {
    mockFetch(() => jsonResponse(200, { items: [] }))
    renderWithProviders(<CatalogDiplomas />, { auth: student })
    expect(await screen.findByText(ar.diplomas.explore.empty)).toBeInTheDocument()
  })

  it('shows a diploma as a series of courses and opens its page', async () => {
    mockFetch(() => jsonResponse(200, { items: [makeCatalogDiploma()] }))
    renderWithProviders(<CatalogDiplomas />, { auth: student, routes: { '/catalog/diplomas/:diplomaId': <LocationProbe /> } })
    const card = await screen.findByTestId(/catalog-diploma-/)
    expect(within(card).getByText('دبلوم تطوير الويب')).toBeInTheDocument()
    expect(within(card).getByText(ar.diplomas.free)).toBeInTheDocument()
    expect(within(card).getByText('سلسلة من دورتين')).toBeInTheDocument()
    expect(within(card).getByText('أساسيات البرمجة ← تصميم الواجهات')).toBeInTheDocument()
    // No join from the card: the batches are chosen on the diploma's page.
    expect(within(card).queryByText(ar.diplomas.catalog.join)).toBeNull()
    fireEvent.click(within(card).getByText(ar.diplomas.catalog.view).closest('button')!)
    expect(await screen.findByTestId('location')).toHaveTextContent(/^\/catalog\/diplomas\//)
  })

  it('marks a diploma the student already holds', async () => {
    mockFetch(() => jsonResponse(200, { items: [makeCatalogDiploma({ myEnrollmentId: 'e1' })] }))
    renderWithProviders(<CatalogDiplomas />, { auth: student })
    const card = await screen.findByTestId(/catalog-diploma-/)
    expect(within(card).getByText(ar.diplomas.catalog.enrolled)).toBeInTheDocument()
  })
})
