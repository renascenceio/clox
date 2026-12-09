import 'server-only'
import { getServiceClient } from '@/lib/admin/server'
import { PLANS, creditsFor, type PlanId } from '@/lib/plans'
import type { AnalyticsPayload, Breakdown, DailyPoint, ModelRow, UserRow } from './analytics-types'

const DAY = 86_400_000
const DUBAI_OFFSET = 4 * 3_600_000
const AED_PER_USD = 3.6725
/** List price of a credit on the Pro plan — what the same use would cost a customer. */
const RETAIL_PER_CREDIT = PLANS.pro.monthly / PLANS.pro.credits

type Sb = ReturnType<typeof getServiceClient>

interface UsageRow {
  user_id: string | null
  provider: string | null
  model: string | null
  prompt_tokens: number | null
  completion_tokens: number | null
  cache_read_tokens: number | null
  cost_usd: number | string | null
  credits: number | string | null
  chat_type: string | null
  modality: string | null
  device: string | null
  os: string | null
  browser: string | null
  app_mode: string | null
  country: string | null
  created_at: string
}

interface SessionRow {
  user_id: string
  started_at: string
  last_seen_at: string
  active_seconds: number
  pages: number
  first_path: string | null
  device: string | null
  os: string | null
  browser: string | null
  app_mode: string | null
  country: string | null
  language: string | null
}

async function fetchAll<T>(sb: Sb, table: string, select: string, since: string, dateCol = 'created_at'): Promise<T[]> {
  const out: T[] = []
  for (let page = 0; page < 100; page++) {
    const { data, error } = await sb
      .from(table)
      .select(select)
      .gte(dateCol, since)
      .order(dateCol, { ascending: true })
      .range(page * 1000, page * 1000 + 999)
    if (error) {
      console.error(`[v0] analytics: ${table} failed:`, error.message)
      break
    }
    const rows = (data ?? []) as unknown as T[]
    out.push(...rows)
    if (rows.length < 1000) break
  }
  return out
}

async function fetchEmails(sb: Sb): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) break
    const users = data?.users ?? []
    users.forEach(u => out.set(u.id, u.email ?? ''))
    if (users.length < 1000) break
  }
  return out
}

const num = (v: unknown) => {
  const n = Number(v ?? 0)
  return Number.isFinite(n) ? n : 0
}

export function modelKey(model: string | null): string {
  return (model ?? 'unknown').split('/').pop() || 'unknown'
}

export function modelLabel(key: string): string {
  return key
    .replace(/^claude-/, 'Claude ')
    .replace(/^gemini-/, 'Gemini ')
    .replace(/^gpt-/, 'GPT-')
    .replace(/^dall-e-/, 'DALL·E ')
    .replace(/^nano-banana/, 'Nano Banana')
    .replace(/^openai-tts-/, 'OpenAI TTS ')
    .replace(/^sora/, 'Sora')
    .replace(/-/g, ' ')
    .replace(/\b(sonnet|opus|haiku|flash|pro|turbo|mini|lite)\b/g, m => m[0].toUpperCase() + m.slice(1))
}

function providerOf(r: UsageRow): string {
  if (r.model && r.model.includes('/')) return r.model.split('/')[0]
  return r.provider ?? 'unknown'
}

function modalityOf(r: UsageRow): string {
  return r.chat_type || r.modality || 'text'
}

function creditsOf(r: UsageRow): number {
  const c = num(r.credits)
  return c > 0 ? c : creditsFor(num(r.cost_usd))
}

function fileKind(mime: string | null, name: string | null): string {
  const m = (mime ?? '').toLowerCase()
  const ext = (name ?? '').split('.').pop()?.toLowerCase() ?? ''
  if (m.includes('presentation') || ext === 'pptx') return 'Slides'
  if (m.includes('spreadsheet') || ext === 'xlsx' || ext === 'csv') return 'Spreadsheets'
  if (m.includes('wordprocessing') || ext === 'docx') return 'Documents'
  if (m === 'application/pdf' || ext === 'pdf') return 'PDFs'
  if (m.startsWith('image/')) return 'Images'
  if (m.startsWith('video/')) return 'Video'
  if (m.startsWith('audio/')) return 'Audio'
  if (m.includes('html') || ext === 'html') return 'Web pages'
  return 'Other'
}

