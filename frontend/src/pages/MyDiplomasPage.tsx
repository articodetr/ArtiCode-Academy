// TSK-098 (roadmap §4x, D-R235) — «دبلوماتي»: each diploma enrollment of the student with its courses in order and
// their state (passed, studying now, waiting, locked until the previous one is passed), the server's average and band,
// the waiting invoice of a request (cancellable by the student), the certificate and the transcript. A guardian reads a
// linked child's (`?student=`), read only. API-402/403; every number is the server's.
import { ReloadOutlined, SafetyCertificateOutlined } from '@ant-design/icons'
import { Alert, App, Button, Card, Col, Collapse, Empty, List, Progress, Row, Select, Skeleton, Space, Tag, Typography } from 'antd'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router'
import { cancelMyDiplomaRequest, getMyDiplomas } from '../api/diplomas'
import type { DiplomaStanding, MyDiplomas } from '../api/diplomas'
import { useAuth } from '../auth/auth-context'
import { PageHeader } from '../components/PageHeader'
import { useLoad } from '../dashboard/useLoad'
import { DiplomaCover } from '../diplomas/DiplomaCover'
import { DiplomaTranscriptTable } from '../diplomas/DiplomaTranscriptTable'
import { COURSE_STATE_COLORS, EXPLORE_DIPLOMAS_PATH, ENROLLMENT_STATUS_COLORS, diplomaFailureKey, progressPercent, studyPath } from '../diplomas/diplomas.view'
import { useLocalized } from '../i18n/useLocalized'
import { money, percentText } from '../school/schoolYear.view'
import { displayNameOf, formatDateTime, localizedLabel } from '../users/users.format'

export function MyDiplomasPage() {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const chosen = params.get('student') ?? undefined
  const loaded = useLoad<MyDiplomas>(`diplomas:mine:${chosen ?? ''}`, true, (signal) => getMyDiplomas(signal, chosen))
  const isStudent = user?.roles.includes('student') ?? false
  const data = loaded.data
  const current = data?.students.find((student) => student.id === data.studentId)
  const readOnly = current?.relation !== 'self'

  return (
    <>
      <PageHeader
        title={t('diplomas.mine.title')}
        subtitle={isStudent ? t('diplomas.mine.subtitle') : t('diplomas.mine.subtitleGuardian')}
        extra={
          <Space>
            {isStudent ? <Button onClick={() => void navigate(EXPLORE_DIPLOMAS_PATH)}>{t('diplomas.explore.open')}</Button> : null}
            <Button icon={<ReloadOutlined />} onClick={loaded.retry} aria-label={t('diplomas.refresh')} />
          </Space>
        }
      />
      {data && data.students.length > 1 ? (
        <Space style={{ marginBottom: 16 }}>
          <Typography.Text>{t('diplomas.mine.student')}</Typography.Text>
          <Select
            aria-label={t('diplomas.mine.student')}
            value={data.studentId ?? undefined}
            style={{ minWidth: 220 }}
            onChange={(value: string) => setParams(value === user?.id ? {} : { student: value })}
            options={data.students.map((student) => ({ value: student.id, label: displayNameOf(student) }))}
          />
        </Space>
      ) : null}
      {loaded.error ? (
        <Alert
          type="error"
          showIcon
          title={t('diplomas.mine.loadError')}
          description={t(diplomaFailureKey(loaded.error))}
          action={<Button size="small" onClick={loaded.retry}>{t('diplomas.retry')}</Button>}
        />
      ) : !data ? (
        <Card>
          <Skeleton active />
        </Card>
      ) : data.items.length === 0 ? (
        <Card>
          <Empty description={readOnly ? t('diplomas.mine.emptyGuardian') : t('diplomas.mine.empty')}>
            {isStudent ? (
              <Button type="primary" onClick={() => void navigate(EXPLORE_DIPLOMAS_PATH)}>
                {t('diplomas.mine.explore')}
              </Button>
            ) : null}
          </Empty>
        </Card>
      ) : (
        <Space orientation="vertical" size={16} style={{ width: '100%' }}>
          {data.items.map((item) => (
            <DiplomaCard key={item.id} item={item} readOnly={readOnly} onChanged={loaded.retry} language={language} />
          ))}
        </Space>
      )}
    </>
  )
}

