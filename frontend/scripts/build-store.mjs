// Run with Node 24. Only the optional five-year store is rebuilt here.
import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const output = join(import.meta.dirname, '..', 'public', 'extended.db')
const temporary = output + '.' + process.pid + '.tmp'
const orderCount = 100_000
const customerCount = 20_000
const dayMs = 86_400_000
const start = Date.UTC(2021, 0, 1)
const days = (Date.UTC(2026, 0, 1) - start) / dayMs
const date = day => new Date(start + day * dayMs).toISOString().slice(0, 10)

// Mulberry32 keeps generated rows reproducible across machines and time zones.
let seed = 20271217
function random() {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const int = n => Math.floor(random() * n)
const pick = values => values[int(values.length)]
const chance = probability => random() < probability

const schema = `
  CREATE TABLE suppliers (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, country TEXT NOT NULL
  );
  CREATE TABLE warehouses (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, city TEXT NOT NULL
  );
  CREATE TABLE promotions (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, discount_pct INTEGER NOT NULL,
    starts_at DATE NOT NULL, ends_at DATE NOT NULL
  );
  CREATE TABLE users (
    id INTEGER PRIMARY KEY, name VARCHAR(120) NOT NULL,
    email VARCHAR(200) NOT NULL UNIQUE, city VARCHAR(80),
    signup_date DATE NOT NULL, segment TEXT NOT NULL
  );
  CREATE TABLE products (
    id INTEGER PRIMARY KEY, name VARCHAR(200) NOT NULL, category VARCHAR(80) NOT NULL,
    price FLOAT NOT NULL, supplier_id INTEGER NOT NULL REFERENCES suppliers(id)
  );
  CREATE TABLE inventory (
    warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
    product_id INTEGER NOT NULL REFERENCES products(id), stock INTEGER NOT NULL,
    PRIMARY KEY (warehouse_id, product_id)
  ) WITHOUT ROWID;
  CREATE TABLE orders (
    id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
    status VARCHAR(20) NOT NULL, created_at DATE NOT NULL,
    warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
    promotion_id INTEGER REFERENCES promotions(id)
  );
  CREATE TABLE order_items (
    id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id),
    product_id INTEGER NOT NULL REFERENCES products(id), quantity INTEGER NOT NULL,
    unit_price FLOAT NOT NULL
  );
  CREATE TABLE returns (
    id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id),
    reason TEXT NOT NULL, refunded_at DATE NOT NULL, refund_amount FLOAT NOT NULL
  );
`

// Base products and list prices before brand-specific variation.
const catalog = {
  Electronics: {
    'Wireless Earbuds': 65, 'Mechanical Keyboard': 89, 'USB-C Hub': 34, 'Monitor Stand': 46,
    'Bluetooth Speaker': 55, 'Laptop Sleeve': 25, 'Braided Cable': 12, 'Travel Adapter': 22,
    'Portable Charger': 49, 'Webcam': 67, 'Desk Microphone': 78, 'Wireless Mouse': 29,
    'Phone Tripod': 26, 'Reading Light': 17, 'Smart Plug': 15, 'Tablet Stand': 33,
    'Noise Cancelling Headphones': 139, 'Charging Dock': 48,
  },
  Books: {
    'Woodworking': 25, 'Photography': 34, 'Urban Gardening': 19, 'Bread Baking': 21,
    'Astronomy': 29, 'Watercolor': 23, 'Machine Learning': 42, 'Entrepreneurship': 20,
    'Game Theory': 31, 'Screenwriting': 18, 'Modern Architecture': 35, 'Robotics': 44,
    'World History': 29, 'Jazz Piano': 22, 'Creative Writing': 17, 'Marine Biology': 32,
  },
  Clothing: {
    'Cotton Hoodie': 43, 'Linen Shirt': 45, 'Everyday Tee': 21, 'Fleece Jacket': 69,
    'Crew Socks': 9, 'Chino Pants': 48, 'Wool Scarf': 31, 'Denim Jacket': 72,
    'Polo Shirt': 32, 'Joggers': 34, 'Baseball Cap': 16, 'Thermal Vest': 61,
    'Running Shorts': 27, 'Knit Sweater': 51, 'Rain Shell': 82, 'Canvas Belt': 23,
  },
  'Home & Kitchen': {
    'Bamboo Cutting Board': 29, 'Ceramic Mug': 13, 'Chef Knife': 48, 'Kitchen Scale': 22,
    'Pour Over Set': 36, 'Glass Carafe': 21, 'Insulated Water Bottle': 28, 'Tea Kettle': 49,
    'Cast Iron Skillet': 46, 'Spice Rack': 25, 'French Press': 32, 'Serving Bowl': 17,
    'Cotton Towels': 18, 'Storage Jar': 12, 'Oven Mitts': 13, 'Saucepan': 42,
    'Milk Frother': 23, 'Dinner Plates': 52,
  },
  Sports: {
    'Yoga Mat': 32, 'Running Belt': 18, 'Foam Roller': 23, 'Hiking Pack': 85,
    'Trekking Poles': 47, 'Swimming Goggles': 21, 'Gym Duffel': 44, 'Resistance Bands': 19,
    'Jump Rope': 13, 'Adjustable Dumbbells': 135, 'Bike Pump': 31, 'Camp Lantern': 24,
    'Tennis Racket': 83, 'Boxing Gloves': 42, 'Trail Shoes': 99, 'Sleeping Bag': 68,
  },
  Beauty: {
    'Lip Balm SPF': 8, 'Hyaluronic Acid Toner': 22, 'Night Cream': 31, 'Clay Mask': 17,
    'Vitamin C Serum': 28, 'Daily Sunscreen': 19, 'Face Cleanser': 15, 'Hand Cream': 12,
    'Body Lotion': 14, 'Rose Mist': 13, 'Hair Oil': 21, 'Aloe Gel': 11,
    'Scalp Scrub': 16, 'Body Wash': 13, 'Mineral Powder': 29, 'Eye Cream': 24,
  },
}
const brands = ['Aldermoor', 'Loftwell', 'Fieldstone', 'Grey Cove', 'Brook & Pine',
  'Kestrel', 'Copperleaf', 'Solana', 'Silver Ash', 'Dawnwood']
const bookSeries = ['Introduction to', 'Exploring', 'The Art of', 'A Guide to', 'Essentials of',
  'Principles of', 'Discovering', 'Mastering', 'Perspectives on', 'The Joy of']
const countries = ['United States', 'Canada', 'Germany', 'Mexico', 'Japan', 'Italy', 'South Korea', 'France']
const regions = [
  ['Northeast', 'New York', 'Boston', 'Philadelphia', 'Baltimore', 'Pittsburgh', 'Newark'],
  ['Midwest', 'Chicago', 'Indianapolis', 'Columbus', 'Cleveland', 'Detroit', 'Minneapolis'],
  ['Southeast', 'Atlanta', 'Charlotte', 'Nashville', 'Miami', 'Jacksonville', 'Orlando'],
  ['South Central', 'Dallas', 'Houston', 'Austin', 'Fort Worth', 'San Antonio', 'Tulsa'],
  ['West Coast', 'Los Angeles', 'San Diego', 'San Francisco', 'Seattle', 'Portland', 'Oakland'],
  ['Mountain', 'Denver', 'Las Vegas', 'Phoenix', 'Salt Lake City', 'Boise', 'Albuquerque'],
]

function seedProducts(db) {
  const supplier = db.prepare('INSERT INTO suppliers VALUES (?, ?, ?)')
  const product = db.prepare('INSERT INTO products VALUES (?, ?, ?, ?, ?)')
  let productId = 0
  let supplierId = 0
  const groups = Object.entries(catalog).map(([category, items]) => {
    const group = []
    for (const [index, brand] of brands.entries()) {
      supplier.run(++supplierId, brand + ' ' + (category === 'Books' ? 'Press' : category), pick(countries))
      for (const [base, dollars] of Object.entries(items)) {
        const name = (category === 'Books' ? bookSeries[index] : brand) + ' ' + base
        const cents = Math.round(dollars * (0.7 + index * 0.05 + random() * 0.2)) * 100 - pick([1, 5, 50])
        product.run(++productId, name, category, cents / 100, supplierId)
        group.push({ id: productId, cents })
      }
    }
    // A different set of popular products in each category.
    for (let i = group.length - 1; i > 0; i--) {
      const j = int(i + 1)
      const item = group[i]
      group[i] = group[j]
      group[j] = item
    }
    return group
  })
  const warehouse = db.prepare('INSERT INTO warehouses VALUES (?, ?, ?)')
  const inventory = db.prepare('INSERT INTO inventory VALUES (?, ?, ?)')
  regions.forEach(([region, city], i) => {
    warehouse.run(i + 1, region + ' Depot', city)
    for (let id = 1; id <= productId; id++) inventory.run(i + 1, id, chance(0.04) ? 0 : 1 + int(175))
  })
  return groups
}

function seedCustomers(db) {
  const first = 'Aaliyah Aarav Ada Adrian Alex Alice Ana Andre Anita Ava Caleb Camila Carlos Chloe Daniel David Diego Elena Eli Emma Esther Evan Fatima Felix Grace Hana Henry Iris James Jia Julia Kai Laila Leo Liam Lina Luis Maya Mia Mila Milo Naomi Noah Noor Nora Olivia Omar Oscar Priya Ravi Rosa Sam Sofia Tariq Theo Wei Yara Zoe'.split(' ')
  const last = 'Ahmed Ali Allen Anderson Baker Brown Carter Chen Clark Cruz Davis Diaz Evans Flores Garcia Gomez Green Gupta Hall Harris Hernandez Hill Jackson Johnson Jones Khan Kim King Lee Li Lopez Martin Miller Mitchell Moore Nelson Nguyen Parker Patel Perez Robinson Rodriguez Scott Singh Smith Taylor Thomas Thompson Torres Walker Wang White Williams Wilson Wright Young Zhang'.split(' ')
  const user = db.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?, ?)')
  const customers = []
  for (let id = 1; id <= customerCount; id++) {
    // Existing customers can place orders on the first day of the five-year window.
    const signup = id <= 4500 ? -1 - int(365) : int(days - 1)
    const region = int(regions.length)
    const city = chance(0.31) ? regions[region][1] : pick(regions[region].slice(2))
    const segment = chance(0.06) ? 'Business' : chance(0.25) ? 'Plus' : 'Standard'
    user.run(id, pick(first) + ' ' + pick(last), 'shopper' + id + '@example.com', city, date(signup), segment)
    customers.push({ id, segment, signup, region, favorite: int(Object.keys(catalog).length) })
  }
  return customers.sort((a, b) => a.signup - b.signup)
}

