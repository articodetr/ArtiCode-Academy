// TEST-365 (MOD-20, D-R178) — «إكمال الدرس»: which lessons have the button (a text, PDF, image or file nothing
// measures — never a video, an audio or a live lesson), what pressing it sends, what the answer and every refusal show,
// where the focus goes, and the author's preview, which never sends anything. Every expected text is written here in
// full, so a changed key cannot pass by itself.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/client'
import type { LearningItem } from '../api/learning'
import i18n from '../i18n'
import { formatDateTime } from '../users/users.format'
import { CompletionPanel } from './CompletionPanel'
import { makeItem, makeProgress } from './learn.fixtures'

const DONE_AT = '2026-11-19T09:05:00.000Z'
const DONE = makeProgress({ state: 'completed', completedAt: DONE_AT, completionSource: 'manual' })
const HINT = 'في المعاينة لا يُسجَّل إكمال الدرس ولا يُحفظ أي تقدّم.'

/** The lessons completed with the button, one of each kind, with the content the server sends for it. */
const BUTTON_LESSONS: Record<'text' | 'pdf' | 'image' | 'file' | 'interactive', Partial<LearningItem>> = {
  text: { kind: 'text', content: { body: { ar: 'نص الدرس' } } },
  pdf: { kind: 'pdf', content: { url: 'https://files.example.org/guide.pdf' } },
  image: { kind: 'image', content: { url: 'https://files.example.org/map.png', alt: { ar: 'خريطة' } } },
  file: { kind: 'file', content: { url: 'https://files.example.org/sheet.docx', fileName: 'sheet.docx' } },
  // D-R213: an activity on another site completes by the button too.
  interactive: { kind: 'interactive', content: { url: 'https://wordwall.net/play/1/2/3', note: null } },
}

