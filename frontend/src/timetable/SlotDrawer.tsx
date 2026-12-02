// Details of one weekly slot on one date (J-F08), read-only: the course and
// class (with the class status), the date and local time with its zone, the
// teacher, the room and its branch (or the academy's own site), the effective
// period, and — in «my schedule» — why the caller sees it. Editing a class's
// weekly slots belongs to the class screen (API-089), not here. A bottom sheet
// on phones, a side drawer elsewhere. A real lesson (J-F65) shows its title,
// status, delivery mode and link instead of the effective period and the
// «recurring» notice. A scheduled exam (CH-0402) shows its title, type,
// status, time, duration (and an online exam's closing time) and a way to
// «my exams»; it names no teacher and no room. Since «my lessons» left the
// student's interface (CH-0402), a student's own lesson, exam or weekly slot
// in «my schedule» also leads to its content — the school subject's page or
// the course panel, through `classContentPath()`; a guardian, who cannot study
// a child's course, gets no such link.
import { FileDoneOutlined, ReadOutlined } from '@ant-design/icons'
import { Alert, Descriptions, Drawer, Space, Tag, Typography } from 'antd'
import type { DescriptionsProps } from 'antd'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { StatusTag } from '../components/StatusTag'
import { lessonLinkOf } from '../dashboard/learner.data'
import type { Language } from '../i18n/language'
import { isHttpsUrl } from '../learn/learn.format'
import { classContentPath } from '../lessons/classContent'
import { MY_EXAMS_ROUTE } from '../takeExam/takeExam.format'
import { localizedLabel } from '../users/users.format'
import { calendarDateIn, clockOfMinutes, minutesNowIn } from './timetable.dates'
import type { CalendarDate } from './timetable.dates'
import { examStartOnly } from './timetable.exams'
import { formatDate, formatLongDate, personName, relationLabel, roomLabel, timeRange } from './timetable.format'
import { toneOf } from './timetable.model'
import type { TimetableEntry } from './timetable.model'

interface SlotDrawerProps {
  opened: { entry: TimetableEntry; date: CalendarDate } | null
  onClose: () => void
  language: Language
  academyTimeZone: string
  mobile: boolean
  /** Epoch ms: whether a lesson's link still says «join». */
  now: number
  /**
   * «My schedule» seen by a holder of the `student` role (CH-0402): an entry the viewer attends themselves
   * (`self`) offers «عرض محتوى المادة / الدورة». False for the academy schedule and for a guardian.
   */
  contentLinks?: boolean
}