function calendar(db) {
  const promo = db.prepare('INSERT INTO promotions VALUES (?, ?, ?, ?, ?)')
  const events = new Map()
  let id = 0
  for (let year = 2021; year <= 2025; year++) {
    for (const [name, month, day, duration, pct] of [
      ['Spring Sale', 3, 10, 12, 10], ['Summer Days', 6, 20, 15, 15],
      ['Back to School', 8, 12, 14, 12], ['Holiday Sale', 11, 22, 10, 25],
      ['Winter Gifts', 12, 8, 10, 20],
    ]) {
      const first = (Date.UTC(year, month - 1, day) - start) / dayMs
      promo.run(++id, name + ' ' + year, pct, date(first), date(first + duration - 1))
      for (let i = 0; i < duration; i++) events.set(first + i, { id, pct })
    }
  }
  // Apportion exactly 100k orders by cumulative demand, including a holiday peak.
  let cumulative = 0
  const dates = Array.from({ length: days }, (_, day) => {
    const iso = date(day)
    const month = Number(iso.slice(5, 7))
    const event = events.get(day)
    const growth = 1 + 0.8 * day / days
    const demand = (month >= 11 ? 1.48 : 1) * (event ? 1.45 : 1) * (0.8 + random() * 0.4)
    cumulative += growth * demand
    return { iso, month, event, cumulative }
  })
  return dates.map(d => ({ ...d, through: Math.round(orderCount * d.cumulative / cumulative) }))
}