const YOUTUBE: Partial<LearningItem> = {
  kind: 'video',
  content: { provider: 'youtube', videoId: 'dQw4w9WgXcQ', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', durationSeconds: 245 },
}

const OTHER_LESSONS: [string, Partial<LearningItem>][] = [
  ['a YouTube video', YOUTUBE],
  ['a Vimeo video', { kind: 'video', content: { provider: 'vimeo', videoId: '123456', url: 'https://vimeo.com/123456', durationSeconds: null } }],
  ['a video file', { kind: 'video', completionMode: 'playback', content: { provider: 'file', url: 'https://media.example.org/intro.mp4', durationSeconds: 245, captions: [] } }],
  ['an audio', { kind: 'audio', completionMode: 'playback', content: { url: 'https://media.example.org/intro.mp3', durationSeconds: 120 } }],
  ['a live lesson', { kind: 'live', completionMode: 'attendance', content: null }],
  // Without content yet the server's mode is `manual`: still no button, a medium completes by being played.
  ['a video without content', { kind: 'video', completionMode: 'manual', content: null }],
  ['an audio without content', { kind: 'audio', completionMode: 'manual', content: null }],
  ['a text the server would not complete by hand', { ...BUTTON_LESSONS.text, completionMode: 'playback' }],
  ['a PDF the server would not complete by hand', { ...BUTTON_LESSONS.pdf, completionMode: 'attendance' }],
]

/** The server's refusal as the API client throws it. */
const refused = (status: number, code?: string) => new ApiError(status, 'refused', code ? { statusCode: status, code, message: 'refused' } : {})
const lesson = (overrides: Partial<LearningItem> = {}) => makeItem('i3', overrides)
const button = () => screen.getByRole('button', { name: 'إكمال الدرس' })
const noButton = () => expect(screen.queryByRole('button')).not.toBeInTheDocument()

function renderPanel(item: LearningItem, onComplete: (itemId: string) => Promise<void> = vi.fn(() => Promise.resolve()), preview?: boolean) {
  const view = render(<CompletionPanel item={item} onComplete={onComplete} preview={preview} />)
  return { ...view, onComplete, show: (next: LearningItem) => view.rerender(<CompletionPanel item={next} onComplete={onComplete} preview={preview} />) }
}

/** An `onComplete` whose answer the test gives when it is ready. */
function pending() {
  let answer: () => void = () => undefined
  let refuse: (error: unknown) => void = () => undefined
  const onComplete = vi.fn(
    () =>
      new Promise<void>((resolve, reject) => {
        answer = resolve
        refuse = reject
      }),
  )
  return { onComplete, answer: () => act(async () => answer()), refuse: (error: unknown) => act(async () => refuse(error)) }
}

afterEach(async () => {
  if (i18n.language !== 'ar') await act(() => i18n.changeLanguage('ar'))
})

describe('CompletionPanel — which lessons have «إكمال الدرس» (TEST-365)', () => {
  it.each(Object.entries(BUTTON_LESSONS))('offers it under a %s lesson, started or not', (_kind, overrides) => {
    const { show } = renderPanel(lesson(overrides))
    expect(button()).toBeEnabled()
    show(lesson({ ...overrides, progress: makeProgress({ state: 'in_progress' }) }))
    expect(button()).toBeEnabled()
  })

  it('offers it under an optional lesson and one whose content is not there yet: the server completes both by hand', () => {
    const { show } = renderPanel(lesson({ ...BUTTON_LESSONS.file, isRequired: false }))
    expect(button()).toBeEnabled()
    show(lesson({ ...BUTTON_LESSONS.file, content: null }))
    expect(button()).toBeEnabled()
  })

  it.each(OTHER_LESSONS)('never offers it under %s', (_name, overrides) => {
    const { container } = renderPanel(lesson(overrides))
    noButton()
    // Nothing to say about the lesson: no empty card either.
    expect(container).toBeEmptyDOMElement()
  })

  it('keeps the watched share of a measured medium, without the button', () => {
    renderPanel(lesson({ kind: 'audio', completionMode: 'playback', content: { url: 'https://media.example.org/a.mp3', durationSeconds: 120 }, progress: makeProgress({ state: 'in_progress', watchedSeconds: 48, watchedPercent: 40 }) }))
    expect(screen.getByText('شاهدت 40٪ منه حتى الآن')).toBeInTheDocument()
    noButton()
  })

  it.each([...Object.entries(BUTTON_LESSONS), ['YouTube video', YOUTUBE] as const])('shows a completed %s as «مكتمل» with its date and time, and no button', (_kind, overrides) => {
    const { container } = renderPanel(lesson({ ...overrides, progress: DONE }))
    expect(screen.getByText('مكتمل', { selector: 'strong' })).toBeInTheDocument()
    expect(screen.getByText(`أُكمل في ${formatDateTime(DONE_AT, 'ar')}`)).toBeInTheDocument()
    // The green check of the stylesheet.
    expect(container.querySelector('.learn-completion__check.anticon-check-circle')).not.toBeNull()
    noButton()
    // Opening a completed lesson moves no focus.
    expect(document.body).toHaveFocus()
  })

  it('says «مكتمل» alone when the server names no instant', () => {
    renderPanel(lesson({ ...BUTTON_LESSONS.text, progress: { ...DONE, completedAt: null } }))
    expect(screen.getByText('مكتمل', { selector: 'strong' })).toBeInTheDocument()
    expect(screen.queryByText(/أُكمل في/)).not.toBeInTheDocument()
  })
})

describe('CompletionPanel — pressing «إكمال الدرس» (TEST-365)', () => {
  it('sends the lesson once, shows that it is busy, and a second press meanwhile sends nothing', async () => {
    const { onComplete, answer } = pending()
    const { show } = renderPanel(lesson(BUTTON_LESSONS.pdf), onComplete)

    fireEvent.click(button())
    expect(onComplete).toHaveBeenCalledTimes(1)
    expect(onComplete).toHaveBeenCalledWith('i3')
    const pressed = screen.getByText('إكمال الدرس').closest('button')!
    expect(pressed).toHaveClass('ant-btn-loading')
    fireEvent.click(pressed)
    fireEvent.click(pressed)
    expect(onComplete).toHaveBeenCalledTimes(1)
    // Nothing reads as completed before the server says so.
    expect(screen.queryByText('مكتمل')).not.toBeInTheDocument()

    show(lesson({ ...BUTTON_LESSONS.pdf, progress: DONE }))
    await answer()
    expect(screen.getByText('مكتمل', { selector: 'strong' })).toBeInTheDocument()
    noButton()
    expect(onComplete).toHaveBeenCalledTimes(1)
  })

  it('shows the date and the time of the completion: the day and the clock both come from the server’s instant', () => {
    renderPanel(lesson({ ...BUTTON_LESSONS.text, progress: DONE }))
    const local = new Date(DONE_AT)
    const shown = screen.getByText(/أُكمل في/).textContent!
    expect(shown).toContain('2026')
    expect(shown).toContain(String(local.getDate()))
    // The minutes of this device's zone (not every zone is whole hours away from UTC).
    expect(shown).toMatch(new RegExp(`\\d{1,2}:${String(local.getMinutes()).padStart(2, '0')}`))
  })

  it('moves the focus the button held to «مكتمل»', async () => {
    const { onComplete, answer } = pending()
    const { show, container } = renderPanel(lesson(BUTTON_LESSONS.image), onComplete)
    button().focus()
    fireEvent.click(button())
    const focus = vi.spyOn(HTMLElement.prototype, 'focus')

    show(lesson({ ...BUTTON_LESSONS.image, progress: DONE }))
    await answer()
    expect(container.querySelector('.learn-completion__done')).toHaveFocus()
    // A learner who read on meanwhile is not scrolled back.
    expect(focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true })
    focus.mockRestore()
  })

  it('leaves the focus where the learner moved it while the answer was on its way', async () => {
    const { onComplete, answer } = pending()
    const item = lesson(BUTTON_LESSONS.image)
    const page = (shown: LearningItem) => (
      <>
        <CompletionPanel item={shown} onComplete={onComplete} />
        <input aria-label="بحث" />
      </>
    )
    const { rerender } = render(page(item))
    button().focus()
    fireEvent.click(button())
    const elsewhere = screen.getByRole('textbox', { name: 'بحث' })
    elsewhere.focus()

    rerender(page({ ...item, progress: DONE }))
    await answer()
    expect(screen.getByText('مكتمل', { selector: 'strong' })).toBeInTheDocument()
    expect(elsewhere).toHaveFocus()
  })

  it('takes no focus when a video completes by itself', () => {
    const { show } = renderPanel(lesson(YOUTUBE))
    show(lesson({ ...YOUTUBE, progress: DONE }))
    expect(screen.getByText('مكتمل', { selector: 'strong' })).toBeInTheDocument()
    expect(document.body).toHaveFocus()
  })

  it.each<[string, unknown, string]>([
    ['409 completion_by_playback', refused(409, 'completion_by_playback'), 'يكتمل هذا الدرس بمشاهدته، لا بالزر.'],
    ['409 completion_by_attendance', refused(409, 'completion_by_attendance'), 'يكتمل هذا الدرس بحضور الحصة.'],
    ['403 level_not_open', refused(403, 'level_not_open'), 'هذا الدرس في وحدة لم تُفتح بعد.'],
    ['403 not_enrolled', refused(403, 'not_enrolled'), 'لم يعد هذا الدرس متاحاً لك.'],
    ['404 lesson_not_found', refused(404, 'lesson_not_found'), 'لم يعد هذا الدرس متاحاً لك.'],
    ['429', refused(429, 'rate_limited'), 'طلبات كثيرة في وقت قصير. انتظر قليلاً ثم حاول مرة أخرى.'],
    ['500', refused(500), 'تعذّر تحديث حالة الدرس. حاول مرة أخرى.'],
    ['a network failure', new TypeError('Failed to fetch'), 'تعذّر الاتصال بالخادم. تحقّق من الاتصال ثم حاول مرة أخرى.'],
  ])('words %s, completes nothing, and lets the learner press again', async (_name, error, message) => {
    const { onComplete, refuse, answer } = pending()
    const { show } = renderPanel(lesson(BUTTON_LESSONS.file), onComplete)

    fireEvent.click(button())
    await refuse(error)
    expect(screen.getByRole('alert')).toHaveTextContent(message)
    expect(screen.queryByText('مكتمل')).not.toBeInTheDocument()

    // The button answers again once its loading state is gone; the earlier refusal goes with the new press.
    await vi.waitFor(() => expect(screen.getByText('إكمال الدرس').closest('button')).not.toHaveClass('ant-btn-loading'))
    fireEvent.click(button())
    expect(onComplete).toHaveBeenCalledTimes(2)
    expect(screen.queryByText(message)).not.toBeInTheDocument()
    show(lesson({ ...BUTTON_LESSONS.file, progress: DONE }))
    await answer()
    expect(screen.getByText('مكتمل', { selector: 'strong' })).toBeInTheDocument()
  })

  it('drops a refusal once the lesson reads completed (it was completed in another tab)', async () => {
    const { onComplete, refuse } = pending()
    const { show } = renderPanel(lesson(BUTTON_LESSONS.text), onComplete)
    fireEvent.click(button())
    await refuse(refused(500))
    expect(screen.getByText('تعذّر تحديث حالة الدرس. حاول مرة أخرى.')).toBeInTheDocument()
    show(lesson({ ...BUTTON_LESSONS.text, progress: DONE }))
    expect(screen.queryByText('تعذّر تحديث حالة الدرس. حاول مرة أخرى.')).not.toBeInTheDocument()
    // That press was refused, so the later completion is not its answer: the focus stays.
    expect(document.body).toHaveFocus()
  })
})

