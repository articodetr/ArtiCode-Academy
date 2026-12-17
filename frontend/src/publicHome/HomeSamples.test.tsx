// TEST-412 (TSK-100) — the sample classes and the sample news of the public home page: what a card and its window show,
// and that both always say they are samples.
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import i18n from '../i18n'
import { ar } from '../i18n/ar'
import { en } from '../i18n/en'
import { renderWithProviders } from '../test/render'
import { HomeNews } from './HomeNews'
import { HomeSchoolClasses } from './HomeSchoolClasses'
import { SAMPLE_CLASSES, SAMPLE_NEWS } from './homeSamples'

const samples = ar.publicHomeSamples

describe('the samples of the home page', () => {
  afterEach(async () => {
    await i18n.changeLanguage('ar')
  })

  it('shows the classes as samples and opens one with its days, time, places and subjects', async () => {
    renderWithProviders(<HomeSchoolClasses />)
    const section = within(screen.getByTestId('home-classes'))
    expect(section.getByRole('heading', { level: 2 })).toHaveTextContent(samples.classes.title)
    expect(section.getByText(samples.badge)).toBeInTheDocument()
    expect(section.getAllByRole('listitem')).toHaveLength(SAMPLE_CLASSES.length)

    const { title, stage, days, time } = samples.classes.items.seventh
    fireEvent.click(section.getByLabelText(`${samples.classes.details}: ${title}`))
    const dialog = within(await screen.findByRole('dialog'))
    for (const text of [title, stage, days, time, 'حتى 25 طالبًا', samples.classes.note]) expect(dialog.getByText(text), text).toBeInTheDocument()
    // The order of a time range does not turn round in the Arabic page.
    expect(dialog.getByText(time)).toHaveAttribute('dir', 'ltr')
    const subjects = SAMPLE_CLASSES.find((item) => item.key === 'seventh')!.subjects
    expect(dialog.getAllByRole('listitem').map((item) => item.textContent)).toEqual(subjects.map((subject) => samples.classes.subjectNames[subject]))

    fireEvent.click(dialog.getByText(samples.close).closest('button')!)
    // jsdom runs no closing animation to its end: the window has left once it carries the leave class or is gone.
    await waitFor(() => expect(screen.queryByRole('dialog')?.className ?? 'ant-zoom-leave').toContain('ant-zoom-leave'))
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
        <HomeSchoolClasses />
        <HomeNews />
      </>,
    )
    expect(screen.getAllByText(en.publicHomeSamples.badge)).toHaveLength(2)
    fireEvent.click(screen.getByLabelText(`${en.publicHomeSamples.classes.details}: ${en.publicHomeSamples.classes.items.first.title}`))
    expect(within(await screen.findByRole('dialog')).getByText(en.publicHomeSamples.classes.note)).toBeInTheDocument()
  })
})
