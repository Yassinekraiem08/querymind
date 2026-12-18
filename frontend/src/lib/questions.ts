/** Guided mode is deterministic. Unsupported questions stay local unless the user chooses Ask AI. */
export type Question = {
  id: string
  title: string
  prompt: string
  sql: string
  description: string
  format: 'currency' | 'integer' | 'decimal'
  chart: 'bar' | 'line' | 'number'
  label: string
  metric: string
}

const items = 'JOIN order_items oi ON oi.order_id = o.id'
const products = 'JOIN products p ON p.id = oi.product_id'
const users = 'JOIN users u ON u.id = o.user_id'
const sales = 'ROUND(SUM(oi.quantity * oi.unit_price), 2)'

type Dataset = 'sample' | 'extended'
type Status = 'completed' | 'pending' | 'returned'
const statuses: Status[] = ['completed', 'pending', 'returned']

type Plan = Omit<Question, 'sql'> & {
  pattern: RegExp
  select: string
  joins: string[]
  group?: string
  order?: string
  limit?: number
  requiredStatus?: Status
}

const plans: Plan[] = [
  {
    id: 'units', title: 'Top products', prompt: 'Which products sold the most units?',
    pattern: /^(?:(?:best selling |top )?products?(?: by (?:units(?: sold)?|quantity|sales volume))?|which products? (?:sold the most(?: units)?|sell the most units)|most popular products?|units sold by product|units sold)$/,
    description: 'A line with quantity three adds three units to the total.',
    label: 'Product', metric: 'Units sold', chart: 'bar', format: 'integer',
    select: 'p.name AS product, SUM(oi.quantity) AS units_sold',
    joins: [items, products], group: 'p.id, p.name', order: 'units_sold DESC, p.name ASC, p.id ASC', limit: 5,
  },
  {
    id: 'monthly', title: 'Monthly revenue', prompt: 'How did revenue change each month?',
    pattern: /^(?:monthly (?:revenue|sales)|(?:revenue|sales) (?:by month|per month|each month|monthly|over time)|how did (?:revenue|sales) change (?:each month|over time))$/,
    description: 'Group line totals by the month the order was placed.',
    label: 'Month', metric: 'Revenue', chart: 'line', format: 'currency',
    select: "\n  strftime('%Y-%m', o.created_at) AS month,\n  " + sales + '\n    AS revenue',
    joins: [items], group: 'month', order: 'month ASC',
  },
  {
    id: 'categories', title: 'Category revenue', prompt: 'Which categories earned the most revenue?',
    pattern: /^(?:(?:total )?(?:revenue|sales) (?:by|per) (?:product )?categor(?:y|ies)|(?:top )?categories|(?:product )?categor(?:y|ies) (?:revenue|sales|by (?:revenue|sales))|which categor(?:y|ies) (?:earned|generated|made) the most (?:revenue|sales))$/,
    description: 'Multiply quantities by the prices recorded at checkout.',
    label: 'Category', metric: 'Revenue', chart: 'bar', format: 'currency',
    select: 'p.category, ' + sales + ' AS revenue',
    joins: [items, products], group: 'p.category', order: 'revenue DESC, p.category ASC',
  },
  {
    id: 'customers', title: 'Top customers', prompt: 'Which customers spent the most?',
    pattern: /^(?:(?:top )?(?:customers|users|spenders)(?: by (?:total )?(?:spend|spending|revenue))?|(?:which (?:customers|users)|who) spent the most|(?:total )?spend(?:ing)? by customer)$/,
    description: 'Sum each customer’s purchases by account ID so shared names stay separate.',
    label: 'Customer', metric: 'Total spend', chart: 'bar', format: 'currency',
    select: 'u.name AS customer, ' + sales + ' AS total_spend',
    joins: [items, users], group: 'u.id, u.name', order: 'total_spend DESC, u.name ASC, u.id ASC', limit: 5,
  },
  {
    id: 'cities', title: 'Orders by city', prompt: 'Which cities had the most orders?',
    pattern: /^(?:(?:number of |total |how many )?orders? (?:by|per|in each) (?:customer )?city|(?:top )?cities(?: by (?:order count|orders))?|which cit(?:ies|y) (?:had|have|has) the most orders)$/,
    description: 'Count each order once in the city listed on the customer’s account.',
    label: 'City', metric: 'Orders', chart: 'bar', format: 'integer',
    select: 'u.city, COUNT(*) AS orders',
    joins: [users], group: 'u.city', order: 'orders DESC, u.city ASC',
  },
  {
    id: 'lines', title: 'Order lines', prompt: 'Which products appeared on the most order lines?',
    pattern: /^(?:(?:top )?products? by (?:order )?(?:line count|lines|rows)|which products? appeared on the most (?:order )?lines|order lines(?: by product)?)$/,
    description: 'Count each order line once, regardless of how many units it contains.',
    label: 'Product', metric: 'Order lines', chart: 'bar', format: 'integer',
    select: 'p.name AS product, COUNT(*) AS order_lines',
    joins: [items, products], group: 'p.id, p.name', order: 'order_lines DESC, p.name ASC, p.id ASC', limit: 5,
  },
  {
    id: 'average', title: 'Average order value', prompt: 'What is the average order value?',
    pattern: /^(?:average order (?:value|total)|aov|average spend per order)$/,
    description: 'Divide the combined value of the items by the number of distinct orders.',
    label: 'Measure', metric: 'Average order value', chart: 'number', format: 'currency',
    select: "'Average order value' AS measure,\n       ROUND(SUM(oi.quantity * oi.unit_price) / COUNT(DISTINCT o.id), 2) AS average_value",
    joins: [items],
  },
  {
    id: 'revenue', title: 'Total revenue', prompt: 'What is the total revenue?',
    pattern: /^(?:(?:total )?(?:sales|revenue)|how much revenue)$/,
    description: 'Multiply each quantity by its unit price and add the line totals.',
    label: 'Measure', metric: 'Revenue', chart: 'number', format: 'currency',
    select: "'Total' AS measure, " + sales + ' AS revenue', joins: [items],
  },
  {
    id: 'orders', title: 'Order count', prompt: 'How many orders were placed?',
    pattern: /^(?:(?:total |number of )?orders|order count|how many orders(?: were placed| are there)?)$/,
    description: 'Count orders, including each basket once even if it contains several products.',
    label: 'Measure', metric: 'Orders', chart: 'number', format: 'integer',
    select: "'Orders' AS measure, COUNT(*) AS orders", joins: [],
  },
]

