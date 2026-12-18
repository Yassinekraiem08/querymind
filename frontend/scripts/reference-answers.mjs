// Run with Node 24 after building the extended store. These are independent
// SQL answers for the six public Ask AI examples, with no calls to a model.
import { DatabaseSync } from 'node:sqlite'

function printAnswers(file, examples) {
  const db = new DatabaseSync(new URL('../public/' + file, import.meta.url), { readOnly: true })
  try {
    console.log(file)
    for (const [label, sql] of Object.entries(examples)) {
      console.log(label, JSON.stringify(db.prepare(sql).all()))
    }
  } finally {
    db.close()
  }
}

// The UI reads location.search, so use the example labels without importing the browser module.
printAnswers('store.db', {
  'City revenue': `
    SELECT u.city, ROUND(SUM(i.quantity * i.unit_price), 2) AS revenue_usd
    FROM orders o
    JOIN users u ON u.id = o.user_id
    JOIN order_items i ON i.order_id = o.id
    WHERE o.status = 'completed' AND o.created_at BETWEEN '2023-01-01' AND '2023-12-31'
    GROUP BY u.city
    ORDER BY revenue_usd DESC, u.city LIMIT 3`,
  'Repeat buyers': `
    SELECT COUNT(*) AS customers FROM (
      SELECT user_id FROM orders
      WHERE status = 'completed' AND created_at BETWEEN '2023-01-01' AND '2023-12-31'
      GROUP BY user_id HAVING COUNT(*) >= 3
    )`,
  'Order size': `
    WITH baskets AS (
      SELECT 1 + (CAST(strftime('%m', o.created_at) AS INTEGER) - 1) / 3 AS quarter,
             SUM(i.quantity) AS units
      FROM orders o JOIN order_items i ON i.order_id = o.id
      WHERE o.status = 'completed' AND o.created_at BETWEEN '2023-01-01' AND '2023-12-31'
      GROUP BY o.id
    )
    SELECT quarter, AVG(units) AS units_per_order FROM baskets
    GROUP BY quarter ORDER BY quarter`,
})

printAnswers('extended.db', {
  Refunds: `
    SELECT reason, ROUND(SUM(refund_amount), 2) AS refunded_usd
    FROM returns WHERE refunded_at BETWEEN '2025-01-01' AND '2025-12-31'
    GROUP BY reason ORDER BY refunded_usd DESC, reason LIMIT 3`,
  Promotions: `
    SELECT p.name AS promotion, ROUND(SUM(i.quantity * i.unit_price), 2) AS revenue_usd
    FROM orders o JOIN promotions p ON p.id = o.promotion_id
    JOIN order_items i ON i.order_id = o.id
    WHERE o.status = 'completed' AND o.created_at BETWEEN '2024-01-01' AND '2024-12-31'
    GROUP BY p.id, p.name
    ORDER BY revenue_usd DESC, p.name, p.id LIMIT 5`,
  Inventory: `
    SELECT w.name AS warehouse, SUM(i.stock) AS units
    FROM warehouses w JOIN inventory i ON i.warehouse_id = w.id
    GROUP BY w.id, w.name ORDER BY w.name, w.id`,
})
