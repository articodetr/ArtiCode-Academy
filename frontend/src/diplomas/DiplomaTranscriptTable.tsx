// TSK-098 — a diploma's own transcript inside the app: every course of the diploma in its order with the student's final
// grade and state, then the diploma's average, its band and the certificate's serial once issued. It reads only what
// the server sent (the standing of «دبلوماتي» or API-404) — nothing is computed here. The printable copy is
// /diploma-transcript/:id (DiplomaTranscriptPage).
import { PrinterOutlined } from '@ant-design/icons'
import { Button, Flex, Table, Tag, Typography } from 'antd'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import type { DiplomaStanding } from '../api/diplomas'
import { useLocalized } from '../i18n/useLocalized'
import { percentText } from '../school/schoolYear.view'
import { localizedLabel } from '../users/users.format'
import { COURSE_STATE_COLORS, transcriptPath } from './diplomas.view'

type Props = Pick<DiplomaStanding, 'id' | 'courses' | 'average' | 'label' | 'certificate'>

export function DiplomaTranscriptTable({ standing }: { standing: Props }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const navigate = useNavigate()
  return (
    <Flex vertical gap={8} data-testid="diploma-transcript-inline">
      <Table
        size="small"
        rowKey="courseId"
        pagination={false}
        scroll={{ x: true }}
        dataSource={standing.courses}
        columns={[
          { key: 'position', title: '#', width: 48, render: (_, course) => course.position },
          { key: 'course', title: t('diplomas.transcript.course'), render: (_, course) => <bdi>{localizedLabel(course.name, language)}</bdi> },
          { key: 'percent', title: t('diplomas.transcript.percent'), render: (_, course) => <bdi dir="ltr">{percentText(course.percent)}</bdi> },
          { key: 'grade', title: t('diplomas.transcript.grade'), render: (_, course) => (course.label ? localizedLabel(course.label, language) : '—') },
          {
            key: 'state',
            title: t('diplomas.transcript.state'),
            render: (_, course) => (
              <Flex gap={4} wrap>
                <Tag color={COURSE_STATE_COLORS[course.state]}>{t(`diplomas.mine.courseState.${course.state}`)}</Tag>
                {course.priorCredit ? <Tag color="cyan">{t('diplomas.mine.priorCredit')}</Tag> : null}
              </Flex>
            ),
          },
        ]}
      />
      <Flex justify="space-between" align="center" wrap gap={8}>
        <Typography.Text strong>
          {t('diplomas.transcript.average')}: <bdi dir="ltr">{percentText(standing.average)}</bdi>
          {standing.label ? ` — ${localizedLabel(standing.label, language)}` : ''}
          {standing.certificate ? ` · ${t('diplomas.transcript.certificate', { serial: standing.certificate.serial })}` : ''}
        </Typography.Text>
        <Button size="small" icon={<PrinterOutlined />} onClick={() => void navigate(transcriptPath(standing.id))}>
          {t('diplomas.transcriptPrint')}
        </Button>
      </Flex>
    </Flex>
  )
}
