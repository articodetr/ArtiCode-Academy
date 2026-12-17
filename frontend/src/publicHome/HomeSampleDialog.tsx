// The window a sample card of the home page opens (a class or a news item — homeSamples.ts): its picture, its words and,
// always, the line that says it is a sample.
import { InfoCircleOutlined } from '@ant-design/icons'
import { Button, Modal } from 'antd'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

export function HomeSampleDialog({ open, title, image, note, onClose, children }: { open: boolean; title: string; image: string; note: string; onClose: () => void; children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <Modal
      open={open}
      onCancel={onClose}
      title={title}
      width={640}
      centered
      destroyOnHidden
      rootClassName="public-dialog"
      footer={
        <Button type="primary" onClick={onClose}>
          {t('publicHomeSamples.close')}
        </Button>
      }
    >
      <img className="public-dialog__picture" src={image} alt="" />
      {children}
      <p className="public-dialog__note">
        <InfoCircleOutlined aria-hidden="true" />
        {note}
      </p>
    </Modal>
  )
}
