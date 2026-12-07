import { NextResponse } from 'next/server'
import { getProjectForViewer, assertProjectAdmin, logActivity } from '@/lib/projects/server'

export const dynamic = 'force-dynamic'

/** `blob_url` of a file kept in the storage bucket: `storage:<path>`. */
const STORAGE_PREFIX = 'storage:'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const ctx = await getProjectForViewer(id)
    const { data, error } = await ctx.supabase
      .from('project_files')
      .select('id, name, content_type, size_bytes, blob_url, created_at, uploaded_by')
      .eq('project_id', id)
      .order('created_at', { ascending: false })
    if (error) throw error
    // Files kept in storage are opened through the member-checked link.
    const files = (data ?? []).map(f =>
      typeof f.blob_url === 'string' && f.blob_url.startsWith(STORAGE_PREFIX)
        ? { ...f, blob_url: `/api/projects/${id}/files/${f.id}` }
        : f,
    )
    return NextResponse.json({ files })
  } catch (err) {
    const e = err as Error & { status?: number }
    return NextResponse.json({ error: e.message }, { status: e.status ?? 500 })
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const ctx = await assertProjectAdmin(id)
    const body = await req.json().catch(() => ({}))
    const name = String(body.name ?? '').trim()
    const storagePath = typeof body.storage_path === 'string' ? body.storage_path : ''
    if (storagePath) {
      const parts: string[] = storagePath.split('/')
      // Only slots handed out by /api/uploads for THIS project.
      if (parts.length !== 4 || parts[0] !== 'projects' || parts[1] !== id || parts.some(p => !p || p === '..')) {
        return NextResponse.json({ error: 'Invalid file location' }, { status: 400 })
      }
    }
    const blob_url = storagePath ? `${STORAGE_PREFIX}${storagePath}` : String(body.blob_url ?? '').trim()
    if (!storagePath && blob_url.length > 4_000_000) {
      return NextResponse.json({ error: 'File too large to store inline' }, { status: 413 })
    }
    const content_type = body.content_type ? String(body.content_type) : null
    const size_bytes = Math.max(0, Number(body.size_bytes ?? 0))
    const extracted_text = body.extracted_text ? String(body.extracted_text) : null
    if (!name || !blob_url) {
      return NextResponse.json({ error: 'name and a file are required' }, { status: 400 })
    }

    const { data, error } = await ctx.supabase
      .from('project_files')
      .insert({
        project_id: id,
        uploaded_by: ctx.user.id,
        name, blob_url, content_type, size_bytes, extracted_text,
      })
      .select('*')
      .single()
    if (error) throw error

    await logActivity({
      projectId: id,
      actorId: ctx.user.id,
      actorEmail: ctx.user.email ?? null,
      action: 'file.uploaded',
      targetKind: 'file',
      targetId: data.id,
      payload: { name, size_bytes, content_type },
    })
    return NextResponse.json({ file: data }, { status: 201 })
  } catch (err) {
    const e = err as Error & { status?: number }
    return NextResponse.json({ error: e.message }, { status: e.status ?? 500 })
  }
}
