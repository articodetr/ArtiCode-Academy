// The automatic notification events of MOD-12 (owner decision D-R80): fifteen
// events from the writes of MOD-06..MOD-11, in five categories — and since
// MOD-19 (D-R128) four enrollment events in a sixth automatic category,
// `enrollments`, one of them for the office (scope `staff`) — and since
// MOD-20 LRN-T06 (D-R146) one class event in the `lessons` category,
// `curriculum.lessons_published`, and its twin for a subject of a school
// section (MOD-21), `school.lessons_published`. The manual announcement (T05)
// carries its sender's own words instead of a template. The list lives here, in code — the database
// only checks the shape of a key. No framework imports: pure data and types,
// unit-tested in notifications.templates.spec.ts.
import type { LocalizedText } from '../authorization/localized-text.js';
import type { NotificationCategory } from '../generated/prisma/client.js';

/**
 * Frontend paths a notification points to (`data.link`): the page where the
 * recipient already sees the thing the event is about. The screens are the
 * collaborator's (MOD-12-T07); a path the frontend does not serve yet simply
 * opens its not-found page.
 */
export const NOTIFICATION_LINKS = {
  lessons: '/my-lessons',
  assignments: '/my-assignments',
  exams: '/my-exams',
  grades: '/my-grades',
  certificates: '/my-certificates',
  invoices: '/my-invoices',
  notifications: '/notifications',
  /** MOD-19: the learner's courses and requests, and the office's requests page. */
  courses: '/my-courses',
  enrollmentRequests: '/enrollment-requests',
  /** MOD-21: the learner's «My School» — their section, its subjects, lessons and exams. */
  mySchool: '/my-school',
  /** TSK-094: the learner's (and a guardian's) recitations, and the teacher's recitations to review. */
  myRecitations: '/my-recitations',
  recitations: '/recitations',
  /** TSK-098: the learner's (and a guardian's) diplomas. */
  myDiplomas: '/my-diplomas',
} as const;

/** The key and category of a manual announcement (T05). */
export const ANNOUNCEMENT_EVENT_KEY = 'announcement';
export const ANNOUNCEMENT_CATEGORY: NotificationCategory = 'announcements';

interface LessonEventParams {
  lessonId: string;
  classId: string;
  lessonTitle: LocalizedText;
  className: LocalizedText;
  startsAt: Date;
  /** The lesson's display zone (D-R41): the room's branch, else the academy. */
  timeZone: string;
}

/**
 * What each event needs to be worded. Texts stored as `{ ar, en?, tr? }` are
 * passed whole and picked per recipient; numbers arrive already formatted
 * (`formatNumber()`), dates as instants with the zone they are shown in.
 * Every `…Id` entry is copied into the notification's `data`.
 */