function DiplomaCard({ item, readOnly, onChanged, language }: { item: DiplomaStanding; readOnly: boolean; onChanged: () => void; language: ReturnType<typeof useLocalized>['language'] }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { message, modal } = App.useApp()
  const name = localizedLabel(item.diploma.name, language)
  const total = item.courses.length

  const cancel = () =>
    modal.confirm({
      title: t('diplomas.mine.cancelConfirm', { name }),
      okText: t('diplomas.mine.cancelRequest'),
      okButtonProps: { danger: true },
      cancelText: t('diplomas.form.cancel'),
      onOk: async () => {
        try {
          await cancelMyDiplomaRequest(item.id)
          message.success(t('diplomas.mine.cancelled'))
          onChanged()
        } catch (failure) {
          message.error(t(diplomaFailureKey(failure)))
        }
      },
    })

  return (
    <Card
      cover={<DiplomaCover id={item.diploma.id} diploma={item} ratio="16 / 4" />}
      data-testid={`my-diploma-${item.id}`}
      title={
        <Space wrap>
          <span>{name}</span>
          <Tag color={ENROLLMENT_STATUS_COLORS[item.status]}>{t(`diplomas.students.status.${item.status}`)}</Tag>
          <Tag>{item.sequential ? t('diplomas.sequential') : t('diplomas.freeOrder')}</Tag>
        </Space>
      }
      extra={
        <Space wrap>
          {item.certificate ? (
            <Button icon={<SafetyCertificateOutlined />} onClick={() => void navigate(`/my-certificates/${encodeURIComponent(item.certificate!.id)}/print`)}>
              {t('diplomas.mine.certificate')}
            </Button>
          ) : null}
        </Space>
      }
    >
      <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
        {item.batch.name}
        {item.completedAt ? ` · ${t('diplomas.mine.completedOn', { date: formatDateTime(item.completedAt, language) })}` : ''}
      </Typography.Paragraph>

      {item.status === 'pending' ? (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          title={item.invoice && item.invoice.paymentState === 'paid' ? t('diplomas.mine.waitingPaid') : t('diplomas.mine.waitingTitle')}
          description={
            item.invoice ? (
              <bdi>
                {t('diplomas.mine.invoice', {
                  number: item.invoice.number ?? '',
                  paid: money(item.invoice.paid, item.invoice.currency, language),
                  total: money(item.invoice.total, item.invoice.currency, language),
                })}
              </bdi>
            ) : undefined
          }
          action={
            readOnly ? undefined : (
              <Button size="small" danger onClick={cancel}>
                {t('diplomas.mine.cancelRequest')}
              </Button>
            )
          }
        />
      ) : null}

      <Row gutter={[16, 8]} align="middle" style={{ marginBottom: 12 }}>
        <Col flex="auto">
          <Progress percent={progressPercent(item.passed, total)} aria-label={t('diplomas.mine.progress', { passed: item.passed, total })} />
          <Typography.Text type="secondary">{t('diplomas.mine.progress', { passed: item.passed, total })}</Typography.Text>
        </Col>
        <Col>
          <Space orientation="vertical" size={0} align="center">
            <Typography.Text type="secondary">{t('diplomas.mine.average')}</Typography.Text>
            <Typography.Title level={4} style={{ margin: 0 }}>
              <bdi dir="ltr">{percentText(item.average)}</bdi>
            </Typography.Title>
            {item.label ? <Typography.Text>{localizedLabel(item.label, language)}</Typography.Text> : null}
          </Space>
        </Col>
      </Row>

      <List
        bordered
        dataSource={item.courses}
        renderItem={(course) => {
          const study = readOnly ? null : studyPath(course.courseId, course.classId)
          return (
            <List.Item
              actions={
                study && course.state !== 'locked'
                  ? [
                      <Button key="study" type={course.state === 'studying' ? 'primary' : 'default'} size="small" onClick={() => void navigate(study)}>
                        {t('diplomas.mine.study')}
                      </Button>,
                    ]
                  : []
              }
            >
              <List.Item.Meta
                title={
                  <Space wrap>
                    <Tag>{course.position}</Tag>
                    <span>{localizedLabel(course.name, language)}</span>
                    <Tag color={COURSE_STATE_COLORS[course.state]}>{t(`diplomas.mine.courseState.${course.state}`)}</Tag>
                    {course.priorCredit ? <Tag color="cyan">{t('diplomas.mine.priorCredit')}</Tag> : null}
                  </Space>
                }
                description={
                  <Space wrap separator="·">
                    {course.percent !== null ? (
                      <span>
                        <bdi dir="ltr">{percentText(course.percent)}</bdi>
                        {course.label ? ` ${localizedLabel(course.label, language)}` : ''}
                      </span>
                    ) : null}
                    {course.teacher ? <span>{t('diplomas.mine.teacher', { name: displayNameOf(course.teacher) })}</span> : null}
                  </Space>
                }
              />
            </List.Item>
          )
        }}
      />
      {/* The diploma's own transcript, inside it (the printable copy is a button away). */}
      {item.status !== 'pending' && item.status !== 'cancelled' ? (
        <Collapse
          style={{ marginTop: 12 }}
          items={[{ key: 'transcript', label: t('diplomas.transcriptSection'), children: <DiplomaTranscriptTable standing={item} /> }]}
        />
      ) : null}
    </Card>
  )
}
