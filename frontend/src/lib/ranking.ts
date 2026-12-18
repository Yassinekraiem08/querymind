import type { Cell } from './query'

export const months = Array.from({ length: 33 }, (_, i) => {
  const date = new Date(Date.UTC(2022, i, 1))
  return {
    label: date.toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
    value: date.toISOString().slice(0, 7),
  }
})

export function rankingSql(month: string) {
  if (month && !months.some(m => m.value === month)) throw new Error('Invalid month')
  return [
    'SELECT p.name, COUNT(*) AS lines, SUM(i.quantity) AS units',
    'FROM products p',
    'JOIN order_items i ON i.product_id = p.id',
    'JOIN orders o ON o.id = i.order_id',
    "WHERE o.status = 'completed'",
    month && "  AND strftime('%Y-%m', o.created_at) = '" + month + "'",
    'GROUP BY p.id, p.name',
    'ORDER BY p.name, p.id;',
  ].filter(Boolean).join('\n')
}

// Both stable sorts keep the SQL name and ID order when scores tie.
export function compare(rows: Cell[][]) {
  const products = rows.map(row => ({ name: String(row[0]), lines: Number(row[1]), units: Number(row[2]) }))
  const lines = [...products].sort((a, b) => b.lines - a.lines)
  const units = [...products].sort((a, b) => b.units - a.units)
  const shared = lines.slice(0, 5).filter(p => units.indexOf(p) < 5)
  const moved = lines.filter((p, i) => i !== units.indexOf(p)).length
  const tied = lines[4]?.lines === lines[5]?.lines || units[4]?.units === units[5]?.units
  return { lines, units, shared, moved, tied }
}
