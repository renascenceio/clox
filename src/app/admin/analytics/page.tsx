'use client'

import { useState } from 'react'
import useSWR from 'swr'
import AdminShell, { AdminBtn, AdminFilter, AdminIconBtn } from '@/shared/ui/admin/AdminShell'
import type { AnalyticsPayload } from '@/lib/admin/analytics-types'
import { CurrencyContext, type Currency } from './_components/format'
import OverviewTab from './_components/overview-tab'
import PeopleTab from './_components/people-tab'
import ModelsTab from './_components/models-tab'
import PlatformsTab from './_components/platforms-tab'
import MoneyTab from './_components/money-tab'

const WINDOWS = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
  { days: 365, label: '12 months' },
] as const

type Tab = 'overview' | 'people' | 'models' | 'platforms' | 'money'

const TABS: Array<{ key: Tab; label: string }> = [
  { key: 'overview', label: 'Overview' },
  { key: 'people', label: 'People' },
  { key: 'models', label: 'Models & tokens' },
  { key: 'platforms', label: 'Platforms' },
  { key: 'money', label: 'Money' },
]

const fetcher = async (url: string): Promise<AnalyticsPayload> => {
  const r = await fetch(url, { cache: 'no-store' })
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `HTTP ${r.status}`)
  return r.json()
}

export default function AnalyticsPage() {
  const [days, setDays] = useState<number>(30)
  const [tab, setTab] = useState<Tab>('overview')
  const [currency, setCurrency] = useState<Currency>('USD')
  const [openPerson, setOpenPerson] = useState<string | null>(null)
  const { data, error, isLoading, isValidating, mutate } = useSWR(`/api/admin/analytics?days=${days}`, fetcher, {
    keepPreviousData: true,
    revalidateOnFocus: false,
  })

  const openPersonInPeople = (id: string) => {
    setOpenPerson(id)
    setTab('people')
  }

  const windowLabel = WINDOWS.find(w => w.days === days)?.label ?? `${days} days`

  return (
    <CurrencyContext.Provider value={{ currency, aed: data?.money.aedPerUsd ?? 3.6725 }}>
      <AdminShell
        crumb={['admin', 'overview']}
        here="Analytics"
        eyebrow={`people & usage · last ${windowLabel}`}
        heading={<>Who uses Omma, and <em className="italic">what it costs.</em></>}
        lead="Every person, request, token and file — by model, by kind of work, by device — with the money behind it in real AI cost, credits and list-price value."
        headExtra={
          <div className="flex flex-col items-end gap-2">
            <div className="flex items-center gap-1.5">
              {WINDOWS.map(w => (
                <AdminFilter key={w.days} active={days === w.days} onClick={() => setDays(w.days)}>
                  {w.label}
                </AdminFilter>
              ))}
            </div>
            <div className="flex items-center gap-1.5" role="group" aria-label="Currency">
              {(['USD', 'AED'] as const).map(c => (
                <AdminFilter key={c} active={currency === c} onClick={() => setCurrency(c)}>
                  {c}
                </AdminFilter>
              ))}
            </div>
          </div>
        }
        tabs={TABS.map(t => ({ label: t.label, active: tab === t.key, onClick: () => setTab(t.key) }))}
        syncHint={isLoading || isValidating ? 'syncing…' : data ? `updated ${new Date(data.generatedAt).toTimeString().slice(0, 5)}` : undefined}
        actions={
          <>
            <AdminIconBtn title="Refresh" onClick={() => mutate()}>
              <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden>
                <path d="M11 6.5a4.5 4.5 0 1 1-1.32-3.18M11 1.5v3H8" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </AdminIconBtn>
            <AdminBtn onClick={() => data && exportPeople(data)}>Export people CSV</AdminBtn>
          </>
        }
      >
        {error && !data ? (
          <div className="border border-hairline rounded-card bg-surface px-6 py-12 text-center">
            <div className="font-serif italic text-[20px]">Couldn&apos;t load analytics.</div>
            <div className="font-mono text-[11px] text-ink-muted mt-2">{String(error.message ?? error)}</div>
            <div className="mt-4"><AdminBtn onClick={() => mutate()}>Try again</AdminBtn></div>
          </div>
        ) : !data ? (
          <Skeleton />
        ) : (
          <div className={`transition-opacity ${isValidating ? 'opacity-60' : ''}`}>
            {tab === 'overview' && <OverviewTab data={data} onOpenPerson={openPersonInPeople} />}
            {tab === 'people' && <PeopleTab data={data} openId={openPerson} onOpen={setOpenPerson} />}
            {tab === 'models' && <ModelsTab data={data} />}
            {tab === 'platforms' && <PlatformsTab data={data} />}
            {tab === 'money' && <MoneyTab data={data} onOpenPerson={openPersonInPeople} />}
          </div>
        )}
      </AdminShell>
    </CurrencyContext.Provider>
  )
}

function Skeleton() {
  return (
    <div className="flex flex-col gap-[18px]" aria-busy="true" aria-label="Loading analytics">
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-hairline rounded-card bg-surface overflow-hidden">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="px-5 py-[18px] border-r border-b border-hairline-soft flex flex-col gap-3">
            <div className="h-2 w-20 bg-surface-alt rounded-sharp animate-pulse" />
            <div className="h-7 w-24 bg-surface-alt rounded-sharp animate-pulse" />
            <div className="h-2 w-32 bg-surface-alt rounded-sharp animate-pulse" />
          </div>
        ))}
      </div>
      <div className="h-[300px] border border-hairline rounded-card bg-surface animate-pulse" />
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-[18px]">
        <div className="h-[260px] border border-hairline rounded-card bg-surface animate-pulse" />
        <div className="h-[260px] border border-hairline rounded-card bg-surface animate-pulse" />
      </div>
    </div>
  )
}

function exportPeople(data: AnalyticsPayload) {
  const head = ['name', 'email', 'company', 'plan', 'last_seen', 'sessions', 'active_minutes', 'requests', 'tokens_in', 'tokens_out', 'files', 'conversations', 'top_model', 'top_kind', 'device', 'os', 'app_mode', 'country', 'ai_cost_usd', 'credits', 'list_value_usd', 'credit_balance']
  const cell = (v: unknown) => {
    let s = v == null ? '' : String(v)
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const lines = [head.join(',')]
  data.users.forEach(u => {
    lines.push([
      u.name, u.email, u.company, u.plan, u.lastSeen, u.sessions, u.activeMin, u.calls, u.tokensIn, u.tokensOut,
      u.files, u.conversations, u.topModel, u.topModality, u.device, u.os, u.appMode, u.country,
      u.cost.toFixed(4), u.credits.toFixed(2), u.retail.toFixed(4), u.balance ?? '',
    ].map(cell).join(','))
  })
  const blob = new Blob([lines.join('\n')], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `omma-people-${data.window.days}d-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}
