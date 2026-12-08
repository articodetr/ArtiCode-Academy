// UX-07 (D-R216..D-R218): the pure rules of importing students from a file into a section. The first row names the
// columns (Arabic or English, see COLUMN_NAMES); every other row is one student. A row is checked here against the
// mirrors of the server's rules (backend/src/users/users.dto.ts — CreateUserDto) before anything is sent, and the
// preview shows each problem; the server stays the authority and may still refuse a row (an e-mail already in use).
// A row without an e-mail and a username gets a generated username, because an account needs one of the two.
import type { CreateUserInput } from '../api/users'
import { E164_PATTERN, EMAIL_MAX_LENGTH, REFERENCE_NUMBER_PATTERN, isCalendarDate, isValidUsername } from '../users/users.validation'

export const IMPORT_FIELDS = ['fullName', 'email', 'username', 'phone', 'studentNumber', 'dateOfBirth'] as const
export type ImportField = (typeof IMPORT_FIELDS)[number]

/** The most students one file may add (the preview stays readable, and a mistake stays small). */
export const IMPORT_ROWS_MAX = 1000

/** The names a header cell may carry for each field, compared after `normalizeHeader()`. */
const COLUMN_NAMES: Record<ImportField, readonly string[]> = {
  fullName: ['الاسم', 'الاسم الكامل', 'اسم الطالب', 'الاسم الرباعي', 'الاسم الثلاثي', 'name', 'full name', 'student name'],
  email: ['البريد', 'البريد الالكتروني', 'الايميل', 'email', 'e-mail', 'mail'],
  username: ['اسم المستخدم', 'username', 'user name', 'login'],
  phone: ['الهاتف', 'الجوال', 'رقم الهاتف', 'رقم الجوال', 'phone', 'mobile', 'phone number'],
  studentNumber: ['رقم الطالب', 'الرقم', 'الرقم الاكاديمي', 'رقم القيد', 'student number', 'number', 'student id'],
  dateOfBirth: ['تاريخ الميلاد', 'الميلاد', 'date of birth', 'birth date', 'birthdate', 'dob'],
}

/** Case, spaces, underscores, Arabic tatweel and alef/yeh/teh-marbuta forms do not matter in a header. */
export function normalizeHeader(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[ـ_\-.:*]/g, ' ')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
}

const NORMALIZED_NAMES = Object.fromEntries(
  IMPORT_FIELDS.map((field) => [field, new Set(COLUMN_NAMES[field].map(normalizeHeader))]),
) as Record<ImportField, Set<string>>

/** Which column holds each field (the first match wins); a field the header does not name is absent. */
export function mapColumns(header: readonly string[]): Partial<Record<ImportField, number>> {
  const columns: Partial<Record<ImportField, number>> = {}
  header.forEach((cell, index) => {
    const name = normalizeHeader(cell)
    const field = IMPORT_FIELDS.find((candidate) => NORMALIZED_NAMES[candidate].has(name))
    if (field && columns[field] === undefined) columns[field] = index
  })
  return columns
}

export type RowProblem =
  | 'name_missing'
  | 'name_length'
  | 'email_invalid'
  | 'username_invalid'
  | 'phone_invalid'
  | 'student_number_invalid'
  | 'date_invalid'
  | 'duplicate_email'
  | 'duplicate_username'
  | 'duplicate_student_number'

export interface ImportRow {
  /** The row's number in the file, the header being row 1 — what the admin finds in Excel. */
  line: number
  values: Record<ImportField, string>
  /** True when the username was generated because the row had neither an e-mail nor a username. */
  generatedUsername: boolean
  problems: RowProblem[]
}

export interface ImportPlan {
  columns: Partial<Record<ImportField, number>>
  rows: ImportRow[]
  /** The file has no column the name could come from: nothing can be imported. */
  missingName: boolean
  /** More rows than IMPORT_ROWS_MAX: only the first ones are kept. */
  truncated: boolean
}

/** An Excel date serial (days since 1899-12-30) as `YYYY-MM-DD`; a typed day stays as typed (d/m/y becomes y-m-d). */
export function dateValue(raw: string): string {
  const value = raw.trim()
  if (value === '') return ''
  if (/^\d{4,5}(\.\d+)?$/.test(value)) {
    const serial = Math.floor(Number(value))
    if (serial > 0 && serial < 80_000) return new Date(Date.UTC(1899, 11, 30) + serial * 86_400_000).toISOString().slice(0, 10)
  }
  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value)
  if (dmy) return `${dmy[3]}-${dmy[2]!.padStart(2, '0')}-${dmy[1]!.padStart(2, '0')}`
  const ymd = /^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/.exec(value)
  if (ymd) return `${ymd[1]}-${ymd[2]!.padStart(2, '0')}-${ymd[3]!.padStart(2, '0')}`
  return value
}

