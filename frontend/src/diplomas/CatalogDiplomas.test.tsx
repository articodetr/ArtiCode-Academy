import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ar } from '../i18n/ar'
import { BATCH_ID, makeCatalogDiploma } from '../test/diplomas'
import { jsonResponse, mockFetch } from '../test/http'
import { makeAuth, makeUser, renderWithProviders } from '../test/render'
import { CatalogDiplomas } from './CatalogDiplomas'

const student = makeAuth({ user: makeUser({ id: 'st-1', role: 'student', roles: ['student'], permissions: ['courses.read'] }) })
const guardian = makeAuth({ user: makeUser({ id: 'gu-1', role: 'guardian', roles: ['guardian'], permissions: ['courses.read'] }) })

describe('CatalogDiplomas (TSK-098)', () => {
  it('shows nothing when no diploma is published', async () => {
    const calls = mockFetch(() => jsonResponse(200, { items: [] }))
    const { container } = renderWithProviders(<CatalogDiplomas />, { auth: student })
    await waitFor(() => expect(calls).toHaveBeenCalled())
    expect(container.querySelector('#diplomas')).toBeNull()
  })

  it('lists a diploma with its price, courses and batch, and joins a batch after a confirmation', async () => {
    const posts: string[] = []
    mockFetch((url, init) => {
      if (init?.method === 'POST') {
        posts.push(url)
        return jsonResponse(201, {})
      }
      return jsonResponse(200, { items: [makeCatalogDiploma()] })
    })
    renderWithProviders(<CatalogDiplomas />, { auth: student, routes: { '/my-diplomas': <p>my diplomas</p> } })
    const card = await screen.findByTestId(/catalog-diploma-/)
    expect(within(card).getByText('دبلوم تطوير الويب')).toBeInTheDocument()
    expect(within(card).getByText(ar.diplomas.free)).toBeInTheDocument()
    expect(within(card).getByText('دورتان')).toBeInTheDocument()
    expect(within(card).getByText('دفعة يناير')).toBeInTheDocument()
    fireEvent.click(within(card).getByText(ar.diplomas.catalog.join).closest('button')!)
    const dialog = (await screen.findByText(ar.diplomas.catalog.joinFree)).closest('.ant-modal') as HTMLElement
    fireEvent.click(within(dialog).getByText(ar.diplomas.catalog.join).closest('button')!)
    await waitFor(() => expect(posts).toEqual([`/api/catalog/diploma-batches/${BATCH_ID}/enroll`]))
    expect(await screen.findByText('my diplomas')).toBeInTheDocument()
  })

  it('offers no join to a guardian, and leads an enrolled student to «دبلوماتي»', async () => {
    mockFetch(() => jsonResponse(200, { items: [makeCatalogDiploma()] }))
    renderWithProviders(<CatalogDiplomas />, { auth: guardian })
    const card = await screen.findByTestId(/catalog-diploma-/)
    expect(within(card).queryByText(ar.diplomas.catalog.join)).toBeNull()
  })

  it('leads an enrolled student to «دبلوماتي» instead of the batches', async () => {
    mockFetch(() => jsonResponse(200, { items: [makeCatalogDiploma({ myEnrollmentId: 'e1' })] }))
    renderWithProviders(<CatalogDiplomas />, { auth: student })
    const card = await screen.findByTestId(/catalog-diploma-/)
    expect(within(card).getByText(ar.diplomas.catalog.enrolled)).toBeInTheDocument()
    expect(within(card).queryByText('دفعة يناير')).toBeNull()
  })
})
