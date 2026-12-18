import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { extendedQuestions, parseQuestion, questions } from '../src/lib/questions.ts'

const db = new DatabaseSync(new URL('../public/extended.db', import.meta.url), { readOnly: true })
after(() => db.close())

function rows(text) {
  const plan = parseQuestion(text, 'extended')
  assert.ok(plan, text)
  return db.prepare(plan.sql).all().map(row => Object.values(row))
}

test('extended presets resolve by title and prompt with the original chart contract', () => {
  assert.deepEqual(extendedQuestions.map(q => q.id), [
    'monthly', 'units', 'suppliers', 'returns', 'warehouses', 'segments',
  ])
  for (const q of extendedQuestions) {
    assert.deepEqual(parseQuestion(q.prompt, 'extended'), q)
    assert.equal(parseQuestion(q.title, 'extended')?.sql, q.sql)
    const result = rows(q.prompt)
    assert.ok(result.length > 0 && result.length <= 200, q.title)
    assert.ok(result.every(([label, value]) => typeof label === 'string' && Number.isFinite(value)))
  }
  for (const q of questions) assert.equal(parseQuestion(q.prompt, 'extended').sql, q.sql)
})

test('full five-year coverage in the extended store leaves the sample dates unchanged', () => {
  const monthly = rows('Monthly revenue')
  assert.equal(monthly.length, 60)
  assert.equal(monthly[0][0], '2021-01')
  assert.equal(monthly.at(-1)[0], '2025-12')
  for (const year of [2021, 2022, 2023, 2024, 2025]) {
    assert.deepEqual(rows('Monthly revenue in ' + year), monthly.filter(([key]) => key.startsWith(String(year))))
  }
  assert.match(parseQuestion('Monthly revenue in 2024').description, /through September/)
  assert.doesNotMatch(parseQuestion('Monthly revenue in 2024', 'extended').description, /September/)
})

test('revenue across all dimensions reconciles to the completed baskets in cents', () => {
  const reference = db.prepare(`
    SELECT SUM(quantity * ROUND(unit_price * 100)) AS cents
    FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE status = 'completed')
  `).get().cents
  for (const dimension of ['supplier', 'warehouse', 'customer segment']) {
    const groups = rows('Revenue by ' + dimension)
    assert.equal(groups.reduce((sum, [, amount]) => sum + Math.round(amount * 100), 0), reference)
    assert.deepEqual(rows('Top 3 ' + dimension + 's by revenue'), groups.slice(0, 3))
  }
})

test('returns use returned orders only and filter by order year', () => {
  const plan = parseQuestion('Return reasons', 'extended')
  assert.equal(plan.format, 'integer')
  assert.match(plan.sql, /status = 'returned'/)
  const expected = db.prepare(`
    SELECT COUNT(*) AS n FROM orders WHERE status = 'returned' AND strftime('%Y', created_at) = '2024'
  `).get().n
  assert.equal(rows('Returns by reason in 2024').reduce((sum, [, n]) => sum + n, 0), expected)
})

test('unavailable dimensions, contradictory statuses and unsupported dates are rejected', () => {
  for (const q of extendedQuestions.slice(2)) assert.equal(parseQuestion(q.prompt), null)
  for (const year of [2021, 2025]) assert.equal(parseQuestion('Revenue in ' + year), null)
  for (const text of [
    'Return reasons for pending orders', 'Completed returns by reason',
    'Supplier revenue in 2026', 'Warehouse sales before 2021', 'Monthly revenue in 2020',
    'Sales by warehouse in Boston', 'Revenue by segment in 2022 and 2024',
    'Top 51 suppliers', 'Top 0 warehouses', 'Return reasons; DROP TABLE orders',
  ]) assert.equal(parseQuestion(text, 'extended'), null, text)
})