function sectionOf(path: string | null): string {
  if (!path) return 'unknown'
  const seg = path.split('/')[1] ?? ''
  const names: Record<string, string> = {
    text: 'Chat', chats: 'Chats', projects: 'Projects', files: 'Files', gallery: 'Gallery',
    history: 'History', settings: 'Settings', skills: 'Skills', image: 'Image', video: 'Video', audio: 'Audio',
    archives: 'Archives', deleted: 'Deleted',
  }
  return names[seg] ?? (seg || 'Home')
}

function sizeBucket(tokens: number): string {
  if (tokens < 1_000) return '< 1k'
  if (tokens < 5_000) return '1k–5k'
  if (tokens < 20_000) return '5k–20k'
  if (tokens < 50_000) return '20k–50k'
  if (tokens < 100_000) return '50k–100k'
  return '100k +'
}
const SIZE_ORDER = ['< 1k', '1k–5k', '5k–20k', '20k–50k', '50k–100k', '100k +']

function topKey(m: Map<string, number>): string | null {
  let best: string | null = null
  let max = -1
  m.forEach((v, k) => { if (v > max) { max = v; best = k } })
  return best
}

function bump(m: Map<string, number>, key: string, by = 1) {
  m.set(key, (m.get(key) ?? 0) + by)
}

