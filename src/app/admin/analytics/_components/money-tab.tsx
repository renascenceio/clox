'use client'

import { AdminPanel } from '@/shared/ui/admin/AdminShell'
import type { AnalyticsPayload } from '@/lib/admin/analytics-types'
import { Meter, RankRows, TrendChart } from './charts'
import { Figure, KpiStrip, Note, Row } from './kpis'
import { C, compact, delta, int, pct, shortDate, useMoney } from './format'

export default function MoneyTab({ data, onOpenPerson }: { data: AnalyticsPayload; onOpenPerson: (id: string) => void }) {
  const money = useMoney()
  const k = data.kpis
  const m = data.money
  const spenders = data.users.filter(u => u.cost > 0)
  const listPerCredit = m.retailPerCredit * 1000

  return (
    <div className="flex flex-col gap-[18px]">
      <KpiStrip
        cols={6}
        items={[
          { label: 'AI cost', value: money(k.cost), sub: 'what the providers charge', change: delta(k.cost, k.costPrev), neutralChange: true, accent: true },
          { label: 'Credits used', value: compact(k.credits), sub: '1 credit = $0.001 of cost', change: delta(k.credits, k.creditsPrev), neutralChange: true },
          { label: 'List-price value', value: money(k.retail), sub: 'same use, sold on Pro' },
          { label: 'Headroom', value: money(m.margin), sub: k.retail ? `${pct(m.margin / k.retail)} of list price` : '—' },
          { label: 'Monthly pace', value: money(m.runRateMonth), sub: `${compact(m.runRateMonthCredits)} credits · last 7 days × 30` },
          { label: 'Unused credits', value: compact(m.balances), sub: `in wallets · ${money(m.balances / 1000)} of AI at cost` },
        ]}
      />

      <AdminPanel title="Spend building up" meta="cost vs list-price value">
        <div className="px-[18px] pt-4 pb-3">
          <TrendChart
            labels={m.cumulative.map(d => shortDate(d.day))}
            height={240}
            series={[
              { name: 'AI cost', color: C.accent, values: m.cumulative.map(d => d.cost), format: v => money(v) },
              { name: 'List-price value', color: C.ink, values: m.cumulative.map(d => d.retail), format: v => money(v) },
            ]}
            axisFormat={v => money(v, { compact: true })}
          />
        </div>
      </AdminPanel>

      <Row>
        <AdminPanel title="Unit costs" meta="what one of each costs us">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-6 px-[18px] py-5">
            <Figure label="Per request" value={money(m.perCall, { precise: true })} sub={`${int(k.calls)} requests`} />
            <Figure label="Per conversation" value={k.conversations ? money(m.perConversation) : '—'} sub={`${int(k.conversations)} started`} />
            <Figure label="Per file made" value={k.files ? money(k.cost / k.files) : '—'} sub={`${int(k.files)} files`} />
            <Figure label="Per 1M tokens" value={money(m.perMillionTokens)} sub="blended across models" />
            <Figure label="Per active hour" value={m.perActiveHour ? money(m.perActiveHour) : '—'} sub="time in app" />
            <Figure label="Per active person" value={money(m.perActiveUser)} sub={`${int(k.activeUsers)} people`} />
          </div>
        </AdminPanel>
        <AdminPanel title="By plan" meta="allowance used in this window">
          <div>
            {m.byPlan.map((p, i) => (
              <div key={p.key} className={`px-[18px] py-3.5 ${i === m.byPlan.length - 1 ? '' : 'border-b border-hairline-soft'}`}>
                <div className="flex items-baseline justify-between gap-3">
                  <div className="min-w-0">
                    <span className="font-serif italic text-[16px]">{p.label}</span>
                    <span className="font-mono text-[10px] text-ink-muted ml-2">
                      {p.users} {p.users === 1 ? 'account' : 'accounts'} · {p.activeUsers} active
                    </span>
                  </div>
                  <span className="font-mono text-[12px]">{money(p.cost)}</span>
                </div>
                <div className="flex items-center gap-3 mt-2">
                  <div className="flex-1"><Meter value={p.credits} max={p.allowance} /></div>
                  <span className="font-mono text-[10px] text-ink-muted whitespace-nowrap">
                    {compact(p.credits)} / {compact(p.allowance)} credits · {p.allowance ? pct(p.credits / p.allowance) : '—'}
                  </span>
                </div>
                <div className="font-mono text-[10px] text-ink-muted mt-1.5">
                  {p.listMonthly ? `${money(p.listMonthly)} / month in plan fees` : 'no plan fee'}
                </div>
              </div>
            ))}
          </div>
        </AdminPanel>
      </Row>

      <Row>
        <AdminPanel title="Spend by person" meta={`${spenders.length} spending`}>
          {spenders.length > 0 && (
            <div className="px-[18px] pt-3">
              <div className="flex h-2 rounded-[1px] overflow-hidden bg-surface-alt" aria-label="Share of spend by person">
                {spenders.slice(0, 8).map((u, i) => (
                  <div
                    key={u.id}
                    style={{ width: `${(u.cost / Math.max(1e-9, k.cost)) * 100}%`, background: i === 0 ? C.accent : i % 2 ? C.ink : C.muted }}
                    title={`${u.name} · ${pct(u.cost / Math.max(1e-9, k.cost))}`}
                  />
                ))}
              </div>
              <div className="font-mono text-[10px] text-ink-muted mt-2">
                The top person is {pct(m.topUserShare)} of spend · the top 20% of people are {pct(m.top20Share)}
              </div>
            </div>
          )}
          <div className="mt-1">
            {spenders.slice(0, 8).map((u, i, arr) => (
              <button
                key={u.id}
                type="button"
                onClick={() => onOpenPerson(u.id)}
                className={`w-full grid grid-cols-[22px_minmax(0,1fr)_auto_auto] gap-3 items-center px-[18px] py-2.5 text-left hover:bg-rail-soft transition-colors ${i === arr.length - 1 ? '' : 'border-b border-hairline-soft'}`}
              >
                <span className="font-mono text-[10px] text-ink-muted">{String(i + 1).padStart(2, '0')}</span>
                <span className="min-w-0">
                  <span className="block text-[13.5px] truncate">{u.name}</span>
                  <span className="block font-mono text-[10px] text-ink-muted truncate">{compact(u.credits)} credits · worth {money(u.retail)}</span>
                </span>
                <span className="font-mono text-[10px] text-ink-muted">{pct(u.cost / Math.max(1e-9, k.cost))}</span>
                <span className="font-mono text-[12px] min-w-[64px] text-right">{money(u.cost)}</span>
              </button>
            ))}
            {spenders.length === 0 && <div className="px-[18px] py-8 text-center font-mono text-[11px] text-ink-muted">no spend in this window</div>}
          </div>
        </AdminPanel>
        <AdminPanel title="Spend by model">
          <RankRows
            rows={data.models.map(md => ({
              key: md.key,
              label: md.label,
              value: md.cost,
              display: money(md.cost),
              sub: `${int(md.calls)} requests · ${pct(md.cost / Math.max(1e-9, k.cost))} of spend`,
            }))}
          />
        </AdminPanel>
      </Row>

      <Note>
        How the money adds up: AI cost is the providers’ real price for every request (cache reads included). Omma counts it as credits — 1 credit is $0.001 of cost. The list-price value is what the same credits cost a customer on Pro ({money(listPerCredit)} per 1,000 credits), so headroom is what paid plans keep after paying for the AI. Monthly allowance across all accounts is {compact(m.allowanceMonth)} credits ({money(m.allowanceMonth / 1000)} of AI at cost).
      </Note>
    </div>
  )
}
