'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { C, compact } from './format'

/* ------------------------------------------------------------------ */
/* Size                                                                */
/* ------------------------------------------------------------------ */

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(entries => setWidth(Math.floor(entries[0].contentRect.width)))
    ro.observe(el)
    setWidth(Math.floor(el.getBoundingClientRect().width))
    return () => ro.disconnect()
  }, [])
  return [ref, width] as const
}

export function Empty({ children = 'Nothing in this window yet', h = 160 }: { children?: ReactNode; h?: number }) {
  return (
    <div className="flex items-center justify-center px-6 text-center font-mono text-[11px] text-ink-muted" style={{ minHeight: h }}>
      {children}
    </div>
  )
}

function Tip({ x, y, width, children }: { x: number; y: number; width: number; children: ReactNode }) {
  const left = Math.min(Math.max(8, x + 14), Math.max(8, width - 200))
  return (
    <div
      className="pointer-events-none absolute z-10 min-w-[160px] max-w-[220px] bg-surface border border-hairline rounded-card px-3 py-2.5 text-[12px]"
      style={{ left, top: Math.max(0, y - 10) }}
    >
      {children}
    </div>
  )
}

export function TipRow({ color, label, value }: { color?: string; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-0.5">
      <span className="flex items-center gap-1.5 text-ink-soft">
        {color && <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: color }} />}
        {label}
      </span>
      <span className="font-mono text-[11px] text-ink">{value}</span>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Trend — area for the first series, line for the rest                */
/* ------------------------------------------------------------------ */

export interface TrendSeries {
  name: string
  color: string
  values: number[]
  format: (v: number) => string
  /** Draw on its own right-hand scale. */
  right?: boolean
}

