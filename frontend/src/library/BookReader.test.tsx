// TEST-395 (local, provisional — TSK-090): the textbook reader — a direct PDF moves inside the lesson's pages and zooms through the browser's
// viewer, a Google Drive book shows Google's preview with the pages to go to, a link that cannot be embedded is only
// opened at its source, the teacher's instructions come first, and full screen goes through the Fullscreen API.
import { fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ar } from '../i18n/ar'
import { renderWithProviders } from '../test/render'
import { BookReader } from './BookReader'
import type { ReaderBook } from './BookReader'

const r = ar.library.reader
const DRIVE_ID = '1561K7AwfpcwyNutsEk5o65IbR6m7yD7c'

function book(overrides: Partial<ReaderBook> = {}): ReaderBook {
  return {
    title: { ar: 'القرآن الكريم والتربية الإسلامية' },
    part: 1,
    unit: 'قصار السور',
    pageFrom: 5,
    pageTo: 7,
    instructions: 'اقرأ سورة الفاتحة بصوت مسموع.\nثم أجب عن التمرين.',
    url: 'https://books.example.org/quran-grade1.pdf',
    ...overrides,
  }
}

const frame = () => document.querySelector('iframe.book-reader__frame') as HTMLIFrameElement | null

afterEach(() => {
  vi.restoreAllMocks()
  Reflect.deleteProperty(document, 'fullscreenEnabled')
})

describe('BookReader', () => {
  it('moves a direct PDF inside the lesson’s pages and zooms it, with the instructions first', () => {
    renderWithProviders(<BookReader book={book()} onClose={vi.fn()} />)
    expect(screen.getByTestId('book-reader-instructions')).toHaveTextContent('اقرأ سورة الفاتحة بصوت مسموع.')
    expect(screen.getByText('الوحدة: قصار السور · الصفحات 5–7')).toBeInTheDocument()
    expect(frame()!.src).toBe('https://books.example.org/quran-grade1.pdf#page=5&zoom=100')
    expect(frame()!.title).toBe(r.frameTitle.replace('{{book}}', 'القرآن الكريم والتربية الإسلامية — الجزء 1'))

    const previous = screen.getByText(r.previous).closest('button')!
    const next = screen.getByText(r.next).closest('button')!
    expect(previous).toBeDisabled()
    fireEvent.click(next)
    fireEvent.click(next)
    expect(frame()!.src).toContain('#page=7&')
    expect(next).toBeDisabled()
    expect(screen.getByText(r.page.replace('{{page}}', '7'))).toBeInTheDocument()
    fireEvent.click(previous)
    expect(frame()!.src).toContain('#page=6&')

    fireEvent.click(screen.getByRole('button', { name: r.zoomIn }))
    expect(frame()!.src).toBe('https://books.example.org/quran-grade1.pdf#page=6&zoom=125')
    expect(screen.getByText(r.zoom.replace('{{zoom}}', '125'))).toBeInTheDocument()
    const source = screen.getByText(r.source).closest('a') as HTMLAnchorElement
    expect(source.href).toBe('https://books.example.org/quran-grade1.pdf')
    expect(source.target).toBe('_blank')
  })

  it('shows a Google Drive book through Google’s preview and names the pages to go to', () => {
    renderWithProviders(<BookReader book={book({ url: `https://drive.google.com/file/d/${DRIVE_ID}/view`, instructions: null })} onClose={vi.fn()} />)
    expect(frame()!.src).toBe(`https://drive.google.com/file/d/${DRIVE_ID}/preview`)
    expect(screen.getByText(r.driveHint.replace('{{pages}}', 'الصفحات 5–7'))).toBeInTheDocument()
    expect(screen.queryByText(r.next)).toBeNull()
    expect(screen.queryByTestId('book-reader-instructions')).toBeNull()
  })

  it('never embeds a link it cannot read, and says when there is no link', () => {
    const { unmount } = renderWithProviders(<BookReader book={book({ url: 'https://meoh.gov.ye/services/subjects' })} onClose={vi.fn()} />)
    expect(frame()).toBeNull()
    expect(screen.getByText(r.noEmbed)).toBeInTheDocument()
    expect((screen.getByText(r.source).closest('a') as HTMLAnchorElement).href).toBe('https://meoh.gov.ye/services/subjects')
    unmount()
    renderWithProviders(<BookReader book={book({ url: 'http://books.example.org/a.pdf' })} onClose={vi.fn()} />)
    expect(frame()).toBeNull()
    expect(screen.getByText(r.noUrl)).toBeInTheDocument()
    expect(screen.queryByText(r.source)).toBeNull()
  })

  it('asks the browser for full screen when it offers it', () => {
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true })
    const request = vi.fn(() => Promise.resolve())
    Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', { configurable: true, value: request })
    renderWithProviders(<BookReader book={book()} onClose={vi.fn()} preview />)
    expect(screen.getByText(r.previewNote)).toBeInTheDocument()
    fireEvent.click(screen.getByText(r.fullscreen).closest('button')!)
    expect(request).toHaveBeenCalledTimes(1)
    Reflect.deleteProperty(HTMLElement.prototype, 'requestFullscreen')
  })

  it('offers no full screen where the browser has none', () => {
    renderWithProviders(<BookReader book={book()} onClose={vi.fn()} />)
    expect(screen.queryByText(r.fullscreen)).toBeNull()
  })
})
