// TSK-098 — a diploma of the catalog, laid out like a course series (a Coursera «Specialization»): the diploma's band
// with its name, «سلسلة من N دورات» and its text; the enrollment card with the price, the order rule and the open
// batches (joining one — API-401 — behind a confirmation that names the invoice); then the courses in their order, each
// with its own description, lessons and hours and a link to its course page, and how the diploma works (order,
// certificate, prior credit). A student in the diploma also sees, first, this diploma's own transcript (API-404). API-400; a diploma that is not published is «not found». Joining needs the `student` role
// (a guardian reads); a student already in the diploma is led to «دبلوماتي». Every number is the server's.
import { ArrowLeftOutlined, ArrowRightOutlined } from '@ant-design/icons'
import { Alert, App, Button, ConfigProvider, Descriptions, Empty, Flex, Skeleton, Typography } from 'antd'
import type { ThemeConfig } from 'antd'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { getCatalogDiploma, getDiplomaTranscript, joinDiplomaBatch } from '../api/diplomas'
import type { CatalogBatch, CatalogDiploma, DiplomaTranscript } from '../api/diplomas'
import { useAuth } from '../auth/auth-context'
import '../catalog/catalogCourse.css'
import { useLoad } from '../dashboard/useLoad'
import { DiplomaTranscriptTable } from '../diplomas/DiplomaTranscriptTable'
import '../diplomas/diplomas.css'
import { EXPLORE_DIPLOMAS_PATH, diplomaFailureKey, diplomaPhotoOf, isDiplomaGone } from '../diplomas/diplomas.view'
import { useLocalized } from '../i18n/useLocalized'
import { CourseEnrollCard, CoursePageLayout } from '../publicCatalog/CoursePageLayout'
import type { CoursePageSection } from '../publicCatalog/CoursePageLayout'
import { money } from '../school/schoolYear.view'
import { formatDay, localizedLabel } from '../users/users.format'

// The course page's own look (CatalogCoursePage): the academy's turquoise.
const PAGE_THEME: ThemeConfig = {
  token: { colorPrimary: '#047c83' },
  components: { Button: { primaryShadow: '0 1px 2px rgba(4, 124, 131, 0.2)', defaultShadow: 'none' } },
}

export function CatalogDiplomaPage() {
  const { diplomaId = '' } = useParams()
  const { t, i18n } = useTranslation()
  const { language } = useLocalized()
  const navigate = useNavigate()
  const [version, setVersion] = useState(0)
  const loaded = useLoad<CatalogDiploma>(`diplomas:catalog:${diplomaId}:${version}`, true, (signal) => getCatalogDiploma(diplomaId, signal))
  // The course page's own back button (publicCourse.css `.course-back`), readable on the turquoise band.
  const back = (
    <button type="button" className="course-back" onClick={() => void navigate(EXPLORE_DIPLOMAS_PATH)}>
      <span className="course-back__icon" aria-hidden="true">
        {i18n.dir() === 'rtl' ? <ArrowRightOutlined /> : <ArrowLeftOutlined />}
      </span>
      {t('diplomas.catalog.page.back')}
    </button>
  )

  if (loaded.error) {
    return (
      <>
        <Button style={{ marginBottom: 12 }} icon={i18n.dir() === 'rtl' ? <ArrowRightOutlined /> : <ArrowLeftOutlined />} onClick={() => void navigate(EXPLORE_DIPLOMAS_PATH)}>
          {t('diplomas.catalog.page.back')}
        </Button>
        <Alert
          type={isDiplomaGone(loaded.error) ? 'warning' : 'error'}
          showIcon
          title={isDiplomaGone(loaded.error) ? t('diplomas.catalog.page.notFound') : t(diplomaFailureKey(loaded.error))}
          action={isDiplomaGone(loaded.error) ? undefined : <Button size="small" onClick={loaded.retry}>{t('diplomas.retry')}</Button>}
        />
      </>
    )
  }
  const diploma = loaded.data
  if (!diploma) return <Skeleton active paragraph={{ rows: 8 }} />

  const name = localizedLabel(diploma.name, language)
  const description = diploma.description ? localizedLabel(diploma.description, language) : ''
  const hours = diploma.courses.reduce((sum, course) => sum + (course.durationHours ?? 0), 0)
  const badges = [
    { key: 'type' as const, text: t('diplomas.catalog.page.type') },
    { key: 'subject' as const, text: t('diplomas.catalog.page.series', { count: diploma.courses.length }) },
    ...(hours > 0 ? [{ key: 'duration' as const, text: t('diplomas.catalog.page.hours', { count: hours }) }] : []),
  ]

  const sections: CoursePageSection[] = [
    ...(diploma.myEnrollmentId
      ? [{ id: 'diploma-transcript', label: t('diplomas.transcriptMine'), content: <MyTranscript enrollmentId={diploma.myEnrollmentId} /> }]
      : []),
    {
      id: 'diploma-courses',
      label: t('diplomas.catalog.page.coursesSection'),
      content: (
        <ol className="catalog-course__syllabus" data-testid="diploma-course-series">
          {diploma.courses.map((course) => (
            <li key={course.id} className="catalog-course__lesson">
              <span className="catalog-course__lesson-number" aria-hidden="true">
                <bdi dir="ltr">{course.position}</bdi>
              </span>
              <div className="catalog-course__lesson-body">
                <span className="catalog-course__lesson-title">{localizedLabel(course.name, language)}</span>
                {course.description ? <span className="catalog-course__lesson-text">{localizedLabel(course.description, language)}</span> : null}
                <span className="catalog-course__lesson-minutes">
                  {t('diplomas.courses.lessons', { count: course.lessonCount })}
                  {course.durationHours ? ` · ${t('diplomas.catalog.page.hours', { count: course.durationHours })}` : ''}
                </span>
                <span>
                  <Button type="link" size="small" style={{ paddingInline: 0 }} onClick={() => void navigate(`/catalog/${encodeURIComponent(course.id)}`)}>
                    {t('diplomas.catalog.page.openCourse')}
                  </Button>
                </span>
              </div>
            </li>
          ))}
        </ol>
      ),
    },
    {
      id: 'diploma-how',
      label: t('diplomas.catalog.page.howSection'),
      content: (
        <ul style={{ margin: 0, paddingInlineStart: 20, lineHeight: 1.9 }}>
          <li>{diploma.sequential ? t('diplomas.catalog.page.howSequential') : t('diplomas.catalog.page.howFree')}</li>
          <li>{t('diplomas.catalog.page.howCertificate')}</li>
          <li>{t('diplomas.catalog.page.howPrior')}</li>
        </ul>
      ),
    },
  ]

  return (
    <ConfigProvider theme={PAGE_THEME}>
      <div className="catalog-course" data-testid="catalog-diploma-page">
        <CoursePageLayout
          variant="app"
          title={name}
          back={back}
          badges={badges}
          summary={description || undefined}
          aside={<EnrollCard diploma={diploma} onChanged={() => setVersion((value) => value + 1)} />}
          sections={sections}
          navLabel={name}
          bandPhoto={diplomaPhotoOf(diploma)}
        />
      </div>
    </ConfigProvider>
  )
}

