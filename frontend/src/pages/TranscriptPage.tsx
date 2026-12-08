// TSK-097 (roadmap §4w, D-R224) — a student's transcript: the year in progress and every closed year of the school, each
// with its subjects' final grades, its average and its result. It reads API-383, which decides who may: the student,
// a linked guardian, the office and the teachers who teach the student now — anyone else gets 404, shown as «not
// found». It lives outside the app layout, as a certificate's print page does, so the paper carries the sheet alone;
// the toolbar is hidden in print (school/transcript.css). The numbers are the server's frozen records — nothing is
// computed here.
import { ArrowLeftOutlined, ArrowRightOutlined, PrinterOutlined, ReloadOutlined } from '@ant-design/icons'
import { Alert, Button, Skeleton, Space } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { useAcademy } from '../academy/useAcademy'
import { getTranscript } from '../api/school'
import type { Transcript, YearRecordSubject, YearResult } from '../api/school'
import { useLoad } from '../dashboard/useLoad'
import { useLocalized } from '../i18n/useLocalized'
import type { Language } from '../i18n/language'
import { isGone, schoolFailureKey } from '../school/school.view'
import { percentText } from '../school/schoolYear.view'
import { displayNameOf, formatDateTime, localizedLabel } from '../users/users.format'
import '../school/transcript.css'

export function TranscriptPage() {
  const { studentId = '' } = useParams()
  const { t, i18n } = useTranslation()
  const direction = i18n.dir()
  const navigate = useNavigate()
  const transcript = useLoad<Transcript>(`school:transcript:${studentId}`, true, (signal) => getTranscript(studentId, signal))

  let body
  if (transcript.error) {
    body = isGone(transcript.error) ? (
      <Alert className="transcript-notice" type="warning" showIcon title={t('school.transcript.notFound')} />
    ) : (
      <Alert
        className="transcript-notice"
        type="error"
        showIcon
        title={t(schoolFailureKey(transcript.error))}
        action={
          <Button size="small" icon={<ReloadOutlined />} onClick={transcript.retry}>
            {t('school.retry')}
          </Button>
        }
      />
    )
  } else if (!transcript.data) {
    body = <Skeleton active paragraph={{ rows: 10 }} />
  } else {
    body = <TranscriptSheet transcript={transcript.data} />
  }

  return (
    <div className="transcript-page">
      <div className="transcript-toolbar">
        <Space wrap>
          <Button icon={direction === 'rtl' ? <ArrowRightOutlined /> : <ArrowLeftOutlined />} onClick={() => void navigate(-1)}>
            {t('school.transcript.back')}
          </Button>
          <Button type="primary" icon={<PrinterOutlined />} disabled={!transcript.data} onClick={() => window.print()}>
            {t('school.transcript.print')}
          </Button>
        </Space>
      </div>
      {body}
    </div>
  )
}

const RESULT_COLORS: Readonly<Record<YearResult, string>> = { promoted: 'is-pass', completed: 'is-pass', repeated: 'is-fail' }

export function TranscriptSheet({ transcript }: { transcript: Transcript }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { academy } = useAcademy()
  const academyName = academy ? localizedLabel(academy.name, language) : ''
  // When the sheet was built — the date its paper carries.
  const [printedAt] = useState(() => new Date().toISOString())
  const { current, years } = transcript
  return (
    <article className="transcript-sheet" data-testid="transcript-sheet">
      <header className="transcript-head">
        {academyName ? <p className="transcript-academy">{academyName}</p> : null}
        <h1 className="transcript-title">{t('school.transcript.title')}</h1>
        <p className="transcript-student">
          {t('school.transcript.student')}: <bdi>{displayNameOf(transcript.student)}</bdi>
        </p>
      </header>

      {current ? (
        <section className="transcript-year transcript-year--current" data-testid="transcript-current">
          <div className="transcript-year__head">
            <h2>
              {t('school.transcript.current')} — <bdi>{`${localizedLabel(current.section.grade.name, language)} — ${localizedLabel(current.section.name, language)}`}</bdi>
            </h2>
            <span className={`transcript-result ${current.status === 'waiting' ? 'is-wait' : ''}`}>{t(`school.transcript.status.${current.status}`)}</span>
          </div>
          {current.status === 'waiting' ? (
            <p className="transcript-muted">{t('school.transcript.waitingText')}</p>
          ) : (
            <>
              <SubjectsTable subjects={current.subjects} language={language} />
              <p className="transcript-average">
                {t('school.transcript.averageSoFar')}: <bdi dir="ltr">{percentText(current.average)}</bdi>
              </p>
            </>
          )}
        </section>
      ) : null}

      {years.length === 0 ? (
        <p className="transcript-muted" data-testid="transcript-no-years">
          {t('school.transcript.noYears')}
        </p>
      ) : (
        years.map((year) => (
          <section key={year.id} className="transcript-year" data-testid={`transcript-year-${year.id}`}>
            <div className="transcript-year__head">
              <h2>
                <bdi dir="ltr">{year.name}</bdi> — <bdi>{`${localizedLabel(year.gradeName, language)} — ${localizedLabel(year.sectionName, language)}`}</bdi>
              </h2>
              <span className={`transcript-result ${RESULT_COLORS[year.result]}`}>{t(`school.transcript.result.${year.result}`)}</span>
            </div>
            <SubjectsTable subjects={year.subjects} language={language} />
            <p className="transcript-average">
              {t('school.transcript.average')}: <bdi dir="ltr">{percentText(year.average)}</bdi>
              <span className="transcript-muted"> · {t('school.transcript.closedAt', { date: formatDateTime(year.closedAt, language) })}</span>
            </p>
          </section>
        ))
      )}
      <footer className="transcript-foot transcript-muted">{t('school.transcript.printedAt', { date: formatDateTime(printedAt, language) })}</footer>
    </article>
  )
}

function SubjectsTable({ subjects, language }: { subjects: YearRecordSubject[]; language: Language }) {
  const { t } = useTranslation()
  if (subjects.length === 0) return <p className="transcript-muted">{t('school.transcript.noSubjects')}</p>
  return (
    <table className="transcript-table">
      <thead>
        <tr>
          <th scope="col">{t('school.transcript.subject')}</th>
          <th scope="col">{t('school.transcript.percent')}</th>
          <th scope="col">{t('school.transcript.grade')}</th>
          <th scope="col">{t('school.transcript.pass')}</th>
        </tr>
      </thead>
      <tbody>
        {subjects.map((line) => (
          <tr key={line.sectionSubjectId}>
            <td>
              <bdi>{localizedLabel(line.subject.name, language)}</bdi>
            </td>
            <td>
              <bdi dir="ltr">{percentText(line.percent)}</bdi>
            </td>
            <td>{line.label ? <bdi>{`${localizedLabel(line.label, language)}${line.letter ? ` (${line.letter})` : ''}`}</bdi> : '—'}</td>
            <td className={line.isPass === null ? '' : line.isPass ? 'is-pass' : 'is-fail'}>{line.isPass === null ? t('school.transcript.notFixed') : t(line.isPass ? 'school.transcript.passed' : 'school.transcript.failed')}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
