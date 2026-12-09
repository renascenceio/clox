/**
 * App presence for the admin analytics: one session per open tab, active
 * time counted only while the tab is visible, plus which page is open and
 * whether Omma runs as the installed app. Also sets the `omma_mode` cookie
 * so model calls can be tagged installed/browser on the server.
 *
 * Runs only with analytics consent; withdrawing it stops pings at once
 * (the consent store purges the cookie and tab id itself).
 */

import { APP_MODE_COOKIE } from '@/lib/analytics/client-info'
import { isAllowed, onConsentChange } from '@/lib/consent/store'

const SID_KEY = 'omma_presence_sid'
const TICK_MS = 30_000

let wired = false
let running = false
let signedOut = false
let sid = ''
let currentPath = ''
let sentPath = ''
let visibleSince = 0
let pending = 0
let timer: number | undefined

function appMode(): 'installed' | 'browser' {
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  return standalone ? 'installed' : 'browser'
}

function collect(): number {
  if (visibleSince) {
    const now = Date.now()
    pending += (now - visibleSince) / 1000
    visibleSince = document.visibilityState === 'visible' ? now : 0
  }
  const out = Math.round(pending)
  pending -= out
  return out
}

function send(payload: { active: number; newPage: boolean }, beacon = false) {
  if (!running || signedOut) return
  const body = JSON.stringify({
    sid,
    path: sentPath,
    mode: appMode(),
    screen: `${window.screen.width}x${window.screen.height}`,
    lang: navigator.language,
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    ...payload,
  })
  if (beacon && navigator.sendBeacon) {
    navigator.sendBeacon('/api/track', new Blob([body], { type: 'application/json' }))
    return
  }
  fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true })
    .then(r => { if (r.status === 401) signedOut = true })
    .catch(() => {})
}

function onVisibility() {
  if (!running) return
  if (document.visibilityState === 'visible') visibleSince = Date.now()
  else send({ active: collect(), newPage: false }, true)
}

function onHide() {
  if (running) send({ active: collect(), newPage: false }, true)
}

function start() {
  if (running) return
  running = true
  try {
    sid = sessionStorage.getItem(SID_KEY) ?? ''
    if (!sid) {
      sid = crypto.randomUUID()
      sessionStorage.setItem(SID_KEY, sid)
    }
  } catch {
    sid = sid || crypto.randomUUID()
  }
  document.cookie = `${APP_MODE_COOKIE}=${appMode()}; path=/; max-age=31536000; samesite=lax`
  visibleSince = document.visibilityState === 'visible' ? Date.now() : 0
  pending = 0
  sentPath = currentPath
  send({ active: 0, newPage: true })
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('pagehide', onHide)
  timer = window.setInterval(() => {
    if (document.visibilityState === 'visible') send({ active: collect(), newPage: false })
  }, TICK_MS)
}

function stop() {
  if (!running) return
  running = false
  document.removeEventListener('visibilitychange', onVisibility)
  window.removeEventListener('pagehide', onHide)
  window.clearInterval(timer)
}

export function trackPage(pathname: string) {
  if (typeof window === 'undefined') return
  currentPath = pathname
  if (!wired) {
    wired = true
    onConsentChange(() => (isAllowed('analytics') ? start() : stop()))
  }
  if (!isAllowed('analytics')) return
  if (!running) {
    start()
    return
  }
  if (pathname === sentPath) return
  const active = collect()
  sentPath = pathname
  send({ active, newPage: true })
}
