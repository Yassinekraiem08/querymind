import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { analyticsSql, periodFor, summarize } from '../src/lib/analytics.ts'

for (const extended of [true, false]) {
  test((extended ? '100K' : '5K') + ' analytics match independent monthly totals for both years', () => {
    const file = extended ? 'extended' : 'store'
    const db = new DatabaseSync(new URL('../public/' + file + '.db', import.meta.url), { readOnly: true })
    try {
      const monthly = db.prepare(`SELECT substr(o.created_at,1,7) AS month,
        ROUND(SUM(i.quantity * i.unit_price) * 100) AS cents,
        COUNT(DISTINCT o.id) AS orders, SUM(i.quantity) AS units
        FROM orders o JOIN order_items i ON i.order_id=o.id
        WHERE o.status='completed' GROUP BY 1`).all()
      for (const year of periodFor(extended, 2023).years) {
        const period = periodFor(extended, year)
        const rows = db.prepare(analyticsSql(period)).all()
        assert.ok(rows.length <= 1000)
        const result = summarize(rows.map(Object.values), period)
        for (const [y, series, total] of [
          [year, result.series, result.total], [period.prior, result.previous, result.priorTotal],
        ]) {
          if (!y) {
            assert.equal(series, null)
            assert.equal(total, null)
            continue
          }
          const expected = monthly.filter(r => r.month.startsWith(String(y))).slice(0, period.months)
          assert.equal(series.length, expected.length)
          for (const measure of ['cents', 'orders', 'units']) {
            const sum = values => values.reduce((s, row) => s + row[measure], 0)
            assert.deepEqual(series.map(r => r[measure]), expected.map(r => r[measure]))
            assert.equal(total[measure], sum(expected))
            if (y === year) {
              assert.equal(sum(result.mix), total[measure])
              for (const row of series) {
                assert.equal(sum(row.mix), row[measure])
                assert.equal(sum(row.weekdays), row[measure])
              }
            }
          }
        }
      }
    } finally { db.close() }
  })
}

test('orders at band edges are counted once, with pending and returned sales excluded', () => {
  const db = new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE orders (id INTEGER, created_at TEXT, status TEXT);
    CREATE TABLE order_items (order_id INTEGER, quantity INTEGER, unit_price REAL);
    INSERT INTO orders VALUES (1,'2024-02-01','completed'),(2,'2024-02-01','completed'),
      (3,'2024-02-01','completed'),(4,'2024-02-01','completed'),
      (5,'2024-02-01','returned'),(6,'2024-02-01','pending'),(7,'2023-10-01','completed');
    INSERT INTO order_items VALUES (1,1,99.99),(2,2,49.95),(2,1,0.10),
      (3,1,200),(4,2,200),(5,3,150),(6,1,182),(7,1,90);`)
  const period = periodFor(false, 2024)
  const result = summarize(db.prepare(analyticsSql(period)).all().map(Object.values), period)
  db.close()
  assert.equal(result.series.length, 9)
  assert.equal(result.priorTotal.orders, 0)
  assert.deepEqual(result.mix.map(r => r.cents), [9999, 10000, 20000, 40000])
  assert.deepEqual(result.mix.map(r => r.orders), [1, 1, 1, 1])
  const february = result.series[1].weekdays
  assert.deepEqual(february.map(r => r.days), [4, 4, 4, 5, 4, 4, 4])
  assert.equal(february[3].orders / february[3].days, 0.8)
  assert.throws(() => periodFor(true, 2026))
  assert.throws(() => periodFor(false, 2021))
})
