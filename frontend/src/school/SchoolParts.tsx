// Small shared parts of the office's school pages (MOD-21): the heading with its way back, the «could not load»
// state, a labelled count, and the active/inactive switch of a form with its warning.
import { ArrowLeftOutlined, ArrowRightOutlined } from '@ant-design/icons'
import { Alert, Breadcrumb, Button, Empty, Flex, Space, Typography } from 'antd'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { isGone, schoolFailureKey } from './school.view'
import './school.css'

export interface Crumb {
  title: string
  /** Absent for the page itself. */
  to?: string
}

interface SchoolHeadingProps {
  title: ReactNode
  /** The pages above this one, from the top; the page itself last, without `to`. */
  crumbs: readonly Crumb[]
  /** Beside the title: the state, the parent's name. */
  tags?: ReactNode
  subtitle?: string | null
  extra?: ReactNode
}

/** The heading of a page inside the school: the way up as breadcrumbs, a back button, the title and its actions. */
export function SchoolHeading({ title, crumbs, tags, subtitle, extra }: SchoolHeadingProps) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const parent = [...crumbs].reverse().find((crumb) => crumb.to !== undefined)
  return (
    <header className="school-heading">
      <Breadcrumb items={crumbs.map((crumb) => ({ title: crumb.to ? <Link to={crumb.to}>{crumb.title}</Link> : <bdi>{crumb.title}</bdi> }))} />
      <Flex justify="space-between" align="center" wrap gap={12}>
        <Flex align="center" wrap gap={12} className="school-heading__main">
          {parent?.to ? (
            <Button icon={i18n.dir() === 'rtl' ? <ArrowRightOutlined /> : <ArrowLeftOutlined />} aria-label={t('school.back')} onClick={() => void navigate(parent.to!)} />
          ) : null}
          <Typography.Title level={3} style={{ margin: 0 }}>
            <bdi>{title}</bdi>
          </Typography.Title>
          {tags}
        </Flex>
        {extra ? (
          <Space wrap size={8}>
            {extra}
          </Space>
        ) : null}
      </Flex>
      {subtitle ? <Typography.Text type="secondary">{subtitle}</Typography.Text> : null}
    </header>
  )
}

/** A page or tab that could not be read: gone (with its own words), or a failure with «try again». */
export function LoadFailure({ error, goneText, onRetry }: { error: unknown; goneText?: string; onRetry: () => void }) {
  const { t } = useTranslation()
  if (goneText && isGone(error)) return <Empty description={goneText} />
  return (
    <Alert
      type="error"
      showIcon
      title={t('school.loadError')}
      description={t(schoolFailureKey(error))}
      action={
        <Button size="small" onClick={onRetry}>
          {t('school.retry')}
        </Button>
      }
    />
  )
}

export type CountKind = 'sections' | 'students' | 'subjects' | 'teachers' | 'lessons' | 'exams'

/** «٣ شعب» with its icon, in the plural form of the language. */
export function Count({ kind, count, icon }: { kind: CountKind; count: number; icon?: ReactNode }) {
  const { t } = useTranslation()
  return (
    <span className="school-count">
      {icon} {t(`school.counts.${kind}`, { count })}
    </span>
  )
}
