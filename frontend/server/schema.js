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

// Keep the full schema for cross-table questions. A refund has its own date,
// and a stock snapshot has no order status, sales period or price.
export function scopeFor(extended, question = '') {
  if (!extended || /\b(orders?|ordered|purchases?|purchased|customers?|users?|segments?|sales?|sold|revenue|products?|items?|categor(?:y|ies)|suppliers?|promotions?|discounts?|brands?|rates?|percent\w*|electronics|clothing|sports|books|beauty|kitchen)\b/i.test(question)) return 'store'
  const refunds = /\brefund(?:s|ed|ing)?\b/i.test(question)
  const stock = /\b(stock|inventory|on hand)\b/i.test(question)
  if (refunds && !stock && !/\b(warehouses?|depots?|cities|city|locations?)\b/i.test(question)) return 'refunds'
  if (stock && !refunds && !/\breturns?\b/i.test(question)) return 'inventory'
  return 'store'
}

function catalogFor(extended, question) {
  switch (scopeFor(extended, question)) {
    case 'refunds': return { returns: largeCatalog.returns }
    case 'inventory': return { warehouses: largeCatalog.warehouses, inventory: largeCatalog.inventory }
    default: return extended ? largeCatalog : catalog
  }
}

export function schemaFor(extended, question) {
  return Object.entries(catalogFor(extended, question)).map(([name, columns]) =>
    'CREATE TABLE ' + name + ' (' + columns + ');').join('\n')
}

// "How many customers placed at least N orders?" asks for a single count.
// A breakdown by city, month, etc. legitimately returns several groups.
export function wantsCustomerCount(question) {
  return /^how many (?:(?:distinct|unique) )?(?:customers|buyers|users)\b/i.test(question)
    && /\b(?:orders|purchases)\b/i.test(question)
    && !/\b(?:by|per|each|every|grouped|breakdown|monthly|annually|yearly|quarterly|weekly|daily)\b/i.test(question)
}

// Never run the draft or open a customer database on the server. SQLite resolves
// column references, aliases, SQL syntax and functions while preparing the plan.
export function checkSql(sql, extended, question = '') {
  const db = new DatabaseSync(':memory:')
  try {
    const tables = catalogFor(extended, question)
    db.exec(schemaFor(extended, question) + '\nPRAGMA query_only = ON;')
    const reads = new Set()
    let selects = 0
    let blocked = false
    db.setAuthorizer((action, table, column, database) => {
      if (action === constants.SQLITE_SELECT) {
        selects++
        return constants.SQLITE_OK
      }
      if (action === constants.SQLITE_READ && Object.hasOwn(tables, table)) {
        reads.add(table + '.' + column)
        return constants.SQLITE_OK
      }
      // COUNT(*) over a CTE also reads an empty column without a database name.
      // This access alone does not satisfy the store read requirement.
      if (action === constants.SQLITE_READ && database === null && column === '') return constants.SQLITE_OK
      if (action === constants.SQLITE_FUNCTION &&
        !/^(load_extension|readfile|writefile|randomblob|zeroblob|sqlite_.*)$/i.test(column)) return constants.SQLITE_OK
      blocked = true
      return constants.SQLITE_DENY
    })
    try {
      db.prepare('EXPLAIN QUERY PLAN ' + sql)
      if (!reads.size || blocked) return { valid: false }
      const scope = scopeFor(extended, question)
      if (scope === 'refunds' && /\b20\d\d\b/.test(question) && !reads.has('returns.refunded_at')) {
        return { valid: false, repair: 'Filter the requested refund period using returns.refunded_at.' }
      }
      if (scope === 'inventory' && /\b(units?|stock)\b/i.test(question) && !reads.has('inventory.stock')) {
        return { valid: false, repair: 'Use inventory.stock for the number of units on hand.' }
      }
      if (selects === 1 && wantsCustomerCount(question) && /\bGROUP\s+BY\b/i.test(sql)) {
        return { valid: false, repair: 'Return one customer count. Count the grouped rows with an outer SELECT COUNT(*).' }
      }
      return { valid: true }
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
