import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getServiceClient } from '@/lib/admin/server'
import { readClientInfo } from '@/lib/analytics/client-info'

export const dynamic = 'force-dynamic'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * POST /api/track — app presence ping for the admin analytics.
 * Body: { sid, path, active, newPage, mode, screen, lang, tz }
 * Signed-in only; one row per open tab, active time added up server-side.
 */
export async function POST(req: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ ok: false }, { status: 401 })

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 })
  }

  const sid = typeof body.sid === 'string' && UUID_RE.test(body.sid) ? body.sid : null
  if (!sid) return NextResponse.json({ ok: false }, { status: 400 })

  const text = (v: unknown, max: number) => (typeof v === 'string' && v ? v.slice(0, max) : null)
  const active = Number.isFinite(Number(body.active)) ? Math.round(Number(body.active)) : 0
  const mode = body.mode === 'installed' || body.mode === 'browser' ? body.mode : null
  const path = text(body.path, 200)?.split('?')[0] ?? null
  const client = readClientInfo(req.headers, mode)

  const { error } = await getServiceClient().rpc('track_app_session', {
    p_id: sid,
    p_user: user.id,
    p_path: path,
    p_active: Math.max(0, Math.min(active, 120)),
    p_new_page: body.newPage === true,
    p_device: client.device,
    p_os: client.os,
    p_browser: client.browser,
    p_mode: mode,
    p_country: client.country,
    p_city: client.city,
    p_screen: text(body.screen, 20),
    p_lang: text(body.lang, 20),
    p_tz: text(body.tz, 60),
  })
  if (error) {
    console.error('[v0] track_app_session failed:', error.message)
    return NextResponse.json({ ok: false }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
