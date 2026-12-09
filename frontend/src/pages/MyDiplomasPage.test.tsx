import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ar } from '../i18n/ar'
import { ENROLLMENT_ID, makeMyDiplomas, makeStanding } from '../test/diplomas'
import { jsonResponse, mockFetch } from '../test/http'
import { makeAuth, makeUser, renderWithProviders } from '../test/render'
import { LocationProbe } from '../test/LocationProbe'
import { MyDiplomasPage } from './MyDiplomasPage'

const student = makeAuth({ user: makeUser({ id: 'st-1', role: 'student', roles: ['student'], permissions: [] }) })
const guardian = makeAuth({ user: makeUser({ id: 'gu-1', role: 'guardian', roles: ['guardian'], permissions: [] }) })

describe('MyDiplomasPage (TSK-098)', () => {
  it('shows each course in order with its state, the server’s grade and the progress', async () => {
    mockFetch(() => jsonResponse(200, makeMyDiplomas()))
    renderWithProviders(<MyDiplomasPage />, { auth: student, route: '/my-diplomas' })
    const card = await screen.findByTestId(`my-diploma-${ENROLLMENT_ID}`)
    expect(within(card).getByText('دبلوم تطوير الويب')).toBeInTheDocument()
    expect(within(card).getByText(ar.diplomas.mine.courseState.passed)).toBeInTheDocument()
    expect(within(card).getByText(ar.diplomas.mine.courseState.studying)).toBeInTheDocument()
    expect(within(card).getByText('أنهى 1 من 2')).toBeInTheDocument()
    // A course the student is enrolled in opens the learning workspace.
    expect(within(card).getAllByText(ar.diplomas.mine.study)).toHaveLength(2)
    expect(within(card).getByText(ar.diplomas.mine.transcript)).toBeInTheDocument()
  })

  it('shows a waiting request with its invoice and cancels it after a confirmation', async () => {
    const posts: string[] = []
    mockFetch((url, init) => {
      if (init?.method === 'POST') {
        posts.push(url)
        return jsonResponse(200, {})
      }
      return jsonResponse(200, makeMyDiplomas({
        items: [makeStanding({ status: 'pending', invoice: { id: 'i1', number: 'INV-2027-00001', status: 'issued', paymentState: 'unpaid', total: '300.00', paid: '0.00', balance: '300.00', currency: 'USD' } })],
      }))
    })
    renderWithProviders(<MyDiplomasPage />, { auth: student, route: '/my-diplomas' })
    expect(await screen.findByText(ar.diplomas.mine.waitingTitle)).toBeInTheDocument()
    expect(screen.getByText(/INV-2027-00001/)).toBeInTheDocument()
    // No transcript before the request is approved.
    expect(screen.queryByText(ar.diplomas.mine.transcript)).toBeNull()
    fireEvent.click(screen.getByText(ar.diplomas.mine.cancelRequest).closest('button')!)
    const dialog = (await screen.findAllByText(/إلغاء طلب التسجيل/))[0]!.closest('.ant-modal') as HTMLElement
    fireEvent.click(within(dialog).getByText(ar.diplomas.mine.cancelRequest).closest('button')!)
    await waitFor(() => expect(posts).toEqual([`/api/me/diploma-enrollments/${ENROLLMENT_ID}/cancel`]))
  })

  it('lets a guardian read a child’s diploma without study or cancel buttons', async () => {
    const calls = mockFetch(() =>
      jsonResponse(200, makeMyDiplomas({ students: [{ id: 'st-1', fullName: 'سارة أحمد', displayName: null, relation: 'child' }], items: [makeStanding({ status: 'pending' })] })),
    )
    renderWithProviders(<MyDiplomasPage />, { auth: guardian, route: '/my-diplomas' })
    expect(await screen.findByText(ar.diplomas.mine.waitingTitle)).toBeInTheDocument()
    expect(screen.queryByText(ar.diplomas.mine.study)).toBeNull()
    expect(screen.queryByText(ar.diplomas.mine.cancelRequest)).toBeNull()
    expect(String(calls.mock.calls[0]![0])).toBe('/api/me/diplomas')
  })

  it('invites a student without a diploma to the catalog', async () => {
    mockFetch(() => jsonResponse(200, makeMyDiplomas({ items: [] })))
    renderWithProviders(<MyDiplomasPage />, { auth: student, route: '/my-diplomas', routes: { '/catalog/diplomas': <LocationProbe /> } })
    expect(await screen.findByText(ar.diplomas.mine.empty)).toBeInTheDocument()
    // Both the empty state and the header lead to «استكشف الدبلومات», apart from the courses' catalog.
    fireEvent.click(screen.getAllByText(ar.diplomas.explore.open)[0]!.closest('button')!)
    expect(await screen.findByTestId('location')).toHaveTextContent('/catalog/diplomas')
  })

  it('keeps each diploma’s own transcript inside its card, with a printable copy', async () => {
    mockFetch(() => jsonResponse(200, makeMyDiplomas()))
    renderWithProviders(<MyDiplomasPage />, { auth: student, route: '/my-diplomas', routes: { '/diploma-transcript/:id': <LocationProbe /> } })
    const card = await screen.findByTestId(`my-diploma-${ENROLLMENT_ID}`)
    fireEvent.click(within(card).getByText(ar.diplomas.transcriptSection))
    const table = await within(card).findByTestId('diploma-transcript-inline')
    expect(within(table).getAllByRole('row').length).toBeGreaterThan(2)
    fireEvent.click(within(table).getByText(ar.diplomas.transcriptPrint).closest('button')!)
    expect(await screen.findByTestId('location')).toHaveTextContent(`/diploma-transcript/${ENROLLMENT_ID}`)
  })
})