export async function loadAnalytics(days: number): Promise<AnalyticsPayload> {
  const sb = getServiceClient()
  const now = Date.now()
  const sinceMs = now - days * DAY
  const prevMs = now - 2 * days * DAY
  const since = new Date(sinceMs).toISOString()
  const prevSince = new Date(prevMs).toISOString()
  const grain: 'day' | 'week' = days > 90 ? 'week' : 'day'

  const [usageAll, sessionsAll, files, runs, chatsStarted, profilesRes, creditsRes, emails] = await Promise.all([
    fetchAll<UsageRow>(sb, 'usage_logs', 'user_id, provider, model, prompt_tokens, completion_tokens, cache_read_tokens, cost_usd, credits, chat_type, modality, device, os, browser, app_mode, country, created_at', prevSince),
    fetchAll<SessionRow>(sb, 'app_sessions', 'user_id, started_at, last_seen_at, active_seconds, pages, first_path, device, os, browser, app_mode, country, language', prevSince, 'started_at'),
    fetchAll<{ user_id: string; mime: string | null; filename: string | null; size: number | null; created_at: string }>(sb, 'chat_files', 'user_id, mime, filename, size, created_at', prevSince),
    fetchAll<{ user_id: string; status: string; created_at: string }>(sb, 'chat_runs', 'user_id, status, created_at', since),
    fetchAll<{ user_id: string; created_at: string }>(sb, 'saved_chats', 'user_id, created_at', since),
    sb.from('profiles').select('id, first_name, last_name, company, job_title, plan, role, created_at, is_active'),
    sb.from('credits').select('user_id, balance_credits'),
    fetchEmails(sb),
  ])

  const profiles = (profilesRes.data ?? []) as Array<{
    id: string; first_name: string | null; last_name: string | null; company: string | null
    job_title: string | null; plan: string | null; role: string | null; created_at: string | null; is_active: boolean | null
  }>
  const balanceBy = new Map<string, number>()
  ;(creditsRes.data ?? []).forEach((c: { user_id: string; balance_credits: number | string | null }) => balanceBy.set(c.user_id, num(c.balance_credits)))

  const inWindow = (iso: string) => Date.parse(iso) >= sinceMs
  const usage = usageAll.filter(r => inWindow(r.created_at))
  const usagePrev = usageAll.filter(r => !inWindow(r.created_at))
  const sessions = sessionsAll.filter(s => inWindow(s.started_at))
  const sessionsPrev = sessionsAll.filter(s => !inWindow(s.started_at))
  const filesNow = files.filter(f => inWindow(f.created_at))
  const filesPrev = files.filter(f => !inWindow(f.created_at))

  /* ---------------- buckets ---------------- */
  const bucketMs = grain === 'day' ? DAY : 7 * DAY
  const startOfDay = (ms: number) => {
    const d = new Date(ms)
    d.setUTCHours(0, 0, 0, 0)
    return d.getTime()
  }
  const firstBucket = startOfDay(sinceMs)
  const bucketCount = Math.max(1, Math.ceil((now - firstBucket) / bucketMs))
  const bucketOf = (iso: string) => Math.min(bucketCount - 1, Math.max(0, Math.floor((Date.parse(iso) - firstBucket) / bucketMs)))

  const daily: DailyPoint[] = Array.from({ length: bucketCount }, (_, i) => ({
    day: new Date(firstBucket + i * bucketMs).toISOString().slice(0, 10),
    cost: 0, credits: 0, calls: 0, tokensIn: 0, tokensOut: 0, users: 0, sessions: 0, activeMin: 0, modality: {},
  }))
  const dailyUsers: Array<Set<string>> = daily.map(() => new Set<string>())

  const heatCalls = Array.from({ length: 7 }, () => new Array<number>(24).fill(0))
  const heatMinutes = Array.from({ length: 7 }, () => new Array<number>(24).fill(0))
  const dubai = (iso: string) => {
    const d = new Date(Date.parse(iso) + DUBAI_OFFSET)
    return { wd: (d.getUTCDay() + 6) % 7, h: d.getUTCHours() }
  }

  /* ---------------- per-user accumulators ---------------- */
  interface Acc {
    sessions: number; activeSec: number; calls: number; tokensIn: number; tokensOut: number
    cost: number; credits: number; files: number; conversations: number; lastSeen: number
    models: Map<string, number>; modelCost: Map<string, number>; modalities: Map<string, number>; modalityCost: Map<string, number>
    devices: Map<string, number>; os: Map<string, number>; modes: Map<string, number>; countries: Map<string, number>
    spark: number[]
  }
  const SPARK = Math.min(30, bucketCount)
  const sparkOf = (iso: string) => Math.min(SPARK - 1, Math.max(0, Math.floor(((Date.parse(iso) - sinceMs) / (now - sinceMs)) * SPARK)))
  const accs = new Map<string, Acc>()
  const acc = (id: string): Acc => {
    let a = accs.get(id)
    if (!a) {
      a = {
        sessions: 0, activeSec: 0, calls: 0, tokensIn: 0, tokensOut: 0, cost: 0, credits: 0, files: 0, conversations: 0, lastSeen: 0,
        models: new Map(), modelCost: new Map(), modalities: new Map(), modalityCost: new Map(),
        devices: new Map(), os: new Map(), modes: new Map(), countries: new Map(),
        spark: new Array<number>(SPARK).fill(0),
      }
      accs.set(id, a)
    }
    return a
  }

  /* ---------------- breakdown helpers ---------------- */
  type BAcc = { users: Set<string>; sessions: number; seconds: number; calls: number; cost: number }
  const mkB = () => new Map<string, BAcc>()
  const bAdd = (m: Map<string, BAcc>, key: string | null, user: string | null, part: Partial<{ sessions: number; seconds: number; calls: number; cost: number }>) => {
    const k = key || 'Not recorded'
    let b = m.get(k)
    if (!b) { b = { users: new Set(), sessions: 0, seconds: 0, calls: 0, cost: 0 }; m.set(k, b) }
    if (user) b.users.add(user)
    b.sessions += part.sessions ?? 0
    b.seconds += part.seconds ?? 0
    b.calls += part.calls ?? 0
    b.cost += part.cost ?? 0
  }
  const bOut = (m: Map<string, BAcc>): Breakdown[] =>
    Array.from(m.entries())
      .map(([key, b]) => ({ key, users: b.users.size, sessions: b.sessions, minutes: Math.round(b.seconds / 60), calls: b.calls, cost: b.cost }))
      .sort((a, b) => (b.sessions - a.sessions) || (b.calls - a.calls) || (b.cost - a.cost))

  const devices = mkB(), osB = mkB(), browsers = mkB(), modes = mkB(), countries = mkB(), languages = mkB(), entry = mkB()

  /* ---------------- usage ---------------- */
  const modalityAgg = new Map<string, { calls: number; cost: number; tokens: number; users: Set<string> }>()
  const modelAgg = new Map<string, ModelRow & { userSet: Set<string> }>()
  const providerAgg = new Map<string, { calls: number; cost: number; tokens: number }>()
  const sizeAgg = new Map<string, { calls: number; cost: number }>()
  const activeUsers = new Set<string>()
  let tokensIn = 0, tokensOut = 0, cacheRead = 0, cost = 0, credits = 0, callsTagged = 0

  usage.forEach(r => {
    const c = num(r.cost_usd)
    const cr = creditsOf(r)
    const tin = num(r.prompt_tokens)
    const tout = num(r.completion_tokens)
    const cread = num(r.cache_read_tokens)
    const mod = modalityOf(r)
    const mk = modelKey(r.model)
    const prov = providerOf(r)
    tokensIn += tin; tokensOut += tout; cacheRead += cread; cost += c; credits += cr

    const b = daily[bucketOf(r.created_at)]
    b.cost += c; b.credits += cr; b.calls += 1; b.tokensIn += tin; b.tokensOut += tout
    b.modality[mod] = (b.modality[mod] ?? 0) + 1
    const { wd, h } = dubai(r.created_at)
    heatCalls[wd][h] += 1

    const ma = modalityAgg.get(mod) ?? { calls: 0, cost: 0, tokens: 0, users: new Set<string>() }
    ma.calls += 1; ma.cost += c; ma.tokens += tin + tout
    if (r.user_id) ma.users.add(r.user_id)
    modalityAgg.set(mod, ma)

    const mo = modelAgg.get(mk) ?? { key: mk, label: modelLabel(mk), provider: prov, calls: 0, tokensIn: 0, tokensOut: 0, cacheRead: 0, cost: 0, users: 0, userSet: new Set<string>() }
    mo.calls += 1; mo.tokensIn += tin; mo.tokensOut += tout; mo.cacheRead += cread; mo.cost += c
    if (r.user_id) mo.userSet.add(r.user_id)
    modelAgg.set(mk, mo)

    const pa = providerAgg.get(prov) ?? { calls: 0, cost: 0, tokens: 0 }
    pa.calls += 1; pa.cost += c; pa.tokens += tin + tout
    providerAgg.set(prov, pa)

    if (mod === 'text' || mod === 'research' || mod === 'code') {
      const sk = sizeBucket(tin + tout)
      const sa = sizeAgg.get(sk) ?? { calls: 0, cost: 0 }
      sa.calls += 1; sa.cost += c
      sizeAgg.set(sk, sa)
    }

    if (r.device) callsTagged += 1
    bAdd(devices, r.device, null, { calls: 1, cost: c })
    bAdd(osB, r.os, null, { calls: 1, cost: c })
    bAdd(browsers, r.browser, null, { calls: 1, cost: c })
    bAdd(modes, r.app_mode, null, { calls: 1, cost: c })
    bAdd(countries, r.country, null, { calls: 1, cost: c })

    if (r.user_id) {
      activeUsers.add(r.user_id)
      dailyUsers[bucketOf(r.created_at)].add(r.user_id)
      const a = acc(r.user_id)
      a.calls += 1; a.tokensIn += tin; a.tokensOut += tout; a.cost += c; a.credits += cr
      a.lastSeen = Math.max(a.lastSeen, Date.parse(r.created_at))
      bump(a.models, mk); bump(a.modelCost, mk, c); bump(a.modalities, mod); bump(a.modalityCost, mod, c)
      if (r.device) bump(a.devices, r.device)
      if (r.os) bump(a.os, r.os)
      if (r.app_mode) bump(a.modes, r.app_mode)
      if (r.country) bump(a.countries, r.country)
      a.spark[sparkOf(r.created_at)] += c
    }
  })

  /* ---------------- sessions ---------------- */
  let activeSec = 0
  sessions.forEach(s => {
    const sec = num(s.active_seconds)
    activeSec += sec
    const b = daily[bucketOf(s.started_at)]
    b.sessions += 1
    b.activeMin += sec / 60
    dailyUsers[bucketOf(s.started_at)].add(s.user_id)
    activeUsers.add(s.user_id)
    const { wd, h } = dubai(s.started_at)
    heatMinutes[wd][h] += sec / 60

    const part = { sessions: 1, seconds: sec }
    bAdd(devices, s.device, s.user_id, part)
    bAdd(osB, s.os, s.user_id, part)
    bAdd(browsers, s.browser, s.user_id, part)
    bAdd(modes, s.app_mode, s.user_id, part)
    bAdd(countries, s.country, s.user_id, part)
    bAdd(languages, (s.language ?? '').split('-')[0] || null, s.user_id, part)
    bAdd(entry, sectionOf(s.first_path), s.user_id, part)

    const a = acc(s.user_id)
    a.sessions += 1
    a.activeSec += sec
    a.lastSeen = Math.max(a.lastSeen, Date.parse(s.last_seen_at))
    if (s.device) bump(a.devices, s.device, 5)
    if (s.os) bump(a.os, s.os, 5)
    if (s.app_mode) bump(a.modes, s.app_mode, 5)
    if (s.country) bump(a.countries, s.country, 5)
  })
  daily.forEach((d, i) => {
    d.users = dailyUsers[i].size
    d.activeMin = Math.round(d.activeMin)
  })

  /* ---------------- files, conversations, runs ---------------- */
  const delivAgg = new Map<string, { count: number; bytes: number; users: Set<string> }>()
  filesNow.forEach(f => {
    const k = fileKind(f.mime, f.filename)
    const d = delivAgg.get(k) ?? { count: 0, bytes: 0, users: new Set<string>() }
    d.count += 1; d.bytes += num(f.size); d.users.add(f.user_id)
    delivAgg.set(k, d)
    acc(f.user_id).files += 1
  })
  chatsStarted.forEach(c => { acc(c.user_id).conversations += 1 })
  const runErrors = runs.filter(r => r.status === 'error' || r.status === 'failed').length

  /* ---------------- previous window ---------------- */
  const prevUsers = new Set<string>()
  let costPrev = 0, creditsPrev = 0, tokensPrev = 0
  usagePrev.forEach(r => {
    costPrev += num(r.cost_usd); creditsPrev += creditsOf(r)
    tokensPrev += num(r.prompt_tokens) + num(r.completion_tokens)
    if (r.user_id) prevUsers.add(r.user_id)
  })
  let activeSecPrev = 0
  sessionsPrev.forEach(s => { activeSecPrev += num(s.active_seconds); prevUsers.add(s.user_id) })

  /* ---------------- users ---------------- */
  const planOf = (p: string | null): PlanId => (p && p in PLANS ? (p as PlanId) : 'free')
  const users: UserRow[] = profiles.map(p => {
    const a = accs.get(p.id) ?? acc(p.id)
    const name = [p.first_name, p.last_name].filter(Boolean).join(' ').trim()
    const email = emails.get(p.id) ?? ''
    const plan = planOf(p.plan)
    const mods = Array.from(a.modalities.entries()).map(([key, calls]) => ({ key, calls, cost: a.modalityCost.get(key) ?? 0 })).sort((x, y) => y.calls - x.calls)
    const mdl = Array.from(a.models.entries()).map(([key, calls]) => ({ key: modelLabel(key), calls, cost: a.modelCost.get(key) ?? 0 })).sort((x, y) => y.cost - x.cost)
    const top = topKey(a.models)
    return {
      id: p.id,
      name: name || email.split('@')[0] || 'Unnamed',
      email,
      company: p.company,
      title: p.job_title,
      plan,
      role: p.role ?? 'user',
      joined: p.created_at,
      lastSeen: a.lastSeen ? new Date(a.lastSeen).toISOString() : null,
      sessions: a.sessions,
      activeMin: Math.round(a.activeSec / 60),
      calls: a.calls,
      tokensIn: a.tokensIn,
      tokensOut: a.tokensOut,
      cost: a.cost,
      credits: a.credits,
      retail: a.credits * RETAIL_PER_CREDIT,
      topModel: top ? modelLabel(top) : null,
      topModality: topKey(a.modalities),
      device: topKey(a.devices),
      os: topKey(a.os),
      appMode: topKey(a.modes),
      country: topKey(a.countries),
      files: a.files,
      conversations: a.conversations,
      balance: balanceBy.has(p.id) ? balanceBy.get(p.id)! : null,
      allowance: PLANS[plan].credits,
      spark: a.spark,
      modalities: mods,
      models: mdl,
    }
  })
  users.sort((x, y) => (y.cost - x.cost) || (y.activeMin - x.activeMin) || (y.calls - x.calls))

  /* ---------------- money ---------------- */
  const sevenDayCost = usage.filter(r => Date.parse(r.created_at) >= now - 7 * DAY).reduce((s, r) => s + num(r.cost_usd), 0)
  const runRateMonth = days >= 7 ? (sevenDayCost / 7) * 30 : (cost / days) * 30
  const costs = users.map(u => u.cost).filter(c => c > 0).sort((a, b) => b - a)
  const top20Count = Math.max(1, Math.ceil(costs.length * 0.2))
  const top20 = costs.slice(0, top20Count).reduce((s, c) => s + c, 0)
  let running = 0
  const cumulative = daily.map(d => {
    running += d.cost
    return { day: d.day, cost: running, retail: 0 }
  })
  let runningRetail = 0
  daily.forEach((d, i) => { runningRetail += d.credits * RETAIL_PER_CREDIT; cumulative[i].retail = runningRetail })

  const planAgg = new Map<string, { users: number; active: number; cost: number; credits: number }>()
  users.forEach(u => {
    const pa = planAgg.get(u.plan) ?? { users: 0, active: 0, cost: 0, credits: 0 }
    pa.users += 1
    if (u.calls > 0 || u.sessions > 0) pa.active += 1
    pa.cost += u.cost
    pa.credits += u.credits
    planAgg.set(u.plan, pa)
  })
  const byPlan = Array.from(planAgg.entries()).map(([key, v]) => {
    const plan = PLANS[key as PlanId] ?? PLANS.free
    return {
      key,
      label: plan.name,
      users: v.users,
      activeUsers: v.active,
      cost: v.cost,
      credits: v.credits,
      allowance: plan.credits * v.users * (days / 30),
      listMonthly: plan.monthly * v.users,
    }
  }).sort((a, b) => b.cost - a.cost)

  const totalTokens = tokensIn + tokensOut
  const activeHours = activeSec / 3600
  const conversations = chatsStarted.length

  return {
    window: { days, since, until: new Date(now).toISOString(), grain },
    generatedAt: new Date(now).toISOString(),
    kpis: {
      totalUsers: profiles.length,
      activeUsers: activeUsers.size,
      activeUsersPrev: prevUsers.size,
      newUsers: profiles.filter(p => p.created_at && Date.parse(p.created_at) >= sinceMs).length,
      newUsersPrev: profiles.filter(p => p.created_at && Date.parse(p.created_at) >= prevMs && Date.parse(p.created_at) < sinceMs).length,
      sessions: sessions.length,
      sessionsPrev: sessionsPrev.length,
      activeHours,
      activeHoursPrev: activeSecPrev / 3600,
      avgSessionMin: sessions.length ? activeSec / 60 / sessions.length : 0,
      calls: usage.length,
      callsPrev: usagePrev.length,
      tokensIn,
      tokensOut,
      cacheRead,
      tokens: totalTokens,
      tokensPrev,
      cost,
      costPrev,
      credits,
      creditsPrev,
      retail: credits * RETAIL_PER_CREDIT,
      files: filesNow.length,
      filesPrev: filesPrev.length,
      conversations,
      runs: runs.length,
      runErrors,
    },
    daily,
    heatCalls,
    heatMinutes: heatMinutes.map(row => row.map(v => Math.round(v))),
    modalities: Array.from(modalityAgg.entries()).map(([key, v]) => ({ key, calls: v.calls, cost: v.cost, tokens: v.tokens, users: v.users.size })).sort((a, b) => b.calls - a.calls),
    models: Array.from(modelAgg.values()).map(m => {
      const { userSet, ...rest } = m
      return { ...rest, users: userSet.size }
    }).sort((a, b) => b.cost - a.cost),
    providers: Array.from(providerAgg.entries()).map(([key, v]) => ({ key, ...v })).sort((a, b) => b.cost - a.cost),
    requestSizes: SIZE_ORDER.map(key => ({ key, calls: sizeAgg.get(key)?.calls ?? 0, cost: sizeAgg.get(key)?.cost ?? 0 })),
    platforms: {
      devices: bOut(devices),
      os: bOut(osB),
      browsers: bOut(browsers),
      appMode: bOut(modes),
      countries: bOut(countries),
      languages: bOut(languages),
      entry: bOut(entry),
      coverage: { callsTagged, calls: usage.length, sessions: sessions.length },
    },
    deliverables: Array.from(delivAgg.entries()).map(([key, v]) => ({ key, count: v.count, bytes: v.bytes, users: v.users.size })).sort((a, b) => b.count - a.count),
    money: {
      aedPerUsd: AED_PER_USD,
      retailPerCredit: RETAIL_PER_CREDIT,
      margin: credits * RETAIL_PER_CREDIT - cost,
      runRateMonth,
      runRateMonthCredits: creditsFor(runRateMonth),
      perActiveUser: activeUsers.size ? cost / activeUsers.size : 0,
      perCall: usage.length ? cost / usage.length : 0,
      perMillionTokens: totalTokens ? (cost / totalTokens) * 1e6 : 0,
      perConversation: conversations ? cost / conversations : 0,
      perActiveHour: activeHours > 0.05 ? cost / activeHours : 0,
      cacheShare: tokensIn ? cacheRead / tokensIn : 0,
      topUserShare: cost ? (costs[0] ?? 0) / cost : 0,
      top20Share: cost ? top20 / cost : 0,
      balances: Array.from(balanceBy.values()).reduce((s, b) => s + b, 0),
      allowanceMonth: users.reduce((s, u) => s + u.allowance, 0),
      cumulative,
      byPlan,
    },
    users,
  }
}