function EnrollCard({ diploma, onChanged }: { diploma: CatalogDiploma; onChanged: () => void }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const navigate = useNavigate()
  const { message, modal } = App.useApp()
  const { user } = useAuth()
  const canJoin = user?.roles.includes('student') ?? false
  const name = localizedLabel(diploma.name, language)
  const price = diploma.feePlan ? money(diploma.feePlan.total, diploma.feePlan.currency, language) : null

  const join = (batch: CatalogBatch) =>
    modal.confirm({
      title: t('diplomas.catalog.joinConfirm', { diploma: name, batch: batch.name }),
      content: price ? t('diplomas.catalog.joinPaid', { amount: price }) : t('diplomas.catalog.joinFree'),
      okText: t('diplomas.catalog.join'),
      cancelText: t('diplomas.form.cancel'),
      onOk: async () => {
        try {
          await joinDiplomaBatch(batch.id)
          message.success(t('diplomas.catalog.joined'))
          void navigate('/my-diplomas')
        } catch (failure) {
          message.error(t(diplomaFailureKey(failure)))
          onChanged()
        }
      },
    })

  return (
    <CourseEnrollCard courseId={diploma.id} coverUrl={diplomaPhotoOf(diploma)} testId="diploma-enroll-card">
      <Descriptions
        className="catalog-course__facts"
        size="small"
        column={1}
        colon={false}
        items={[
          { key: 'price', label: t('diplomas.catalog.page.price'), children: price ? <bdi>{price}</bdi> : t('diplomas.free') },
          { key: 'courses', label: t('diplomas.catalog.page.courses'), children: t('diplomas.coursesCount', { count: diploma.courses.length }) },
          { key: 'order', label: t('diplomas.catalog.page.order'), children: diploma.sequential ? t('diplomas.sequential') : t('diplomas.freeOrder') },
        ]}
      />
      {diploma.myEnrollmentId ? (
        <Button type="primary" block onClick={() => void navigate('/my-diplomas')}>
          {t('diplomas.catalog.page.openMine')}
        </Button>
      ) : (
        <Flex vertical gap={8}>
          <Typography.Text strong>{t('diplomas.catalog.page.batches')}</Typography.Text>
          {diploma.batches.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('diplomas.catalog.noBatch')} />
          ) : (
            diploma.batches.map((batch) => (
              <Flex key={batch.id} justify="space-between" align="center" gap={8} wrap data-testid={`diploma-batch-${batch.id}`}>
                <Flex vertical>
                  <span>{batch.name}</span>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {t('diplomas.batches.startsOn', { date: formatDay(batch.startsOn, language) })}
                    {batch.seatsLeft !== null ? ` · ${t('diplomas.catalog.seatsLeft', { count: batch.seatsLeft })}` : ''}
                  </Typography.Text>
                </Flex>
                {canJoin ? (
                  <Button type="primary" disabled={batch.seatsLeft === 0} onClick={() => join(batch)}>
                    {t('diplomas.catalog.join')}
                  </Button>
                ) : null}
              </Flex>
            ))
          )}
          {!canJoin && diploma.batches.length > 0 ? <Typography.Text type="secondary">{t('diplomas.catalog.page.guardianNote')}</Typography.Text> : null}
        </Flex>
      )}
    </CourseEnrollCard>
  )
}

/** This diploma's own transcript for the student in it (API-404) — the same table as in «دبلوماتي». */
function MyTranscript({ enrollmentId }: { enrollmentId: string }) {
  const { t } = useTranslation()
  const loaded = useLoad<DiplomaTranscript>(`diplomas:transcript:${enrollmentId}`, true, (signal) => getDiplomaTranscript(enrollmentId, signal))
  if (loaded.error) return <Alert type="warning" showIcon title={t(diplomaFailureKey(loaded.error))} />
  if (!loaded.data) return <Skeleton active paragraph={{ rows: 3 }} />
  return <DiplomaTranscriptTable standing={loaded.data} />
}
