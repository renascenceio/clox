/** Shape of GET /api/admin/analytics — shared by the route and the page. */

export interface Breakdown {
  key: string
  users: number
  sessions: number
  minutes: number
  calls: number
  cost: number
}

export interface ModelRow {
  key: string
  label: string
  provider: string
  calls: number
  tokensIn: number
  tokensOut: number
  cacheRead: number
  cost: number
  users: number
}

export interface UserRow {
  id: string
  name: string
  email: string
  company: string | null
  title: string | null
  plan: string
  role: string
  joined: string | null
  lastSeen: string | null
  sessions: number
  activeMin: number
  calls: number
  tokensIn: number
  tokensOut: number
  cost: number
  credits: number
  retail: number
  topModel: string | null
  topModality: string | null
  device: string | null
  os: string | null
  appMode: string | null
  country: string | null
  files: number
  conversations: number
  balance: number | null
  allowance: number
  spark: number[]
  modalities: Array<{ key: string; calls: number; cost: number }>
  models: Array<{ key: string; calls: number; cost: number }>
}

export interface DailyPoint {
  day: string
  cost: number
  credits: number
  calls: number
  tokensIn: number
  tokensOut: number
  users: number
  sessions: number
  activeMin: number
  modality: Record<string, number>
}

export interface AnalyticsPayload {
  window: { days: number; since: string; until: string; grain: 'day' | 'week' }
  generatedAt: string
  kpis: {
    totalUsers: number
    activeUsers: number
    activeUsersPrev: number
    newUsers: number
    newUsersPrev: number
    sessions: number
    sessionsPrev: number
    activeHours: number
    activeHoursPrev: number
    avgSessionMin: number
    calls: number
    callsPrev: number
    tokensIn: number
    tokensOut: number
    cacheRead: number
    tokens: number
    tokensPrev: number
    cost: number
    costPrev: number
    credits: number
    creditsPrev: number
    retail: number
    files: number
    filesPrev: number
    conversations: number
    runs: number
    runErrors: number
  }
  daily: DailyPoint[]
  /** [weekday Mon..Sun][hour 0..23], Dubai time. */
  heatCalls: number[][]
  heatMinutes: number[][]
  modalities: Array<{ key: string; calls: number; cost: number; tokens: number; users: number }>
  models: ModelRow[]
  providers: Array<{ key: string; calls: number; cost: number; tokens: number }>
  requestSizes: Array<{ key: string; calls: number; cost: number }>
  platforms: {
    devices: Breakdown[]
    os: Breakdown[]
    browsers: Breakdown[]
    appMode: Breakdown[]
    countries: Breakdown[]
    languages: Breakdown[]
    entry: Breakdown[]
    coverage: { callsTagged: number; calls: number; sessions: number }
  }
  deliverables: Array<{ key: string; count: number; bytes: number; users: number }>
  money: {
    aedPerUsd: number
    retailPerCredit: number
    margin: number
    runRateMonth: number
    runRateMonthCredits: number
    perActiveUser: number
    perCall: number
    perMillionTokens: number
    perConversation: number
    perActiveHour: number
    cacheShare: number
    topUserShare: number
    top20Share: number
    balances: number
    allowanceMonth: number
    cumulative: Array<{ day: string; cost: number; retail: number }>
    byPlan: Array<{ key: string; label: string; users: number; activeUsers: number; cost: number; credits: number; allowance: number; listMonthly: number }>
  }
  users: UserRow[]
}