const extendedOnly: Plan[] = [
  {
    id: 'suppliers', title: 'Supplier revenue', prompt: 'How much revenue did each supplier generate?',
    pattern: /^(?:(?:total )?(?:revenue|sales) (?:by|per) supplier|(?:top )?suppliers?(?: by (?:revenue|sales))?|supplier (?:revenue|sales)|how much revenue did each supplier generate|which suppliers generated the most revenue)$/,
    description: 'Attribute each line to the supplier of the product sold.',
    label: 'Supplier', metric: 'Revenue', chart: 'bar', format: 'currency',
    select: 's.name AS supplier, ' + sales + ' AS revenue',
    joins: [items, products, 'JOIN suppliers s ON s.id = p.supplier_id'],
    group: 's.id, s.name', order: 'revenue DESC, s.name ASC, s.id ASC',
  },
  {
    id: 'returns', title: 'Return reasons', prompt: 'What were the most common return reasons?',
    pattern: /^(?:(?:most common |top )?return reasons|returns by reason|reasons for returns|why did customers return orders)$/,
    description: 'Count returned orders by reason using the original order date.',
    label: 'Reason', metric: 'Returns', chart: 'bar', format: 'integer',
    select: 'r.reason, COUNT(DISTINCT o.id) AS returns_count',
    joins: ['JOIN returns r ON r.order_id = o.id'], requiredStatus: 'returned',
    group: 'r.reason', order: 'returns_count DESC, r.reason ASC',
  },
  {
    id: 'warehouses', title: 'Warehouse sales', prompt: 'Which warehouses generated the most revenue?',
    pattern: /^(?:(?:total )?(?:revenue|sales) (?:by|per) warehouse|(?:top )?warehouses?(?: by (?:revenue|sales))?|warehouse (?:revenue|sales)|which warehouses generated the most revenue)$/,
    description: 'Group checkout totals by the warehouse assigned to each order.',
    label: 'Warehouse', metric: 'Revenue', chart: 'bar', format: 'currency',
    select: 'w.name AS warehouse, ' + sales + ' AS revenue',
    joins: [items, 'JOIN warehouses w ON w.id = o.warehouse_id'],
    group: 'w.id, w.name', order: 'revenue DESC, w.name ASC, w.id ASC',
  },
  {
    id: 'segments', title: 'Segment revenue', prompt: 'How much revenue came from each customer segment?',
    pattern: /^(?:(?:total )?(?:revenue|sales) (?:by|per) (?:customer )?segment|(?:top )?(?:customer )?segments?(?: by (?:revenue|sales))?|(?:customer )?segment (?:revenue|sales)|how much revenue came from each customer segment)$/,
    description: 'Sum checkout totals by the segment on the customer account.',
    label: 'Customer segment', metric: 'Revenue', chart: 'bar', format: 'currency',
    select: 'u.segment, ' + sales + ' AS revenue',
    joins: [items, users], group: 'u.segment', order: 'revenue DESC, u.segment ASC',
  },
]

