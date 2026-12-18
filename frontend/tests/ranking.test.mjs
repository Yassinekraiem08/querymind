import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { compare, extendedMonths, months, rankingSql } from '../src/lib/ranking.ts'

test('the browser comparison agrees with the independent Python experiment', () => {
  const db = new DatabaseSync(new URL('../public/store.db', import.meta.url), { readOnly: true })
  const result = value => compare(db.prepare(rankingSql(value)).all().map(r => Object.values(r)))
  const all = result('')
  assert.equal(all.shared.length, 3)
  assert.equal(all.lines[1].name, 'Monitor Stand')
  assert.equal(all.units[14], all.lines[1])
  assert.equal(all.moved, 55)
  assert.equal(all.tied, false)
  const monthly = months.map(m => result(m.value))
  assert.equal(monthly.length, 33)
  assert.equal(monthly.filter(r => r.shared.length < 5).length, 31)
  assert.equal(monthly.filter(r => r.tied).length, 27)
  assert.equal(monthly.filter(r => !r.tied && r.shared.length < 5).length, 5)
  assert.equal(monthly.filter(r => r.lines[0] !== r.units[0]).length, 17)
  assert.throws(() => rankingSql('2025-01'))
  db.close()
})

test('the extended experiment ranks the entire catalog and checks all 60 calendar months', t => {
  const db = new DatabaseSync(new URL('../public/extended.db', import.meta.url), { readOnly: true })
  t.after(() => db.close())
  const run = month => compare(db.prepare(rankingSql(month, true)).all().map(row => Object.values(row)))
  const all = run('')
  assert.equal(all.lines.length, 1000)
  assert.equal(all.shared.length, 5)
  assert.deepEqual(all.lines.slice(0, 5), all.units.slice(0, 5))
  assert.equal(all.moved, 967)
  assert.equal(all.tied, false)
  assert.equal(all.focus.name, 'Introduction to Machine Learning')
  assert.equal(all.lines.indexOf(all.focus) + 1, 618)
  assert.equal(all.unitRank(all.focus), 808)
  assert.equal(all.lines.reduce((sum, p) => sum + p.lines, 0), 328530)
  assert.equal(all.units.reduce((sum, p) => sum + p.units, 0), 607870)
  assert.throws(() => rankingSql('2020-12', true))
  assert.throws(() => rankingSql('2026-01', true))
  assert.throws(() => rankingSql("2023-01' OR 1=1", true))

  // Compute monthly ranks independently in SQLite. Compare the browser's stable
  // sorts against both SQL window functions, including products below fifth.
  const records = db.prepare(`
    WITH totals AS (
      SELECT substr(o.created_at, 1, 7) AS month, p.id, p.name, COUNT(i.id) AS lines, SUM(i.quantity) AS units
      FROM orders o JOIN order_items i ON i.order_id = o.id JOIN products p ON p.id = i.product_id
      WHERE o.status = 'completed'
      GROUP BY month, p.id
    )
    SELECT month, name, lines, units,
      ROW_NUMBER() OVER (PARTITION BY month ORDER BY lines DESC, name, id) AS line_rank,
      ROW_NUMBER() OVER (PARTITION BY month ORDER BY units DESC, name, id) AS unit_rank
    FROM totals ORDER BY month, name, id
  `).all()
  const grouped = Map.groupBy(records, row => row.month)
  assert.equal(grouped.size, 60)
  assert.deepEqual([...grouped.keys()], extendedMonths.map(m => m.value))
  const monthly = [...grouped].map(([month, rows]) => {
    const result = compare(rows.map(r => [r.name, r.lines, r.units]))
    for (const r of rows) {
      assert.equal(result.lines[r.line_rank - 1].name, r.name)
      assert.equal(result.units[r.unit_rank - 1].name, r.name)
    }
    if (month === '2021-01' || month === '2025-12') assert.deepEqual(run(month).lines, result.lines)
    return result
  })
  assert.equal(monthly.filter(r => r.shared.length < 5).length, 24)
  assert.equal(monthly.filter(r => r.lines[0] !== r.units[0]).length, 22)
  assert.equal(monthly.filter(r => r.tied).length, 5)
  assert.equal(monthly.filter(r => !r.tied && r.shared.length < 5).length, 20)
  assert.equal(monthly.at(-1).shared.length, 4)
  assert.notEqual(monthly.at(-1).lines[0], monthly.at(-1).units[0])
})
