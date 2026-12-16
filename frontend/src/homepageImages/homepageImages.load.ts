// The browser side of choosing a picture: reading its bytes and turning them into the
// `data:` URL of its preview. Nothing here sends anything; the rules live in
// homepageImages.rules.ts.
//
// The preview is a `data:` URL, never an object URL (`blob:`): the deployed app's
// Content-Security-Policy (deploy/Caddyfile, `img-src 'self' data: https:`) refuses
// `blob:` pictures, so an object URL would show nothing there.

/** The bytes of a chosen file (`Blob.arrayBuffer`, else a FileReader in an older browser). */
export function readPictureBytes(file: Blob): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof file.arrayBuffer === 'function') return file.arrayBuffer().then((buffer) => new Uint8Array(buffer))
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(reader.error ?? new Error('read failed'))
    reader.readAsArrayBuffer(file)
  })
}

/**
 * The `data:` URL of a picture's bytes under the type read from them (not the type the
 * browser guessed from the file name), for the preview.
 */
export function readPictureDataUrl(bytes: Uint8Array<ArrayBuffer>, contentType: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('read failed')))
    reader.onerror = () => reject(reader.error ?? new Error('read failed'))
    reader.readAsDataURL(new Blob([bytes], { type: contentType }))
  })
}
