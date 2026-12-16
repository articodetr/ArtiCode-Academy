import type { ReactNode } from 'react'
import { createBrowserRouter, Navigate, RouterProvider, useLocation } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { VerifyEmailPage } from '../account/VerifyEmailPage'
import { ForgotPasswordPage } from '../account/ForgotPasswordPage'
import { InvitationPage } from '../account/InvitationPage'
import { ResetPasswordPage } from '../account/ResetPasswordPage'
import { RequireAccess, RequireAuth } from '../auth/RequireAuth'
import { AppLayout } from '../layout/AppLayout'
import { StudentLessonsRedirect } from '../lessons/StudentLessonsRedirect'
import { AssignmentsPage } from '../pages/AssignmentsPage'
import { AuditLogPage } from '../pages/AuditLogPage'
import { CatalogCoursePage } from '../pages/CatalogCoursePage'
import { ExploreDiplomasPage } from '../pages/ExploreDiplomasPage'
import { CatalogDiplomaPage } from '../pages/CatalogDiplomaPage'
import { CatalogPage } from '../pages/CatalogPage'
import { EnrollmentRequestsPage } from '../pages/EnrollmentRequestsPage'
import { LearnPage } from '../pages/LearnPage'
import { LearnPreviewPage } from '../pages/LearnPreviewPage'
import { PublicCatalogPage } from '../pages/PublicCatalogPage'
import { PublicHomePage } from '../pages/PublicHomePage'
import { PublicCoursePage } from '../pages/PublicCoursePage'
import { PublicDiplomaPage } from '../pages/PublicDiplomaPage'
import { PublicDiplomasPage } from '../pages/PublicDiplomasPage'
import { CertificatePrintPage } from '../pages/CertificatePrintPage'
import { TranscriptPage } from '../pages/TranscriptPage'
import { CertificatesPage } from '../pages/CertificatesPage'
import { ClassPage } from '../pages/ClassPage'
import { ClassesPage } from '../pages/ClassesPage'
import { CoursesPage } from '../pages/CoursesPage'
import { DashboardPage } from '../pages/DashboardPage'
import { DiplomaPage } from '../pages/DiplomaPage'
import { DiplomasPage } from '../pages/DiplomasPage'
import { DiplomaTranscriptPage } from '../pages/DiplomaTranscriptPage'
import { ExamsPage } from '../pages/ExamsPage'
import { GoogleDonePage } from '../pages/GoogleDonePage'
import { LessonsPage } from '../pages/LessonsPage'
import { LoginPage } from '../pages/LoginPage'
import { MyAssignmentsPage } from '../pages/MyAssignmentsPage'
import { MyCertificatesPage } from '../pages/MyCertificatesPage'
import { MyClassLessonsPage } from '../pages/MyClassLessonsPage'
import { MyClassesPage } from '../pages/MyClassesPage'
import { MyDiplomasPage } from '../pages/MyDiplomasPage'
import { MyExamsPage } from '../pages/MyExamsPage'
import { MyGradesPage } from '../pages/MyGradesPage'
import { MyLessonsPage } from '../pages/MyLessonsPage'
import { MySchoolPage, MySchoolSubjectRedirect } from '../pages/MySchoolPage'
import { MySubjectsPage } from '../pages/MySubjectsPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { NotificationsPage } from '../pages/NotificationsPage'
import { PaymentsPage } from '../pages/PaymentsPage'
import { ProfilePage } from '../pages/ProfilePage'
import { QuestionBanksPage } from '../pages/QuestionBanksPage'
import { ReportsPage } from '../pages/ReportsPage'
import { SchedulePage } from '../pages/SchedulePage'
import { SchoolGradePage } from '../pages/SchoolGradePage'
import { SchoolPage } from '../pages/SchoolPage'
import { SchoolSectionPage } from '../pages/SchoolSectionPage'
import { SectionSubjectPage } from '../pages/SectionSubjectPage'
import { SettingsPage } from '../pages/SettingsPage'
import { StudentRegisterCompletePage } from '../pages/StudentRegisterCompletePage'
import { StudentRegisterPage } from '../pages/StudentRegisterPage'
import { TakeExamPage } from '../pages/TakeExamPage'
import { MyStudentPage, MyStudentsPage } from '../pages/MyStudentsPage'
import { UsersPage } from '../pages/UsersPage'
import { VerifyCertificatePage } from '../pages/VerifyCertificatePage'

