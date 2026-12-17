// The certificate on the public home page: what makes it worth having — anybody can check it — with the way to the
// public check (/verify) and a drawing of one, framed by the star lattice of the page. The drawing carries no name,
// serial or grade and says it is a sample, so it can never pass for a real certificate.
import { CheckOutlined, SafetyCertificateOutlined } from '@ant-design/icons'
import { Button, Typography } from 'antd'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'

const POINTS = ['completion', 'serial', 'verify', 'print'] as const

export function HomeCertificate() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  return (
    <section id="certificate" className="public-home__section" aria-labelledby="public-home-certificate">
      <div className="public-home__container public-home__split">
        <div>
          <Typography.Title level={2} id="public-home-certificate" className="public-home__section-title">
            {t('publicHome.certificate.title')}
          </Typography.Title>
          <p className="public-home__section-subtitle">{t('publicHome.certificate.text')}</p>
          <ul className="public-home__checks">
            {POINTS.map((key) => (
              <li key={key}>
                <CheckOutlined aria-hidden="true" />
                {t(`publicHome.certificate.points.${key}`)}
              </li>
            ))}
          </ul>
          <Button type="primary" size="large" className="public-home__pill-button" icon={<SafetyCertificateOutlined />} onClick={() => navigate('/verify')}>
            {t('publicHome.certificate.action')}
          </Button>
        </div>
        <div className="public-home__cert" aria-hidden="true">
          <div className="public-home__cert-paper">
            <span className="public-home__cert-sample">{t('publicHome.certificate.sample')}</span>
            <strong>{t('publicHome.certificate.sampleTitle')}</strong>
            <i className="public-home__cert-line public-home__cert-line--name" />
            <i className="public-home__cert-line" />
            <i className="public-home__cert-line public-home__cert-line--short" />
            <span className="public-home__cert-foot">
              <i />
              <span className="public-home__cert-seal">
                <CheckOutlined />
              </span>
              <i />
            </span>
          </div>
        </div>
      </div>
    </section>
  )
}
