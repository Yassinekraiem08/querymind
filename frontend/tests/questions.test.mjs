// From frontend, run node --experimental-strip-types --test tests/questions.test.mjs
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { parseQuestion, questions } from '../src/lib/questions.ts'

const db = new DatabaseSync(new URL('../../dev.db', import.meta.url), { readOnly: true })
after(() => db.close())

function rows(prompt) {
  const plan = parseQuestion(prompt)
  assert.ok(plan, prompt)
  return db.prepare(plan.sql).all().map(row => Object.values(row))
}

test('each sample and its title select the same plan with a label and numeric measure', () => {
  assert.equal(questions.length, 6)
  for (const q of questions) {
    assert.deepEqual(parseQuestion(q.prompt), q)
    assert.equal(parseQuestion(q.title).sql, q.sql)
    const result = rows(q.prompt)
    assert.ok(result.length > 0)
    assert.ok(result.every(([key, number]) => typeof key === 'string' && Number.isFinite(number)))
  }
})

test('counting lines changes the top five compared with summing quantities', () => {
  const units = rows('Which products sold the most units?')
  const lines = rows('Top 5 products by order line count')
  assert.equal(units.length, 5)
  assert.equal(lines.length, 5)
  assert.deepEqual(units.slice(0, 2), [['Bluetooth Speaker', 455], ['Insulated Water Bottle', 446]])
  assert.deepEqual(lines.slice(0, 2), [['Bluetooth Speaker', 180], ['Monitor Stand', 175]])
})

test('month and category totals reconcile to completed order revenue', () => {
  const total = rows('What is the total revenue?')[0][1]
  assert.equal(total, 1406124.18)
  for (const prompt of ['Revenue by product category', 'Sales by month']) {
    const sum = rows(prompt).reduce((acc, [, amount]) => acc + amount, 0)
    assert.equal(Math.round(sum * 100), Math.round(total * 100))
  }
  assert.equal(rows('Average order value for completed orders')[0][1], 479.74)
  assert.equal(rows('Top 10 customers by total spend').length, 10)
  assert.equal(rows('Orders by city').reduce((acc, [, count]) => acc + count, 0), 2931)
})

test('status, year and limits apply to the query, including the partial final year', () => {
  assert.equal(rows('How many pending orders in 2023?')[0][1], 343)
  assert.equal(rows('How many returned orders during 2022?')[0][1], 392)
  assert.equal(rows('Monthly revenue for 2023').length, 12)
  assert.equal(rows('Show me monthly revenue in 2024').at(-1)[0], '2024-09')
  const products = rows(' PLEASE show me the TOP 3 products by units sold in 2024? ')
  assert.equal(products.length, 3)
  assert.deepEqual(products[0], ['Bamboo Cutting Board', 156])
})

test('unsupported requests return no plan rather than dropping a filter', () => {
  for (const prompt of [
    '', 'Top 0 products', 'Top 51 customers', 'Top 3 monthly revenue',
    'Top customers in Boston', 'Orders by city in 2026', 'How many refunded orders?',
    'Revenue in 2022 and 2023', 'Pending sales from returned orders', 'Revenue in June',
    'What was our margin?', 'SELECT 1', "Orders by city; DELETE FROM orders",
  ]) assert.equal(parseQuestion(prompt), null, prompt)
})