function seedOrders(db, customers, groups) {
  const addOrder = db.prepare('INSERT INTO orders VALUES (?, ?, ?, ?, ?, ?)')
  const addLine = db.prepare('INSERT INTO order_items VALUES (?, ?, ?, ?, ?)')
  const refund = db.prepare('INSERT INTO returns VALUES (?, ?, ?, ?, ?)')
  const active = []
  let next = 0
  let orderId = 0
  let lineId = 0
  let returnId = 0
  for (const [day, { iso, month, event, through }] of calendar(db).entries()) {
    // Plus and business accounts shop more often than standard accounts.
    while (next < customers.length && customers[next].signup < day) {
      const customer = customers[next++]
      active.push(customer)
      if (customer.segment !== 'Standard') active.push(customer)
      if (customer.segment === 'Business') active.push(customer)
    }
    while (orderId < through) {
      const customer = pick(active)
      const business = customer.segment === 'Business'
      const warehouseId = (chance(0.88) ? customer.region : int(regions.length)) + 1
      const promotion = event && chance(0.8) ? event : null
      const favorite = chance(0.46) ? customer.favorite : int(groups.length)
      const pending = day >= days - 10 && chance(0.45)
      const returned = !pending && day < days - 3 && chance(favorite === 2 ? 0.13 : 0.055)
      const status = pending ? 'pending' : returned ? 'returned' : 'completed'
      addOrder.run(++orderId, customer.id, status, iso, warehouseId, promotion?.id ?? null)

      const size = 1 + int(5) + (business ? 2 : 0) + (promotion || month === 12 ? 1 : 0)
      const basket = new Set()
      let totalCents = 0
      while (basket.size < size) {
        const group = chance(0.6) ? groups[favorite] : pick(groups)
        const product = group[Math.floor(random() ** 2 * group.length)]
        if (basket.has(product.id)) continue
        basket.add(product.id)
        const quantity = business ? 1 + int(6) : chance(0.78) ? 1 : 2 + int(3)
        const cents = Math.round(product.cents * (100 - (promotion?.pct ?? 0)) / 100)
        addLine.run(++lineId, orderId, product.id, quantity, cents / 100)
        totalCents += cents * quantity
      }
      if (returned) {
        const reason = pick(['Wrong size', 'Changed mind', 'Arrived damaged', 'Wrong item', 'Late delivery'])
        const delay = 3 + int(Math.min(26, days - day - 3))
        refund.run(++returnId, orderId, reason, date(day + delay), totalCents / 100)
      }
    }
  }
  if (orderId !== orderCount || lineId < 300_000) throw new Error('Unexpected store size')
  return lineId
}

function build() {
  const db = new DatabaseSync(temporary)
  try {
    db.exec('PRAGMA foreign_keys = ON; BEGIN;')
    db.exec(schema)
    const products = seedProducts(db)
    const customers = seedCustomers(db)
    const lines = seedOrders(db, customers, products)
    db.exec(`
      CREATE INDEX order_items_by_order ON order_items(order_id);
      CREATE INDEX orders_by_user ON orders(user_id);
      COMMIT;
    `)
    return lines
  } finally {
    db.close()
  }
}

mkdirSync(join(import.meta.dirname, '..', 'public'), { recursive: true })
try {
  const lines = build()
  const bytes = readFileSync(temporary)
  const gzip = gzipSync(bytes, { level: 9 })
  writeFileSync(temporary + '.gz', gzip)
  renameSync(temporary, output)
  renameSync(temporary + '.gz', output + '.gz')
  console.log(`Extended store: ${orderCount} orders, ${lines} lines, ${gzip.length} bytes compressed.`)
} finally {
  for (const file of [temporary, temporary + '.gz']) {
    if (existsSync(file)) rmSync(file)
  }
}
