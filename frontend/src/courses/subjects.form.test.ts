// PORTAL-04 — the school subjects' form helpers (a mirror of levels.form.test.ts) and the course form's subject choices.
import { describe, expect, it } from 'vitest'
import { THREE_SUBJECTS, makeSubject } from '../test/subjects'
import { buildCreateSubjectInput, moveSubject, planSubjectPatch, subjectChoicesFor, subjectFormValuesOf, subjectUses } from './subjects.form'

describe('subject form helpers (PORTAL-04)', () => {
  it('builds the create body from what was filled in only; isActive travels only to create an inactive subject', () => {
    // No code: the server generates it (MOD-21).
    expect(buildCreateSubjectInput({ name: ' الرياضيات ', description: '  ', isActive: true })).toEqual({ name: { ar: 'الرياضيات' } })
    expect(buildCreateSubjectInput({ name: 'الفنون', description: ' رسم ', isActive: false })).toEqual({ name: { ar: 'الفنون' }, description: { ar: 'رسم' }, isActive: false })
  })

  it('sends no PATCH without a difference, and only the changed fields otherwise (keeping the other languages)', () => {
    const subject = makeSubject({ name: { ar: 'البرمجة', en: 'Programming', tr: 'Programlama' } })
    expect(planSubjectPatch(subject, subjectFormValuesOf(subject))).toBeNull()
    expect(planSubjectPatch(subject, { ...subjectFormValuesOf(subject), name: 'البرمجة ' })).toBeNull()
    expect(planSubjectPatch(subject, { ...subjectFormValuesOf(subject), name: 'الحاسوب', isActive: false })).toEqual({
      name: { ar: 'الحاسوب', en: 'Programming', tr: 'Programlama' },
      isActive: false,
    })
    const described = makeSubject({ description: { ar: 'وصف', en: 'About' } })
    expect(planSubjectPatch(described, { ...subjectFormValuesOf(described), description: 'وصف جديد' })).toEqual({ description: { ar: 'وصف جديد', en: 'About' } })
    expect(planSubjectPatch(described, { ...subjectFormValuesOf(described), description: ' ' })).toEqual({ description: null })
  })

  it('counts the courses and the school sections that use a subject', () => {
    expect(subjectUses({ courseCount: 2, sectionCount: 3 })).toBe(5)
    expect(subjectUses({ courseCount: null, sectionCount: null })).toBe(0)
  })

  it('moves one subject up or down as a full permutation, and refuses the edges', () => {
    const subjects = THREE_SUBJECTS()
    const ids = subjects.map((subject) => subject.id)
    expect(moveSubject(subjects, 0, 1)).toEqual([ids[1], ids[0], ids[2]])
    expect(moveSubject(subjects, 2, -1)).toEqual([ids[0], ids[2], ids[1]])
    expect(moveSubject(subjects, 0, -1)).toBeNull()
    expect(moveSubject(subjects, 2, 1)).toBeNull()
  })

  it('offers the subjects read, plus the course’s own subject when the list lacks it — never twice', () => {
    const subjects = THREE_SUBJECTS()
    expect(subjectChoicesFor(subjects, null).map((choice) => choice.id)).toEqual(subjects.map((subject) => subject.id))
    expect(subjectChoicesFor(subjects, { id: subjects[1]!.id, code: 'MATH', name: { ar: 'الرياضيات' } })).toHaveLength(3)
    const hidden = { id: 'hidden', code: 'OLD', name: { ar: 'قديمة' } }
    expect(subjectChoicesFor([], hidden)).toEqual([hidden])
    expect(subjectChoicesFor(subjects, hidden).at(-1)).toEqual(hidden)
  })
})
