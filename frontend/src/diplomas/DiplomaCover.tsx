// TSK-098 — a diploma's background photo: the diploma's own cover, else the first photo of its courses (a diploma is a
// series of those courses — `diplomaPhotoOf()`), else a tinted plate with the diploma mark. A picture that fails to load
// falls back to the plate. Decorative (`alt=""`): the diploma's name is always written beside it.
import { DeploymentUnitOutlined } from '@ant-design/icons'
import { useState } from 'react'
import type { CSSProperties } from 'react'
import { placeholderTintOf } from '../publicCatalog/publicCatalog.view'
import { diplomaPhotoOf } from './diplomas.view'
import type { DiplomaPhotoSource } from './diplomas.view'
import './diplomas.css'

export function DiplomaCover({ id, diploma, ratio = '16 / 7', style }: { id: string; diploma: DiplomaPhotoSource; ratio?: string; style?: CSSProperties }) {
  const src = diplomaPhotoOf(diploma)
  const [broken, setBroken] = useState<string | null>(null)
  return (
    <div className={`diploma-cover diploma-cover--t${placeholderTintOf(id)}`} style={{ aspectRatio: ratio, ...style }} data-testid="diploma-cover">
      <DeploymentUnitOutlined className="diploma-cover__mark" aria-hidden="true" />
      {src && src !== broken ? (
        <img className="diploma-cover__img" src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setBroken(src)} />
      ) : null}
    </div>
  )
}
