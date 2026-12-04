// TSK-092 — the words of an upload's failure and the size hint of a field (MediaUploadButton).
import type { TFunction } from 'i18next'
import { ApiError } from '../api/client'
import { LESSON_MEDIA_TYPES, megabytes } from './media.rules'
import type { LocalFileProblem, MediaFamily } from './media.rules'

/** The message of a local problem or of the server's refusal (API-370 codes). */
export function uploadFailureMessage(t: TFunction, failure: LocalFileProblem | unknown): string {
  if (failure && typeof failure === 'object' && 'kind' in failure) {
    const problem = failure as LocalFileProblem
    if (problem.kind === 'size') return t('mediaUpload.errors.size', { max: megabytes(problem.maxBytes) })
    return t(`mediaUpload.errors.${problem.kind}`)
  }
  if (failure instanceof ApiError) {
    const body = (failure.body ?? {}) as { maxBytes?: unknown; reason?: unknown }
    switch (failure.code) {
      case 'media_type_unsupported':
        return t('mediaUpload.errors.type')
      case 'media_too_large':
        return t('mediaUpload.errors.size', { max: typeof body.maxBytes === 'number' ? megabytes(body.maxBytes) : 20 })
      case 'media_invalid':
        return t(body.reason === 'dimensions' ? 'mediaUpload.errors.dimensions' : body.reason === 'empty' ? 'mediaUpload.errors.empty' : 'mediaUpload.errors.invalid')
      case 'media_quota_exceeded':
        return t('mediaUpload.errors.quota')
      case 'permission_denied':
        return t('mediaUpload.errors.forbidden')
      case 'course_not_found':
        return t('mediaUpload.errors.notFound')
      case 'media_storage_unavailable':
        return t('mediaUpload.errors.unavailable')
      default:
        return failure.status === 0 ? t('mediaUpload.errors.network') : t('mediaUpload.errors.generic')
    }
  }
  return t('mediaUpload.errors.generic')
}

/** The largest file any of these families takes, for the hint. */
export function largestOf(families: readonly MediaFamily[]): number {
  return Math.max(...Object.values(LESSON_MEDIA_TYPES).filter((type) => families.includes(type.family)).map((type) => type.maxBytes))
}
