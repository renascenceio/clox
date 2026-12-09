'use client'

import { useState } from 'react'
import { AdminFilter, AdminPanel } from '@/shared/ui/admin/AdminShell'
import type { AnalyticsPayload, Breakdown } from '@/lib/admin/analytics-types'
import { Donut, Heatmap, RankRows } from './charts'
import { KpiStrip, Note, Row } from './kpis'
import { COUNTRY_NAME, SERIES, int, minutes, pct, plural, useMoney } from './format'

type Measure = 'sessions' | 'minutes' | 'users' | 'calls' | 'cost'

const MEASURES: Array<{ key: Measure; label: string }> = [
  { key: 'sessions', label: 'sessions' },
  { key: 'minutes', label: 'time' },
  { key: 'users', label: 'people' },
  { key: 'calls', label: 'requests' },
  { key: 'cost', label: 'cost' },
]

const DEVICE_LABEL: Record<string, string> = { desktop: 'Desktop', mobile: 'Phone', tablet: 'Tablet', bot: 'Automated', unknown: 'Unknown' }
const MODE_LABEL: Record<string, string> = { installed: 'Installed app', browser: 'Browser tab' }

export default function PlatformsTab({ data }: { data: AnalyticsPayload }) {
  const money = useMoney()
  const k = data.kpis
  const p = data.platforms
  const [measure, setMeasure] = useState<Measure>(k.sessions ? 'sessions' : 'calls')
  const fmt = (v: number) => (measure === 'cost' ? money(v, { precise: true }) : measure === 'minutes' ? minutes(v) : int(v))

  const known = (rows: Breakdown[]) => rows.filter(r => r.key !== 'Not recorded')
  const share = (rows: Breakdown[], key: string) => {
    const total = known(rows).reduce((s, r) => s + r.sessions, 0)
    const hit = rows.find(r => r.key === key)?.sessions ?? 0
    return total ? hit / total : 0
  }
  const parts = (rows: Breakdown[], labels?: Record<string, string>) =>
    rows
      .filter(r => r[measure] > 0)
      .map((r, i) => ({ key: r.key, label: labels?.[r.key] ?? r.key, value: r[measure], color: r.key === 'Not recorded' ? 'rgb(var(--surface-alt-rgb))' : SERIES[i % SERIES.length] }))
  const rank = (rows: Breakdown[], label?: (k: string) => string) =>
    rows
      .filter(r => r[measure] > 0)
      .sort((a, b) => b[measure] - a[measure])
      .map(r => ({
        key: r.key,
        label: label ? label(r.key) : r.key,
        value: r[measure],
        display: fmt(r[measure]),
        sub: `${plural(r.users, 'person', 'people')} · ${plural(r.sessions, 'session')} · ${minutes(r.minutes)}`,
      }))

  const coverage = p.coverage.calls ? p.coverage.callsTagged / p.coverage.calls : 0
  const countries = known(p.countries).length

  return (
    <div className="flex flex-col gap-[18px]">
      {(k.sessions === 0 || coverage < 0.95) && (
        <Note>
          Device, browser, installed-app and country tracking started on 9 Dec 2026. Earlier requests show as “Not recorded”; this tab fills in as people open Omma ({plural(k.sessions, 'session')} so far, {pct(coverage)} of requests in this window tagged).
        </Note>
      )}

      <KpiStrip
        cols={6}
        items={[
          { label: 'Sessions', value: int(k.sessions), sub: 'open tabs and app windows' },
          { label: 'Time in app', value: minutes(k.activeHours * 60), sub: 'while the window is visible' },
          { label: 'Avg session', value: minutes(k.avgSessionMin), sub: 'active time' },
          { label: 'Installed app', value: pct(share(p.appMode, 'installed')), sub: 'of sessions' },
          { label: 'On a phone', value: pct(share(p.devices, 'mobile')), sub: 'of sessions', accent: true },
          { label: 'Countries', value: int(countries), sub: known(p.countries)[0] ? `mostly ${COUNTRY_NAME(known(p.countries)[0].key)}` : 'none yet' },
        ]}
      />

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-mono text-[9.5px] tracking-[0.16em] uppercase text-ink-muted mr-1.5">measure</span>
        {MEASURES.map(m => (
          <AdminFilter key={m.key} active={measure === m.key} onClick={() => setMeasure(m.key)}>{m.label}</AdminFilter>
        ))}
      </div>

      <Row>
        <AdminPanel title="Device" meta="desktop, phone, tablet">
          <Donut parts={parts(p.devices, DEVICE_LABEL)} center={fmt(sum(p.devices, measure))} sub={MEASURES.find(m => m.key === measure)!.label} format={fmt} />
        </AdminPanel>
        <AdminPanel title="Installed app or browser">
          <Donut parts={parts(p.appMode, MODE_LABEL)} center={fmt(sum(p.appMode, measure))} sub={MEASURES.find(m => m.key === measure)!.label} format={fmt} />
        </AdminPanel>
      </Row>

      <Row>
        <AdminPanel title="Operating system">
          <RankRows rows={rank(p.os)} />
        </AdminPanel>
        <AdminPanel title="Browser">
          <RankRows rows={rank(p.browsers)} />
        </AdminPanel>
      </Row>

      <Row>
        <AdminPanel title="Country" meta="from the network, not the profile">
          <RankRows rows={rank(p.countries, c => (c === 'Not recorded' ? c : COUNTRY_NAME(c)))} />
        </AdminPanel>
        <AdminPanel title="Browser language">
          <RankRows rows={rank(p.languages, l => languageName(l))} />
        </AdminPanel>
      </Row>

      <Row>
        <AdminPanel title="Where sessions start" meta="first page opened">
          <RankRows rows={rank(p.entry)} />
        </AdminPanel>
        <AdminPanel title="Time in app by hour" meta="minutes · Dubai time">
          <Heatmap grid={data.heatMinutes} unit="minutes" />
        </AdminPanel>
      </Row>
    </div>
  )
}

function sum(rows: Breakdown[], m: Measure) {
  return rows.reduce((s, r) => s + r[m], 0)
}

function languageName(code: string) {
  if (code === 'Not recorded') return code
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code
  } catch {
    return code
  }
}
