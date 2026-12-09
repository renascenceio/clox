'use client'

import { createContext, useContext } from 'react'

export type Currency = 'USD' | 'AED'

export const CurrencyContext = createContext<{ currency: Currency; aed: number }>({ currency: 'USD', aed: 3.6725 })

/** Money formatter that follows the page's USD / AED switch. */
export function useMoney() {
  const { currency, aed } = useContext(CurrencyContext)
  return (usd: number, opts: { precise?: boolean; compact?: boolean } = {}) => {
    const v = currency === 'AED' ? usd * aed : usd
    const sign = currency === 'AED' ? 'AED ' : '$'
    const abs = Math.abs(v)
    if (abs === 0) return `${sign}0`
    if (opts.compact && abs >= 1000) return `${sign}${compact(v)}`
    if (!opts.precise && abs > 0 && abs < 0.01) return `< ${sign}0.01`
    const digits = opts.precise ? (abs < 0.01 && abs > 0 ? 4 : abs < 1 ? 3 : 2) : abs >= 100 ? 0 : 2
    return `${sign}${v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`
  }
}

export function compact(n: number): string {
  const a = Math.abs(n)
  if (a >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`
  if (a >= 1_000_000) return `${(n / 1_000_000).toFixed(a >= 10_000_000 ? 0 : 1)}M`
  if (a >= 1_000) return `${(n / 1_000).toFixed(a >= 10_000 ? 0 : 1)}k`
  return `${Math.round(n)}`
}

export function int(n: number): string {
  return Math.round(n).toLocaleString('en-US')
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${int(n)} ${Math.round(n) === 1 ? one : many}`
}

export function pct(n: number, digits = 0): string {
  if (!Number.isFinite(n)) return '—'
  return `${(n * 100).toFixed(digits)}%`
}

export function minutes(min: number): string {
  if (min < 1) return min > 0 ? '< 1 min' : '0 min'
  if (min < 60) return `${Math.round(min)} min`
  const h = Math.floor(min / 60)
  const m = Math.round(min % 60)
  return m ? `${h} h ${m} min` : `${h} h`
}

export function bytes(n: number): string {
  if (n >= 1_073_741_824) return `${(n / 1_073_741_824).toFixed(1)} GB`
  if (n >= 1_048_576) return `${(n / 1_048_576).toFixed(1)} MB`
  if (n >= 1024) return `${Math.round(n / 1024)} KB`
  return `${n} B`
}

/** Change vs the previous window, or null when there's nothing to compare. */
export function delta(now: number, prev: number): number | null {
  if (!prev) return now ? null : NaN
  return (now - prev) / prev
}

export function shortDate(iso: string, withYear = false): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`)
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' })
}

export function ago(iso: string | null): string {
  if (!iso) return 'never'
  const s = (Date.now() - Date.parse(iso)) / 1000
  if (s < 90) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86_400) return `${Math.round(s / 3600)} h ago`
  if (s < 86_400 * 30) return `${Math.round(s / 86_400)} d ago`
  return shortDate(iso, true)
}

export const MODALITY_LABEL: Record<string, string> = {
  text: 'Chat', image: 'Image', video: 'Video', audio: 'Voice', research: 'Research', code: 'Code',
}

export const COUNTRY_NAME = (code: string) => {
  if (code.length !== 2) return code
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? code
  } catch {
    return code
  }
}

/** Theme-aware chart colours (CSS variables, so dark themes follow). */
export const C = {
  accent: 'rgb(var(--accent-rgb))',
  accentSoft: 'rgb(var(--accent-rgb) / 0.14)',
  ink: 'rgb(var(--ink-rgb))',
  inkSoft: 'rgb(var(--ink-soft-rgb))',
  muted: 'rgb(var(--ink-muted-rgb))',
  amber: 'rgb(185 138 43)',
  grid: 'var(--hairline-soft)',
  hair: 'var(--hairline)',
}

export const MODALITY_COLOR: Record<string, string> = {
  text: C.accent, image: C.ink, video: C.amber, audio: C.muted, research: C.inkSoft, code: C.inkSoft,
}

export const SERIES = [C.accent, C.ink, C.amber, C.muted, C.inkSoft]
