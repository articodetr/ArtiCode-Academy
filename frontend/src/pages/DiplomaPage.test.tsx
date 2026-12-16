import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { DiplomaEnrollment } from '../api/diplomas'
import { ar } from '../i18n/ar'
import { BATCH_ID, DIPLOMA_ID, ENROLLMENT_ID, makeDiplomaDetail, makeStudent } from '../test/diplomas'
import { jsonResponse, mockFetch } from '../test/http'
import { makeAuth, makeUser, renderWithProviders } from '../test/render'
import { DiplomaPage } from './DiplomaPage'
import { DiplomasPage } from './DiplomasPage'

const office = makeAuth({ user: makeUser({ permissions: ['courses.manage', 'classes.manage', 'enrollments.manage'] }) })
const batch = { id: BATCH_ID, code: 'BAT-00001', name: 'دفعة يناير', startsOn: '2027-01-10', status: 'open' as const }

function makeRequest(overrides: Partial<DiplomaEnrollment> = {}): DiplomaEnrollment {
  return {
    id: ENROLLMENT_ID,
    diploma: { id: DIPLOMA_ID, code: 'DIP-00001', name: { ar: 'دبلوم تطوير الويب' } },
    batch,
    student: makeStudent(),
    status: 'pending',
    requestedAt: '2027-01-01T08:00:00.000Z',
    activatedAt: null,
    completedAt: null,
    withdrawnAt: null,
    rejectedAt: null,
    rejectionReason: null,
    invoice: { id: 'i1', number: 'INV-2027-00001', status: 'issued', paymentState: 'unpaid', total: '300.00', paid: '0.00', balance: '300.00', currency: 'USD' },
    approvable: false,
    ...overrides,
  }
}

describe('the office’s diploma pages (TSK-098)', () => {
  it('lists the diplomas and opens one', async () => {
    mockFetch(() => jsonResponse(200, { items: [makeDiplomaDetail()] }))
    renderWithProviders(<DiplomasPage />, { auth: office, route: '/diplomas', routes: { '/diplomas/:diplomaId': <p>diploma page</p> } })
    fireEvent.click(await screen.findByText('دبلوم تطوير الويب'))
    expect(await screen.findByText('diploma page')).toBeInTheDocument()
  })

  it('keeps «approve» off until the invoice is paid, and rejects with the required reason', async () => {
    const posts: { url: string; body: unknown }[] = []
    let request = makeRequest()
    mockFetch((url, init) => {
      if (init?.method === 'POST') {
        posts.push({ url, body: JSON.parse(String(init.body)) })
        request = makeRequest({ status: 'cancelled' })
        return jsonResponse(200, request)
      }
      if (url.startsWith('/api/diploma-enrollments')) return jsonResponse(200, { items: [request] })
      // The pickers of the courses and batches tabs (courses, teachers) read lists.
      if (!url.startsWith('/api/diplomas/')) return jsonResponse(200, { items: [], nextCursor: null })
      return jsonResponse(200, makeDiplomaDetail({ status: 'published', allowedActions: ['unpublish'], batchCount: 1, batches: [{ ...batch, diplomaId: DIPLOMA_ID, capacity: 20, allowedActions: ['start'], pending: 1, enrolled: 0, classes: [] }] }))
    })
    renderWithProviders(<DiplomaPage />, { auth: office, route: `/diplomas/${DIPLOMA_ID}`, path: '/diplomas/:diplomaId' })
    fireEvent.click(await screen.findByText(ar.diplomas.tabs.students))
    const row = (await screen.findByText('سارة أحمد')).closest('tr') as HTMLElement
    expect(within(row).getByText(ar.diplomas.students.approve).closest('button')).toBeDisabled()
    fireEvent.click(within(row).getByText(ar.diplomas.students.reject).closest('button')!)
    const dialog = (await screen.findByText(ar.diplomas.students.reasonTitle)).closest('.ant-modal') as HTMLElement
    fireEvent.click(within(dialog).getByText(ar.diplomas.students.reject).closest('button')!)
    expect(await within(dialog).findByText(ar.diplomas.errors.rejection_reason_required)).toBeInTheDocument()
    expect(posts).toEqual([])
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'المقاعد ممتلئة' } })
    fireEvent.click(within(dialog).getByText(ar.diplomas.students.reject).closest('button')!)
    await waitFor(() => expect(posts).toEqual([{ url: `/api/diploma-enrollments/${ENROLLMENT_ID}/status`, body: { action: 'reject', reason: 'المقاعد ممتلئة' } }]))
    // The page re-reads the diploma after the write and stays on the students tab (the tab lives in ?tab=).
    expect(await screen.findByText(ar.diplomas.students.status.cancelled)).toBeInTheDocument()
  })

  it('says where students are added while no batch takes them — «إضافة طالب» stays off (CH-0458)', async () => {
    mockFetch((url) => {
      if (url.startsWith('/api/diploma-enrollments')) return jsonResponse(200, { items: [] })
      if (!url.startsWith('/api/diplomas/')) return jsonResponse(200, { items: [], nextCursor: null })
      return jsonResponse(200, makeDiplomaDetail({ status: 'published', allowedActions: ['unpublish'], batchCount: 1, batches: [{ ...batch, status: 'planned', diplomaId: DIPLOMA_ID, capacity: 20, allowedActions: ['open'], pending: 0, enrolled: 0, classes: [] }] }))
    })
    renderWithProviders(<DiplomaPage />, { auth: office, route: `/diplomas/${DIPLOMA_ID}`, path: '/diplomas/:diplomaId' })
    fireEvent.click(await screen.findByText(ar.diplomas.tabs.students))
    expect(await screen.findByTestId('diploma-add-hint')).toHaveTextContent(ar.diplomas.students.addHint)
    expect(screen.getByText(ar.diplomas.students.add).closest('button')).toBeDisabled()
  })
})
