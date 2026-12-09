/**
 * What a request tells us about where it came from: device class, OS,
 * browser, installed app vs browser tab, and country (Vercel geo headers).
 * Pure parsing — no lookups, no storage of the raw user agent.
 */

export interface ClientInfo {
  device: 'desktop' | 'mobile' | 'tablet' | 'bot' | 'unknown'
  os: string
  browser: string
  appMode: 'installed' | 'browser' | null
  country: string | null
  city: string | null
}

/** Cookie the app sets from `display-mode: standalone`. */
export const APP_MODE_COOKIE = 'omma_mode'

type HeaderSource = { get(name: string): string | null }

export function readClientInfo(headers: HeaderSource, appModeCookie?: string | null): ClientInfo {
  const ua = headers.get('user-agent') ?? ''
  const platformHint = (headers.get('sec-ch-ua-platform') ?? '').replace(/"/g, '')
  const mobileHint = headers.get('sec-ch-ua-mobile')
  const city = headers.get('x-vercel-ip-city')
  return {
    device: deviceOf(ua, mobileHint),
    os: osOf(ua, platformHint),
    browser: browserOf(ua),
    appMode: appModeCookie === 'installed' || appModeCookie === 'browser' ? appModeCookie : null,
    country: (headers.get('x-vercel-ip-country') ?? '').toUpperCase().slice(0, 2) || null,
    city: city ? safeDecode(city).slice(0, 80) : null,
  }
}

function deviceOf(ua: string, mobileHint: string | null): ClientInfo['device'] {
  if (!ua) return 'unknown'
  if (/bot|crawler|spider|headless|curl|wget|python-requests|node-fetch/i.test(ua)) return 'bot'
  if (/iPad|Tablet|PlayBook|Silk|Kindle/i.test(ua)) return 'tablet'
  if (/Android/i.test(ua) && !/Mobile/i.test(ua)) return 'tablet'
  if (mobileHint === '?1') return 'mobile'
  if (/Mobi|iPhone|iPod|Android|Windows Phone/i.test(ua)) return 'mobile'
  return 'desktop'
}

function osOf(ua: string, hint: string): string {
  if (/iPhone|iPod/i.test(ua)) return 'iOS'
  if (/iPad/i.test(ua)) return 'iPadOS'
  if (/Android/i.test(ua)) return 'Android'
  if (/CrOS/i.test(ua)) return 'ChromeOS'
  if (/Windows/i.test(ua)) return 'Windows'
  if (/Mac OS X|Macintosh/i.test(ua)) return 'macOS'
  if (/Linux/i.test(ua)) return 'Linux'
  if (hint) return hint === 'macOS' ? 'macOS' : hint
  return 'Other'
}

function browserOf(ua: string): string {
  if (/Edg\//i.test(ua)) return 'Edge'
  if (/OPR\/|Opera/i.test(ua)) return 'Opera'
  if (/SamsungBrowser/i.test(ua)) return 'Samsung'
  if (/YaBrowser/i.test(ua)) return 'Yandex'
  if (/Arc\//i.test(ua)) return 'Arc'
  if (/Firefox|FxiOS/i.test(ua)) return 'Firefox'
  if (/CriOS|Chrome\//i.test(ua)) return 'Chrome'
  if (/Safari/i.test(ua)) return 'Safari'
  return 'Other'
}

function safeDecode(v: string) {
  try { return decodeURIComponent(v) } catch { return v }
}
