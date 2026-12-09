'use client'

import { useState } from 'react'
import { AdminFilter, AdminPanel } from '@/shared/ui/admin/AdminShell'
import type { AnalyticsPayload, ModelRow } from '@/lib/admin/analytics-types'
import { Donut, RankRows, TrendChart, Empty } from './charts'
import { KpiStrip, Note, Row } from './kpis'
import { C, MODALITY_COLOR, MODALITY_LABEL, SERIES, compact, int, pct, shortDate, useMoney } from './format'

type ModelSort = 'cost' | 'calls' | 'tokens' | 'perCall'

export default function ModelsTab({ data }: { data: AnalyticsPayload }) {
  const money = useMoney()
  const k = data.kpis
  const [sort, setSort] = useState<ModelSort>('cost')
  const [providerBy, setProviderBy] = useState<'cost' | 'calls'>('cost')
  const textCalls = data.requestSizes.reduce((s, r) => s + r.calls, 0)
  const avgTokens = textCalls ? k.tokens / textCalls : 0
  const ratio = k.tokensIn ? k.tokensOut / k.tokensIn : 0
  const biggest = data.requestSizes.filter(r => r.key === '50k–100k' || r.key === '100k +')
  const bigCalls = biggest.reduce((s, r) => s + r.calls, 0)
  const bigCost = biggest.reduce((s, r) => s + r.cost, 0)

  const sorted = [...data.models].sort((a, b) => metric(b, sort) - metric(a, sort))
  const maxMetric = Math.max(1e-9, ...sorted.map(m => metric(m, sort)))

  return (
    <div className="flex flex-col gap-[18px]">
      <KpiStrip
        cols={6}
        items={[
          { label: 'Tokens in', value: compact(k.tokensIn), sub: 'prompts, files, history' },
          { label: 'Tokens out', value: compact(k.tokensOut), sub: `${pct(ratio, 1)} of what goes in` },
          { label: 'Per request', value: compact(avgTokens), sub: 'tokens, chat requests' },
          { label: 'Cache reads', value: pct(data.money.cacheShare), sub: `${compact(k.cacheRead)} tokens reused` },
          { label: 'Per 1M tokens', value: money(data.money.perMillionTokens), sub: 'blended cost', accent: true },
          { label: 'Models used', value: int(data.models.length), sub: `${int(data.providers.length)} providers` },
        ]}
      />

      <AdminPanel title="Tokens over time" meta={data.window.grain === 'week' ? 'per week' : 'per day'}>
        <div className="px-[18px] pt-4 pb-3">
          <TrendChart
            labels={data.daily.map(d => shortDate(d.day))}
            height={230}
            series={[
              { name: 'Tokens in', color: C.accent, values: data.daily.map(d => d.tokensIn), format: v => compact(v) },
              { name: 'Tokens out', color: C.ink, values: data.daily.map(d => d.tokensOut), format: v => compact(v), right: true },
            ]}
          />
        </div>
      </AdminPanel>

      <AdminPanel
        title="Models"
        meta={`${data.models.length} in use`}
        toolbar={
          <div className="flex gap-1.5 px-[18px] py-3 border-b border-hairline-soft">
            <AdminFilter active={sort === 'cost'} onClick={() => setSort('cost')}>by cost</AdminFilter>
            <AdminFilter active={sort === 'calls'} onClick={() => setSort('calls')}>by requests</AdminFilter>
            <AdminFilter active={sort === 'tokens'} onClick={() => setSort('tokens')}>by tokens</AdminFilter>
            <AdminFilter active={sort === 'perCall'} onClick={() => setSort('perCall')}>by cost per request</AdminFilter>
          </div>
        }
      >
        {sorted.length === 0 ? (
          <Empty h={140} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] border-collapse min-w-[860px]">
              <thead>
                <tr>
                  {['Model', 'Share', 'Requests', 'People', 'Tokens in', 'Tokens out', 'Per request', 'Cost'].map((h, i) => (
                    <th key={h} scope="col" className={`font-mono text-[9.5px] tracking-[0.16em] uppercase text-ink-muted font-normal px-4 py-3 border-b border-hairline bg-rail-soft ${i > 1 ? 'text-right' : 'text-left'}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sorted.map((m, i) => (
                  <tr key={m.key} className="hover:bg-rail-soft">
                    <td className="px-4 py-3 border-b border-hairline-soft">
                      <div className="font-serif italic text-[15px]">{m.label}</div>
                      <div className="font-mono text-[10px] text-ink-muted">{m.provider}</div>
                    </td>
                    <td className="px-4 py-3 border-b border-hairline-soft w-[160px]">
                      <div className="h-1.5 bg-surface-alt rounded-[1px] overflow-hidden">
                        <div className="h-full" style={{ width: `${(metric(m, sort) / maxMetric) * 100}%`, background: i === 0 ? C.accent : C.ink }} />
                      </div>
                      <div className="font-mono text-[9.5px] text-ink-muted mt-1">{k.cost ? pct(m.cost / k.cost) : '—'} of spend</div>
                    </td>
                    <td className="px-4 py-3 border-b border-hairline-soft text-right font-mono text-[11px]">{int(m.calls)}</td>
                    <td className="px-4 py-3 border-b border-hairline-soft text-right font-mono text-[11px]">{int(m.users)}</td>
                    <td className="px-4 py-3 border-b border-hairline-soft text-right font-mono text-[11px]">{m.tokensIn ? compact(m.tokensIn) : '—'}</td>
                    <td className="px-4 py-3 border-b border-hairline-soft text-right font-mono text-[11px]">{m.tokensOut ? compact(m.tokensOut) : '—'}</td>
                    <td className="px-4 py-3 border-b border-hairline-soft text-right font-mono text-[11px]">{money(m.calls ? m.cost / m.calls : 0, { precise: true })}</td>
                    <td className="px-4 py-3 border-b border-hairline-soft text-right font-mono text-[12px] text-ink">{money(m.cost, { precise: true })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AdminPanel>

      <Row>
        <AdminPanel
          title="Providers"
          toolbar={
            <div className="flex gap-1.5 px-[18px] pt-3">
              <AdminFilter active={providerBy === 'cost'} onClick={() => setProviderBy('cost')}>by cost</AdminFilter>
              <AdminFilter active={providerBy === 'calls'} onClick={() => setProviderBy('calls')}>by requests</AdminFilter>
            </div>
          }
        >
          <Donut
            parts={data.providers.map((p, i) => ({
              key: p.key,
              label: cap(p.key),
              value: providerBy === 'cost' ? p.cost : p.calls,
              color: SERIES[i % SERIES.length],
            }))}
            center={providerBy === 'cost' ? money(k.cost, { compact: true }) : compact(k.calls)}
            sub={providerBy === 'cost' ? 'spent' : 'requests'}
            format={v => (providerBy === 'cost' ? money(v, { precise: true }) : int(v))}
          />
        </AdminPanel>
        <AdminPanel title="Request size" meta="tokens per chat request">
          <RankRows
            limit={6}
            rows={data.requestSizes.map(r => ({
              key: r.key,
              label: `${r.key} tokens`,
              value: r.cost,
              display: money(r.cost, { precise: true }),
              sub: `${int(r.calls)} requests · ${textCalls ? pct(r.calls / textCalls) : '—'}`,
              color: C.accent,
            }))}
            valueLabel="cost"
          />
          {bigCalls > 0 && (
            <div className="px-[18px] pb-4 pt-2">
              <Note>
                {int(bigCalls)} requests over 50k tokens ({pct(bigCalls / Math.max(1, textCalls))} of chat requests) made {pct(bigCost / Math.max(1e-9, k.cost))} of all spend — long chats and big files resend their history every turn.
              </Note>
            </div>
          )}
        </AdminPanel>
      </Row>

      <AdminPanel title="By kind of work" meta="chat, image, video, voice">
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] border-collapse min-w-[640px]">
            <thead>
              <tr>
                {['Kind', 'Requests', 'People', 'Tokens', 'Per request', 'Cost', 'Share of spend'].map((h, i) => (
                  <th key={h} scope="col" className={`font-mono text-[9.5px] tracking-[0.16em] uppercase text-ink-muted font-normal px-4 py-3 border-b border-hairline bg-rail-soft ${i ? 'text-right' : 'text-left'}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.modalities.map(m => (
                <tr key={m.key} className="hover:bg-rail-soft">
                  <td className="px-4 py-3 border-b border-hairline-soft">
                    <span className="flex items-center gap-2.5">
                      <span className="w-2.5 h-2.5 rounded-[1px]" style={{ background: MODALITY_COLOR[m.key] ?? C.muted }} />
                      {MODALITY_LABEL[m.key] ?? m.key}
                    </span>
                  </td>
                  <td className="px-4 py-3 border-b border-hairline-soft text-right font-mono text-[11px]">{int(m.calls)}</td>
                  <td className="px-4 py-3 border-b border-hairline-soft text-right font-mono text-[11px]">{int(m.users)}</td>
                  <td className="px-4 py-3 border-b border-hairline-soft text-right font-mono text-[11px]">{m.tokens ? compact(m.tokens) : '—'}</td>
                  <td className="px-4 py-3 border-b border-hairline-soft text-right font-mono text-[11px]">{money(m.calls ? m.cost / m.calls : 0, { precise: true })}</td>
                  <td className="px-4 py-3 border-b border-hairline-soft text-right font-mono text-[12px]">{money(m.cost, { precise: true })}</td>
                  <td className="px-4 py-3 border-b border-hairline-soft text-right font-mono text-[11px]">{k.cost ? pct(m.cost / k.cost, 1) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </AdminPanel>
    </div>
  )
}

function metric(m: ModelRow, by: ModelSort) {
  if (by === 'calls') return m.calls
  if (by === 'tokens') return m.tokensIn + m.tokensOut
  if (by === 'perCall') return m.calls ? m.cost / m.calls : 0
  return m.cost
}

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1)
}
