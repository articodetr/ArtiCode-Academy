// UX-08 (CH-0445): an empty list says the next step and offers it in one click.
import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/render'
import { NextStepEmpty } from './NextStepEmpty'

describe('NextStepEmpty (UX-08)', () => {
  it('shows the title, the description and the actions — the first one primary — and runs the one clicked', () => {
    const first = vi.fn()
    const second = vi.fn()
    renderWithProviders(<NextStepEmpty title="المنهج فارغ" description="ابدأ بأول درس" actions={[{ label: 'إضافة أول درس', onClick: first }, { label: 'إضافة مستوى', onClick: second }]} />)
    expect(screen.getByText('المنهج فارغ')).toBeInTheDocument()
    expect(screen.getByText('ابدأ بأول درس')).toBeInTheDocument()
    const primary = screen.getByText('إضافة أول درس').closest('button')!
    expect(primary).toHaveClass('ant-btn-primary')
    expect(screen.getByText('إضافة مستوى').closest('button')).not.toHaveClass('ant-btn-primary')
    fireEvent.click(primary)
    expect(first).toHaveBeenCalledTimes(1)
    expect(second).not.toHaveBeenCalled()
  })

  it('without actions is a plain empty state, and a disabled action does nothing', () => {
    const run = vi.fn()
    const { unmount } = renderWithProviders(<NextStepEmpty description="لا شيء بعد" />)
    expect(screen.getByText('لا شيء بعد')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
    unmount()
    renderWithProviders(<NextStepEmpty description="لا طلاب" actions={[{ label: 'إضافة طلاب', onClick: run, disabled: true }]} />)
    fireEvent.click(screen.getByText('إضافة طلاب').closest('button')!)
    expect(run).not.toHaveBeenCalled()
  })
})
