// MOD-21 — the audit vocabulary of the school (master doc 12.4): exactly one
// event per effective write; the metadata holds ids, counts and field names
// only — never a name, a text or a contact field.
export const SCHOOL_AUDIT_ACTIONS = {
  gradeCreated: 'school.grades.created',
  gradeUpdated: 'school.grades.updated',
  gradeMoved: 'school.grades.moved',
  gradeDeleted: 'school.grades.deleted',
  gradeSubjectAdded: 'school.grades.subject.added',
  sectionCreated: 'school.sections.created',
  sectionUpdated: 'school.sections.updated',
  sectionDeleted: 'school.sections.deleted',
  subjectAdded: 'school.subjects.added',
  subjectUpdated: 'school.subjects.updated',
  subjectTeacherChanged: 'school.subjects.teacher.changed',
  subjectRemoved: 'school.subjects.removed',
  studentsPlaced: 'school.students.placed',
  studentsTransferred: 'school.students.transferred',
  studentRemoved: 'school.students.removed',
  // TSK-097 (roadmap §4w): counts and ids only.
  yearClosed: 'school.year.closed',
  studentsPromoted: 'school.students.promoted',
  studentActivated: 'school.students.activated',
} as const;

export const SCHOOL_ENTITY_TYPES = {
  grade: 'school_grades',
  section: 'school_sections',
  sectionSubject: 'section_subjects',
} as const;