/** Arabic-Indic and Persian digits as ASCII digits — a phone or a number typed on an Arabic keyboard. */
export function asciiDigits(value: string): string {
  return value.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** A username for a row without an e-mail or a username: its student number when that is a valid username, else random. */
export function generatedUsernameFor(studentNumber: string, random: () => string): string {
  const fromNumber = `s-${studentNumber.toLowerCase()}`
  return studentNumber !== '' && isValidUsername(fromNumber) ? fromNumber : `student-${random()}`
}

export function randomSuffix(): string {
  const bytes = new Uint8Array(4)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (byte) => byte.toString(36).padStart(2, '0')).join('').slice(0, 8)
}

/** The rows of a file (its header first) as a plan: values, problems, and the columns that were found. */
export function planImport(sheet: readonly (readonly string[])[], random: () => string = randomSuffix): ImportPlan {
  const [header = [], ...body] = sheet
  const columns = mapColumns(header)
  const truncated = body.length > IMPORT_ROWS_MAX
  const kept = body.slice(0, IMPORT_ROWS_MAX)
  const cell = (row: readonly string[], field: ImportField) => {
    const index = columns[field]
    return index === undefined ? '' : (row[index] ?? '').trim()
  }
  const rows: ImportRow[] = kept.map((row, index) => {
    const studentNumber = asciiDigits(cell(row, 'studentNumber'))
    const email = cell(row, 'email').toLowerCase()
    let username = cell(row, 'username').toLowerCase()
    const generatedUsername = email === '' && username === ''
    if (generatedUsername) username = generatedUsernameFor(studentNumber, random)
    const values: Record<ImportField, string> = {
      fullName: cell(row, 'fullName').replace(/\s+/g, ' '),
      email,
      username,
      phone: asciiDigits(cell(row, 'phone')).replace(/[\s()-]/g, ''),
      studentNumber,
      dateOfBirth: dateValue(asciiDigits(cell(row, 'dateOfBirth'))),
    }
    const problems: RowProblem[] = []
    if (values.fullName === '') problems.push('name_missing')
    else if (values.fullName.length < 2 || values.fullName.length > 200) problems.push('name_length')
    if (values.email !== '' && (values.email.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(values.email))) problems.push('email_invalid')
    if (!generatedUsername && values.username !== '' && !isValidUsername(values.username)) problems.push('username_invalid')
    if (values.phone !== '' && !E164_PATTERN.test(values.phone)) problems.push('phone_invalid')
    if (values.studentNumber !== '' && !REFERENCE_NUMBER_PATTERN.test(values.studentNumber)) problems.push('student_number_invalid')
    if (values.dateOfBirth !== '' && !isCalendarDate(values.dateOfBirth)) problems.push('date_invalid')
    return { line: index + 2, values, generatedUsername, problems }
  })
  // The same e-mail, username or student number twice in the file: every copy after the first is refused.
  for (const [field, problem] of [
    ['email', 'duplicate_email'],
    ['username', 'duplicate_username'],
    ['studentNumber', 'duplicate_student_number'],
  ] as const) {
    const seen = new Set<string>()
    for (const row of rows) {
      const value = row.values[field]
      if (value === '') continue
      if (seen.has(value)) row.problems.push(problem)
      else seen.add(value)
    }
  }
  return { columns, rows, missingName: columns.fullName === undefined, truncated }
}

/** The body of API-014 for one valid row: a student, with only the fields the row has. */
export function createInputOf(row: ImportRow): CreateUserInput {
  const { fullName, email, username, phone, studentNumber, dateOfBirth } = row.values
  const profile = { ...(studentNumber ? { studentNumber } : {}), ...(dateOfBirth ? { dateOfBirth } : {}) }
  return {
    kind: 'student',
    fullName,
    ...(email ? { email } : {}),
    ...(username ? { username } : {}),
    ...(phone ? { phone } : {}),
    ...(Object.keys(profile).length > 0 ? { studentProfile: profile } : {}),
  }
}

/** A CSV the admin can download and fill in: the header row alone (with a BOM, so Excel reads the Arabic). */
export function templateCsv(names: Record<ImportField, string>): string {
  const header = IMPORT_FIELDS.map((field) => names[field])
  return `﻿${header.join(',')}\n`
}
