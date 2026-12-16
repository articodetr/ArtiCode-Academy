// PORTAL-04 (#208): the public home page — English of ../ar/publicHome.ts (the same keys; the Arabic is the reference).
import type { publicHome as arPublicHome } from '../ar/publicHome'

export const publicHome: typeof arPublicHome = {
  meta: {
    descriptionNamed: '{{name}} — structured learning programs in units and lessons that you follow step by step, with your progress in My courses.',
    description: 'Structured learning programs in units and lessons that you follow step by step, with your progress in My courses.',
  },
  hero: {
    welcomeNamed: 'Welcome to {{name}}',
    welcome: 'Welcome',
    title: 'Transform your future through professional learning',
    subtitle: 'Structured programs in units and lessons that you follow step by step, with your progress in My courses.',
    browse: 'Browse programs',
    signIn: 'Sign in',
    accountsNote: 'Sign in with your account to enroll in courses and start learning.',
    mySchool: 'My courses',
    dashboard: 'Dashboard',
  },
  programs: {
    title: 'Explore our learning programs',
    subtitle: 'From the academy’s published programs: their content, length and fees.',
    noneJoinable: 'None of these programs is taking new enrollments right now; you can still read about their content, length and fees.',
    all: 'All programs',
    emptyTitle: 'No programs yet',
    empty: 'No program is published yet.',
    loadError: 'The programs could not be loaded.',
    retry: 'Try again',
    closedVisitor: {
      title: 'Programs are open to account holders',
      text: 'The academy does not show its programs to visitors. Sign in with your account to browse them.',
    },
    closedLearner: {
      title: 'Browse the courses from your account',
      text: 'The academy does not show its programs to visitors; the courses open to you are on the courses page.',
      action: 'Courses page',
    },
    closedStaff: {
      title: 'Public browsing is off',
      text: 'Visitors see none of the academy’s programs because browsing courses as a visitor is not enabled in the settings.',
      action: 'Settings',
    },
  },
  about: {
    title: 'Empowering learners wherever they are',
    text: 'This is what studying here looks like: ordered content, teachers who follow your work, and a family kept informed.',
    action: 'Discover the programs',
    panels: {
      content: { title: 'Ordered lessons in several media', text: 'Units and lessons in a clear order: video, audio, text and files, with your progress saved in My courses.' },
      class: { title: 'A class and teachers who follow you', text: 'Sessions with your class, assignments your teachers grade with feedback, and exams whose results you find in your account.' },
      followUp: { title: 'Follow-up from home', text: 'Notifications of lessons, work and results, and an account for guardians to follow their children’s lessons and results.' },
    },
  },
  steps: {
    title: 'How do you start?',
    subtitle: 'Three steps from choosing a program to following your lessons.',
    choose: {
      title: 'Choose your program',
      text: 'Browse the programs and read each one’s overview, content and fees.',
    },
    signIn: {
      title: 'Sign in with your account',
      text: 'Sign in with your account to enroll in a program and start learning.',
    },
    learn: {
      title: 'Enroll and start learning',
      text: 'Enroll in a class — at once for a free program, after payment and the academy’s approval for a paid one — then follow your lessons in My courses.',
    },
  },
  stats: {
    title: 'The academy in numbers',
    programs: 'Published programs',
    lessons: 'Published lessons',
    hours: 'Study hours',
    openClasses: 'Classes open now',
  },
  certificate: {
    title: 'Prove your achievement with a verifiable certificate',
    text: 'When you complete your program successfully, the academy issues a certificate whose authenticity anyone can check.',
    points: {
      completion: 'Issued on completing a class with a passing grade',
      serial: 'A serial number and a verification code on each',
      verify: 'A public verification page, no sign-in needed',
      print: 'Ready to print from your account',
    },
    action: 'Verify a certificate',
    sample: 'Sample',
    sampleTitle: 'Certificate of completion',
  },
  testimonials: {
    title: 'What Our Students Say',
  },
  articles: {
    title: 'Recent Articles',
    readMore: 'Read more',
  },
  cta: {
    visitorTitle: 'Ready to upgrade your skills?',
    visitorText: 'Choose the program that suits you, then sign in with your account to enroll.',
  },
}
