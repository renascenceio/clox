'use client'

import { createClient } from '@/lib/supabase/client'

/**
 * Puts a file straight into storage (no request-size limit on the way) and
 * returns its storage path, plus the permanent `/api/files/…` link for
 * personal files.
 */
export async function uploadToStorage(
  file: Blob,
  opts: { name: string; contentType?: string; projectId?: string },
): Promise<{ path: string; url?: string }> {
  const res = await fetch('/api/uploads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: opts.name, size: file.size, projectId: opts.projectId }),
  })
  const slot = (await res.json().catch(() => ({}))) as { path?: string; token?: string; url?: string; error?: string }
  if (!res.ok || !slot.path || !slot.token) throw new Error(slot.error || `Upload failed (${res.status})`)

  const { error } = await createClient()
    .storage.from('chat-outputs')
    .uploadToSignedUrl(slot.path, slot.token, file, {
      contentType: opts.contentType || file.type || 'application/octet-stream',
    })
  if (error) throw new Error(`Upload failed: ${error.message}`)
  return { path: slot.path, url: slot.url }
}
