// TEST-412 (TSK-100), TEST-422 (TSK-112) — the samples of the public home page: the sample diplomas (they replaced the
// sample school classes) and the sample news — what a card and its window show, and that both always say they are samples.
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import i18n from '../i18n'
import { ar } from '../i18n/ar'
import { en } from '../i18n/en'
import { renderWithProviders } from '../test/render'
import { HomeNews } from './HomeNews'
import { HomeSampleDiplomas } from './HomeSampleDiplomas'
import { SAMPLE_DIPLOMAS, SAMPLE_NEWS } from './homeSamples'

const samples = ar.publicHomeSamples

describe('the samples of the home page', () => {
  afterEach(async () => {
    await i18n.changeLanguage('ar')
  })

  it('shows the diplomas as samples and opens one with its field, length, batch size and courses in order', async () => {
    renderWithProviders(<HomeSampleDiplomas />)
    const section = within(screen.getByTestId('home-sample-diplomas'))
    expect(section.getByRole('heading', { level: 2 })).toHaveTextContent(samples.diplomas.title)
    expect(section.getByText(samples.badge)).toBeInTheDocument()
    expect(section.getAllByRole('listitem')).toHaveLength(SAMPLE_DIPLOMAS.length)
    expect(section.getAllByRole('heading', { level: 3 }).map((title) => title.textContent)).toEqual(SAMPLE_DIPLOMAS.map((item) => samples.diplomas.items[item.key].title))

    const { title, field, duration } = samples.diplomas.items.teaching
    fireEvent.click(section.getByLabelText(`${samples.diplomas.details}: ${title}`))
    const dialog = within(await screen.findByRole('dialog'))
    // Five courses, twenty-five students: the Arabic plural of «3..10» and of «11..99».
    for (const text of [title, field, duration, '5 دورات', 'حتى 25 طالبًا', samples.diplomas.note]) expect(dialog.getByText(text), text).toBeInTheDocument()
    const courses = SAMPLE_DIPLOMAS.find((item) => item.key === 'teaching')!.courses
    expect(dialog.getAllByRole('listitem').map((item) => item.textContent)).toEqual(courses.map((course) => samples.diplomas.courseNames[course]))

    fireEvent.click(dialog.getByText(samples.close).closest('button')!)
    // jsdom runs no closing animation to its end: the window has left once it carries the leave class or is gone.
    await waitFor(() => expect(screen.queryByRole('dialog')?.className ?? 'ant-zoom-leave').toContain('ant-zoom-leave'))
  })

  it('names every course a sample diploma lists, once, in both languages', () => {
    for (const diploma of SAMPLE_DIPLOMAS) {
      expect(new Set(diploma.courses).size, diploma.key).toBe(diploma.courses.length)
      for (const course of diploma.courses) {
        expect(ar.publicHomeSamples.diplomas.courseNames[course], course).toBeTruthy()
        expect(en.publicHomeSamples.diplomas.courseNames[course], course).toBeTruthy()
      }
    }
    // No school class is left among the samples (TSK-112).
    expect(JSON.stringify(ar.publicHomeSamples.diplomas)).not.toMatch(/الصف (الأول|الرابع|السابع|العاشر)|الفصول|المرحلة/)
  })

  it('shows the news newest first, as samples, and opens the one that was chosen in full', async () => {
    renderWithProviders(<HomeNews />)
    const section = within(screen.getByTestId('home-news'))
    expect(section.getByText(samples.badge)).toBeInTheDocument()
    const days = SAMPLE_NEWS.map((item) => item.day)
    expect(days).toEqual([...days].sort().reverse())
    expect(section.getAllByRole('heading', { level: 3 }).map((title) => title.textContent)).toEqual(SAMPLE_NEWS.map((item) => samples.news.items[item.key].title))
    expect(screen.queryByText(samples.news.items.parents.body)).not.toBeInTheDocument()

    fireEvent.click(section.getByLabelText(`${samples.news.read}: ${samples.news.items.parents.title}`))
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText(samples.news.items.parents.body)).toBeInTheDocument()
    expect(dialog.getByText(samples.news.note)).toBeInTheDocument()
  })

  it('says it is a sample in English too', async () => {
    await i18n.changeLanguage('en')
    renderWithProviders(
      <>
        <HomeSampleDiplomas />
        <HomeNews />
      </>,
    )
    expect(screen.getAllByText(en.publicHomeSamples.badge)).toHaveLength(2)
    fireEvent.click(screen.getByLabelText(`${en.publicHomeSamples.diplomas.details}: ${en.publicHomeSamples.diplomas.items.arabic.title}`))
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText(en.publicHomeSamples.diplomas.note)).toBeInTheDocument()
    expect(dialog.getByText('4 courses')).toBeInTheDocument()
  })
})
