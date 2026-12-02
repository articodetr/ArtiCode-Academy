// CH-0402: /my-lessons for a student. «دروسي» left the student's interface, so the address only resolves what it
// names to the page that holds it (studentLessonsTarget()): a class (`?class=<classId>` — classContent.ts; the lesson
// notifications and their e-mails name it) opens its subject in «مدرستي» or its course in «دوراتي»; a lesson the former
// «دروسي» opened in its popup (`?course=<courseId>&lesson=<itemId>` — old bookmarks and shared links) opens in its
// subject's page or its course's panel; what neither holds (a school subject no longer taught, a child's class) opens
// the class's own lessons page. Naming nothing valid, it goes to the timetable at once, with no request; otherwise it
// reads «مدرستي» (API-341), «دوراتي» (API-060 without the school's subjects) and every enrollment (API-060) side by
// side, then goes on.
// A read that fails counts as an empty answer, so one failing read never hides what the other found; both failing (a
// 403, a 404, a network error) end on the timetable.
import { Spin } from 'antd'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useSearchParams } from 'react-router'
import { listMyClasses } from '../api/enrollments'
import { getMySchool } from '../api/school'
import { STUDENT_LESSONS_FALLBACK, namesSomething, studentLessonsQuery, studentLessonsTarget } from './studentLessons'

export function StudentLessonsRedirect() {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const { classId, courseId, lessonId } = studentLessonsQuery(params)
  const query = useMemo(() => ({ classId, courseId, lessonId }), [classId, courseId, lessonId])
  const key = `${classId}|${courseId}|${lessonId}`
  // The answer is bound to the address it was computed for, so a changed address never follows a stale one.
  const [resolved, setResolved] = useState<{ key: string; path: string } | null>(null)
  const named = namesSomething(query)

  useEffect(() => {
    if (!named) return
    const controller = new AbortController()
    const reads = [getMySchool(controller.signal), listMyClasses({ school: 'exclude' }, controller.signal), listMyClasses({}, controller.signal)] as const
    void Promise.allSettled(reads).then(([school, courses, classes]) => {
      if (controller.signal.aborted) return
      const path = studentLessonsTarget(query, {
        school: school.status === 'fulfilled' ? school.value : null,
        courses: courses.status === 'fulfilled' ? courses.value.items : [],
        classes: classes.status === 'fulfilled' ? classes.value.items : [],
      })
      setResolved({ key, path })
    })
    return () => controller.abort()
  }, [named, query, key])

  if (!named) return <Navigate to={STUDENT_LESSONS_FALLBACK} replace />
  if (resolved?.key === key) return <Navigate to={resolved.path} replace />
  return (
    <div role="status" aria-label={t('lessons.openingClassContent')} style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 240 }}>
      <Spin />
    </div>
  )
}
