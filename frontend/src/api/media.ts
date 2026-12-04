// TSK-092 — API-370 `POST /api/courses/:id/media`: the request body IS the
// file. Sent with XMLHttpRequest, the one browser API that reports upload
// progress; the access token and the one refresh-and-retry on a 401 follow
// apiRequest() (client.ts).
import { getAccessToken } from '../auth/token-store'
import type { LessonMediaType, MediaFamily } from '../media/media.rules'
import { ApiError, apiUrl, refreshSession } from './client'

/** Mirrors backend `CourseMediaDto`. */
export interface CourseMedia {
  file: string
  /** `/api/media/<file>` — what the lesson, the attachment or the cover keeps. */
  url: string
  contentType: LessonMediaType
  family: MediaFamily
  bytes: number
  name: string | null
}

export interface UploadOptions {
  /** 0..1 as the bytes leave the browser. */
  onProgress?: (fraction: number) => void
  signal?: AbortSignal
}

function send(courseId: string, file: Blob, type: LessonMediaType, name: string, token: string | null, options: UploadOptions): Promise<CourseMedia> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', apiUrl(`/api/courses/${encodeURIComponent(courseId)}/media`))
    xhr.withCredentials = true
    xhr.setRequestHeader('Content-Type', type)
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(name))
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) options.onProgress?.(event.loaded / event.total)
    }
    xhr.onload = () => {
      let body: unknown = null
      try {
        body = xhr.responseText ? JSON.parse(xhr.responseText) : null
      } catch {
        body = null
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(body as CourseMedia)
      else reject(new ApiError(xhr.status, `HTTP ${xhr.status}`, body))
    }
    xhr.onerror = () => reject(new ApiError(0, 'network error'))
    xhr.onabort = () => reject(new DOMException('aborted', 'AbortError'))
    if (options.signal) {
      if (options.signal.aborted) {
        xhr.abort()
        return
      }
      options.signal.addEventListener('abort', () => xhr.abort(), { once: true })
    }
    xhr.send(file)
  })
}

export async function uploadCourseMedia(courseId: string, file: File, type: LessonMediaType, options: UploadOptions = {}): Promise<CourseMedia> {
  try {
    return await send(courseId, file, type, file.name, getAccessToken(), options)
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error
    await refreshSession()
    options.onProgress?.(0)
    return send(courseId, file, type, file.name, getAccessToken(), options)
  }
}