/** The entry of NAV_ITEMS decides: permission keys where the module has an API, the role matrix elsewhere. */
function guarded(navKey: string, page: ReactNode) {
  return <RequireAccess navKey={navKey}>{page}</RequireAccess>
}

/** An old address of «دوراتي», keeping the query so `?section=requests` still opens the requests. */
function ToMyClasses() {
  const { search } = useLocation()
  return <Navigate to={{ pathname: '/my-classes', search }} replace />
}

/** «مدرستي»: a student's own section and, since CH-0442, a guardian's children's (read-only). */
function MySchoolRoute() {
  return guarded('mySchool', <MySchoolPage />)
}

/**
 * CH-0402: «دروسي» left the student's interface — a student's lessons live in «مدرستي» per subject, «دوراتي» per course
 * and the timetable by date. For a user holding the `student` key (also one who is a guardian) /my-lessons is only a
 * resolver: `?class=` opens that class's subject or course (the lesson notifications name it), else the timetable.
 * Anyone else meets the page's own gate — a guardian gets their children's lessons, everyone else the 403 page.
 */
function MyLessonsRoute() {
  const { user } = useAuth()
  if (user && user.roles.includes('student')) return <StudentLessonsRedirect />
  return guarded('myLessons', <MyLessonsPage />)
}

