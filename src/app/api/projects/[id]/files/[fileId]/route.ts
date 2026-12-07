import { NextResponse } from 'next/server'
import { assertProjectAdmin, getProjectForViewer, logActivity } from '@/lib/projects/server'
import { chatOutputsBucket, signChatOutput } from '@/lib/storage/chat-outputs'

export const dynamic = 'force-dynamic'

const STORAGE_PREFIX = 'storage:'

/** GET — open a project file. Members only (RLS hides other projects'
 *  rows); stored files redirect to a short-lived storage link. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  try {
    const { id, fileId } = await params
    const ctx = await getProjectForViewer(id)
    if (!ctx.member && ctx.project.owner_id !== ctx.user.id) {
      return NextResponse.json({ error: 'File not found' }, { status: 404 })
    }
    const { data: file } = await ctx.supabase
      .from('project_files')
      .select('id, name, content_type, blob_url')
      .eq('id', fileId)
      .eq('project_id', id)
      .maybeSingle()
    if (!file?.blob_url) return NextResponse.json({ error: 'File not found' }, { status: 404 })

    const blob = String(file.blob_url)
    if (blob.startsWith(STORAGE_PREFIX)) {
      const download = new URL(req.url).searchParams.get('download') === '1'
      const signed = await signChatOutput(blob.slice(STORAGE_PREFIX.length), download ? file.name : undefined)
      if (!signed) return NextResponse.json({ error: 'File not found' }, { status: 404 })
      return NextResponse.redirect(signed, { status: 302, headers: { 'Cache-Control': 'private, max-age=1800' } })
    }
    const m = blob.match(/^data:([^;,]+)?(;base64)?,([\s\S]*)$/)
    if (!m) return NextResponse.json({ error: 'File not found' }, { status: 404 })
    const bytes = m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3]))
    return new Response(new Uint8Array(bytes), {
      headers: {
        'Content-Type': file.content_type || m[1] || 'application/octet-stream',
        'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        'X-Content-Type-Options': 'nosniff',
        // Uploaded HTML/SVG must never run as this site.
        'Content-Security-Policy': "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'",
      },
    })
  } catch (err) {
    const e = err as Error & { status?: number }
    return NextResponse.json({ error: e.message }, { status: e.status ?? 500 })
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  try {
    const { id, fileId } = await params
    const ctx = await assertProjectAdmin(id)
    const { data: target } = await ctx.supabase
      .from('project_files')
      .select('id, name, blob_url')
      .eq('id', fileId)
      .eq('project_id', id)
      .maybeSingle()
    if (!target) return NextResponse.json({ error: 'File not found' }, { status: 404 })

    const { error } = await ctx.supabase.from('project_files').delete().eq('id', fileId)
    if (error) throw error

    const blob = String(target.blob_url ?? '')
    if (blob.startsWith(`${STORAGE_PREFIX}projects/${id}/`)) {
      const { error: removeError } = await chatOutputsBucket().remove([blob.slice(STORAGE_PREFIX.length)])
      if (removeError) console.error('[clox] project file storage delete failed:', removeError.message)
    }

    await logActivity({
      projectId: id,
      actorId: ctx.user.id,
      actorEmail: ctx.user.email ?? null,
      action: 'file.removed',
      targetKind: 'file',
      targetId: fileId,
      payload: { name: target.name },
    })
    return NextResponse.json({ ok: true })
  } catch (err) {
    const e = err as Error & { status?: number }
    return NextResponse.json({ error: e.message }, { status: e.status ?? 500 })
  }
}