function orderScope(dataset: Dataset, status: Status, year?: number) {
  const scope = dataset === 'sample' && year === 2024 ? ' from January through September 2024' : year ? ' in ' + year : ''
  return 'Only ' + status + ' orders' + scope + '. '
}

function yearRange(year: number) {
  return "o.created_at >= '" + year + "-01-01' AND o.created_at < '" + (year + 1) + "-01-01'"
}

function categoryPairs(prompt: string, dataset: Dataset, year?: number, limit = 5): Question {
  const sql = `WITH basket AS (
  SELECT DISTINCT o.id, p.category
  FROM orders o
  ${items}
  ${products}
  WHERE o.status = 'completed'${year ? '\n    AND ' + yearRange(year) : ''}
)
SELECT a.category || ' + ' || b.category AS category_pair,
       COUNT(*) AS orders
FROM basket a
JOIN basket b ON a.id = b.id AND a.category < b.category
GROUP BY a.category, b.category
ORDER BY orders DESC, category_pair
LIMIT ${limit};`
  return {
    id: 'pairs', title: 'Category pairs', prompt, sql, label: 'Category pair',
    description: orderScope(dataset, 'completed', year) + 'Each order counts once per distinct category pair.',
    metric: 'Orders', chart: 'bar', format: 'integer',
  }
}

function purchaseHistory(prompt: string, dataset: Dataset, year?: number): Question {
  // Apply the date filter outside the window so earlier purchases still count.
  const sql = `WITH history AS (
  SELECT created_at,
    ROW_NUMBER() OVER (
      PARTITION BY user_id ORDER BY created_at, id
    ) AS purchase_number
  FROM orders
  WHERE status = 'completed'
)
SELECT CASE WHEN purchase_number = 1 THEN 'First purchase'
            ELSE 'Repeat purchase' END AS purchase,
       COUNT(*) AS orders
FROM history o${year ? '\nWHERE ' + yearRange(year) : ''}
GROUP BY purchase
ORDER BY purchase;`
  return {
    id: 'purchase-history', title: 'First vs repeat orders', prompt, sql, label: 'Purchase',
    description: orderScope(dataset, 'completed', year) + 'First means the customer’s earliest completed order in this store, including earlier years.',
    metric: 'Orders', chart: 'bar', format: 'integer',
  }
}

