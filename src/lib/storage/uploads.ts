/**
 * Large uploads. The browser asks `/api/uploads` for a one-time signed
 * upload slot, puts the file straight into the `chat-outputs` bucket and
 * keeps the permanent `/api/files/…` link. Server routes read the bytes
 * back from storage with the helpers below — nothing big ever travels in
 * a request body (the hosting platform refuses bodies over 4.5 MB).
 */
import { chatOutputsBucket } from './chat-outputs'
import { MAX_UPLOAD_BYTES } from '@/lib/upload-limits'

/** Same rules as sandbox output names: no path tricks, sane length. */
export function safeUploadName(name: string): string {
  return name
    .replace(/[/\\]+/g, '_')
    .replace(/^\.+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160) || 'file'
}

/** One-time slot for `uploadToSignedUrl` in the browser (valid 2 hours). */
export async function createUploadSlot(folder: string, filename: string) {
  const path = `${folder}/${crypto.randomUUID()}/${safeUploadName(filename)}`
  const { data, error } = await chatOutputsBucket().createSignedUploadUrl(path)
  if (error || !data?.token) throw new Error(`Could not prepare the upload: ${error?.message ?? 'no token'}`)
  return { path, token: data.token }
}

/** `/api/files/<a>/<b>/…` (relative or absolute) → storage path. */
export function storedPathFromUrl(url: string): string | null {
  const m = url.match(/^(?:https?:\/\/[^/]+)?\/api\/files\/([^?#]+)/)
  if (!m) return null
  try {
    const parts = m[1].split('/').map(decodeURIComponent)
    if (parts.some(p => !p || p === '..' || p.includes('/'))) return null
    return parts.join('/')
  } catch {
    return null
  }
}

// Every chat turn resends the whole conversation, attachments included, so
// the same files are read again and again. Keep recent ones in memory.
const CACHE_LIMIT_BYTES = 200 * 1024 * 1024
const cache = new Map<string, Buffer>()
let cachedBytes = 0

function remember(path: string, buf: Buffer) {
  if (buf.byteLength > CACHE_LIMIT_BYTES / 4) return
  cache.delete(path)
  cache.set(path, buf)
  cachedBytes += buf.byteLength
  for (const [key, value] of Array.from(cache.entries())) {
    if (cachedBytes <= CACHE_LIMIT_BYTES) break
    cache.delete(key)
    cachedBytes -= value.byteLength
  }
}

/** Bytes of a stored file, or null when it doesn't exist. */
export async function readStoredFile(path: string): Promise<{ buf: Buffer; mime: string } | null> {
  const hit = cache.get(path)
  if (hit) {
    cache.delete(path)
    cache.set(path, hit)
    return { buf: hit, mime: mimeFromName(path) }
  }
  const { data } = await chatOutputsBucket().download(path)
  if (!data) return null
  const buf = Buffer.from(await data.arrayBuffer())
  remember(path, buf)
  return { buf, mime: data.type || mimeFromName(path) }
}

/** Vision APIs refuse big images (Anthropic: 5 MB, ~8000 px). Storage's
 *  image service shrinks them to 2048 px; small images go as they are. */
const VISION_DIRECT_BYTES = 3.5 * 1024 * 1024

async function readImageForModel(path: string): Promise<{ buf: Buffer; mime: string } | null> {
  const original = await readStoredFile(path)
  if (!original || original.buf.byteLength <= VISION_DIRECT_BYTES) return original
  try {
    const { data } = await chatOutputsBucket().createSignedUrl(path, 300, {
      transform: { width: 2048, height: 2048, resize: 'contain', quality: 80 },
    })
    if (data?.signedUrl) {
      const res = await fetch(data.signedUrl)
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer())
        return { buf, mime: res.headers.get('content-type')?.split(';')[0] || 'image/jpeg' }
      }
    }
  } catch (e) {
    console.error('[clox] image resize failed:', (e as Error).message)
  }
  return null
}

const toDataUrl = (mime: string, buf: Buffer) => `data:${mime};base64,${buf.toString('base64')}`

type Att = { name?: string; contentType?: string; url?: string }
type Msg = { experimental_attachments?: Att[] }

/**
 * Turns every stored attachment the caller owns into a data URL, so the
 * existing inline/extract/mount code reads it like a small attachment.
 * Images are shrunk for vision models unless `originalImages` is set.
 * Files that aren't the caller's, are missing or are oversized are dropped.
 */
export async function resolveStoredAttachments<T>(
  messages: T[],
  userId: string,
  opts: { originalImages?: boolean } = {},
): Promise<T[]> {
  return Promise.all(messages.map(async raw => {
    const m = raw as Msg
    if (!Array.isArray(m?.experimental_attachments) || m.experimental_attachments.length === 0) return raw
    const atts = await Promise.all(m.experimental_attachments.map(a => resolveOne(a, userId, opts)))
    return { ...m, experimental_attachments: atts.filter((a): a is Att => a !== null) } as T
  }))
}

async function resolveOne(att: Att, userId: string, opts: { originalImages?: boolean }): Promise<Att | null> {
  if (!att?.url || att.url.startsWith('data:')) return att
  const path = storedPathFromUrl(att.url)
  if (!path) return att
  if (!path.startsWith(`${userId}/`)) return null
  try {
    const isImage = (att.contentType ?? '').startsWith('image/')
    const file = isImage && !opts.originalImages ? await readImageForModel(path) : await readStoredFile(path)
    if (!file || file.buf.byteLength > MAX_UPLOAD_BYTES * 1.2) return null
    const mime = isImage ? file.mime : att.contentType || file.mime
    return { ...att, contentType: mime, url: toDataUrl(mime, file.buf) }
  } catch (e) {
    console.error('[clox] stored attachment unreadable:', path, (e as Error).message)
    return null
  }
}

const MIME_BY_EXT: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif',
  pdf: 'application/pdf', csv: 'text/csv', txt: 'text/plain', md: 'text/markdown', json: 'application/json',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', webm: 'audio/webm',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
}

function mimeFromName(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  return MIME_BY_EXT[ext] ?? 'application/octet-stream'
}