// Paths mirror NAV_ITEMS in ../layout/navigation.ts.
const router = createBrowserRouter([
  // `?returnTo=` (a path of this site — auth/returnPath.ts), and Google's verdicts `?google=<code>` and `#google-mfa=…`.
  { path: '/login', element: <LoginPage /> },
  // PORTAL-04: Google's callback set the session cookie and sent the browser here (`?returnTo=`); waits for the session.
  { path: '/auth/google/done', element: <GoogleDonePage /> },
  // Public token pages (MOD-03-T12): the one-time link is the only credential.
  { path: '/invite/:token', element: <InvitationPage /> },
  { path: '/reset-password/:token', element: <ResetPasswordPage /> },
  // PORTAL-04 (#207): the e-mail way is closed unless API-205 says selfRegistration, Google's unless it says googleSignUp.
  { path: '/register', element: <StudentRegisterPage /> },
  { path: '/register/complete/:token', element: <StudentRegisterCompletePage /> }, // the e-mailed link; opens no session
  // Public certificate verification (J-F51 — API-134, D-R56): no sign-in; the printed code is the only input.
  // E-mail confirmation (API-166 — the link the server e-mails is <APP_PUBLIC_URL>/verify-email/<token>) and the
  // self-service reset request (API-021).
  { path: '/verify-email/:token', element: <VerifyEmailPage /> },
  { path: '/forgot-password', element: <ForgotPasswordPage /> },
  { path: '/verify', element: <VerifyCertificatePage /> },
  { path: '/verify/:code', element: <VerifyCertificatePage /> },
  // MOD-20 (D-R138): the public catalog for visitors — the server answers 404 catalog_not_public unless the academy offers it.
  // PORTAL-04 (#208): the academy's public home page — for visitors and signed-in users alike; `/` stays the dashboard.
  { path: '/home', element: <PublicHomePage /> },
  { path: '/explore', element: <PublicCatalogPage /> },
  { path: '/explore/:courseId', element: <PublicCoursePage /> },
  // CH-0458 (D-R240): the published diplomas for visitors — a static segment outranks /explore/:courseId.
  { path: '/explore/diplomas', element: <PublicDiplomasPage /> },
  { path: '/explore/diplomas/:diplomaId', element: <PublicDiplomaPage /> },
  // MOD-20: the learning workspace, outside the layout (a focused course player). Signed in; the server opens a course's
  // lessons only with an own active or completed enrollment (D-R132) and answers 403 not_enrolled otherwise.
  { path: '/learn/:courseId', element: <RequireAuth><LearnPage /></RequireAuth> },
  // «معاينة كطالب» (D-R144): the author's view of the player from API-226 (`courses.manage` or a teacher of the course —
  // anyone else 404); it records nothing. Listed before /learn/:courseId/:itemId (the static segment ranks first anyway).
  { path: '/learn/:courseId/preview', element: <RequireAuth><LearnPreviewPage /></RequireAuth> },
  { path: '/learn/:courseId/preview/:itemId', element: <RequireAuth><LearnPreviewPage /></RequireAuth> },
  { path: '/learn/:courseId/:itemId', element: <RequireAuth><LearnPage /></RequireAuth> },
  // MOD-09 phase 2 (roadmap §4r): taking an online exam, outside the layout (a focused page with the server's clock).
  // Signed in; the server answers an attempt to its owner alone (API-277 — anybody else's is 404).
  { path: '/take-exam/:attemptId', element: <RequireAuth><TakeExamPage /></RequireAuth> },
  // Certificate print pages (J-F51 — D-R50): signed in, outside the layout so neither the screen nor the paper has the
  // menu; API-131 for `certificates.read_all`/`certificates.issue`, API-135 for a student's or a guardian's own.
  { path: '/certificates/:id/print', element: <RequireAuth>{guarded('certificates', <CertificatePrintPage source="academy" />)}</RequireAuth> },
  { path: '/my-certificates/:id/print', element: <RequireAuth>{guarded('myCertificates', <CertificatePrintPage source="own" />)}</RequireAuth> },
  // TSK-097: a student's transcript — outside the layout so the paper carries the sheet alone; API-383 decides who reads it
  // (the student, a linked guardian, the office and the student's current teachers — anyone else sees «not found»).
  { path: '/transcript/:studentId', element: <RequireAuth><TranscriptPage /></RequireAuth> },
  // TSK-098: a diploma transcript — API-404 decides who reads it
  { path: '/diploma-transcript/:enrollmentId', element: <RequireAuth><DiplomaTranscriptPage /></RequireAuth> },
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    children: [
      { index: true, element: guarded('dashboard', <DashboardPage />) },
      { path: 'users', element: guarded('users', <UsersPage />) },
      { path: 'courses', element: guarded('courses', <CoursesPage />) },
      { path: 'classes', element: guarded('classes', <ClassesPage />) },
      { path: 'classes/:classId', element: guarded('classes', <ClassPage />) }, // CH-0374: one class's page with its lessons, homework and exams
      { path: 'my-classes', element: guarded('myClasses', <MyClassesPage />) }, // `student`/`guardian` role keys (J-F04, API-060 — ownership)
      { path: 'my-classes/:classId', element: guarded('myClasses', <MyClassLessonsPage />) }, // J-F62: one class's lessons (API-101 with classId)
      { path: 'catalog', element: guarded('catalog', <CatalogPage />) }, // MOD-19: `student`/`guardian` role keys (API-219 reads with courses.read)
      { path: 'catalog/diplomas', element: guarded('exploreDiplomas', <ExploreDiplomasPage />) }, // TSK-098: the diplomas' own catalog
      { path: 'catalog/diplomas/:diplomaId', element: guarded('catalog', <CatalogDiplomaPage />) }, // TSK-098: a diploma as a course series
      { path: 'catalog/:courseId', element: guarded('catalog', <CatalogCoursePage />) }, // MOD-19: API-220/221
      // MOD-21: «مدرستي» — the student's own section and its subjects (GET /api/me/school — ownership). An address of the
      // former page (`?section=…`, folded into «دوراتي» in J-F61) still goes there; so does /my-courses, which the stored
      // notifications of the courses link to.
      { path: 'my-school', element: <MySchoolRoute /> },
      { path: 'my-diplomas', element: guarded('myDiplomas', <MyDiplomasPage />) }, // TSK-098: `student`/`guardian` role keys (API-402)
      { path: 'diplomas', element: guarded('diplomas', <DiplomasPage />) }, // TSK-098: the office
      { path: 'diplomas/:diplomaId', element: guarded('diplomas', <DiplomaPage />) },
      // CH-0403: a subject's lessons show below its card in «مدرستي» (`?subject=<id>`); its former page redirects there.
      { path: 'my-school/:subjectId', element: <MySchoolSubjectRedirect /> },
      { path: 'my-courses', element: <ToMyClasses /> },
      // MOD-21: the school — the office's grades → sections → subjects (`classes.manage`), and a teacher's own subjects.
      { path: 'school', element: guarded('school', <SchoolPage />) },
      { path: 'school/grades/:gradeId', element: guarded('school', <SchoolGradePage />) },
      { path: 'school/sections/:sectionId', element: guarded('school', <SchoolSectionPage />) },
      { path: 'school/subjects/:sectionSubjectId', element: guarded('school', <SectionSubjectPage source="office" />) },
      { path: 'my-subjects', element: guarded('mySubjects', <MySubjectsPage />) },
      { path: 'my-subjects/:sectionSubjectId', element: guarded('mySubjects', <SectionSubjectPage source="teacher" />) },
      { path: 'enrollment-requests', element: guarded('enrollmentRequests', <EnrollmentRequestsPage />) }, // MOD-19: `enrollments.manage` (API-224/225)
      { path: 'schedule', element: guarded('schedule', <SchedulePage />) },
      { path: 'lessons', element: guarded('lessons', <LessonsPage />) },
      { path: 'my-students', element: guarded('myStudents', <MyStudentsPage />) }, // CH-0370: the `teacher` role key (API-301 — the classes the caller teaches)
      { path: 'my-students/:studentId', element: guarded('myStudents', <MyStudentPage />) }, // CH-0370: one student (API-302)
      // A guardian's list of their children's lessons (J-F11, API-101 — ownership); a student's resolver (CH-0402).
      { path: 'my-lessons', element: <MyLessonsRoute /> },
      { path: 'assignments', element: guarded('assignments', <AssignmentsPage />) },
      { path: 'my-assignments', element: guarded('myAssignments', <MyAssignmentsPage />) }, // `student`/`guardian` role keys (J-F42, API-112 — ownership)
      { path: 'my-exams', element: guarded('myExams', <MyExamsPage />) }, // `student`/`guardian` role keys (J-F50, API-121 — ownership)
      { path: 'my-grades', element: guarded('myGrades', <MyGradesPage />) }, // `student`/`guardian` role keys (J-F50, API-129 — ownership + grades.read_own/read_linked)
      { path: 'my-certificates', element: guarded('myCertificates', <MyCertificatesPage />) }, // `student`/`guardian` role keys (J-F51, API-135 — ownership + read_own/read_linked)
      { path: 'exams', element: guarded('exams', <ExamsPage />) },
      { path: 'question-banks', element: guarded('questionBanks', <QuestionBanksPage />) }, // MOD-09 phase 2: `questions.manage` (API-260..API-269)
      { path: 'certificates', element: guarded('certificates', <CertificatesPage />) },
      { path: 'payments', element: guarded('payments', <PaymentsPage />) },
      { path: 'notifications', element: guarded('notifications', <NotificationsPage />) },
      // MOD-12 finance notifications link to /my-invoices (notifications.events.ts); «my invoices» lives on /payments.
      { path: 'my-invoices', element: <Navigate to="/payments" replace /> },
      { path: 'reports', element: guarded('reports', <ReportsPage />) },
      { path: 'audit-logs', element: guarded('audit', <AuditLogPage />) }, // `audit.read` (MOD-03-T15)
      { path: 'settings', element: guarded('settings', <SettingsPage />) },
      { path: 'settings/roles', element: guarded('roles', <SettingsPage section="roles" />) }, // `roles.manage` alone, not the settings role (D-R06, MOD-03-T13/T15)
      { path: 'settings/branches', element: guarded('branches', <SettingsPage section="branches" />) }, // `branches.manage` alone (MOD-02-T06 screen)
      { path: 'settings/rooms', element: guarded('rooms', <SettingsPage section="rooms" />) }, // `schedule.manage` alone (J-F06 — MOD-07-T02 screen)
      { path: 'settings/grade-schemes', element: guarded('gradeSchemes', <SettingsPage section="gradeSchemes" />) }, // `academy.settings.manage` alone (J-F44 — MOD-09-T08 part a)
      { path: 'settings/homepage-images', element: guarded('homepageImages', <SettingsPage section="homepageImages" />) }, // `academy.settings.manage` alone (the four pictures of /home)
      // Own profile: every signed-in user, whatever the role.
      { path: 'profile', element: <ProfilePage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])

export function AppRouter() {
  return <RouterProvider router={router} />
}
