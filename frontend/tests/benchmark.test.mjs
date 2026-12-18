import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { matches, summarize } from '../src/lib/benchmark.ts'

test('the frozen question set has a stable order, file digest and difficulty split', () => {
  const bytes = readFileSync(new URL('../benchmark/cases.json', import.meta.url))
  assert.equal(createHash('sha256').update(bytes).digest('hex'), '370843567dd8e5089d2b85a0ff51e27736afd3db94a1341b87366a7f93fdabb0')
  const cases = JSON.parse(bytes)
  assert.equal(new Set(cases.map(c => c.question)).size, 32)
  assert.deepEqual(cases.map(c => c.id), Array.from({length: 32}, (_, i) => 'Q' + String(i + 1).padStart(2, '0')))
  assert.deepEqual(['easy', 'medium', 'hard'].map(level => cases.filter(c => c.level === level).length), [10, 14, 8])
})

test('the scorer preserves order when requested, duplicate counts, shapes and nulls', () => {
  const rows = [['North', 1], ['East', 2], ['North', 1]]
  const shuffled = [rows[1], rows[0], rows[2]]
  assert.equal(matches(rows, shuffled, false), true)
  assert.equal(matches(rows, shuffled, true), false)
  assert.equal(matches(rows, [rows[0], rows[1], rows[1]], false), false)
  assert.equal(matches(rows, rows.slice(0, 2), false), false)
  assert.equal(matches([[1, 2]], [[2, 1]], false), false)
  assert.equal(matches([[null]], [[0]], false), false)
  assert.equal(matches([], [], true), false)
  assert.equal(matches([['2025', 99.98]], [[2025, 99.97999999]], true), true)
  assert.equal(matches([[99.98]], [[99.99]], false), false)
})

test('repairs count only if their answers match, failures stay in the denominator', () => {
  const a = (ms, outcome = 'accepted') => ({ ms, outcome })
  const records = [
    { status: 'match', attempts: [a(100)], dbMs: 2, requestMs: 150 },
    { status: 'match', attempts: [a(90,'repairable'), a(300)], dbMs: 1, requestMs: 408 },
    { status: 'mismatch', attempts: [a(200,'repairable'), a(500)], dbMs: 10, requestMs: 750 },
    { status: 'timeout', attempts: [a(14000,'timeout')], dbMs: null, requestMs: 16000 },
    { status: 'http_error', attempts: [], dbMs: null, requestMs: 25 },
  ]
  const s = summarize(records)
  assert.deepEqual([s.total, s.firstCorrect, s.correct, s.repairs, s.repairedAccepted, s.recovered], [5, 1, 2, 2, 2, 1])
  assert.deepEqual(s.gateway, { n: 6, p50: 200, p95: 14000 })
  assert.deepEqual(s.request, { n: 5, p50: 408, p95: 16000 })
  assert.deepEqual(s.sqlite, { n: 3, p50: 2, p95: 10 })
  assert.equal(summarize([]).retryCall.p50, null)
})
