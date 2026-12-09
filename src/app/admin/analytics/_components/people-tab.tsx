'use client'

import { useMemo, useState } from 'react'
import { AdminFilter, AdminPanel } from '@/shared/ui/admin/AdminShell'
import type { AnalyticsPayload, UserRow } from '@/lib/admin/analytics-types'
import { Meter, RankRows, Spark, TrendChart, Donut } from './charts'
import { Figure, KpiStrip, Row } from './kpis'
import { C, COUNTRY_NAME, MODALITY_COLOR, MODALITY_LABEL, SERIES, ago, compact, int, minutes, pct, shortDate, useMoney } from './format'

type SortKey = 'name' | 'lastSeen' | 'activeMin' | 'calls' | 'tokens' | 'files' | 'cost' | 'credits'

const COLS: Array<{ key: SortKey; label: string; right?: boolean }> = [
  { key: 'name', label: 'Person' },
  { key: 'lastSeen', label: 'Last seen' },
  { key: 'activeMin', label: 'Time in app', right: true },
  { key: 'calls', label: 'Requests', right: true },
  { key: 'tokens', label: 'Tokens', right: true },
  { key: 'files', label: 'Files', right: true },
  { key: 'cost', label: 'AI cost', right: true },
  { key: 'credits', label: 'Credits · allowance', right: true },
]