export function SlotDrawer({ opened, onClose, language, academyTimeZone, mobile, now, contentLinks = false }: SlotDrawerProps) {
  const { t } = useTranslation()

  let content = null
  if (opened) {
    const { entry, date } = opened
    const course = localizedLabel(entry.class.course.name, language)
    const { lesson, exam } = entry
    const link = lesson ? lessonLinkOf(lesson, now) : null
    // Another person's class (a child's, or one the viewer teaches) has no content of the viewer's own to open.
    const offerContent = contentLinks && entry.relations.some((relation) => relation.relation === 'self')
    const closes = exam?.closesAt ? Date.parse(exam.closesAt) : Number.NaN
    const items: DescriptionsProps['items'] = [
      ...(lesson
        ? [
            { key: 'lesson', label: t('schedule.details.lesson'), children: <bdi>{localizedLabel(lesson.title, language)}</bdi> },
            { key: 'status', label: t('schedule.details.status'), children: <StatusTag value={lesson.status} /> },
            { key: 'delivery', label: t('schedule.details.delivery'), children: <StatusTag value={lesson.deliveryMode} /> },
          ]
        : []),
      ...(exam
        ? [
            { key: 'exam', label: t('schedule.details.exam'), children: <bdi>{localizedLabel(exam.title, language)}</bdi> },
            { key: 'examType', label: t('schedule.details.examType'), children: <Tag>{t(`exams.types.${exam.type}`)}</Tag> },
            { key: 'status', label: t('schedule.details.status'), children: <StatusTag value={exam.status} /> },
          ]
        : []),
      {
        key: 'class',
        label: t('schedule.columns.class'),
        children: (
          <span>
            <bdi>{entry.class.code}</bdi> — {localizedLabel(entry.class.name, language)} <StatusTag value={entry.class.status} />
          </span>
        ),
      },
      { key: 'date', label: t('schedule.details.date'), children: formatLongDate(date, language) },
      {
        key: 'time',
        label: t('schedule.columns.time'),
        // An exam without a duration, or an online one (its closing time has its own row), has a start time alone.
        children: <span dir="ltr">{examStartOnly(exam) ? entry.startTime : timeRange(entry.startTime, entry.endTime)}</span>,
      },
      {
        key: 'zone',
        label: t('schedule.details.timeZone'),
        children: (
          <span>
            <span dir="ltr">{entry.timeZone}</span>
            {entry.timeZone === academyTimeZone ? (
              <Typography.Text type="secondary"> ({t('schedule.details.academyZone')})</Typography.Text>
            ) : null}
          </span>
        ),
      },
      ...(exam
        ? [
            {
              key: 'duration',
              label: t('schedule.details.duration'),
              children: exam.durationMinutes === null ? t('schedule.details.durationUnset') : t('schedule.details.minutes', { count: exam.durationMinutes }),
            },
            ...(Number.isNaN(closes)
              ? []
              : [
                  {
                    key: 'closes',
                    label: t('schedule.details.closesAt'),
                    children: (
                      <span>
                        {formatLongDate(calendarDateIn(entry.timeZone, closes), language)} <span dir="ltr">{clockOfMinutes(minutesNowIn(entry.timeZone, closes))}</span>
                      </span>
                    ),
                  },
                ]),
          ]
        : [
            // An exam names no teacher and no room: its details leave both out rather than guess.
            { key: 'teacher', label: t('schedule.columns.teacher'), children: entry.teacher ? personName(entry.teacher) : t('schedule.noTeacher') },
            {
              key: 'room',
              label: t('schedule.columns.room'),
              children: entry.room ? <bdi>{roomLabel(entry.room, language)}</bdi> : t('schedule.noRoom'),
            },
          ]),
      ...(entry.room
        ? [
            {
              key: 'branch',
              label: t('schedule.details.branch'),
              children: entry.room.branch ? (
                <span>
                  <bdi>{entry.room.branch.code}</bdi> — {localizedLabel(entry.room.branch.name, language)}
                </span>
              ) : (
                t('schedule.site')
              ),
            },
          ]
        : []),
      ...(link && isHttpsUrl(link.url)
        ? [
            {
              key: 'link',
              label: t('schedule.details.lessonLink'),
              children: (
                <a href={link.url} target="_blank" rel="noopener noreferrer">
                  {link.action === 'join' ? t('schedule.details.joinLesson') : link.action === 'watch' ? t('lessons.attachments.watchVideo') : t('schedule.details.openLink')}
                </a>
              ),
            },
          ]
        : []),
      ...(lesson || exam
        ? []
        : [
            {
              key: 'effective',
              label: t('schedule.columns.effective'),
              children: `${formatDate(entry.effectiveFrom, language)} – ${entry.effectiveTo ? formatDate(entry.effectiveTo, language) : t('schedule.openEnded')}`,
            },
          ]),
      ...(entry.relations.length > 0
        ? [
            {
              key: 'relations',
              label: t('schedule.details.relations'),
              children: (
                <span className="tt-event__relations">
                  {entry.relations.map((relation) => (
                    <span key={`${relation.relation}|${relation.student?.id ?? ''}`} className="tt-chip" style={{ background: 'var(--tt-accent-soft)' }}>
                      {relationLabel(t, relation)}
                    </span>
                  ))}
                </span>
              ),
            },
          ]
        : []),
    ]

    content = (
      <div className="tt">
        <div className={`tt-tone-${toneOf(entry.class.course.id)}`} style={{ background: 'var(--tt-tone-bg)', borderRadius: 14, padding: '14px 16px', marginBottom: 16 }}>
          <div style={{ color: 'var(--tt-tone-ink)', fontWeight: 700, fontSize: 17 }}>{course}</div>
          <div style={{ color: 'var(--tt-tone-sub)', fontSize: 13 }}>
            <bdi>{entry.class.course.code}</bdi>
          </div>
        </div>
        <Descriptions column={1} size="small" items={items} />
        {exam || offerContent ? (
          <Space wrap size={[16, 8]} style={{ marginTop: 16 }}>
            {exam ? (
              <Link to={MY_EXAMS_ROUTE}>
                <FileDoneOutlined aria-hidden="true" /> {t('schedule.details.goToExam')}
              </Link>
            ) : null}
            {offerContent ? (
              <Link to={classContentPath(entry.class.id)}>
                <ReadOutlined aria-hidden="true" /> {t('schedule.details.openContent')}
              </Link>
            ) : null}
          </Space>
        ) : null}
        {lesson || exam ? null : <Alert type="info" showIcon style={{ marginTop: 16 }} title={t('schedule.details.recurring')} />}
      </div>
    )
  }

  const kind = opened?.entry.exam ? 'exam' : opened?.entry.lesson ? 'lesson' : 'slot'
  return (
    <Drawer
      open={opened !== null}
      onClose={onClose}
      title={kind === 'exam' ? t('schedule.details.examTitle') : kind === 'lesson' ? t('schedule.details.lessonTitle') : t('schedule.details.title')}
      placement={mobile ? 'bottom' : 'right'}
      size={mobile ? '85vh' : 'default'}
      destroyOnHidden
    >
      {content}
    </Drawer>
  )
}
