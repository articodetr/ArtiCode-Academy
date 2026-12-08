// UX-07 (D-R217/D-R218, TEST-397): the rows of a student file as a plan — the columns by their Arabic or English
// names, the mirrors of the server's rules, duplicates inside the file, dates and Arabic digits, generated usernames.
import { describe, expect, it } from 'vitest'
import { IMPORT_ROWS_MAX, createInputOf, dateValue, generatedUsernameFor, mapColumns, planImport, templateCsv } from './studentImport'

describe('studentImport (UX-07, TEST-397)', () => {
  it('finds the columns by their Arabic or English names, whatever the spelling details', () => {
    expect(mapColumns(['  الإسم ', 'البريد الإلكتروني', 'رقم_الطالب', 'تاريخ الميلاد', 'ملاحظات'])).toEqual({ fullName: 0, email: 1, studentNumber: 2, dateOfBirth: 3 })
    expect(mapColumns(['Student Name', 'E-mail', 'Username', 'Mobile'])).toEqual({ fullName: 0, email: 1, username: 2, phone: 3 })
    expect(planImport([['ملاحظات'], ['x']]).missingName).toBe(true)
  })

  it('turns Excel serials and typed days into calendar days', () => {
    expect(dateValue('38000')).toBe('2004-01-14')
    expect(dateValue('5/9/2012')).toBe('2012-09-05')
    expect(dateValue('2012/9/5')).toBe('2012-09-05')
    expect(dateValue('')).toBe('')
  })

  it('checks each row and marks every problem, the file’s own duplicates included', () => {
    const plan = planImport(
      [
        ['الاسم', 'البريد', 'الهاتف', 'رقم الطالب', 'تاريخ الميلاد'],
        ['سارة   علي', 'SARA@School.io', '+٩٦٦٥٠٠٠٠٠٠٠١', '١٠١', '2012-02-30'],
        ['', 'bad-mail', '0500', 'a b', ''],
        ['أحمد', 'sara@school.io', '', '101', ''],
      ],
      () => 'fixed',
    )
    expect(plan.rows.map((row) => row.line)).toEqual([2, 3, 4])
    expect(plan.rows[0]!.values).toMatchObject({ fullName: 'سارة علي', email: 'sara@school.io', phone: '+966500000001', studentNumber: '101' })
    expect(plan.rows[0]!.problems).toEqual(['date_invalid'])
    expect(plan.rows[1]!.problems).toEqual(['name_missing', 'email_invalid', 'phone_invalid', 'student_number_invalid'])
    expect(plan.rows[2]!.problems).toEqual(['duplicate_email', 'duplicate_student_number'])
  })

  it('gives a row without an e-mail or a username a generated username — its student number when that fits', () => {
    const plan = planImport([['الاسم', 'رقم الطالب'], ['سارة', 'A-12'], ['علي', ''], ['منى', '#1']], () => 'r4nd0m')
    expect(plan.rows.map((row) => [row.values.username, row.generatedUsername])).toEqual([
      ['s-a-12', true],
      ['student-r4nd0m', true],
      ['student-r4nd0m', true],
    ])
    // Two generated names alike in one file are the file's duplicate, not a server surprise.
    expect(plan.rows[2]!.problems).toContain('duplicate_username')
    expect(plan.rows[2]!.problems).toContain('student_number_invalid')
    expect(generatedUsernameFor('', () => 'x1')).toBe('student-x1')
  })

  it('keeps at most IMPORT_ROWS_MAX rows and says so', () => {
    const rows = [['الاسم'], ...Array.from({ length: IMPORT_ROWS_MAX + 2 }, (_, i) => [`طالب ${i}`])]
    const plan = planImport(rows, () => String(Math.random()).slice(2, 10))
    expect(plan.rows).toHaveLength(IMPORT_ROWS_MAX)
    expect(plan.truncated).toBe(true)
  })

  it('sends API-014 only the fields a row has, as a student', () => {
    const [full, bare] = planImport(
      [
        ['الاسم', 'البريد', 'الهاتف', 'رقم الطالب', 'تاريخ الميلاد'],
        ['سارة', 's@x.io', '+966500000001', '7', '38000'],
        ['علي', '', '', '', ''],
      ],
      () => 'abc123',
    ).rows
    expect(createInputOf(full!)).toEqual({ kind: 'student', fullName: 'سارة', email: 's@x.io', phone: '+966500000001', studentProfile: { studentNumber: '7', dateOfBirth: '2004-01-14' } })
    expect(createInputOf(bare!)).toEqual({ kind: 'student', fullName: 'علي', username: 'student-abc123' })
    expect(templateCsv({ fullName: 'الاسم', email: 'البريد', username: 'u', phone: 'p', studentNumber: 'n', dateOfBirth: 'd' })).toBe('﻿الاسم,البريد,u,p,n,d\n')
  })
})
