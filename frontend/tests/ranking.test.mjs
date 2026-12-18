import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { compare, months, rankingSql } from '../src/lib/ranking.ts'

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
