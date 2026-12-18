import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import initSqlJs from 'sql.js'
import { query } from '../src/lib/query.ts'
import { questions } from '../src/lib/questions.ts'

const snapshot = readFileSync(new URL('../public/store.db', import.meta.url))
const sqlite = await initSqlJs()
const db = new sqlite.Database(snapshot)
after(() => db.close())

test('the browser snapshot matches dev.db and the published experiment checksum', () => {
  const source = readFileSync(new URL('../../dev.db', import.meta.url))
  const report = readFileSync(new URL('../../docs/ranking-experiment.md', import.meta.url), 'utf8')
  assert.ok(snapshot.equals(source), 'Refresh public/store.db from the experiment fixture')
  const digest = createHash('sha256').update(snapshot).digest('hex')
  assert.ok(report.includes(digest), 'Rerun the experiment and update the reported SHA-256')
})

test('the browser engine runs every sample and reproduces the top product', () => {
  for (const question of questions) {
    const result = query(db, question.sql)
    assert.equal(result.columns.length, 2)
    assert.ok(result.rows.length > 0)
    assert.ok(result.ms >= 0)
    assert.equal(result.truncated, false)
    if (question.id === 'units') {
      assert.deepEqual(result.columns, ['product', 'units_sold'])
      assert.deepEqual(result.rows[0], ['Bluetooth Speaker', 455])
    }
  }
})

test('read-only queries accept a single SELECT or CTE and keep columns for empty results', () => {
  assert.deepEqual(query(db, '  SeLeCt 1, NULL;  ').rows, [[1, null]])
  assert.deepEqual(query(db, 'WITH t AS (SELECT 7 AS id) SELECT id FROM t').rows, [[7]])
  const empty = query(db, 'SELECT id FROM orders WHERE 0')
  assert.deepEqual(empty.columns, ['id'])
  assert.deepEqual(empty.rows, [])
  assert.equal(empty.truncated, false)
})

test('writes and multi-statement input fail without mutating the local fixture', () => {
  const before = query(db, 'SELECT * FROM products ORDER BY id').rows
  for (const sql of [
    'UPDATE products SET price = 0',
    'SELECT 1; DELETE FROM products',
    'PRAGMA query_only = OFF',
    'DROP TABLE products',
  ]) assert.throws(() => query(db, sql), /single SELECT/i)
  // This passes the WITH prefix check. SQLite itself must reject the write.
  assert.throws(() => query(db, 'WITH t AS (SELECT 1) UPDATE products SET price = 0 RETURNING price'), /readonly/i)
  assert.deepEqual(query(db, 'SELECT * FROM products ORDER BY id').rows, before)
})

test('exactly 200 results fit and an extra row sets the truncation flag', () => {
  const sql = 'SELECT id FROM orders ORDER BY id LIMIT '
  const exact = query(db, sql + '200')
  const overflow = query(db, sql + '201')
  assert.equal(exact.rows.length, 200)
  assert.equal(exact.truncated, false)
  assert.equal(overflow.truncated, true)
  assert.deepEqual(overflow.rows, exact.rows)
})

test('column and text limits protect the renderer and leave the next query usable', () => {
  const columns = n => 'SELECT ' + Array(n).fill('1').join(', ')
  assert.equal(query(db, columns(60)).columns.length, 60)
  assert.throws(() => query(db, columns(61)), /60 columns/)
  assert.equal(query(db, "SELECT printf('%4096s', '')").rows[0][0].length, 4096)
  assert.throws(() => query(db, "SELECT printf('%4097s', '')"), /substr/)
  assert.deepEqual(query(db, 'SELECT zeroblob(4)').rows, [['[binary data]']])
})
