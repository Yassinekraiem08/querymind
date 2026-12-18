import type { Cell } from './query'

const label = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })

function calendar(start: number, length: number) {
  return Array.from({ length }, (_, i) => {
    const date = new Date(Date.UTC(start, i, 1))
    return { label: label.format(date), value: date.toISOString().slice(0, 7) }
  })
}

export const months = calendar(2022, 33)
export const extendedMonths = calendar(2021, 60)

export function rankingSql(month: string, extended = false) {
  const allowed = extended ? extendedMonths : months
  if (month && !allowed.some(m => m.value === month)) throw new Error('Invalid month')
  return [
    'SELECT p.name, COUNT(*) AS lines, SUM(i.quantity) AS units',
    'FROM products p',
    'JOIN order_items i ON i.product_id = p.id',
    'JOIN orders o ON o.id = i.order_id',
    "WHERE o.status = 'completed'",
    month && "  AND o.created_at >= '" + month + "-01' AND o.created_at < date('" + month + "-01', '+1 month')",
    'GROUP BY p.id, p.name',
    'ORDER BY p.name, p.id;',
  ].filter(Boolean).join('\n')
}

// Both stable sorts keep the SQL name and ID order when scores tie.
export function compare(rows: Cell[][]) {
  const products = rows.map(row => ({ name: String(row[0]), lines: Number(row[1]), units: Number(row[2]) }))
  const lines = [...products].sort((a, b) => b.lines - a.lines)
  const units = [...products].sort((a, b) => b.units - a.units)
  const unitRanks = new Map(units.map((p, i) => [p, i + 1]))
  const unitRank = (product: typeof products[number]) => unitRanks.get(product)!
  const leaders = lines.slice(0, 5)
  const shared = leaders.filter(p => unitRank(p) <= 5)
  const moved = lines.filter((p, i) => i + 1 !== unitRank(p)).length
  const tied = lines.length > 5 && (lines[4].lines === lines[5].lines || units[4].units === units[5].units)
  // Show a departure from the top five first. If both lists match in order,
  // find the largest rank change elsewhere in the catalog.
  const distance = (index: number) => Math.abs(unitRank(lines[index]) - index - 1)
  const focus = leaders.find(p => unitRank(p) > 5)
    ?? leaders.find((p, i) => unitRank(p) !== i + 1)
    ?? lines[lines.reduce((best, _, i) => distance(i) > distance(best) ? i : best, 0)]
  return { lines, units, shared, moved, tied, unitRank, focus }
}
