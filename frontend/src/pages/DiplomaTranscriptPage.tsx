// TSK-098 (roadmap §4x) — the printable transcript of one diploma enrollment (API-404): every course in order with its
// final grade or state, the average and its band, and the certificate's serial once issued. The server decides who
// reads it (the student, a linked guardian, the office and the batch's teachers); anyone else gets 404, shown as «not
// found». Outside the app layout like the school transcript, with its print stylesheet (school/transcript.css).
import { ArrowLeftOutlined, ArrowRightOutlined, PrinterOutlined, ReloadOutlined } from '@ant-design/icons'
import { Alert, Button, Skeleton, Space } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { getDiplomaTranscript } from '../api/diplomas'
import type { DiplomaTranscript } from '../api/diplomas'
import { useLoad } from '../dashboard/useLoad'
import { diplomaFailureKey, isDiplomaGone } from '../diplomas/diplomas.view'
import { useLocalized } from '../i18n/useLocalized'
import { percentText } from '../school/schoolYear.view'
import { displayNameOf, formatDateTime, localizedLabel } from '../users/users.format'
import '../school/transcript.css'

export function DiplomaTranscriptPage() {
  const { enrollmentId = '' } = useParams()
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const transcript = useLoad<DiplomaTranscript>(`diplomas:transcript:${enrollmentId}`, true, (signal) => getDiplomaTranscript(enrollmentId, signal))

  let body
  if (transcript.error) {
    body = isDiplomaGone(transcript.error) ? (
      <Alert className="transcript-notice" type="warning" showIcon title={t('diplomas.transcript.notFound')} />
    ) : (
      <Alert
        className="transcript-notice"
        type="error"
        showIcon
        title={t(diplomaFailureKey(transcript.error))}
        action={
          <Button size="small" icon={<ReloadOutlined />} onClick={transcript.retry}>
            {t('diplomas.retry')}
          </Button>
        }
      />
    )
  } else if (!transcript.data) {
    body = <Skeleton active paragraph={{ rows: 8 }} />
  } else {
    body = <DiplomaTranscriptSheet transcript={transcript.data} />
  }

  return (
    <div className="transcript-page">
      <div className="transcript-toolbar">
        <Space wrap>
          <Button icon={i18n.dir() === 'rtl' ? <ArrowRightOutlined /> : <ArrowLeftOutlined />} onClick={() => void navigate(-1)}>
            {t('diplomas.transcript.back')}
          </Button>
          <Button type="primary" icon={<PrinterOutlined />} disabled={!transcript.data} onClick={() => window.print()}>
            {t('diplomas.transcript.print')}
          </Button>
        </Space>
      </div>
      {body}
    </div>
  )
}

export function DiplomaTranscriptSheet({ transcript }: { transcript: DiplomaTranscript }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const [printedAt] = useState(() => new Date().toISOString())
  return (
    <article className="transcript-sheet" data-testid="diploma-transcript-sheet">
      <header className="transcript-head">
        <p className="transcript-academy">{localizedLabel(transcript.academy, language)}</p>
        <h1 className="transcript-title">{t('diplomas.transcript.title')}</h1>
        <p className="transcript-student">
          {t('diplomas.transcript.student')}: <bdi>{displayNameOf(transcript.student)}</bdi>
        </p>
        <p className="transcript-student">
          {t('diplomas.transcript.diploma')}: <bdi>{localizedLabel(transcript.diploma.name, language)}</bdi> — {t('diplomas.transcript.batch')}: <bdi>{transcript.batch.name}</bdi>
        </p>
      </header>
      <section className="transcript-year">
        <table className="transcript-table">
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">{t('diplomas.transcript.course')}</th>
              <th scope="col">{t('diplomas.transcript.percent')}</th>
              <th scope="col">{t('diplomas.transcript.grade')}</th>
              <th scope="col">{t('diplomas.transcript.state')}</th>
            </tr>
          </thead>
          <tbody>
            {transcript.courses.map((course) => (
              <tr key={course.courseId}>
                <td>{course.position}</td>
                <td>
                  <bdi>{localizedLabel(course.name, language)}</bdi>
                </td>
                <td>
                  <bdi dir="ltr">{percentText(course.percent)}</bdi>
                </td>
                <td>{course.label ? localizedLabel(course.label, language) : '—'}</td>
                <td className={course.state === 'passed' ? 'is-pass' : undefined}>
                  {t(`diplomas.mine.courseState.${course.state}`)}
                  {course.priorCredit ? ` (${t('diplomas.mine.priorCredit')})` : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="transcript-average">
          {t('diplomas.transcript.average')}: <bdi dir="ltr">{percentText(transcript.average)}</bdi>
          {transcript.label ? ` — ${t('diplomas.transcript.overall')}: ${localizedLabel(transcript.label, language)}` : ''}
        </p>
        {transcript.certificate ? <p className="transcript-muted">{t('diplomas.transcript.certificate', { serial: transcript.certificate.serial })}</p> : null}
      </section>
      <footer className="transcript-foot transcript-muted">{t('diplomas.transcript.printedAt', { date: formatDateTime(printedAt, language) })}</footer>
    </article>
  )
}