export interface NotificationEventParams {
  'lesson.cancelled': LessonEventParams;
  /**
   * The lesson as it stands after the change: its new start, its end
   * (`endsAt` — a lesson that only ends earlier or later is news too) and its
   * room, worded by its name in the reader's language, else by its code; null
   * when the lesson has no room.
   */
  'lesson.rescheduled': LessonEventParams & { endsAt: Date; room: { code: string; name: LocalizedText | null } | null };
  'attendance.absent': LessonEventParams;
  'assignment.published': { assignmentId: string; classId: string; title: LocalizedText; className: LocalizedText; dueAt: Date | null; timeZone: string };
  'submission.graded': { submissionId: string; assignmentId: string; classId: string; title: LocalizedText; score: string; maxScore: string };
  'submission.returned': { submissionId: string; assignmentId: string; classId: string; title: LocalizedText };
  'exam.scheduled': { examId: string; classId: string; title: LocalizedText; className: LocalizedText; scheduledAt: Date | null; timeZone: string };
  /** The student's own result; `score` only with `scored`. */
  'exam.results_published': { examId: string; classId: string; title: LocalizedText; result: 'scored' | 'absent' | 'excused'; score: string | null; maxScore: string };
  'grades.finalized': { classId: string; className: LocalizedText; percent: string; bandLabel: LocalizedText; bandLetter: string | null };
  'certificate.issued': { certificateId: string; serial: string; courseName: LocalizedText };
  'certificate.revoked': { certificateId: string; serial: string; courseName: LocalizedText };
  /** `firstDueOn` is a calendar day `YYYY-MM-DD`. */
  'invoice.issued': { invoiceId: string; number: string; total: string; currency: string; firstDueOn: string | null };
  'invoice.cancelled': { invoiceId: string; number: string };
  'payment.recorded': { paymentId: string; invoiceId: string; receiptNumber: string; invoiceNumber: string; amount: string; currency: string };
  'payment.reversed': { paymentId: string; invoiceId: string; receiptNumber: string; invoiceNumber: string };
  /**
   * MOD-19 (D-R128). A request for a paid course: the class by name and the
   * invoice that prices it — no `classId`, because the pending enrollment is
   * not one the «my …» pages show (the class rule of `notifyStudents()`).
   */
  'enrollment.requested': {
    enrollmentId: string;
    invoiceId: string;
    courseName: LocalizedText;
    className: LocalizedText;
    number: string;
    total: string;
    currency: string;
    firstDueOn: string | null;
  };
  /** The office side of a new request (scope `staff`): who asked, for which class — never an amount. */
  'enrollment.request_received': { enrollmentId: string; studentName: string; courseName: LocalizedText; className: LocalizedText };
  /** A free self-service enrollment, or an approved request: the enrollment is active (it carries `classId`). */
  'enrollment.activated': { enrollmentId: string; classId: string; courseName: LocalizedText; className: LocalizedText };
  /** A rejected request — never the reason (it is on the student's own requests page). */
  'enrollment.rejected': { enrollmentId: string; courseName: LocalizedText; className: LocalizedText };
  /**
   * MOD-20 LRN-T06 (D-R146): one curriculum write (API-227) made `count` (≥ 1)
   * lessons of the course newly published — told to every `open` or
   * `running` class of the course. No `classId`: the course is what the
   * learner opens in «My courses».
   */
  'curriculum.lessons_published': { courseId: string; courseName: LocalizedText; count: number };
  /** MOD-21: the same for the hidden course of a school subject — it opens «My School». */
  'school.lessons_published': { courseId: string; courseName: LocalizedText; count: number };
  /**
   * TSK-094 (scope `teacher`): a learner sent a recitation of a lesson — told
   * to the teachers of the class it was sent in. Never the recording.
   */
  'recitation.submitted': { recitationId: string; classId: string; studentName: string; lessonTitle: LocalizedText; className: LocalizedText };
  /** TSK-094: the teacher rated the recitation — never the rating or the comment (they are on the learner's page). */
  'recitation.reviewed': { recitationId: string; classId: string; lessonTitle: LocalizedText };
  /** TSK-094: the teacher returned the recitation to be recorded again — never the comment. */
  'recitation.returned': { recitationId: string; classId: string; lessonTitle: LocalizedText };
  /**
   * TSK-097 (D-R225): the year closed and the student moved up — waiting for the office to activate them. The
   * amount due (the grade's fee plan) rides in the in-app body only; `total` is null for a free grade.
   */
  'school.promoted': { gradeName: LocalizedText; sectionName: LocalizedText; total: string | null; currency: string | null };
  /** TSK-097: the office activated the waiting student — the new grade's subjects now show in «My School». */
  'school.activated': { gradeName: LocalizedText; sectionName: LocalizedText };
  /** TSK-098 (D-R231): a request for a paid diploma — the invoice that prices it; active after payment and approval. */
  'diploma.requested': { diplomaEnrollmentId: string; diplomaName: LocalizedText; total: string; currency: string };
  /** TSK-098: the diploma enrollment is active — its courses show in «My diplomas». */
  'diploma.activated': { diplomaEnrollmentId: string; diplomaName: LocalizedText };
  /** TSK-098: a declined request — never the reason (it is on the learner's page). */
  'diploma.rejected': { diplomaEnrollmentId: string; diplomaName: LocalizedText };
}

export type NotificationEventKey = keyof NotificationEventParams;

/**
 * `class`: one notification per recipient — the active students of the class
 * and their guardians, a guardian's copy naming their children in it.
 * `student`: one notification per (recipient × student) — the student and
 * their guardians (D-R81).
 * `staff`: one notification per holder of the event's permission key — the
 * office that has to act (MOD-19, D-R128 refines D-R81 for this one event).
 * `teacher`: one notification per teacher of the class named by `classId`
 * (TSK-094) — active, not soft-deleted accounts, never the actor.
 */
export type NotificationScope = 'class' | 'student' | 'staff' | 'teacher';

interface EventDefinition {
  category: NotificationCategory;
  scope: NotificationScope;
  link: string;
}

