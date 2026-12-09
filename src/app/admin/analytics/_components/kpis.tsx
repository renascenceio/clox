'use client'

import type { ReactNode } from 'react'
import { Spark } from './charts'

export interface KpiDef {
  label: string
  value: string
  sub?: ReactNode
  change?: number | null
  /** For costs a rise is not good news — show it neutral, not green. */
  neutralChange?: boolean
  spark?: number[]
  accent?: boolean
}

export function KpiStrip({ items, cols = 4 }: { items: KpiDef[]; cols?: 3 | 4 | 5 | 6 }) {
  const grid = { 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-4', 5: 'lg:grid-cols-5', 6: 'lg:grid-cols-6' }[cols]
  return (
    <div className={`grid grid-cols-2 ${grid} border border-hairline rounded-card bg-surface overflow-hidden`}>
      {items.map(k => (
        <div key={k.label} className="px-5 py-[18px] border-r border-b border-hairline-soft flex flex-col gap-1.5 min-w-0 -mb-px">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[9.5px] tracking-[0.18em] uppercase text-ink-muted truncate">{k.label}</span>
            {k.change !== undefined && <Change value={k.change} neutral={k.neutralChange} />}
          </div>
          <div
            title={k.value}
            className={`font-serif ${cols >= 5 ? 'text-[26px]' : 'text-[32px]'} leading-none tracking-[-0.02em] truncate ${k.accent ? 'italic text-accent' : ''}`}
          >
            {k.value}
          </div>
          <div className="flex items-end justify-between gap-2 min-h-[22px]">
            <span className="font-mono text-[10px] text-ink-muted leading-snug">{k.sub}</span>
            {k.spark && <Spark values={k.spark} width={70} />}
          </div>
        </div>
      ))}
    </div>
  )
}

export function Change({ value, neutral }: { value: number | null; neutral?: boolean }) {
  if (value !== null && Number.isNaN(value)) return null
  if (value === null) {
    return <span className="font-mono text-[10px] text-ink-muted">new</span>
  }
  if (Math.abs(value) < 0.005) return <span className="font-mono text-[10px] text-ink-muted">±0%</span>
  const up = value > 0
  const tone = neutral ? 'text-ink-soft' : up ? 'text-[rgb(47_143_95)]' : 'text-[rgb(181_58_40)]'
  const shown = value >= 9 ? `${Math.round(value + 1)}×` : `${Math.round(Math.abs(value) * 100)}%`
  return (
    <span className={`font-mono text-[10px] ${tone}`}>
      {up ? '▲' : '▼'} {shown}
    </span>
  )
}

/** Two-column grid that keeps panels side by side on wide screens. */
export function Row({ children, cols = 2, className = '' }: { children: ReactNode; cols?: 2 | 3; className?: string }) {
  return (
    <div className={`grid grid-cols-1 ${cols === 3 ? 'xl:grid-cols-3' : 'xl:grid-cols-2'} gap-[18px] ${className}`}>
      {children}
    </div>
  )
}

/** Small labelled figure used inside panels. */
export function Figure({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="flex flex-col gap-1 min-w-0">
      <span className="font-mono text-[9.5px] tracking-[0.16em] uppercase text-ink-muted">{label}</span>
      <span className="font-serif text-[22px] leading-none tracking-[-0.01em] truncate">{value}</span>
      {sub && <span className="font-mono text-[10px] text-ink-muted">{sub}</span>}
    </div>
  )
}

export function Note({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 px-4 py-3 border border-hairline-soft rounded-card bg-rail-soft text-[12.5px] text-ink-soft leading-relaxed">
      <span aria-hidden className="mt-[7px] w-1.5 h-1.5 rounded-full bg-accent flex-shrink-0" />
      <span>{children}</span>
    </div>
  )
}
