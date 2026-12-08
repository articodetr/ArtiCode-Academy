// UX-07 (D-R216..D-R218, TEST-397): «أنشئ مدرستك» on «الفصول الدراسية» — the step the overview says is next, each
// step's way to its form, the folded panel of a school that is set up — and the student import from a file: the
// preview with each row's problem, the accounts created one by one, placed in the section, and the rows the server
// refused listed with their reason.
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { SchoolOverview } from '../api/school'
import { ar } from '../i18n/ar'
import { SchoolPage } from '../pages/SchoolPage'
import { jsonResponse, mockFetch } from '../test/http'
import { LocationProbe } from '../test/LocationProbe'
import { makeAuth, makeUser, renderWithProviders } from '../test/render'
import { GRADE_ID, SCHOOL_ADMIN_PERMISSIONS, SECTION_ID, makeSectionDetail } from '../test/school'
import { ImportStudentsModal } from './ImportStudentsModal'
import { setupStateOf } from './schoolSetup'

const s = ar.school
const gradeRef = { id: GRADE_ID, name: { ar: 'الصف الأول' }, isActive: true }
const sectionRef = { id: SECTION_ID, name: { ar: 'الشعبة أ' }, isActive: true, grade: gradeRef }
const gap = <T,>(count: number, first: T | null = null) => ({ count, first })

function overview(overrides: Partial<SchoolOverview> = {}, setup: Partial<SchoolOverview['setup']> = {}): SchoolOverview {
  return {
    grades: 1,
    activeGrades: 1,
    sections: 1,
    activeSections: 1,
    students: 0,
    teachers: 1,
    subjects: 3,
    setup: {
      gradesWithoutSections: gap(0),
      sectionsWithoutSubjects: gap(0),
      subjectsWithoutTeacher: gap(0),
      sectionsWithoutStudents: gap(1, sectionRef),
      sectionSubjects: 2,
      ...setup,
    },
    ...overrides,
  }
}

interface Call {
  method: string
  path: string
  body: unknown
}

function mockApi(answer: (method: string, path: string, body: unknown) => Response | unknown) {
  const calls: Call[] = []
  mockFetch((url, init) => {
    const path = new URL(url, 'http://localhost').pathname
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ method, path, body })
    const value = answer(method, path, body)
    if (value === undefined) return jsonResponse(404, { statusCode: 404, message: `no answer for ${method} ${path}` })
    return value instanceof Response ? value : jsonResponse(200, value)
  })
  return calls
}

const admin = (permissions = [...SCHOOL_ADMIN_PERMISSIONS, 'users.create', 'users.read']) => makeAuth({ user: makeUser({ permissions }) })

function renderSchool(data: SchoolOverview, permissions?: string[]) {
  const calls = mockApi((_method, path) => {
    if (path === '/api/school/overview') return data
    if (path === '/api/school/grades') return { items: [] }
    return undefined
  })
  renderWithProviders(<SchoolPage />, {
    auth: admin(permissions),
    route: '/school',
    routes: { '/school/grades/:gradeId': <LocationProbe />, '/school/sections/:sectionId': <LocationProbe /> },
  })
  return calls
}

describe('setupStateOf (UX-07, TEST-397)', () => {
  it('finds the first step the active structure still lacks', () => {
    expect(setupStateOf(overview({ activeGrades: 0, grades: 0, activeSections: 0 })).current).toBe('grades')
    expect(setupStateOf(overview({}, { gradesWithoutSections: gap(2, gradeRef) })).current).toBe('sections')
    expect(setupStateOf(overview({}, { sectionSubjects: 0 })).current).toBe('subjects')
    expect(setupStateOf(overview({}, { subjectsWithoutTeacher: gap(3, sectionRef) })).current).toBe('teachers')
    expect(setupStateOf(overview()).current).toBe('students')
    expect(setupStateOf(overview({ students: 4 }, { sectionsWithoutStudents: gap(0) })).current).toBeNull()
  })
})

describe('«أنشئ مدرستك» (UX-07, TEST-397)', () => {
  it('starts a new school at its first grade, from the panel itself', async () => {
    renderSchool(overview({ grades: 0, activeGrades: 0, sections: 0, activeSections: 0 }, { sectionSubjects: 0 }))
    const step = await screen.findByTestId('setup-step-grades')
    expect(within(screen.getByTestId('school-setup')).getByText(s.setup.progress.replace('{{done}}', '0').replace('{{total}}', '5'))).toBeInTheDocument()
    fireEvent.click(within(step).getByText(s.grades.add).closest('button')!)
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  it('leads to the first grade without sections, and names how many are left', async () => {
    renderSchool(overview({}, { gradesWithoutSections: gap(2, gradeRef) }))
    const step = await screen.findByTestId('setup-step-sections')
    expect(within(step).getByText(/باقٍ: 2/)).toBeInTheDocument()
    fireEvent.click(within(step).getByText(s.setup.actions.sections.replace('{{name}}', 'الصف الأول')).closest('button')!)
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(`/school/grades/${GRADE_ID}`))
  })

  it('offers the subjects list first when it is empty, then the section that lacks subjects', async () => {
    renderSchool(overview({ subjects: 0 }, { sectionSubjects: 0, sectionsWithoutSubjects: gap(1, sectionRef) }))
    const step = await screen.findByTestId('setup-step-subjects')
    fireEvent.click(within(step).getByText(s.setup.actions.subjectsList).closest('button')!)
    await waitFor(() => expect(screen.getByRole('tab', { name: s.tabs.subjects })).toHaveAttribute('aria-selected', 'true'))
  })

  it('opens the teachers of the first section with a subject left without one', async () => {
    renderSchool(overview({}, { subjectsWithoutTeacher: gap(1, sectionRef) }))
    const step = await screen.findByTestId('setup-step-teachers')
    fireEvent.click(within(step).getByText(s.setup.actions.teachers.replace('{{name}}', 'الصف الأول — الشعبة أ')).closest('button')!)
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(`/school/sections/${SECTION_ID}`))
  })

  it('offers the file import for the first empty section only to who may create accounts', async () => {
    renderSchool(overview())
    const step = await screen.findByTestId('setup-step-students')
    expect(within(step).getByText(s.setup.actions.import.replace('{{name}}', 'الصف الأول — الشعبة أ'))).toBeInTheDocument()
    fireEvent.click(within(step).getByText(s.setup.actions.import.replace('{{name}}', 'الصف الأول — الشعبة أ')).closest('button')!)
    expect(await screen.findByText(s.import.title.replace('{{name}}', 'الصف الأول — الشعبة أ'))).toBeInTheDocument()
  })

  it('hides the import without `users.create`, keeping the way to the section', async () => {
    renderSchool(overview(), SCHOOL_ADMIN_PERMISSIONS)
    const step = await screen.findByTestId('setup-step-students')
    expect(within(step).queryByText(s.setup.actions.import.replace('{{name}}', 'الصف الأول — الشعبة أ'))).not.toBeInTheDocument()
    expect(within(step).getByText(s.setup.actions.students)).toBeInTheDocument()
  })

  it('folds into one button once the school is set up, and opens again from it', async () => {
    renderSchool(overview({ students: 5 }, { sectionsWithoutStudents: gap(0) }))
    const reopen = await screen.findByText(s.setup.reopen)
    expect(screen.queryByTestId('school-setup')).not.toBeInTheDocument()
    fireEvent.click(reopen.closest('button')!)
    expect(await screen.findByText(s.setup.complete)).toBeInTheDocument()
  })
})

