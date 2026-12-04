import type { mediaUpload as ar } from '../ar/mediaUpload'

// TSK-092: uploading a lesson file (a picture, a PDF or an audio file) from the device instead of pasting a link.
export const mediaUpload: typeof ar = {
  button: 'Upload from device',
  replace: 'Upload another file',
  uploading: 'Uploading… {{percent}}%',
  cancel: 'Cancel upload',
  done: 'Uploaded “{{name}}”',
  hint: {
    audio: 'Or upload an audio file from your device (mp3, m4a, ogg or wav, up to {{max}} MB). Its length is read automatically.',
    pdf: 'Or upload a PDF from your device (up to {{max}} MB).',
    image: 'Or upload a picture from your device (png, jpg or webp, up to {{max}} MB).',
    file: 'Or upload a file from your device: a PDF, a picture or an audio file (up to {{max}} MB).',
    cover: 'Or upload the cover picture from your device (png, jpg or webp, up to {{max}} MB).',
  },
  errors: {
    type: 'This kind of file cannot be uploaded here. Video stays a YouTube or Vimeo link.',
    size: 'The file is larger than the limit ({{max}} MB).',
    empty: 'The file is empty.',
    invalid: 'The file is damaged or is not the type it claims to be.',
    dimensions: 'The picture is too large (at most 8000 pixels a side).',
    quota: 'The academy’s space for files is full. Remove old files or use links.',
    forbidden: 'You may not edit the lessons of this course.',
    notFound: 'This course no longer exists.',
    unavailable: 'The file could not be saved right now. Try again shortly.',
    network: 'The connection dropped during the upload. Try again.',
    generic: 'The file could not be uploaded.',
  },
}