export function TrendChart({
  labels,
  series,
  height = 240,
  axisFormat,
}: {
  labels: string[]
  series: TrendSeries[]
  height?: number
  axisFormat?: (v: number) => string
}) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const n = labels.length
  const hasData = series.some(s => s.values.some(v => v > 0))

  const leftMax = Math.max(1e-9, ...series.filter(s => !s.right).flatMap(s => s.values)) * 1.12
  const axisText = (v: number) => (axisFormat ?? series[0].format)(v)
  const PAD_L = Math.max(40, ...[0, 1, 2, 3, 4].map(g => axisText(leftMax * (1 - g / 4)).length * 5.8 + 14))
  const PAD_R = series.some(s => s.right) ? 44 : 12, PAD_T = 14, PAD_B = 26
  const W = Math.max(width, 200)
  const innerW = W - PAD_L - PAD_R
  const innerH = height - PAD_T - PAD_B
  const rightMax = Math.max(1e-9, ...series.filter(s => s.right).flatMap(s => s.values)) * 1.12
  const x = (i: number) => PAD_L + (n <= 1 ? innerW / 2 : (innerW * i) / (n - 1))
  const y = (v: number, right?: boolean) => PAD_T + innerH * (1 - v / (right ? rightMax : leftMax))

  const stride = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(innerW / 70))))

  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {!hasData ? (
        <Empty h={height} />
      ) : width > 0 && (
        <>
          <svg
            width={W}
            height={height}
            className="block"
            role="img"
            aria-label={series.map(s => s.name).join(' and ')}
            onMouseLeave={() => setHover(null)}
            onMouseMove={e => {
              const r = e.currentTarget.getBoundingClientRect()
              const px = e.clientX - r.left
              const i = n <= 1 ? 0 : Math.round(((px - PAD_L) / innerW) * (n - 1))
              setHover(Math.min(n - 1, Math.max(0, i)))
            }}
          >
            {[0, 1, 2, 3, 4].map(g => {
              const yy = PAD_T + (innerH * g) / 4
              const v = leftMax * (1 - g / 4)
              return (
                <g key={g}>
                  <line x1={PAD_L} x2={W - PAD_R} y1={yy} y2={yy} stroke={C.grid} />
                  <text x={PAD_L - 8} y={yy + 3} textAnchor="end" className="font-mono" fontSize={9} fill={C.muted}>
                    {axisText(v)}
                  </text>
                  {series.some(s => s.right) && (
                    <text x={W - PAD_R + 8} y={yy + 3} textAnchor="start" className="font-mono" fontSize={9} fill={C.muted}>
                      {compact(rightMax * (1 - g / 4))}
                    </text>
                  )}
                </g>
              )
            })}
            {labels.map((l, i) =>
              i % stride === 0 || i === n - 1 ? (
                <text key={i} x={x(i)} y={height - 8} textAnchor="middle" className="font-mono" fontSize={9} fill={C.muted}>
                  {l}
                </text>
              ) : null,
            )}
            {series.map((s, si) => {
              const pts = s.values.map((v, i) => `${x(i)},${y(v, s.right)}`)
              const line = `M${pts.join(' L')}`
              return (
                <g key={s.name}>
                  {si === 0 && (
                    <path d={`${line} L${x(n - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill={s.color} opacity={0.1} />
                  )}
                  <path
                    d={line}
                    fill="none"
                    stroke={s.color}
                    strokeWidth={si === 0 ? 1.6 : 1.2}
                    strokeDasharray={si === 0 ? undefined : '3 3'}
                    strokeLinejoin="round"
                  />
                </g>
              )
            })}
            {hover !== null && (
              <g>
                <line x1={x(hover)} x2={x(hover)} y1={PAD_T} y2={PAD_T + innerH} stroke={C.hair} />
                {series.map(s => (
                  <circle key={s.name} cx={x(hover)} cy={y(s.values[hover] ?? 0, s.right)} r={3.2} fill="rgb(var(--surface))" stroke={s.color} strokeWidth={1.5} />
                ))}
              </g>
            )}
          </svg>
          {hover !== null && (
            <Tip x={x(hover)} y={PAD_T} width={W}>
              <div className="font-mono text-[10px] tracking-[0.12em] uppercase text-ink-muted mb-1">{labels[hover]}</div>
              {series.map(s => (
                <TipRow key={s.name} color={s.color} label={s.name} value={s.format(s.values[hover] ?? 0)} />
              ))}
            </Tip>
          )}
        </>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Stacked bars                                                        */
/* ------------------------------------------------------------------ */

export function StackedBars({
  labels,
  stacks,
  height = 200,
  format = (v: number) => compact(v),
}: {
  labels: string[]
  stacks: Array<{ name: string; color: string; values: number[] }>
  height?: number
  format?: (v: number) => string
}) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const n = labels.length
  const totals = labels.map((_, i) => stacks.reduce((s, st) => s + (st.values[i] ?? 0), 0))
  const max = Math.max(1e-9, ...totals) * 1.1
  const PAD_L = 36, PAD_R = 8, PAD_T = 10, PAD_B = 24
  const W = Math.max(width, 200)
  const innerW = W - PAD_L - PAD_R
  const innerH = height - PAD_T - PAD_B
  const slot = innerW / Math.max(1, n)
  const bw = Math.max(2, Math.min(22, slot * 0.62))
  const stride = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(innerW / 64))))

  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {totals.every(t => t === 0) ? (
        <Empty h={height} />
      ) : width > 0 && (
        <>
          <svg width={W} height={height} className="block" role="img" aria-label="Activity by day" onMouseLeave={() => setHover(null)}>
            {[0, 1, 2].map(g => {
              const yy = PAD_T + (innerH * g) / 2
              return (
                <g key={g}>
                  <line x1={PAD_L} x2={W - PAD_R} y1={yy} y2={yy} stroke={C.grid} />
                  <text x={PAD_L - 8} y={yy + 3} textAnchor="end" className="font-mono" fontSize={9} fill={C.muted}>
                    {format(max * (1 - g / 2))}
                  </text>
                </g>
              )
            })}
            <line x1={PAD_L} x2={W - PAD_R} y1={PAD_T + innerH} y2={PAD_T + innerH} stroke={C.hair} />
            {labels.map((l, i) => {
              let acc = 0
              const cx = PAD_L + slot * i + slot / 2
              return (
                <g key={i} onMouseEnter={() => setHover(i)}>
                  <rect x={PAD_L + slot * i} y={PAD_T} width={slot} height={innerH} fill="transparent" />
                  {hover === i && <rect x={PAD_L + slot * i} y={PAD_T} width={slot} height={innerH} fill={C.grid} />}
                  {stacks.map(st => {
                    const v = st.values[i] ?? 0
                    if (!v) return null
                    const h = (v / max) * innerH
                    const yy = PAD_T + innerH - acc - h
                    acc += h
                    return <rect key={st.name} x={cx - bw / 2} y={yy} width={bw} height={Math.max(1, h - 1)} fill={st.color} rx={1} />
                  })}
                  {(i % stride === 0 || i === n - 1) && (
                    <text x={cx} y={height - 7} textAnchor="middle" className="font-mono" fontSize={9} fill={C.muted}>
                      {l}
                    </text>
                  )}
                </g>
              )
            })}
          </svg>
          {hover !== null && (
            <Tip x={PAD_L + slot * hover + slot / 2} y={PAD_T} width={W}>
              <div className="font-mono text-[10px] tracking-[0.12em] uppercase text-ink-muted mb-1">{labels[hover]}</div>
              {stacks.filter(s => (s.values[hover] ?? 0) > 0).map(s => (
                <TipRow key={s.name} color={s.color} label={s.name} value={format(s.values[hover] ?? 0)} />
              ))}
              <div className="border-t border-hairline-soft mt-1 pt-1">
                <TipRow label="Total" value={format(totals[hover])} />
              </div>
            </Tip>
          )}
        </>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Donut                                                               */
/* ------------------------------------------------------------------ */

export function Donut({
  parts,
  center,
  sub,
  format,
  size = 148,
}: {
  parts: Array<{ key: string; label: string; value: number; color: string }>
  center: string
  sub: string
  format: (v: number) => string
  size?: number
}) {
  const [hover, setHover] = useState<string | null>(null)
  const total = parts.reduce((s, p) => s + p.value, 0)
  const r = size / 2 - 10
  const circ = 2 * Math.PI * r
  let offset = 0
  const active = parts.find(p => p.key === hover)

  return (
    <div className="flex items-center gap-6 px-[18px] py-5">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="flex-shrink-0" role="img" aria-label={sub}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={C.grid} strokeWidth={14} />
        {total > 0 && parts.map(p => {
          const len = (p.value / total) * circ
          const el = (
            <circle
              key={p.key}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={p.color}
              strokeWidth={hover === p.key ? 18 : 14}
              strokeDasharray={`${Math.max(0, len - 1.5)} ${circ}`}
              strokeDashoffset={-offset}
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
              onMouseEnter={() => setHover(p.key)}
              onMouseLeave={() => setHover(null)}
              className="transition-[stroke-width] duration-150"
            />
          )
          offset += len
          return el
        })}
        <text x="50%" y="48%" textAnchor="middle" className="font-serif" fontSize={24} fill={C.ink}>
          {active ? format(active.value) : center}
        </text>
        <text x="50%" y="62%" textAnchor="middle" className="font-mono" fontSize={8.5} letterSpacing="0.14em" fill={C.muted}>
          {(active ? active.label : sub).toUpperCase()}
        </text>
      </svg>
      <ul className="flex-1 min-w-0 flex flex-col gap-2">
        {parts.length === 0 && <li className="font-mono text-[11px] text-ink-muted">no data</li>}
        {parts.map(p => (
          <li
            key={p.key}
            className={`flex items-center gap-2.5 text-[13px] transition-opacity ${hover && hover !== p.key ? 'opacity-40' : ''}`}
            onMouseEnter={() => setHover(p.key)}
            onMouseLeave={() => setHover(null)}
          >
            <span className="w-2.5 h-2.5 rounded-[1px] flex-shrink-0" style={{ background: p.color }} />
            <span className="flex-1 truncate">{p.label}</span>
            <span className="font-mono text-[11px] text-ink-muted">{total ? `${Math.round((p.value / total) * 100)}%` : '—'}</span>
            <span className="font-mono text-[11px] w-[72px] text-right">{format(p.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Heatmap — weekday × hour                                            */
/* ------------------------------------------------------------------ */

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export function Heatmap({ grid, unit }: { grid: number[][]; unit: string }) {
  const [hover, setHover] = useState<{ d: number; h: number } | null>(null)
  const max = Math.max(0, ...grid.flat())
  const peak = (() => {
    let best = { d: 0, h: 0, v: -1 }
    grid.forEach((row, d) => row.forEach((v, h) => { if (v > best.v) best = { d, h, v } }))
    return best
  })()
  const dayTotals = grid.map(r => r.reduce((s, v) => s + v, 0))

  return (
    <div className="px-[18px] py-4">
      <div className="grid gap-[3px]" style={{ gridTemplateColumns: '34px repeat(24, minmax(0, 1fr)) 44px' }}>
        <div />
        {Array.from({ length: 24 }, (_, h) => (
          <div key={h} className="font-mono text-[8.5px] text-ink-muted text-center">
            {h % 3 === 0 ? String(h).padStart(2, '0') : ''}
          </div>
        ))}
        <div />
        {grid.map((row, d) => (
          <div key={d} className="contents">
            <div className="font-mono text-[9.5px] text-ink-muted flex items-center">{WEEKDAYS[d]}</div>
            {row.map((v, h) => {
              const t = max ? v / max : 0
              const on = hover?.d === d && hover?.h === h
              return (
                <div
                  key={h}
                  onMouseEnter={() => setHover({ d, h })}
                  onMouseLeave={() => setHover(null)}
                  className={`aspect-square rounded-[2px] ${on ? 'ring-1 ring-ink' : ''}`}
                  style={{ background: v ? `rgb(var(--accent-rgb) / ${0.12 + t * 0.88})` : 'rgb(var(--surface-alt-rgb))' }}
                  title={`${WEEKDAYS[d]} ${String(h).padStart(2, '0')}:00 — ${v} ${unit}`}
                />
              )
            })}
            <div className="font-mono text-[9.5px] text-ink-muted flex items-center justify-end">{compact(dayTotals[d])}</div>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between mt-3 font-mono text-[10px] text-ink-muted">
        <span>
          {hover
            ? `${WEEKDAYS[hover.d]} ${String(hover.h).padStart(2, '0')}:00–${String((hover.h + 1) % 24).padStart(2, '0')}:00 · ${grid[hover.d][hover.h]} ${unit}`
            : max
              ? `Busiest: ${WEEKDAYS[peak.d]} around ${String(peak.h).padStart(2, '0')}:00 (Dubai time)`
              : 'No activity in this window'}
        </span>
        <span className="flex items-center gap-1.5">
          less
          {[0.12, 0.35, 0.6, 0.85, 1].map(o => (
            <span key={o} className="w-2.5 h-2.5 rounded-[2px]" style={{ background: `rgb(var(--accent-rgb) / ${o})` }} />
          ))}
          more
        </span>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Ranked rows with a bar                                              */
/* ------------------------------------------------------------------ */

export function RankRows({
  rows,
  limit = 8,
  valueLabel,
}: {
  rows: Array<{ key: string; label: string; value: number; display: string; sub?: string; color?: string }>
  limit?: number
  valueLabel?: string
}) {
  if (!rows.length) return <Empty h={120}>no data</Empty>
  const max = Math.max(1e-9, ...rows.map(r => r.value))
  const shown = rows.slice(0, limit)
  return (
    <div>
      {valueLabel && (
        <div className="flex justify-end px-[18px] pt-2 font-mono text-[9px] tracking-[0.16em] uppercase text-ink-muted">{valueLabel}</div>
      )}
      {shown.map((r, i) => (
        <div
          key={r.key}
          className={`grid grid-cols-[22px_minmax(0,1fr)_minmax(60px,110px)_auto] gap-3 items-center px-[18px] py-2.5 ${i === shown.length - 1 ? '' : 'border-b border-hairline-soft'}`}
        >
          <div className="font-mono text-[10px] text-ink-muted">{String(i + 1).padStart(2, '0')}</div>
          <div className="min-w-0">
            <div className="text-[13.5px] truncate" title={r.label}>{r.label}</div>
            {r.sub && <div className="font-mono text-[10px] text-ink-muted truncate mt-0.5">{r.sub}</div>}
          </div>
          <div className="h-1.5 bg-surface-alt rounded-[1px] overflow-hidden">
            <div className="h-full rounded-[1px]" style={{ width: `${(r.value / max) * 100}%`, background: r.color ?? (i === 0 ? C.accent : C.ink) }} />
          </div>
          <div className="font-mono text-[11px] text-right min-w-[64px]">{r.display}</div>
        </div>
      ))}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Spark + meter                                                       */
/* ------------------------------------------------------------------ */

export function Spark({ values, width = 84, height = 22, color = C.accent }: { values: number[]; width?: number; height?: number; color?: string }) {
  const max = Math.max(1e-9, ...values)
  if (!values.some(v => v > 0)) {
    return <svg width={width} height={height} aria-hidden><line x1={0} x2={width} y1={height - 1} y2={height - 1} stroke={C.hair} /></svg>
  }
  const step = values.length > 1 ? width / (values.length - 1) : width
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(height - 2 - (v / max) * (height - 4)).toFixed(1)}`)
  return (
    <svg width={width} height={height} aria-hidden>
      <path d={`M${pts.join(' L')} L${width},${height} L0,${height} Z`} fill={color} opacity={0.12} />
      <path d={`M${pts.join(' L')}`} fill="none" stroke={color} strokeWidth={1.2} strokeLinejoin="round" />
    </svg>
  )
}

export function Meter({ value, max, warnAt = 0.8 }: { value: number; max: number; warnAt?: number }) {
  const t = max > 0 ? Math.min(1, value / max) : 0
  return (
    <div className="h-1.5 w-full bg-surface-alt rounded-[1px] overflow-hidden">
      <div className="h-full rounded-[1px]" style={{ width: `${t * 100}%`, background: t >= warnAt ? C.amber : C.accent }} />
    </div>
  )
}
