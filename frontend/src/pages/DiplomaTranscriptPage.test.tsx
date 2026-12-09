import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ar } from '../i18n/ar'
import { ENROLLMENT_ID, makeTranscript } from '../test/diplomas'
import { jsonResponse, mockFetch } from '../test/http'
import { renderWithProviders } from '../test/render'
import { DiplomaTranscriptPage } from './DiplomaTranscriptPage'

const render = () => renderWithProviders(<DiplomaTranscriptPage />, { route: `/diploma-transcript/${ENROLLMENT_ID}`, path: '/diploma-transcript/:enrollmentId' })

describe('DiplomaTranscriptPage (TSK-098)', () => {
  it('prints every course with the server’s grade, the average and the certificate serial', async () => {
    const calls = mockFetch(() =>
      jsonResponse(200, makeTranscript({ average: 88.75, label: { ar: 'جيد جداً' }, certificate: { id: 'c1', serial: 'CERT-2027-00001', status: 'issued', issuedAt: '2027-05-01T08:00:00.000Z' } })),
    )
    render()
    expect(await screen.findByTestId('diploma-transcript-sheet')).toBeInTheDocument()
    expect(String(calls.mock.calls[0]![0])).toBe(`/api/diploma-enrollments/${ENROLLMENT_ID}/transcript`)
    expect(screen.getByText('أساسيات البرمجة')).toBeInTheDocument()
    expect(screen.getByText('ممتاز')).toBeInTheDocument()
    expect(screen.getByText(/جيد جداً/)).toBeInTheDocument()
    expect(screen.getByText(/CERT-2027-00001/)).toBeInTheDocument()
  })

  it('says «not found» for a transcript the caller may not read', async () => {
    mockFetch(() => jsonResponse(404, { code: 'diploma_enrollment_not_found' }))
    render()
    expect(await screen.findByText(ar.diplomas.transcript.notFound)).toBeInTheDocument()
  })
})
