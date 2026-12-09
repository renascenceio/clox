'use client'

import { useState } from 'react'
import { AdminFilter, AdminPanel } from '@/shared/ui/admin/AdminShell'
import type { AnalyticsPayload } from '@/lib/admin/analytics-types'
import { Donut, Heatmap, RankRows, StackedBars, TrendChart, Empty } from './charts'
import { KpiStrip, Row, Figure } from './kpis'
import { C, MODALITY_COLOR, MODALITY_LABEL, bytes, compact, delta, int, minutes, pct, shortDate, useMoney } from './format'

export default function OverviewTab({ data, onOpenPerson }: { data: AnalyticsPayload; onOpenPerson: (id: string) => void }) {
  const money = useMoney()
  const k = data.kpis
  const [mixBy, setMixBy] = useState<'calls' | 'cost'>('calls')
  const labels = data.daily.map(d => shortDate(d.day))
  const modKeys = Array.from(new Set(data.daily.flatMap(d => Object.keys(d.modality))))
  const activePeople = data.users.filter(u => u.calls > 0 || u.sessions > 0)
  const successRate = k.runs ? (k.runs - k.runErrors) / k.runs : null

  return (
    <div className="flex flex-col gap-[18px]">
      <KpiStrip
        items={[
          {
            label: 'Active people',
            value: int(k.activeUsers),
            sub: `of ${int(k.totalUsers)} accounts · ${int(k.newUsers)} new`,
            change: delta(k.activeUsers, k.activeUsersPrev),
            spark: data.daily.map(d => d.users),
          },
          {
            label: 'Time in Omma',
            value: minutes(k.activeHours * 60),
            sub: `${int(k.sessions)} sessions · ${minutes(k.avgSessionMin)} avg`,
            change: delta(k.activeHours, k.activeHoursPrev),
            spark: data.daily.map(d => d.activeMin),
          },
          {
            label: 'AI requests',
            value: int(k.calls),
            sub: `${int(k.conversations)} conversations started`,
            change: delta(k.calls, k.callsPrev),
            spark: data.daily.map(d => d.calls),
          },
          {
            label: 'Tokens',
            value: compact(k.tokens),
            sub: `${compact(k.tokensIn)} in · ${compact(k.tokensOut)} out`,
            change: delta(k.tokens, k.tokensPrev),
            spark: data.daily.map(d => d.tokensIn + d.tokensOut),
          },
          {
            label: 'AI cost',
            value: money(k.cost),
            sub: `${money(data.money.runRateMonth)} / month at current pace`,
            change: delta(k.cost, k.costPrev),
            neutralChange: true,
            spark: data.daily.map(d => d.cost),
            accent: true,
          },
          {
            label: 'Credits used',
            value: compact(k.credits),
            sub: `worth ${money(k.retail)} at list price`,
            change: delta(k.credits, k.creditsPrev),
            neutralChange: true,
            spark: data.daily.map(d => d.credits),
          },
          {
            label: 'Files made',
            value: int(k.files),
            sub: data.deliverables.slice(0, 2).map(d => `${d.count} ${d.key.toLowerCase()}`).join(' · ') || 'decks, docs, sheets',
            change: delta(k.files, k.filesPrev),
          },
          {
            label: 'Replies finished',
            value: successRate === null ? '—' : pct(successRate, 1),
            sub: `${int(k.runs)} long replies · ${int(k.runErrors)} failed`,
          },
        ]}
      />

      <AdminPanel title="Activity over time" meta={data.window.grain === 'week' ? 'per week' : 'per day'}>
        <div className="px-[18px] pt-4 pb-3">
          <TrendChart
            labels={labels}
            height={260}
            series={[
              { name: 'AI cost', color: C.accent, values: data.daily.map(d => d.cost), format: v => money(v, { precise: true }) },
              { name: 'Requests', color: C.ink, values: data.daily.map(d => d.calls), format: v => int(v), right: true },
            ]}
            axisFormat={v => money(v, { compact: true })}
          />
        </div>
      </AdminPanel>

      <Row>
        <AdminPanel title="What people do" meta="requests by kind">
          <div className="px-[18px] pt-4 pb-3">
            <StackedBars
              labels={labels}
              stacks={modKeys.map(key => ({
                name: MODALITY_LABEL[key] ?? key,
                color: MODALITY_COLOR[key] ?? C.muted,
                values: data.daily.map(d => d.modality[key] ?? 0),
              }))}
            />
          </div>
        </AdminPanel>
        <AdminPanel
          title="Mix"
          toolbar={
            <div className="flex gap-1.5 px-[18px] pt-3">
              <AdminFilter active={mixBy === 'calls'} onClick={() => setMixBy('calls')}>by requests</AdminFilter>
              <AdminFilter active={mixBy === 'cost'} onClick={() => setMixBy('cost')}>by cost</AdminFilter>
            </div>
          }
        >
          <Donut
            parts={data.modalities.map(m => ({
              key: m.key,
              label: `${MODALITY_LABEL[m.key] ?? m.key} · ${m.users} ${m.users === 1 ? 'person' : 'people'}`,
              value: mixBy === 'calls' ? m.calls : m.cost,
              color: MODALITY_COLOR[m.key] ?? C.muted,
            }))}
            center={mixBy === 'calls' ? compact(k.calls) : money(k.cost, { compact: true })}
            sub={mixBy === 'calls' ? 'requests' : 'spent'}
            format={v => (mixBy === 'calls' ? int(v) : money(v, { precise: true }))}
          />
        </AdminPanel>
      </Row>

      <Row>
        <AdminPanel title="When people use AI" meta="requests · Dubai time">
          <Heatmap grid={data.heatCalls} unit="requests" />
        </AdminPanel>
        <AdminPanel title="What they make" meta={`${int(k.files)} files`}>
          {data.deliverables.length === 0 ? (
            <Empty h={180}>No files made in this window</Empty>
          ) : (
            <>
              <RankRows
                rows={data.deliverables.map(d => ({
                  key: d.key,
                  label: d.key,
                  value: d.count,
                  display: int(d.count),
                  sub: `${bytes(d.bytes)} · ${d.users} ${d.users === 1 ? 'person' : 'people'}`,
                }))}
              />
              <div className="grid grid-cols-3 gap-4 px-[18px] py-4 border-t border-hairline-soft">
                <Figure label="Per active person" value={(k.activeUsers ? k.files / k.activeUsers : 0).toFixed(1)} sub="files" />
                <Figure label="Cost per file" value={k.files ? money(k.cost / k.files) : '—'} sub="all AI spend ÷ files" />
                <Figure label="Total size" value={bytes(data.deliverables.reduce((s, d) => s + d.bytes, 0))} />
              </div>
            </>
          )}
        </AdminPanel>
      </Row>

      <AdminPanel title="Most active people" meta="by AI cost">
        {activePeople.length === 0 ? (
          <Empty h={120}>Nobody used Omma in this window</Empty>
        ) : (
          <div>
            {activePeople.slice(0, 6).map((u, i, arr) => (
              <button
                key={u.id}
                type="button"
                onClick={() => onOpenPerson(u.id)}
                className={`w-full grid grid-cols-[30px_minmax(0,1.4fr)_repeat(4,minmax(0,1fr))] gap-4 items-center px-[18px] py-3 text-left hover:bg-rail-soft transition-colors ${i === arr.length - 1 ? '' : 'border-b border-hairline-soft'}`}
              >
                <span className="w-7 h-7 rounded-full bg-ink text-bg font-serif italic text-[13px] flex items-center justify-center">
                  {u.name.charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0">
                  <span className="block text-[13.5px] truncate">{u.name}</span>
                  <span className="block font-mono text-[10px] text-ink-muted truncate">{u.email}</span>
                </span>
                <Cell label="requests" value={int(u.calls)} />
                <Cell label="tokens" value={compact(u.tokensIn + u.tokensOut)} />
                <Cell label="top model" value={u.topModel ?? '—'} />
                <Cell label="AI cost" value={money(u.cost)} strong />
              </button>
            ))}
          </div>
        )}
      </AdminPanel>
    </div>
  )
}

function Cell({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <span className="min-w-0">
      <span className={`block font-mono text-[12px] truncate ${strong ? 'text-ink' : 'text-ink-soft'}`}>{value}</span>
      <span className="block font-mono text-[9px] tracking-[0.14em] uppercase text-ink-muted">{label}</span>
    </span>
  )
}
