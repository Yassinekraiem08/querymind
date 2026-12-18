import { execute } from './store'
import { matches, type Attempt, type Case, type Observation } from './benchmark'

export const model = 'nvidia/nemotron-3.5-lightning-free'

// Limit new questions to one every 13 seconds. A retry inside the gateway is
// part of the same question. Never resubmit or skip a failed request.
export async function observe(test: Case, signal: AbortSignal): Promise<Observation> {
  const expected = await execute(test.sql)
  if (expected.truncated || !expected.rows.length) throw Error('Invalid reference for ' + test.id)
  if (signal.aborted) throw Error('Stopped')
  const record: Observation = { id: test.id, http: 0, attempts: [], sql: null,
    status: 'network_error', requestMs: 0, dbMs: null }
  const controller = new AbortController()
  const cancel = () => controller.abort()
  signal.addEventListener('abort', cancel)
  const timer = window.setTimeout(cancel, 22000)
  const start = performance.now()
  try {
    const response = await fetch('/api/ask', {
      method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(test.id.startsWith('R') ? { repairCase: test.id } : { question: test.question, dataset: 'extended' }),
    })
    record.http = response.status
    const body = await response.json()
    const attempts: Attempt[] = JSON.parse(response.headers.get('X-QueryMind-Trace') || '[]')
    record.attempts = attempts
    if (!response.ok) {
      record.status = response.status === 504 ? 'timeout' : response.status === 422 ? 'no_sql' : 'http_error'
      return record
    }
    if (!body.sql || body.model !== model || attempts[attempts.length - 1]?.outcome !== 'accepted') {
      throw Error('Unrecognized deployment')
    }
    record.sql = body.sql
  } catch (error) {
    if (signal.aborted || record.http === 200) throw error
    if (controller.signal.aborted) record.status = 'timeout'
    else if (record.http) record.status = 'http_error'
    return record
  } finally {
    record.requestMs = Math.round(performance.now() - start)
    window.clearTimeout(timer)
    signal.removeEventListener('abort', cancel)
  }
  try {
    const actual = await execute(record.sql!)
    record.dbMs = Math.round(actual.ms * 10) / 10
    record.status = actual.truncated ? 'truncated' :
      matches(expected.rows, actual.rows, test.ordered) ? 'match' : 'mismatch'
  } catch {
    record.status = 'sql_error'
  }
  return record
}