describe('CompletionPanel — «معاينة كطالب» and English (TEST-365)', () => {
  it.each(Object.entries(BUTTON_LESSONS))('shows the button of a %s lesson disabled in the preview, says why, and sends nothing', (_kind, overrides) => {
    const { onComplete } = renderPanel(lesson(overrides), undefined, true)
    const shown = screen.getByText('إكمال الدرس').closest('button')!
    expect(shown).toBeDisabled()
    expect(screen.getByText(HINT)).toBeInTheDocument()
    fireEvent.click(shown)
    fireEvent.click(screen.getByText('إكمال الدرس'))
    expect(onComplete).not.toHaveBeenCalled()
    expect(screen.queryByText('مكتمل')).not.toBeInTheDocument()
  })

  it('shows neither the button nor its hint under a video in the preview', () => {
    const { container } = renderPanel(lesson(YOUTUBE), undefined, true)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows no preview hint to a learner', () => {
    renderPanel(lesson(BUTTON_LESSONS.text))
    expect(screen.queryByText(HINT)).not.toBeInTheDocument()
  })

  it('reads in English, its refusals and its completion too', async () => {
    await act(() => i18n.changeLanguage('en'))
    const { onComplete, refuse } = pending()
    const { show } = renderPanel(lesson(BUTTON_LESSONS.text), onComplete)
    expect(screen.queryByText('إكمال الدرس')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Complete lesson' }))
    await refuse(refused(404, 'lesson_not_found'))
    expect(screen.getByRole('alert')).toHaveTextContent('This lesson is no longer available to you.')

    show(lesson({ ...BUTTON_LESSONS.text, progress: DONE }))
    expect(screen.getByText('Completed', { selector: 'strong' })).toBeInTheDocument()
    expect(screen.getByText(`Completed on ${formatDateTime(DONE_AT, 'en')}`)).toBeInTheDocument()
    noButton()
  })

  it('words the preview in English', async () => {
    await act(() => i18n.changeLanguage('en'))
    renderPanel(lesson(BUTTON_LESSONS.pdf), undefined, true)
    expect(screen.getByText('Complete lesson').closest('button')).toBeDisabled()
    expect(screen.getByText('In the preview, no lesson is completed and no progress is saved.')).toBeInTheDocument()
  })
})
