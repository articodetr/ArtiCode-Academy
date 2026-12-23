// TEST-422 (TSK-112) — «الدبلومات» on the public home page (`/home#diplomas`): the academy's own published diplomas
// (API-405) when it has any, the sample diplomas in their place when it has none, the catalog is closed or the read
// fails — and nothing while the read runs, so a sample never flashes before the real ones. The place itself stands from
// the first paint: the header's «الدبلومات» leads to it.
import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PUBLIC_DIPLOMAS_PATH } from '../api/publicDiplomas'
import { ar } from '../i18n/ar'
import { jsonResponse, mockFetch } from '../test/http'
import { CATALOG_NOT_PUBLIC } from '../test/publicCatalog'
import { PUBLIC_DIPLOMA_IDS, makePublicDiploma } from '../test/publicDiplomas'
import { makeAuth, makeUser, renderWithProviders } from '../test/render'
import { HomeDiplomas } from './HomeDiplomas'

const place = () => document.getElementById('diplomas')!
const samples = ar.publicHomeSamples
const real = ar.diplomas.public

describe('HomeDiplomas', () => {
  it('shows the academy’s published diplomas, without any sample', async () => {
    const fetchMock = mockFetch(() =>
      jsonResponse(200, { items: [makePublicDiploma(), makePublicDiploma({ id: PUBLIC_DIPLOMA_IDS[1], code: 'DIP-00002', name: { ar: 'دبلوم اللغات' } })] }),
    )
    renderWithProviders(<HomeDiplomas viewer="visitor" />)

    const section = within(await screen.findByTestId('home-diplomas'))
    expect(place()).toContainElement(screen.getByTestId('home-diplomas'))
    expect(section.getByRole('heading', { level: 2 })).toHaveTextContent(real.home.title)
    expect(section.getByText('دبلوم البرمجة').closest('a')).toHaveAttribute('href', `/explore/diplomas/${PUBLIC_DIPLOMA_IDS[0]}`)
    expect(section.getByText('دبلوم اللغات')).toBeInTheDocument()
    expect(section.getByText(real.home.all).closest('button')).toBeInTheDocument()
    expect(screen.queryByTestId('home-sample-diplomas')).not.toBeInTheDocument()
    expect(screen.queryByText(samples.badge)).not.toBeInTheDocument()
    // Read once, without a token.
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0]![0])).toBe(PUBLIC_DIPLOMAS_PATH)
    expect(new Headers(fetchMock.mock.calls[0]![1]?.headers).has('Authorization')).toBe(false)
  })

  it('stands the sample diplomas in the same place while the academy has published none', async () => {
    mockFetch(() => jsonResponse(200, { items: [] }))
    renderWithProviders(<HomeDiplomas viewer="visitor" />)

    const section = within(await screen.findByTestId('home-sample-diplomas'))
    expect(place()).toContainElement(screen.getByTestId('home-sample-diplomas'))
    expect(section.getByRole('heading', { level: 2 })).toHaveTextContent(samples.diplomas.title)
    expect(section.getByText(samples.badge)).toBeInTheDocument()
    expect(screen.queryByTestId('home-diplomas')).not.toBeInTheDocument()
  })

  it.each([
    ['a closed catalog', () => jsonResponse(404, CATALOG_NOT_PUBLIC)],
    ['a failed read', () => jsonResponse(500, { statusCode: 500, message: 'boom' })],
  ])('falls back to the samples after %s', async (_name, answer) => {
    mockFetch(answer)
    renderWithProviders(<HomeDiplomas viewer="visitor" />)
    expect(await screen.findByTestId('home-sample-diplomas')).toBeInTheDocument()
    expect(screen.queryByTestId('home-diplomas')).not.toBeInTheDocument()
  })

  it('keeps the place standing but empty while the read runs — no sample flashes before the real diplomas', async () => {
    let answer: (response: Response) => void = () => undefined
    mockFetch(() => new Promise<Response>((resolve) => (answer = resolve)))
    renderWithProviders(<HomeDiplomas viewer="visitor" />)

    expect(place()).toBeEmptyDOMElement()
    answer(jsonResponse(200, { items: [makePublicDiploma()] }))
    expect(await screen.findByTestId('home-diplomas')).toBeInTheDocument()
    expect(screen.queryByTestId('home-sample-diplomas')).not.toBeInTheDocument()
  })

  it('leads a learner to the signed-in diploma pages', async () => {
    mockFetch(() => jsonResponse(200, { items: [makePublicDiploma()] }))
    renderWithProviders(<HomeDiplomas viewer="learner" />, { auth: makeAuth({ user: makeUser({ role: 'student', roles: ['student'], permissions: [] }) }) })
    const section = within(await screen.findByTestId('home-diplomas'))
    await waitFor(() => expect(section.getByText('دبلوم البرمجة').closest('a')).toHaveAttribute('href', `/catalog/diplomas/${PUBLIC_DIPLOMA_IDS[0]}`))
  })
})