function compile(plan: Plan, prompt: string, dataset: Dataset, status: Status, year?: number, n?: number): Question {
  const { id, label, title, format, chart } = plan
  const limit = n ?? plan.limit
  const metric = status !== 'completed' && format === 'currency'
    ? (id === 'average' ? 'Average order value' : 'Order value')
    : status !== 'completed' && id === 'units' ? 'Units' : plan.metric
  const sql = [
    'SELECT' + (plan.select.startsWith('\n') ? '' : ' ') + plan.select,
    'FROM orders o',
    ...plan.joins,
    "WHERE o.status = '" + status + "'",
    year && '  AND ' + yearRange(year),
    plan.group && 'GROUP BY ' + plan.group,
    plan.order && 'ORDER BY ' + plan.order,
    limit && 'LIMIT ' + limit,
  ].filter(Boolean).join('\n') + ';'
  const description = orderScope(dataset, status, year) + plan.description
  const displayTitle = status !== 'completed' ? title.replace(/revenue|sales/, 'order value') : title
  return { id, title: displayTitle, prompt, sql, description, format, chart, label, metric }
}

export const questions: Question[] = plans.slice(0, 6).map(plan => compile(plan, plan.prompt, 'sample', 'completed'))
export const extendedQuestions: Question[] = [plans[1], plans[0], ...extendedOnly]
  .map(plan => compile(plan, plan.prompt, 'extended', plan.requiredStatus ?? 'completed'))

/** Compile only known phrases. SQL receives fixed columns, enum values and bounded integers. */
export function parseQuestion(text: string, dataset: Dataset = 'sample'): Question | null {
  if (!text.trim() || text.length > 240) return null
  let phrase = text.toLowerCase().trim().replace(/[?.!]+$/, '').replace(/\s+/g, ' ')
    .replace(/^(?:please )?(?:show(?: me)?|give me|list|what (?:is|are|was|were)) (?:the )?/, '')
    .replace(/best-selling/g, 'best selling')
  const yearMatch = phrase.match(/\b(?:(?:in|for|during) )?(202[1-5])\b/)
  const year = yearMatch ? Number(yearMatch[1]) : undefined
  if (dataset === 'sample' && (year === 2021 || year === 2025)) return null
  if (yearMatch) phrase = phrase.replace(yearMatch[0], '').trim()
  const words = phrase.split(' ')
  const filters = statuses.filter(s => words.includes(s))
  if (filters.length > 1) return null
  const status = filters[0]
  phrase = phrase.replace(/\b(?:for|from|on|in) (?:completed|pending|returned) orders\b/, '')
  if (status && phrase.split(' ').includes(status)) phrase = phrase.replace(new RegExp('\\b' + status + '\\b'), '')
  phrase = phrase.trim().replace(/\s+/g, ' ')
  const top = phrase.match(/^top (\d{1,2}) /)
  const limit = top ? Number(top[1]) : undefined
  if (limit !== undefined && (limit < 1 || limit > 50)) return null
  if (top) phrase = phrase.slice(top[0].length)
  if (!status || status === 'completed') {
    if (/^(?:(?:top )?category pairs|which category pairs occur together most often)$/.test(phrase)) {
      return categoryPairs(text.trim(), dataset, year, limit)
    }
    if (!top && /^(?:how many orders were first vs repeat purchases|first vs repeat orders)$/.test(phrase)) {
      return purchaseHistory(text.trim(), dataset, year)
    }
  }
  const candidates = dataset === 'extended' ? [...plans, ...extendedOnly] : plans
  const plan = candidates.find(p => p.title.toLowerCase() === phrase || p.pattern.test(phrase))
  if (!plan || (top && plan.chart !== 'bar')) return null
  if (plan.requiredStatus && status && status !== plan.requiredStatus) return null
  return compile(plan, text.trim(), dataset, plan.requiredStatus ?? status ?? 'completed', year, limit)
}
