import { NextResponse } from 'next/server'
import { getSuperAdminOrNull } from '@/lib/admin/server'
import { loadAnalytics } from '@/lib/admin/analytics'

export const dynamic = 'force-dynamic'

const ALLOWED_DAYS = [7, 30, 90, 365]

/** GET /api/admin/analytics?days=30 — everything the analytics page draws. */
export async function GET(req: Request) {
  const actor = await getSuperAdminOrNull()
  if (!actor) return NextResponse.json({ error: 'forbidden' }, { status: 403 })

  const asked = Number(new URL(req.url).searchParams.get('days') ?? '30')
  const days = ALLOWED_DAYS.includes(asked) ? asked : 30

  try {
    return NextResponse.json(await loadAnalytics(days))
  } catch (e) {
    console.error('[v0] analytics failed:', (e as Error).message)
    return NextResponse.json({ error: 'Could not load analytics.' }, { status: 500 })
  }
}
