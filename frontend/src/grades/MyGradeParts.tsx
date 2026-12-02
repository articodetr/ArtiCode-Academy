// The parts of one «my grades» item (API-129, J-F50) that «درجاتي» and a school subject's page (MOD-21) share: the
// class's assignments and published exams with the student's own scores, and the final grade once it is fixed. Every
// number is the server's — no running average (D-R48).
import { Flex, Space, Tag, Typography, theme } from 'antd'
import { useTranslation } from 'react-i18next'
import type { MyFinalGrade, MyGradeComponent, MyGradeItem } from '../api/myGrades'
import { scoreText } from '../assignments/myAssignments.view'
import { useLocalized } from '../i18n/useLocalized'
import { formatDateTime, localizedLabel } from '../users/users.format'
import { GRADE_CELL_COLORS, bandText, isWeighted, percentText, scoreCellOf, scoreFromEarlierAttempt, statusKeyOf } from './myGrades.view'

function ComponentScore({ component }: { component: MyGradeComponent }) {
  const { t } = useTranslation()
  const cell = scoreCellOf(component)
  if (cell.kind === 'none') {
    return (
      <span>
        <Typography.Text type="secondary">{t('myGrades.outOf', { max: component.maxScore })}</Typography.Text>
        {component.status === 'excused' ? (
          <>
            <br />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {t('myGrades.excusedNote')}
            </Typography.Text>
          </>
        ) : null}
      </span>
    )
  }
  return (
    <span>
      <Typography.Text strong>
        <span dir="ltr">{scoreText(cell.kind === 'score' ? cell.score : cell.value, component.maxScore)}</span>
      </Typography.Text>
      {cell.kind === 'score' && cell.adjusted !== null ? (
        <>
          <br />
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {`${t('myGrades.afterPenalty')} `}
            <span dir="ltr">{scoreText(cell.adjusted, component.maxScore)}</span>
          </Typography.Text>
        </>
      ) : null}
      {scoreFromEarlierAttempt(component) ? (
        <>
          <br />
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {t('myGrades.earlierAttempt')}
          </Typography.Text>
        </>
      ) : null}
    </span>
  )
}

/** The class's assignments then its published exams, in the server's order: one wrapping row each. */
export function GradeComponents({ item }: { item: Pick<MyGradeItem, 'components'> }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  const { token } = theme.useToken()
  if (item.components.length === 0) return <Typography.Text type="secondary">{t('myGrades.noComponents')}</Typography.Text>
  return (
    <ul aria-label={t('myGrades.components')} style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {item.components.map((component, index) => (
        <li
          key={`${component.kind}:${component.id}`}
          data-testid="my-grade-component"
          style={{ padding: '8px 0', borderTop: index === 0 ? undefined : `1px solid ${token.colorBorderSecondary}` }}
        >
          <Flex justify="space-between" align="center" wrap gap={8}>
            <Space size={6} wrap>
              <Tag color={component.kind === 'exam' ? 'purple' : 'cyan'}>{t(`myGrades.kind.${component.kind}`)}</Tag>
              <Typography.Text strong>{localizedLabel(component.title, language)}</Typography.Text>
            </Space>
            <Space size={8} wrap align="center">
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {isWeighted(component) ? t('myGrades.weight', { weight: component.weight }) : t('myGrades.informational')}
              </Typography.Text>
              <Tag color={GRADE_CELL_COLORS[component.status]}>{t(`myGrades.status.${statusKeyOf(component)}`)}</Tag>
              {component.late ? <Tag color="volcano">{t('myGrades.late')}</Tag> : null}
              <ComponentScore component={component} />
            </Space>
          </Flex>
        </li>
      ))}
    </ul>
  )
}

/** The final grade as the server fixed it, or the «not fixed yet» state — never a running average (D-R48). */
export function FinalGrade({ final }: { final: MyFinalGrade | null }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  return (
    <div data-testid="my-final-grade" style={{ flex: '0 1 auto', minWidth: 0 }}>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {t('myGrades.final.title')}
      </Typography.Text>
      {final ? (
        <>
          <div>
            <Typography.Text strong style={{ fontSize: 22 }}>
              <span dir="ltr">{percentText(final.percent)}</span>
            </Typography.Text>
          </div>
          <Space size={4} wrap>
            <Typography.Text strong>{bandText(final, language)}</Typography.Text>
            <Tag color={final.isPass ? 'green' : 'red'}>{t(final.isPass ? 'myGrades.final.pass' : 'myGrades.final.fail')}</Tag>
          </Space>
          <div>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {t('myGrades.final.finalizedAt', { date: formatDateTime(final.finalizedAt, language) })}
            </Typography.Text>
          </div>
        </>
      ) : (
        <>
          <div>
            <Typography.Text strong>{t('myGrades.final.pending')}</Typography.Text>
          </div>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {t('myGrades.final.pendingHint')}
          </Typography.Text>
        </>
      )}
    </div>
  )
}