export const NOTIFICATION_EVENTS = {
  'lesson.cancelled': { category: 'lessons', scope: 'class', link: NOTIFICATION_LINKS.lessons },
  'lesson.rescheduled': { category: 'lessons', scope: 'class', link: NOTIFICATION_LINKS.lessons },
  'attendance.absent': { category: 'lessons', scope: 'student', link: NOTIFICATION_LINKS.lessons },
  'assignment.published': { category: 'assignments', scope: 'class', link: NOTIFICATION_LINKS.assignments },
  'submission.graded': { category: 'assignments', scope: 'student', link: NOTIFICATION_LINKS.assignments },
  'submission.returned': { category: 'assignments', scope: 'student', link: NOTIFICATION_LINKS.assignments },
  'exam.scheduled': { category: 'exams', scope: 'class', link: NOTIFICATION_LINKS.exams },
  'exam.results_published': { category: 'exams', scope: 'student', link: NOTIFICATION_LINKS.exams },
  'grades.finalized': { category: 'grades', scope: 'student', link: NOTIFICATION_LINKS.grades },
  'certificate.issued': { category: 'grades', scope: 'student', link: NOTIFICATION_LINKS.certificates },
  'certificate.revoked': { category: 'grades', scope: 'student', link: NOTIFICATION_LINKS.certificates },
  'invoice.issued': { category: 'finance', scope: 'student', link: NOTIFICATION_LINKS.invoices },
  'invoice.cancelled': { category: 'finance', scope: 'student', link: NOTIFICATION_LINKS.invoices },
  'payment.recorded': { category: 'finance', scope: 'student', link: NOTIFICATION_LINKS.invoices },
  'payment.reversed': { category: 'finance', scope: 'student', link: NOTIFICATION_LINKS.invoices },
  'enrollment.requested': { category: 'enrollments', scope: 'student', link: NOTIFICATION_LINKS.courses },
  'enrollment.request_received': { category: 'enrollments', scope: 'staff', link: NOTIFICATION_LINKS.enrollmentRequests },
  'enrollment.activated': { category: 'enrollments', scope: 'student', link: NOTIFICATION_LINKS.courses },
  'enrollment.rejected': { category: 'enrollments', scope: 'student', link: NOTIFICATION_LINKS.courses },
  'curriculum.lessons_published': { category: 'lessons', scope: 'class', link: NOTIFICATION_LINKS.courses },
  'school.lessons_published': { category: 'lessons', scope: 'class', link: NOTIFICATION_LINKS.mySchool },
  'recitation.submitted': { category: 'lessons', scope: 'teacher', link: NOTIFICATION_LINKS.recitations },
  'recitation.reviewed': { category: 'lessons', scope: 'student', link: NOTIFICATION_LINKS.myRecitations },
  'recitation.returned': { category: 'lessons', scope: 'student', link: NOTIFICATION_LINKS.myRecitations },
  'school.promoted': { category: 'enrollments', scope: 'student', link: NOTIFICATION_LINKS.mySchool },
  'school.activated': { category: 'enrollments', scope: 'student', link: NOTIFICATION_LINKS.mySchool },
  'diploma.requested': { category: 'enrollments', scope: 'student', link: NOTIFICATION_LINKS.myDiplomas },
  'diploma.activated': { category: 'enrollments', scope: 'student', link: NOTIFICATION_LINKS.myDiplomas },
  'diploma.rejected': { category: 'enrollments', scope: 'student', link: NOTIFICATION_LINKS.myDiplomas },
} as const satisfies Record<NotificationEventKey, EventDefinition>;

export const NOTIFICATION_EVENT_KEYS = Object.keys(NOTIFICATION_EVENTS) as NotificationEventKey[];

export type ClassEventKey = { [K in NotificationEventKey]: (typeof NOTIFICATION_EVENTS)[K]['scope'] extends 'class' ? K : never }[NotificationEventKey];
export type StaffEventKey = { [K in NotificationEventKey]: (typeof NOTIFICATION_EVENTS)[K]['scope'] extends 'staff' ? K : never }[NotificationEventKey];
export type TeacherEventKey = { [K in NotificationEventKey]: (typeof NOTIFICATION_EVENTS)[K]['scope'] extends 'teacher' ? K : never }[NotificationEventKey];
export type StudentEventKey = Exclude<NotificationEventKey, ClassEventKey | StaffEventKey | TeacherEventKey>;

/** The permission whose holders receive a `staff` event (MOD-19): the key that acts on it. */
export const STAFF_EVENT_PERMISSIONS: Readonly<Record<StaffEventKey, string>> = { 'enrollment.request_received': 'enrollments.manage' };

/** The seven categories in the order the settings screen lists them (the declared order of the enum; `enrollments` since MOD-19). */
export const NOTIFICATION_CATEGORIES: readonly NotificationCategory[] = ['lessons', 'assignments', 'exams', 'grades', 'finance', 'announcements', 'enrollments'];

/**
 * `data` of a notification: the frontend path and the ids of the event —
 * never a name, a score, an amount or a text (D-R83). `studentIds` names the
 * children a guardian's copy of a class event is about when there are several
 * (a single student is the row's own `student_user_id`).
 */
export function notificationData(key: NotificationEventKey, params: object, studentIds: readonly string[] = []): Record<string, string | string[]> {
  const data: Record<string, string | string[]> = { link: NOTIFICATION_EVENTS[key].link };
  for (const [name, value] of Object.entries(params)) {
    if (name.endsWith('Id') && typeof value === 'string') data[name] = value;
  }
  if (studentIds.length > 1) data['studentIds'] = [...studentIds];
  return data;
}
