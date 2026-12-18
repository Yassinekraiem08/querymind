import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { parseQuestion } from '../src/lib/questions.ts'

const pairs = year => `Which category pairs occur together most often in ${year}?`
const repeat = year => `How many orders were first vs repeat purchases in ${year}?`

function run(db, prompt, dataset) {
  const plan = parseQuestion(prompt, dataset)
  assert.ok(plan, prompt)
  assert.equal(plan.chart, 'bar')
  assert.equal(plan.format, 'integer')
  const rows = db.prepare(plan.sql).all().map(Object.values)
  for (const [label, count] of rows) {
    assert.equal(typeof label, 'string')
    assert.ok(Number.isInteger(count))
  }
  return rows
}

for (const [dataset, file, year] of [['sample', 'store', 2023], ['extended', 'extended', 2025]]) {
  test(`${dataset} category pairs count baskets, excluding repeated products and reverse pairs`, () => {
    const db = new DatabaseSync(new URL('../public/' + file + '.db', import.meta.url), { readOnly: true })
    try {
      const expected = db.prepare(`SELECT a.category || ' + ' || b.category AS pair, COUNT(DISTINCT o.id) AS n
        FROM orders o JOIN order_items i ON o.id = i.order_id
        JOIN order_items j ON i.order_id = j.order_id
        JOIN products a ON a.id = i.product_id JOIN products b ON b.id = j.product_id
        WHERE a.category < b.category AND o.status = 'completed' AND substr(o.created_at, 1, 4) = ?
        GROUP BY pair ORDER BY n DESC, pair`).all(String(year)).map(Object.values)
      assert.ok(expected.length > 5)
      assert.deepEqual(run(db, pairs(year), dataset), expected.slice(0, 5))
      assert.deepEqual(run(db, 'Top 20 category pairs in ' + year, dataset), expected)
    } finally { db.close() }
  })

  test(`${dataset} first and repeat orders keep earlier purchase history across years`, () => {
    const db = new DatabaseSync(new URL('../public/' + file + '.db', import.meta.url), { readOnly: true })
    try {
      const { first } = db.prepare(`SELECT COUNT(*) AS first FROM (
        SELECT user_id, MIN(created_at) AS first_date FROM orders WHERE status = 'completed' GROUP BY user_id
      ) WHERE substr(first_date, 1, 4) = ?`).get(String(year))
      const { total } = db.prepare(`SELECT COUNT(*) AS total FROM orders
        WHERE status = 'completed' AND substr(created_at, 1, 4) = ?`).get(String(year))
      assert.deepEqual(run(db, repeat(year), dataset), [['First purchase', first], ['Repeat purchase', total - first]])
    } finally { db.close() }
  })
}

test('advanced presets reject unsupported filters and mark partial-year coverage', () => {
  for (const text of [pairs(2025), repeat(2021), 'Top 2 first vs repeat orders',
    'Category pairs for pending orders', 'Returned first vs repeat orders', 'Category pairs for Boston']) {
    assert.equal(parseQuestion(text, 'sample'), null)
  }
  for (const prompt of [pairs(2024), repeat(2024)]) {
    assert.match(parseQuestion(prompt, 'sample').description, /January through September/)
    assert.doesNotMatch(parseQuestion(prompt, 'extended').description, /September/)
  }
})
