import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ar } from '../i18n/ar'
import { makeCatalogDiploma } from '../test/diplomas'
import { jsonResponse, mockFetch } from '../test/http'
import { makeAuth, makeUser, renderWithProviders } from '../test/render'
import { ExploreDiplomasPage } from './ExploreDiplomasPage'

const student = makeAuth({ user: makeUser({ id: 'st-1', role: 'student', roles: ['student'], permissions: ['courses.read'] }) })

describe('ExploreDiplomasPage (TSK-098 — the diplomas apart from the courses)', () => {
  it('lists the published diplomas under its own title', async () => {
    mockFetch(() => jsonResponse(200, { items: [makeCatalogDiploma()] }))
    renderWithProviders(<ExploreDiplomasPage />, { auth: student, route: '/catalog/diplomas' })
    expect(screen.getByRole('heading', { name: ar.diplomas.explore.title })).toBeInTheDocument()
    expect(await screen.findByText('دبلوم تطوير الويب')).toBeInTheDocument()
  })

  it('says so when no diploma is published', async () => {
    mockFetch(() => jsonResponse(200, { items: [] }))
    renderWithProviders(<ExploreDiplomasPage />, { auth: student, route: '/catalog/diplomas' })
    expect(await screen.findByText(ar.diplomas.explore.empty)).toBeInTheDocument()
  })
})
