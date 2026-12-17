// TSK-100: the sample classes and news of the public home page (publicHome/homeSamples.ts) — labelled as samples wherever
// they show. Written so that no sentence claims a fact about the academy: what the platform does is true, the rest is an
// example.
export const publicHomeSamples = {
  badge: 'Sample',
  close: 'Close',
  classes: {
    title: 'School classes',
    subtitle: 'Each grade has its subjects, teachers and timetable; students follow their lessons and exams in My School.',
    details: 'Class details',
    note: 'This class is a sample that shows how the page looks; it is not a class the academy runs.',
    stage: 'Stage',
    days: 'School days',
    time: 'Time',
    seats: 'Students in a section',
    seatsValue: 'Up to {{count}}',
    subjects: 'Subjects',
    items: {
      first: { title: 'Grade 1', stage: 'Primary', summary: 'Reading, writing and arithmetic, with Quran recitation and the short surahs by heart.', days: 'Sunday to Thursday', time: '8:00 – 11:30' },
      fourth: { title: 'Grade 4', stage: 'Primary', summary: 'Fluent reading and arithmetic, and a first step into English and science.', days: 'Sunday to Thursday', time: '8:00 – 12:30' },
      seventh: { title: 'Grade 7', stage: 'Middle', summary: 'Science by experiment and observation, algebra, and first computer skills.', days: 'Sunday to Thursday', time: '8:00 – 13:00' },
      tenth: { title: 'Grade 10', stage: 'Secondary', summary: 'Physics, chemistry and biology as subjects of their own, with practice in research and writing.', days: 'Sunday to Thursday', time: '8:00 – 13:30' },
    },
    subjectNames: {
      quran: 'Quran',
      islamic: 'Islamic studies',
      arabic: 'Arabic',
      math: 'Mathematics',
      science: 'Science',
      english: 'English',
      social: 'Social studies',
      computing: 'Computing',
      physics: 'Physics',
      chemistry: 'Chemistry',
      biology: 'Biology',
    },
  },
  news: {
    title: 'Latest news',
    subtitle: 'The academy’s announcements and dates.',
    read: 'Read more',
    note: 'This item is a sample that shows how the page looks; the academy did not publish it.',
    items: {
      registration: {
        category: 'Announcement',
        title: 'Registration opens for the new term’s courses',
        summary: 'Students choose a course on the programs page and join the class that suits their time from their own account.',
        body: 'The programs page shows every published course with its content, length, fees and open classes. Once an account is created, the student picks the class that suits their time: free courses start at once, paid ones after payment and the academy’s approval. The course then appears in My courses with its lessons, assignments and exams.',
      },
      parents: {
        category: 'Event',
        title: 'An introduction for parents',
        summary: 'A practical walk through following children’s attendance, lessons and results from a guardian’s account.',
        body: 'The meeting covers linking a guardian’s account to their children, reading attendance, assignments and results, and turning on the notifications sent for an absence, a new result or a certificate. The last part is kept for questions.',
      },
      certificates: {
        category: 'Certificates',
        title: 'A verification code on every certificate',
        summary: 'Anyone can check that a certificate is genuine by entering its code on the verification page.',
        body: 'Every certificate the academy issues carries a serial number and a verification code. Entering the code on the “Verify a certificate” page shows its holder, the course, the issue date and the certificate’s state, without signing in.',
      },
    },
  },
}
