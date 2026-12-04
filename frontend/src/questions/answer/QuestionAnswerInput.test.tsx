// TEST-394 (local, provisional — TSK-089): the shared answering controls — a typed answer, an ordering moved with the keyboard-friendly buttons
// (no drag needed) and confirmed, and a matching sent only once whole.
import { fireEvent, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { ar } from '../../i18n/ar'
import { renderWithProviders } from '../../test/render'
import { QuestionAnswerInput } from './QuestionAnswerInput'
import type { AnswerDraft } from './answer.model'

const ORDERING = {
  type: 'ordering' as const,
  options: [],
  items: [
    { key: 'k2', text: { ar: 'الإخلاص' } },
    { key: 'k1', text: { ar: 'الفاتحة' } },
  ],
  matches: [],
}

const MATCHING = {
  type: 'matching' as const,
  options: [],
  items: [
    { key: 'l1', text: { ar: 'الفلق' } },
    { key: 'l2', text: { ar: 'الناس' } },
  ],
  matches: [
    { key: 'r2', text: { ar: '6 آيات' } },
    { key: 'r1', text: { ar: '5 آيات' } },
  ],
}

function Harness({ question, onChange }: { question: typeof ORDERING | typeof MATCHING | { type: 'fill_blank'; options: []; items: []; matches: [] }; onChange: (answer: AnswerDraft | null) => void }) {
  const [answer, setAnswer] = useState<AnswerDraft | null>(null)
  return (
    <QuestionAnswerInput
      question={question}
      answer={answer}
      name="q"
      onChange={(next) => {
        setAnswer(next)
        onChange(next)
      }}
    />
  )
}

describe('QuestionAnswerInput', () => {
  it('types a fill-in-the-blank answer; a blank one is no answer', () => {
    const onChange = vi.fn()
    renderWithProviders(<Harness question={{ type: 'fill_blank', options: [], items: [], matches: [] }} onChange={onChange} />)
    const field = screen.getByPlaceholderText(ar.exercises.answer.textPlaceholder)
    fireEvent.change(field, { target: { value: 'الإخلاص' } })
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ text: 'الإخلاص' }))
    fireEvent.change(field, { target: { value: '   ' } })
    expect(onChange).toHaveBeenLastCalledWith(null)
  })

  it('reorders with the move buttons, and the shown order counts only once confirmed or moved', () => {
    const onChange = vi.fn()
    renderWithProviders(<Harness question={ORDERING} onChange={onChange} />)
    expect(screen.getByText(ar.exercises.answer.orderUnset)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: ar.exercises.answer.moveUp.replace('{{item}}', 'الفاتحة') }))
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ order: ['k1', 'k2'] }))
    expect(screen.queryByText(ar.exercises.answer.orderUnset)).toBeNull()
    const items = screen.getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('الفاتحة')
  })

  it('confirms the presented order as the answer', () => {
    const onChange = vi.fn()
    renderWithProviders(<Harness question={ORDERING} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: ar.exercises.answer.orderConfirm }))
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ order: ['k2', 'k1'] }))
  })

  it('sends a matching only once every item has its match', () => {
    const onChange = vi.fn()
    renderWithProviders(<Harness question={MATCHING} onChange={onChange} />)
    fireEvent.change(screen.getByLabelText(ar.exercises.answer.matchFor.replace('{{item}}', 'الفلق')), { target: { value: 'r1' } })
    expect(onChange).toHaveBeenLastCalledWith(null)
    expect(screen.getByText(ar.exercises.answer.matchIncomplete)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(ar.exercises.answer.matchFor.replace('{{item}}', 'الناس')), { target: { value: 'r2' } })
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ pairs: { l1: 'r1', l2: 'r2' } }))
    expect(screen.queryByText(ar.exercises.answer.matchIncomplete)).toBeNull()
  })
})
