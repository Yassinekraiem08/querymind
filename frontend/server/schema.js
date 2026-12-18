import { DatabaseSync, constants } from 'node:sqlite'

// Use the same catalog for the prompt and the empty database that compiles each draft.
const catalog = {
  users: 'id, name, email, city, signup_date',
  orders: 'id, user_id, status, created_at',
  order_items: 'id, order_id, product_id, quantity, unit_price',
  products: 'id, name, category, price',
}
const largeCatalog = {
  ...catalog,
  users: catalog.users + ', segment',
  orders: catalog.orders + ', warehouse_id, promotion_id',
  products: catalog.products + ', supplier_id',
  suppliers: 'id, name, country',
  warehouses: 'id, name, city',
  inventory: 'warehouse_id, product_id, stock',
  promotions: 'id, name, discount_pct, starts_at, ends_at',
  returns: 'id, order_id, reason, refunded_at, refund_amount',
}

export function schemaFor(extended) {
  return Object.entries(extended ? largeCatalog : catalog).map(([name, columns]) =>
    'CREATE TABLE ' + name + ' (' + columns + ');').join('\n')
}

// Never run the draft or open a customer database on the server. SQLite resolves
// column references, aliases, SQL syntax and functions while preparing the plan.
export function checkSql(sql, extended) {
  const db = new DatabaseSync(':memory:')
  try {
    const tables = extended ? largeCatalog : catalog
    db.exec(schemaFor(extended) + '\nPRAGMA query_only = ON;')
    let readsStore = false
    let blocked = false
    db.setAuthorizer((action, table, column) => {
      if (action === constants.SQLITE_SELECT) return constants.SQLITE_OK
      if (action === constants.SQLITE_READ && Object.hasOwn(tables, table)) {
        readsStore = true
        return constants.SQLITE_OK
      }
      if (action === constants.SQLITE_FUNCTION &&
        !/^(load_extension|readfile|writefile|randomblob|zeroblob|sqlite_.*)$/i.test(column)) return constants.SQLITE_OK
      blocked = true
      return constants.SQLITE_DENY
    })
    try {
      db.prepare('EXPLAIN QUERY PLAN ' + sql)
      return readsStore && !blocked ? { valid: true } : { valid: false }
    } catch (error) {
      if (blocked) return { valid: false }
      const message = String(error.message)
      const detail = message.match(/^(?:no such (?:table|column|function)|ambiguous column name): [a-zA-Z0-9_.]+$/)
      return { valid: false, repair: detail ? detail[0] : 'Invalid SQLite syntax or schema reference.' }
    }
  } finally {
    db.close()
  }
}
