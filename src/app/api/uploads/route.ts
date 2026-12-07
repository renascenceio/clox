import { NextResponse } from 'next/server'
import { assertProjectAdmin, requireUser } from '@/lib/projects/server'
import { createUploadSlot } from '@/lib/storage/uploads'
import { fileUrl } from '@/lib/storage/file-url'
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL } from '@/lib/upload-limits'

/**
 * POST /api/uploads  { name, size, projectId? }
 *
 * Hands out a one-time slot so the browser can put a file straight into
 * storage. Personal files land in the caller's own folder; project files
 * need project admin rights and land in the project's folder.
 */
export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}))
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const size = Number(body.size)
    if (!name) return NextResponse.json({ error: 'File name is required' }, { status: 400 })
    if (!Number.isFinite(size) || size <= 0) return NextResponse.json({ error: 'File is empty' }, { status: 400 })
    if (size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: `"${name}" is larger than ${MAX_UPLOAD_LABEL}.` }, { status: 413 })
    }

    if (typeof body.projectId === 'string' && body.projectId) {
      await assertProjectAdmin(body.projectId)
      const slot = await createUploadSlot(`projects/${body.projectId}`, name)
      return NextResponse.json(slot)
    }

    const { user } = await requireUser()
    const slot = await createUploadSlot(`${user.id}/_uploads`, name)
    return NextResponse.json({ ...slot, url: fileUrl(slot.path) })
  } catch (err) {
    const e = err as Error & { status?: number }
    return NextResponse.json({ error: e.message }, { status: e.status ?? 500 })
  }
}
