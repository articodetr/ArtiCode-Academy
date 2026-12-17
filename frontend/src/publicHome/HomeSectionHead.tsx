// The head of a section of the public home page: its heading and one line at the reading side and, at the other end of
// the same row, the one way on to the full list (under the line on a phone). `badge`: a small label over the heading
// («نموذج تجريبي» on the sample sections, TSK-100).
import { ArrowLeftOutlined, ArrowRightOutlined } from '@ant-design/icons'
import { Button, Typography } from 'antd'
import { useNavigate } from 'react-router'
import { useLocalized } from '../i18n/useLocalized'

interface HomeSectionHeadProps {
  id: string
  title: string
  text?: string | null
  badge?: string
  action?: { label: string; path: string } | null
}

export function HomeSectionHead({ id, title, text, badge, action }: HomeSectionHeadProps) {
  const navigate = useNavigate()
  const { language } = useLocalized()
  return (
    <div className="public-home__section-head">
      <div>
        {badge ? <span className="public-home__badge">{badge}</span> : null}
        <Typography.Title level={2} id={id} className="public-home__section-title">
          {title}
        </Typography.Title>
        {text ? <p className="public-home__section-subtitle">{text}</p> : null}
      </div>
      {action ? (
        <Button
          className="public-home__all"
          size="large"
          icon={language === 'ar' ? <ArrowLeftOutlined /> : <ArrowRightOutlined />}
          iconPlacement="end"
          onClick={() => navigate(action.path)}
        >
          {action.label}
        </Button>
      ) : null}
    </div>
  )
}
