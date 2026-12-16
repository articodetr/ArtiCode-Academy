// Fixtures of the public diplomas (CH-0458, TEST-409): API-405 cards and the API-406 detail, shaped like
// backend/src/diplomas/public-diplomas.dto.ts.
import type { PublicDiploma, PublicDiplomaCourse, PublicDiplomaDetail } from '../api/publicDiplomas'

export const PUBLIC_DIPLOMA_IDS = ['0199a000-0000-7000-8000-00000000d001', '0199a000-0000-7000-8000-00000000d002'] as const

export function makePublicDiplomaCourse(overrides: Partial<PublicDiplomaCourse> = {}): PublicDiplomaCourse {
  return {
    id: '0199a000-0000-7000-8000-00000000c001',
    code: 'CRS-00001',
    name: { ar: 'أساسيات بايثون' },
    coverImageUrl: null,
    position: 1,
    lessonCount: 4,
    description: { ar: 'المتغيرات والدوال' },
    durationHours: 10,
    published: true,
    ...overrides,
  }
}

export function makePublicDiploma(overrides: Partial<PublicDiploma> = {}): PublicDiploma {
  return {
    id: PUBLIC_DIPLOMA_IDS[0],
    code: 'DIP-00001',
    name: { ar: 'دبلوم البرمجة' },
    description: { ar: 'مسار من دورتين في البرمجة' },
    coverImageUrl: null,
    sequential: true,
    pricing: 'free',
    price: null,
    courses: [
      makePublicDiplomaCourse(),
      makePublicDiplomaCourse({ id: '0199a000-0000-7000-8000-00000000c002', code: 'CRS-00002', name: { ar: 'تطوير الويب' }, position: 2, lessonCount: 6, durationHours: 12 }),
    ],
    openBatches: 1,
    hasFreeSeat: true,
    nextStartsOn: '2099-01-10',
    ...overrides,
  }
}

export function makePublicDiplomaDetail(overrides: Partial<PublicDiplomaDetail> = {}): PublicDiplomaDetail {
  return {
    ...makePublicDiploma(),
    batches: [{ name: 'دفعة الربيع', startsOn: '2099-01-10', status: 'open', hasFreeSeat: true }],
    ...overrides,
  }
}
