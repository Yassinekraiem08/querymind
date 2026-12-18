import type { Cell } from './query.ts'

export interface Case {
  id: string
  level: string
  question: string
  ordered: boolean
  sql: string
}

export interface Attempt {
  ms: number
  outcome: 'accepted' | 'repairable' | 'rejected' | 'unusable' | 'upstream' | 'timeout'
}

export interface Observation {
  id: string
  status: 'match' | 'mismatch' | 'sql_error' | 'truncated' | 'no_sql' | 'http_error' | 'network_error' | 'timeout'
  http: number
  sql: string | null
  attempts: Attempt[]
  requestMs: number
  dbMs: number | null
}

export interface Run {
  revision: string
  model: string
  startedAt: string
  records: Observation[]
}

// Compare returned values and shape, ignoring aliases. Keep duplicate rows,
// distinguish NULL, and allow a calendar year returned as text or a number.
function normalize(rows: Cell[][], ordered: boolean) {
  const keys = rows.map(row => JSON.stringify(row.map(value => {
    if (typeof value === 'string' && /^20\d\d$/.test(value)) return Number(value)
    if (typeof value !== 'number') return value
    return Math.round(value * 100) / 100
  })))
  return ordered ? keys : keys.sort()
}

export function matches(expected: Cell[][], actual: Cell[][], ordered: boolean) {
  if (expected.length !== actual.length || !expected.length) return false
  const reference = normalize(expected, ordered)
  return normalize(actual, ordered).every((row, index) => row === reference[index])
}

// Nearest rank on observed durations; missing measurements never become zeros.
function latency(samples: number[]) {
  samples.sort((a, b) => a - b)
  const at = (p: number) => samples[Math.ceil(samples.length * p) - 1] ?? null
  return { n: samples.length, p50: at(0.5), p95: at(0.95) }
}

export function summarize(records: Observation[]) {
  const first = records.filter(r => r.attempts[0]?.outcome === 'accepted')
  const repairs = records.filter(r => r.attempts.length === 2)
  const correct = (rows: Observation[]) => rows.filter(r => r.status === 'match').length
  const attempts = records.flatMap(r => r.attempts)
  return {
    total: records.length, correct: correct(records), firstCorrect: correct(first),
    firstAccepted: first.length, repairs: repairs.length,
    repairedAccepted: repairs.filter(r => r.attempts[1].outcome === 'accepted').length,
    recovered: correct(repairs), executed: records.filter(r => r.dbMs !== null).length,
    gateway: latency(attempts.map(a => a.ms)),
    firstCall: latency(records.filter(r => r.attempts.length).map(r => r.attempts[0].ms)),
    retryCall: latency(repairs.map(r => r.attempts[1].ms)),
    request: latency(records.map(r => r.requestMs)),
    sqlite: latency(records.flatMap(r => r.dbMs === null ? [] : [r.dbMs])),
  }
}
