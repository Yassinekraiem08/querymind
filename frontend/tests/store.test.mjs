import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { gunzipSync } from 'node:zlib'

const source = new URL('../public/extended.db', import.meta.url)
const db = new DatabaseSync(source, { readOnly: true })
after(() => db.close())

const value = sql => Object.values(db.prepare(sql).get())[0]
const noRows = sql => assert.equal(db.prepare(sql + ' LIMIT 1').get(), undefined, sql)

test('the compressed store unpacks to the exact SQLite file under test', () => {
  const compressed = readFileSync(new URL('../public/extended.db.gz', import.meta.url))
  assert.ok(gunzipSync(compressed).equals(readFileSync(source)))
  assert.equal(value('PRAGMA integrity_check'), 'ok')
})

test('the extended store has nine populated tables and the requested distinct record counts', () => {
  const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all()
  assert.equal(tables.length, 9)
  for (const { name } of tables) assert.ok(value(`SELECT COUNT(*) FROM "${name}"`) > 0, name)
  for (const [table, count] of [['orders', 100000], ['users', 20000], ['products', 1000]]) {
    assert.equal(value(`SELECT COUNT(*) FROM ${table}`), count, table)
    assert.equal(value(`SELECT COUNT(DISTINCT id) FROM ${table}`), count, table)
  }
  assert.equal(value('SELECT COUNT(DISTINCT email) FROM users'), 20000)
  assert.equal(value('SELECT COUNT(DISTINCT name) FROM products'), 1000)
  assert.ok(value('SELECT COUNT(DISTINCT id) FROM order_items') >= 300000)
  assert.equal(value('SELECT COUNT(DISTINCT order_id) FROM order_items'), 100000)
})

test('all foreign keys are declared and every line joins to its customer, supplier and warehouse', () => {
  const links = db.prepare(`
    SELECT t.name || '.' || f."from" || ' -> ' || f."table" || '.' || COALESCE(f."to", 'id') AS link
    FROM sqlite_schema t JOIN pragma_foreign_key_list(t.name) f WHERE t.type = 'table'
  `).all().map(row => row.link)
  for (const link of [
    'orders.user_id -> users.id', 'orders.warehouse_id -> warehouses.id',
    'orders.promotion_id -> promotions.id', 'products.supplier_id -> suppliers.id',
    'order_items.order_id -> orders.id', 'order_items.product_id -> products.id',
    'inventory.warehouse_id -> warehouses.id', 'inventory.product_id -> products.id',
    'returns.order_id -> orders.id',
  ]) assert.ok(links.includes(link), link)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
  assert.equal(value(`
    SELECT COUNT(*) FROM order_items i JOIN orders o ON o.id = i.order_id
    JOIN users u ON u.id = o.user_id JOIN warehouses w ON w.id = o.warehouse_id
    JOIN products p ON p.id = i.product_id JOIN suppliers s ON s.id = p.supplier_id
  `), value('SELECT COUNT(*) FROM order_items'))
  noRows('SELECT * FROM inventory WHERE stock IS NULL OR stock < 0')
})

test('orders cover every day of 2021–2025 and follow signup and promotion dates', () => {
  assert.equal(value('SELECT MIN(created_at) FROM orders'), '2021-01-01')
  assert.equal(value('SELECT MAX(created_at) FROM orders'), '2025-12-31')
  assert.equal(value('SELECT COUNT(DISTINCT created_at) FROM orders'), 1826)
  assert.equal(value("SELECT COUNT(DISTINCT strftime('%Y-%m', created_at)) FROM orders"), 60)
  noRows(`SELECT o.id FROM orders o JOIN users u ON u.id = o.user_id
    WHERE o.created_at IS NULL OR date(o.created_at, '+0 days') IS NOT o.created_at
       OR u.signup_date IS NULL OR date(u.signup_date, '+0 days') IS NOT u.signup_date
       OR u.signup_date > o.created_at`)
  assert.ok(value('SELECT COUNT(promotion_id) FROM orders') > 0)
  noRows(`SELECT id FROM promotions WHERE starts_at IS NULL OR ends_at IS NULL
    OR date(starts_at, '+0 days') IS NOT starts_at OR date(ends_at, '+0 days') IS NOT ends_at
    OR starts_at > ends_at`)
  noRows(`SELECT o.id FROM orders o JOIN promotions p ON p.id = o.promotion_id
    WHERE o.created_at NOT BETWEEN p.starts_at AND p.ends_at`)
})

test('checkout prices apply the active discount to the catalog price, rounded to cents', () => {
  noRows('SELECT id FROM promotions WHERE discount_pct IS NULL OR discount_pct <= 0 OR discount_pct >= 100')
  noRows(`SELECT i.id FROM order_items i JOIN products p ON p.id = i.product_id
    JOIN orders o ON o.id = i.order_id LEFT JOIN promotions m ON m.id = o.promotion_id
    WHERE i.quantity IS NULL OR i.quantity <= 0 OR i.unit_price IS NULL OR i.unit_price <= 0
       OR p.price IS NULL OR i.unit_price > p.price
       OR ROUND(i.unit_price * 100) != ROUND(ROUND(p.price * 100) * (100 - COALESCE(m.discount_pct, 0)) / 100.0)`)
})

test('each returned order has exactly one full refund and other orders have none', () => {
  noRows('SELECT id FROM returns WHERE order_id IS NULL')
  noRows(`SELECT o.id FROM orders o LEFT JOIN returns r ON r.order_id = o.id
    GROUP BY o.id HAVING COUNT(r.id) != CASE WHEN o.status = 'returned' THEN 1 ELSE 0 END`)
  noRows(`SELECT r.id FROM returns r JOIN orders o ON o.id = r.order_id
    JOIN order_items i ON i.order_id = r.order_id GROUP BY r.id
    HAVING r.refunded_at IS NULL OR date(r.refunded_at, '+0 days') IS NOT r.refunded_at
       OR r.refunded_at NOT BETWEEN o.created_at AND '2025-12-31'
       OR r.refund_amount IS NULL OR ROUND(r.refund_amount * 100) != SUM(i.quantity * ROUND(i.unit_price * 100))`)
})

test('each AI catalog matches the actual store schema, including column names', async () => {
  const { schemaFor } = await import('../server/schema.js')
  function columns(source) {
    return source.prepare(`SELECT s.name AS tbl, p.name AS col
      FROM sqlite_schema s, pragma_table_info(s.name) p
      WHERE s.type='table' AND s.name NOT LIKE 'sqlite_%' ORDER BY s.name, p.name`).all()
  }
  const sample = new DatabaseSync(new URL('../public/store.db', import.meta.url), { readOnly: true })
  try {
    for (const extended of [false, true]) {
      const empty = new DatabaseSync(':memory:')
      empty.exec(schemaFor(extended))
      assert.deepEqual(columns(empty), columns(extended ? db : sample))
      empty.close()
    }
  } finally {
    sample.close()
  }
})
