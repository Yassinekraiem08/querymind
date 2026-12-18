import type { Cell } from './query'

// Integer cents keep order-value boundaries and totals independent of rounding.
export const bands = ['Under $100', '$100–199.99', '$200–399.99', '$400 and up']
export const measures = { cents: 'Revenue', orders: 'Orders', units: 'Units sold' }
export type Measure = keyof typeof measures

export function periodFor(extended: boolean, year: number) {
  const first = extended ? 2021 : 2022
  const last = extended ? 2025 : 2024
  if (!Number.isInteger(year) || year < first || year > last) throw new Error('Year outside the store')
  const months = !extended && year === 2024 ? 9 : 12
  const prior = year > first ? year - 1 : null
  const years = Array.from({ length: last - first + 1 }, (_, i) => last - i)
  return { year, months, prior, years }
}

export type Period = ReturnType<typeof periodFor>

export function analyticsSql(period: Period) {
  const range = (year: number) => {
    const end = period.months === 9 ? year + '-10-01' : (year + 1) + '-01-01'
    return "(o.created_at >= '" + year + "-01-01' AND o.created_at < '" + end + "')"
  }
  const where = [range(period.year)]
  if (period.prior) where.push(range(period.prior))

  return `WITH baskets AS (
  SELECT o.id, o.created_at AS day,
    SUM(i.quantity) AS units,
    SUM(i.quantity * CAST(ROUND(i.unit_price * 100) AS INTEGER)) AS cents
  FROM orders o
  JOIN order_items i ON i.order_id = o.id
  WHERE o.status = 'completed'
    AND (${where.join('\n      OR ')})
  GROUP BY o.id, o.created_at
)
SELECT substr(day, 1, 7) AS month,
  (CAST(strftime('%w', day) AS INTEGER) + 6) % 7 AS weekday,
  CASE WHEN cents < 10000 THEN 0
       WHEN cents < 20000 THEN 1
       WHEN cents < 40000 THEN 2
       ELSE 3 END AS band,
  SUM(cents) AS cents, COUNT(*) AS orders, SUM(units) AS units
FROM baskets
GROUP BY month, weekday, band
ORDER BY month, weekday, band;`
}

const zero = () => ({ cents: 0, orders: 0, units: 0 })
export type Totals = ReturnType<typeof zero>

// Average across *all* calendar occurrences, including days without sales.
function monthData(year: number, month: number) {
  const weekdays = Array.from({ length: 7 }, () => ({ ...zero(), days: 0 }))
  const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const start = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7
  for (let d = 0; d < length; d++) weekdays[(start + d) % 7].days++
  return { ...zero(), weekdays, mix: bands.map(zero) }
}

export function summarize(rows: Cell[][], { year, months, prior }: Period) {
  const series = Array.from({ length: months }, (_, i) => monthData(year, i))
  const previous = Array.from({ length: months }, zero)
  const mix = bands.map(zero)
  const total = zero()
  const priorTotal = zero()
  for (const [key, weekday, band, cents, orders, units] of rows) {
    const month = Number(String(key).slice(5)) - 1
    const current = series[month]
    const bucket = Number(band)
    const targets = Number(String(key).slice(0, 4)) === year ?
      [total, current, mix[bucket], current.mix[bucket], current.weekdays[Number(weekday)]] :
      [priorTotal, previous[month]]
    for (const row of targets) {
      row.cents += Number(cents)
      row.orders += Number(orders)
      row.units += Number(units)
    }
  }
  return { series, total, mix, previous: prior ? previous : null, priorTotal: prior ? priorTotal : null }
}