describe('importing students from a file (UX-07, TEST-397)', () => {
  const csv = (text: string) => new File([`﻿${text}`], 'students.csv', { type: 'text/csv' })

  async function choose(file: File) {
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [file] } })
    return screen.findByTestId('import-preview')
  }

  it('previews each row with its problem, creates the valid ones as students, places them, and lists the refusals', async () => {
    let created = 0
    const calls = mockApi((method, path, body) => {
      if (method === 'POST' && path === '/api/users') {
        const input = body as { email?: string }
        if (input.email === 'taken@x.io') return jsonResponse(409, { statusCode: 409, code: 'email_in_use', message: 'email_in_use' })
        created += 1
        return jsonResponse(201, { id: `new-${created}` })
      }
      if (method === 'POST' && path === `/api/school/sections/${SECTION_ID}/students`) return makeSectionDetail()
      return undefined
    })
    let imported: unknown = 'not yet'
    renderWithProviders(<ImportStudentsModal section={sectionRef} onClose={() => {}} onImported={(next) => (imported = next)} />, { auth: admin() })

    const preview = await choose(csv('الاسم,البريد,رقم الطالب\nسارة,sara@x.io,1\n,bad,2\nعلي,taken@x.io,3\nمنى,,4\n'))
    expect(within(preview).getByText('جاهز للاستيراد: 3 — فيه مشكلة: 1')).toBeInTheDocument()
    expect(within(preview).getByText(s.import.problems.name_missing)).toBeInTheDocument()
    expect(within(preview).getByText(s.import.problems.email_invalid)).toBeInTheDocument()
    // A row without an e-mail gets its student number as a username.
    expect(within(preview).getByText('s-4')).toBeInTheDocument()
    expect(calls.filter((call) => call.method !== 'GET')).toEqual([])

    fireEvent.click(screen.getByText(s.import.submit.replace('{{n}}', '3')).closest('button')!)
    expect(await screen.findByText(s.import.result.replace('{{created}}', '2').replace('{{placed}}', '2'))).toBeInTheDocument()
    const creates = calls.filter((call) => call.method === 'POST' && call.path === '/api/users').map((call) => call.body)
    expect(creates).toHaveLength(3)
    expect(creates).toContainEqual({ kind: 'student', fullName: 'سارة', email: 'sara@x.io', studentProfile: { studentNumber: '1' } })
    expect(creates).toContainEqual({ kind: 'student', fullName: 'منى', username: 's-4', studentProfile: { studentNumber: '4' } })
    const placements = calls.filter((call) => call.path === `/api/school/sections/${SECTION_ID}/students`)
    expect(placements).toHaveLength(1)
    expect((placements[0]!.body as { studentIds: string[] }).studentIds.sort()).toEqual(['new-1', 'new-2'])
    // The refused row: its line, its name and the server's reason.
    expect(screen.getByText('علي')).toBeInTheDocument()
    expect(screen.getByText(ar.users.errors.email_in_use)).toBeInTheDocument()
    expect(imported).toEqual(makeSectionDetail())
  })

  it('refuses a file without a name column, and a file that is no workbook, before anything is sent', async () => {
    const calls = mockApi(() => undefined)
    renderWithProviders(<ImportStudentsModal section={sectionRef} onClose={() => {}} onImported={() => {}} />, { auth: admin() })
    // The upload replaces its input after every pick: look it up each time.
    const input = () => document.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input(), { target: { files: [csv('البريد\na@x.io\n')] } })
    expect(await screen.findByText(s.import.missingName)).toBeInTheDocument()
    // A file that only claims to be a workbook (the picker already hides an old .xls).
    fireEvent.change(input(), { target: { files: [new File(['not a zip'], 'old.xlsx')] } })
    expect(await screen.findByText(s.import.fileErrors.unsupported)).toBeInTheDocument()
    expect(screen.getByText(s.import.submit.replace('{{n}}', '0')).closest('button')).toBeDisabled()
    expect(calls).toEqual([])
  })
})
