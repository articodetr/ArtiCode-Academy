// D-R213 (CH-0449) — an interactive activity: a link to another site that opens in a new tab, its note, and nothing
// that frames the site inside the page.
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import '../i18n'
import { LessonContent } from './LessonContent'
import { makeItem } from './learn.fixtures'

describe('LessonContent — interactive activity (D-R213)', () => {
  it('opens the activity in a new tab with the teacher’s note, never inside the page', () => {
    const item = makeItem('i1', { kind: 'interactive', completionMode: 'manual', content: { url: 'https://wordwall.net/play/1/2/3', note: { ar: 'رتّب الكلمات لتكوّن الآية' } } })
    const { container } = render(<LessonContent item={item} onPlayback={vi.fn()} />)
    const open = screen.getByRole('link', { name: /افتح النشاط/ })
    expect(open).toHaveAttribute('href', 'https://wordwall.net/play/1/2/3')
    expect(open).toHaveAttribute('target', '_blank')
    expect(open).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getByText('رتّب الكلمات لتكوّن الآية')).toBeInTheDocument()
    expect(screen.getByText(/ارجع إلى هنا واضغط «إكمال الدرس»/)).toBeInTheDocument()
    expect(container.querySelector('iframe')).toBeNull()
  })

  it('says what the lesson is when the teacher wrote no note, and shows nothing to open without a valid https link', () => {
    const plain = makeItem('i1', { kind: 'interactive', completionMode: 'manual', content: { url: 'https://learningapps.org/watch?v=p1', note: null } })
    const { unmount } = render(<LessonContent item={plain} onPlayback={vi.fn()} />)
    expect(screen.getByText('هذا الدرس نشاط تفاعلي على موقع آخر.')).toBeInTheDocument()
    unmount()
    const broken = makeItem('i1', { kind: 'interactive', completionMode: 'manual', content: { url: 'http://insecure.example/x', note: null } })
    render(<LessonContent item={broken} onPlayback={vi.fn()} />)
    expect(screen.queryByRole('link', { name: /افتح النشاط/ })).toBeNull()
  })
})