export default function PeopleTab({
  data,
  openId,
  onOpen,
}: {
  data: AnalyticsPayload
  openId: string | null
  onOpen: (id: string | null) => void
}) {
  const money = useMoney()
  const k = data.kpis
  const [q, setQ] = useState('')
  const [plan, setPlan] = useState<string>('all')
  const [onlyActive, setOnlyActive] = useState(false)
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'cost', dir: -1 })

  const plans = Array.from(new Set(data.users.map(u => u.plan)))
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const val = (u: UserRow): number | string => {
      switch (sort.key) {
        case 'name': return u.name.toLowerCase()
        case 'lastSeen': return u.lastSeen ? Date.parse(u.lastSeen) : 0
        case 'tokens': return u.tokensIn + u.tokensOut
        default: return u[sort.key]
      }
    }
    return data.users
      .filter(u => plan === 'all' || u.plan === plan)
      .filter(u => !onlyActive || u.calls > 0 || u.sessions > 0)
      .filter(u => !needle || `${u.name} ${u.email} ${u.company ?? ''} ${u.title ?? ''}`.toLowerCase().includes(needle))
      .sort((a, b) => {
        const x = val(a), y = val(b)
        return (x < y ? -1 : x > y ? 1 : 0) * sort.dir
      })
  }, [data.users, q, plan, onlyActive, sort])

  const active = data.users.filter(u => u.calls > 0 || u.sessions > 0)
  const avgMin = active.length ? active.reduce((s, u) => s + u.activeMin, 0) / active.length : 0
  const avgCalls = active.length ? k.calls / active.length : 0
  const stickiness = k.totalUsers ? k.activeUsers / k.totalUsers : 0

  return (
    <div className="flex flex-col gap-[18px]">
      <KpiStrip
        cols={6}
        items={[
          { label: 'Accounts', value: int(k.totalUsers), sub: `${int(k.newUsers)} joined in window` },
          { label: 'Active', value: int(k.activeUsers), sub: `${pct(stickiness)} of all accounts` },
          { label: 'Time per person', value: minutes(avgMin), sub: 'active people, in app' },
          { label: 'Requests per person', value: avgCalls.toFixed(1), sub: 'active people' },
          { label: 'Cost per person', value: money(data.money.perActiveUser), sub: 'active people', accent: true },
          { label: 'Top spender share', value: pct(data.money.topUserShare), sub: `top 20% = ${pct(data.money.top20Share)}` },
        ]}
      />

      <Row>
        <AdminPanel title="Active people" meta={data.window.grain === 'week' ? 'per week' : 'per day'}>
          <div className="px-[18px] pt-4 pb-3">
            <TrendChart
              labels={data.daily.map(d => shortDate(d.day))}
              height={200}
              series={[
                { name: 'People', color: C.accent, values: data.daily.map(d => d.users), format: v => int(v) },
                { name: 'Sessions', color: C.ink, values: data.daily.map(d => d.sessions), format: v => int(v) },
              ]}
            />
          </div>
        </AdminPanel>
        <AdminPanel title="People by plan" meta={`${plans.length} plans`}>
          <Donut
            parts={data.money.byPlan.map((p, i) => ({ key: p.key, label: `${p.label} · ${p.activeUsers} active`, value: p.users, color: SERIES[i % SERIES.length] }))}
            center={int(k.totalUsers)}
            sub="accounts"
            format={v => int(v)}
          />
        </AdminPanel>
      </Row>

      <AdminPanel
        title="Everyone"
        meta={`${rows.length} of ${data.users.length}`}
        toolbar={
          <div className="flex flex-wrap items-center gap-2 px-[18px] py-3 border-b border-hairline-soft">
            <label className="flex items-center gap-2 px-2.5 h-[28px] border border-hairline-soft rounded-sharp focus-within:border-ink transition-colors min-w-[220px]">
              <svg width="11" height="11" viewBox="0 0 11 11" fill="none" aria-hidden>
                <circle cx="4.5" cy="4.5" r="3.2" stroke="currentColor" strokeWidth="1.1" />
                <path d="m7 7 2.5 2.5" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
              </svg>
              <span className="sr-only">Search people</span>
              <input
                value={q}
                onChange={e => setQ(e.target.value)}
                placeholder="name, email, company"
                className="bg-transparent outline-none text-[12.5px] flex-1 placeholder:text-ink-muted"
              />
            </label>
            <AdminFilter active={plan === 'all'} onClick={() => setPlan('all')}>all plans</AdminFilter>
            {plans.map(p => (
              <AdminFilter key={p} active={plan === p} onClick={() => setPlan(p)}>{p}</AdminFilter>
            ))}
            <span className="w-px h-4 bg-hairline mx-1" aria-hidden />
            <AdminFilter active={onlyActive} onClick={() => setOnlyActive(v => !v)}>active only</AdminFilter>
          </div>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] border-collapse min-w-[980px]">
            <thead>
              <tr>
                {COLS.map(c => (
                  <th
                    key={c.key}
                    scope="col"
                    aria-sort={sort.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}
                    className={`font-mono text-[9.5px] tracking-[0.16em] uppercase text-ink-muted font-normal px-4 py-3 border-b border-hairline bg-rail-soft ${c.right ? 'text-right' : 'text-left'}`}
                  >
                    <button
                      type="button"
                      onClick={() => setSort(s => ({ key: c.key, dir: s.key === c.key ? (s.dir === 1 ? -1 : 1) : c.key === 'name' ? 1 : -1 }))}
                      className={`inline-flex items-center gap-1 uppercase hover:text-ink ${sort.key === c.key ? 'text-ink' : ''}`}
                    >
                      {c.label}
                      {sort.key === c.key && <span aria-hidden>{sort.dir === 1 ? '↑' : '↓'}</span>}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(u => {
                const open = openId === u.id
                const used = u.allowance ? u.credits / (u.allowance * (data.window.days / 30)) : 0
                return (
                  <PersonRows key={u.id} u={u} open={open} used={used} onToggle={() => onOpen(open ? null : u.id)} days={data.window.days} />
                )
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={COLS.length} className="px-4 py-10 text-center font-mono text-[11px] text-ink-muted">nobody matches</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </AdminPanel>
    </div>
  )
}

function PersonRows({ u, open, used, onToggle, days }: { u: UserRow; open: boolean; used: number; onToggle: () => void; days: number }) {
  const money = useMoney()
  const td = 'px-4 py-3 border-b border-hairline-soft align-middle'
  return (
    <>
      <tr
        className={`cursor-pointer transition-colors ${open ? 'bg-rail-soft' : 'hover:bg-rail-soft'}`}
        onClick={onToggle}
        aria-expanded={open}
      >
        <td className={td}>
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-7 h-7 rounded-full bg-ink text-bg font-serif italic text-[13px] flex items-center justify-center flex-shrink-0">
              {u.name.charAt(0).toUpperCase()}
            </span>
            <span className="min-w-0">
              <span className="flex items-center gap-2">
                <span className="truncate max-w-[200px]">{u.name}</span>
                <span className="font-mono text-[9px] uppercase tracking-[0.08em] px-1.5 py-px border border-hairline-soft rounded-sharp text-ink-soft">{u.plan}</span>
                {u.role === 'super_admin' && <span className="font-mono text-[9px] uppercase tracking-[0.08em] text-accent">admin</span>}
              </span>
              <span className="block font-mono text-[10px] text-ink-muted truncate max-w-[260px]">{u.email}</span>
            </span>
          </div>
        </td>
        <td className={`${td} font-mono text-[11px] text-ink-soft whitespace-nowrap`}>{ago(u.lastSeen)}</td>
        <td className={`${td} text-right font-mono text-[11px]`}>{u.activeMin ? minutes(u.activeMin) : '—'}</td>
        <td className={`${td} text-right font-mono text-[11px]`}>{u.calls ? int(u.calls) : '—'}</td>
        <td className={`${td} text-right font-mono text-[11px]`}>{u.tokensIn + u.tokensOut ? compact(u.tokensIn + u.tokensOut) : '—'}</td>
        <td className={`${td} text-right font-mono text-[11px]`}>{u.files || '—'}</td>
        <td className={`${td} text-right`}>
          <div className="flex items-center justify-end gap-3">
            <Spark values={u.spark} width={56} height={18} />
            <span className="font-mono text-[11.5px] text-ink min-w-[60px]">{u.cost ? money(u.cost) : '—'}</span>
          </div>
        </td>
        <td className={`${td} text-right`}>
          <div className="flex flex-col items-end gap-1.5 min-w-[130px]">
            <span className="font-mono text-[11px]">
              {compact(u.credits)} <span className="text-ink-muted">/ {compact(u.allowance * (days / 30))}</span>
            </span>
            <div className="w-[110px]"><Meter value={used} max={1} /></div>
          </div>
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={COLS.length} className="border-b border-hairline bg-rail-soft p-0">
            <PersonDetail u={u} days={days} />
          </td>
        </tr>
      )}
    </>
  )
}

function PersonDetail({ u, days }: { u: UserRow; days: number }) {
  const money = useMoney()
  const retailNote = `${money(u.retail)} at list price`
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1.1fr_1fr_1fr] gap-0 divide-y lg:divide-y-0 lg:divide-x divide-hairline-soft">
      <div className="p-5 flex flex-col gap-4">
        <div>
          <div className="font-serif italic text-[20px] leading-tight">{u.name}</div>
          <div className="font-mono text-[10.5px] text-ink-muted mt-1">
            {[u.title, u.company].filter(Boolean).join(' · ') || 'no title or company on file'}
          </div>
          <div className="font-mono text-[10.5px] text-ink-muted mt-0.5">
            joined {u.joined ? shortDate(u.joined, true) : '—'} · last seen {ago(u.lastSeen)}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Figure label="AI cost" value={money(u.cost)} sub={retailNote} />
          <Figure label="Credits" value={compact(u.credits)} sub={u.balance !== null ? `${compact(u.balance)} left` : 'no wallet'} />
          <Figure label="Time in app" value={u.activeMin ? minutes(u.activeMin) : '—'} sub={`${u.sessions} sessions`} />
          <Figure label="Per request" value={u.calls ? money(u.cost / u.calls, { precise: true }) : '—'} sub={`${int(u.calls)} requests`} />
          <Figure label="Tokens in" value={compact(u.tokensIn)} />
          <Figure label="Tokens out" value={compact(u.tokensOut)} />
        </div>
        <div>
          <div className="flex justify-between font-mono text-[9.5px] tracking-[0.16em] uppercase text-ink-muted mb-1.5">
            <span>Allowance used</span>
            <span>{u.allowance ? pct(u.credits / (u.allowance * (days / 30))) : '—'}</span>
          </div>
          <Meter value={u.credits} max={u.allowance * (days / 30)} />
        </div>
      </div>
      <div className="py-2">
        <div className="px-[18px] pt-3 font-mono text-[9.5px] tracking-[0.16em] uppercase text-ink-muted">Models · by cost</div>
        <RankRows
          limit={5}
          rows={u.models.map(m => ({ key: m.key, label: m.key, value: m.cost, display: money(m.cost, { precise: true }), sub: `${m.calls} requests` }))}
        />
      </div>
      <div className="py-2">
        <div className="px-[18px] pt-3 font-mono text-[9.5px] tracking-[0.16em] uppercase text-ink-muted">What they do</div>
        <RankRows
          limit={4}
          rows={u.modalities.map(m => ({
            key: m.key,
            label: MODALITY_LABEL[m.key] ?? m.key,
            value: m.calls,
            display: int(m.calls),
            sub: money(m.cost, { precise: true }),
            color: MODALITY_COLOR[m.key],
          }))}
        />
        <div className="grid grid-cols-2 gap-4 px-[18px] pt-4 pb-3 border-t border-hairline-soft mt-2">
          <Figure label="Device" value={u.device ? cap(u.device) : '—'} sub={u.os ?? undefined} />
          <Figure label="Uses" value={u.appMode === 'installed' ? 'Installed app' : u.appMode === 'browser' ? 'Browser' : '—'} sub={u.country ? COUNTRY_NAME(u.country) : undefined} />
        </div>
      </div>
    </div>
  )
}

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1)
}
