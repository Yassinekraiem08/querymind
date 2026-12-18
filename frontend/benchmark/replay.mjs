// Offline replay verifies final answers. Model timings and failures without SQL
// come from the original run and cannot be reconstructed by replaying SQLite.
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { Worker, isMainThread, parentPort } from 'node:worker_threads'
import initSqlJs from 'sql.js'
import { query } from '../src/lib/query.ts'

const levels = ['easy', 'medium', 'hard']
const outcomes = ['accepted', 'repairable', 'rejected', 'unusable', 'upstream', 'timeout']
const answered = ['match', 'mismatch', 'sql_error', 'truncated']
const failures = ['no_sql', 'http_error', 'timeout', 'network_error']
const duration = n => Number.isFinite(n) && n >= 0
const text = value => typeof value === 'string' && value.trim().length > 0
const sample = rows => JSON.stringify(rows.slice(0, 2)).slice(0, 160)

function readJson(file) {
  assert(statSync(file).size <= 2_000_000, 'Unexpectedly large benchmark file')
  return JSON.parse(readFileSync(file, 'utf8'))
}

function validateRun(run, cases) {
  assert(text(run.revision) && text(run.model) && text(run.startedAt) && Number.isFinite(Date.parse(run.startedAt)))
  assert(Array.isArray(run.records), 'Expected a records array')
  assert.deepEqual(run.records.map(r => r.id), cases.map(c => c.id), 'Run must cover each case in order')
  for (const { id, status, http, sql, attempts, requestMs, dbMs } of run.records) {
    assert(answered.includes(status) || failures.includes(status), id + ' unknown status')
    assert(Number.isInteger(http) && (http === 0 || (http >= 100 && http <= 599)), id + ' invalid HTTP status')
    assert(duration(requestMs) && (duration(dbMs) || dbMs === null), id + ' invalid latency')
    assert(Array.isArray(attempts) && attempts.length <= 2, id + ' invalid attempt count')
    assert(attempts.every(a => duration(a.ms) && outcomes.includes(a.outcome)), id + ' invalid timing trace')
    if (attempts.length === 2) assert.equal(attempts[0].outcome, 'repairable', id + ' invalid retry')
    const hasSql = answered.includes(status)
    assert.equal(attempts.at(-1)?.outcome === 'accepted', hasSql, id + ' inconsistent validation trace')
    if (hasSql) {
      assert(http === 200 && text(sql) && sql.length <= 3001, id + ' invalid SQL response')
      if (status !== 'sql_error') assert(duration(dbMs), id + ' missing database timing')
    } else {
      assert(sql === null && dbMs === null, id + ' unexpected SQL or database timing')
    }
  }
}

// SQL.js runs synchronously. Enforce a deadline outside its thread, matching the
// browser's five-second execution limit. Read the database once per worker.
async function reader() {
  const SQL = await initSqlJs()
  const db = new SQL.Database(readFileSync(new URL('../public/extended.db', import.meta.url)))
  assert.equal(query(db, 'SELECT COUNT(*) FROM orders').rows[0][0], 100000)
  parentPort.on('message', sql => {
    try {
      parentPort.postMessage(query(db, sql))
    } catch (error) {
      parentPort.postMessage({ error: error.message })
    }
  })
  parentPort.postMessage('ready')
}

async function replay() {
  const args = process.argv.slice(2)
  const study = args[0] === '--repairs'
  if (study) args.shift()
  assert(args.length <= 1, 'Usage: node benchmark/replay.mjs [--repairs] [--check-cases | report.json]')
  const cases = readJson(new URL(study ? 'repairs.json' : 'cases.json', import.meta.url))
  assert(Array.isArray(cases) && cases.length > 0 && cases.length <= 50)
  for (const [i, c] of cases.entries()) {
    assert.equal(c.id, (study ? 'R' : 'Q') + String(i + 1).padStart(2, '0'))
    assert(text(c.question) && c.question.length <= 240 && text(c.sql) && c.sql.length <= 3001, c.id)
    assert(levels.includes(c.level) && typeof c.ordered === 'boolean', c.id)
  }
  assert.equal(new Set(cases.map(c => c.question.trim().toLowerCase())).size, cases.length, 'Duplicate question')
  const run = args[0] === '--check-cases' ? null : readJson(args[0] ?? new URL(study ? 'repair-run.json' : 'run.json', import.meta.url))
  if (run) validateRun(run, cases)
  if (study) {
    const { checkSql } = await import('../server/schema.js')
    for (const c of cases) assert(checkSql(c.draft, true, c.question).repair, c.id + ' must require a repair')
    if (run) assert(run.records.every(r => r.attempts.length <= 1), 'One correction per injected draft')
  }
  const { matches, summarize } = run ? await import('../src/lib/benchmark.ts') : {}
  const worker = new Worker(new URL(import.meta.url), { resourceLimits: { maxOldGenerationSizeMb: 128 } })
  const next = label => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(label + ' timed out')), 5000)
    worker.once('message', value => {
      clearTimeout(timer)
      resolve(value)
    })
  })
  const execute = (label, sql) => {
    assert(!/\b(?:RECURSIVE|RANDOMBLOB|ZEROBLOB|LOAD_EXTENSION|READFILE|WRITEFILE)\b/i.test(sql), label)
    worker.postMessage(sql)
    return next(label)
  }
  try {
    assert.equal(await next('Database startup'), 'ready')
    for (const [i, c] of cases.entries()) {
      const gold = await execute(c.id + ' reference', c.sql)
      assert(!gold.error && !gold.truncated && gold.rows.length, c.id + ' invalid reference: ' + gold.error)
      if (!run) {
        console.log(c.id, c.level, gold.rows.length, 'rows', sample(gold.rows))
        continue
      }
      const r = run.records[i]
      console.log(c.id, c.level, r.status, r.attempts.length, 'calls', r.requestMs, 'ms')
      if (r.sql === null) continue
      const result = await execute(c.id + ' generated SQL', r.sql)
      const status = result.error ? 'sql_error' : result.truncated ? 'truncated'
        : matches(gold.rows, result.rows, c.ordered) ? 'match' : 'mismatch'
      if (status !== 'match') console.log('  Expected', sample(gold.rows), 'received', result.error ?? sample(result.rows))
      assert.equal(status, r.status, c.id + ' stored score differs from replay')
    }
  } finally {
    await worker.terminate()
  }
  if (!run) return console.log(cases.length, 'reference queries verified')
  console.log(run.revision, run.model, run.startedAt)
  if (study) {
    const { correct, total, firstAccepted, gateway } = summarize(run.records)
    console.log('Controlled repairs', JSON.stringify({ correct, total, accepted: firstAccepted, gateway }))
    return
  }
  for (const level of levels) {
    const subset = run.records.filter((_, i) => cases[i].level === level)
    if (subset.length) console.log(level, JSON.stringify(summarize(subset)))
  }
  console.log('Overall', JSON.stringify(summarize(run.records)))
}

if (isMainThread) await replay()
else await reader()
