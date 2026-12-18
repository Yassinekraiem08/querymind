import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHandler } from '../server/gateway.js'
import { checkSql, schemaFor } from '../server/schema.js'
import repairCases from '../benchmark/repairs.json' with { type: 'json' }
import { DatabaseSync } from 'node:sqlite'

const origin = 'https://example.com'
const model = 'nvidia/nemotron-3.5-lightning-free'
const token = 'test-only-oidc-token'
const question = 'How many customers placed at least three completed orders in 2023?'
const sql = 'SELECT COUNT(*) AS total FROM orders;'
const catalog = [{ id: model, pricing: { input: '0', output: '0' } }]

function trace(response) {
  const records = JSON.parse(response.headers.get('X-QueryMind-Trace'))
  assert.ok(Array.isArray(records))
  for (const record of records) {
    assert.deepEqual(Object.keys(record).sort(), ['ms', 'outcome'])
    assert.ok(Number.isInteger(record.ms) && record.ms >= 0)
  }
  return records
}

function request({ method = 'POST', ip = '192.0.2.1', headers, body = JSON.stringify({ question }) } = {}) {
  return new Request(origin + '/api/ask', {
    method,
    headers: {
      origin, 'content-type': 'application/json',
      'x-forwarded-for': ip, 'x-vercel-forwarded-for': ip, 'x-real-ip': ip,
      ...headers,
    },
    body: method === 'GET' ? undefined : body,
  })
}

// All calls run against this in-memory gateway, including the price check.
function fixture({ models = catalog, content = JSON.stringify({ sql }), status = 200 } = {}) {
  const calls = []
  let time = Date.UTC(2026, 0, 1)
  const handle = createHandler({
    now: () => time,
    getToken: async () => token,
    fetchImpl: async (url, options) => {
      const req = new Request(url, options)
      calls.push(req)
      if (new URL(req.url).pathname === '/v1/models') return Response.json({ data: models })
      if (status !== 200) return Response.json({ error: { message: 'internal failure ' + token } }, { status })
      return Response.json({ choices: [{ message: { content } }] })
    },
  })
  return { calls, handle, advance: ms => { time += ms } }
}

async function rejected(response) {
  assert.ok(response.status >= 400, 'Expected an error response')
  const data = await response.json()
  assert.deepEqual(Object.keys(data), ['error'])
  assert.ok(typeof data.error === 'string' && data.error.trim())
  assert.doesNotMatch(data.error, /internal failure|test-only-oidc-token/i)
}

test('a valid question checks pricing, calls only the fixed model and returns SQL', async () => {
  const { handle, calls } = fixture()
  const response = await handle(request())
  assert.equal(response.status, 200)
  assert.deepEqual(trace(response).map(r => r.outcome), ['accepted'])
  assert.deepEqual(await response.json(), { sql, model })
  assert.deepEqual(calls.map(r => [r.method, new URL(r.url).pathname]), [
    ['GET', '/v1/models'], ['POST', '/v1/chat/completions'],
  ])
  assert.equal(calls[1].headers.get('authorization'), 'Bearer ' + token)
  const body = await calls[1].json()
  assert.equal(body.model, model)
  assert.deepEqual(body.messages.map(m => m.role), ['system', 'user'])
  assert.ok(body.messages[1].content.includes(question))
  assert.ok(!JSON.stringify(body).includes(token))
})

test('cross-origin, malformed and out-of-contract inputs never reach the gateway', async () => {
  for (const options of [
    { method: 'GET' },
    { headers: { origin: 'https://unrelated.example' } },
    { headers: { 'content-type': 'text/plain' } },
    { body: '{' },
    ...[null, {}, { question: 42 }, { question: '  ' }, { question: 'x'.repeat(241) },
      { question, model: 'other' }, { question, messages: [] }].map(data => ({ body: JSON.stringify(data) })),
  ]) {
    const { handle, calls } = fixture()
    await rejected(await handle(request(options)))
    assert.equal(calls.length, 0)
  }
})

test('a missing model or unknown or nonzero price stops before inference', async () => {
  for (const models of [
    [], [{ id: model }], [{ id: model, pricing: { input: '0' } }],
    [{ id: model, pricing: { input: '0.000001', output: '0' } }],
    [{ id: model, pricing: { input: '0', output: '0.000001' } }],
  ]) {
    const { handle, calls } = fixture({ models })
    const response = await handle(request())
    assert.deepEqual(trace(response), [])
    await rejected(response)
    assert.deepEqual(calls.map(r => new URL(r.url).pathname), ['/v1/models'])
  }
})

test('upstream errors and malformed model responses do not expose internal data', async () => {
  for (const options of [{ status: 502 }, { content: 'internal failure ' + token }, { content: '{}' }]) {
    const { handle, calls } = fixture(options)
    const response = await handle(request())
    assert.deepEqual(trace(response).map(r => r.outcome), [options.status ? 'upstream' : 'unusable'])
    await rejected(response)
    assert.equal(calls.length, 2)
  }
})

test('the model cannot send writes or multiple statements to the browser', async () => {
  for (const statement of [
    'DELETE FROM orders',
    'WITH t AS (SELECT 1) UPDATE products SET price = 0 RETURNING price',
    'SELECT 1; SELECT 2;',
    'SELECT 1; DELETE FROM products',
  ]) {
    const { handle, calls } = fixture({ content: JSON.stringify({ sql: statement }) })
    await rejected(await handle(request()))
    assert.equal(calls.length, 2)
  }
})

test('each IP gets five requests per minute and a blocked request makes no upstream calls', async () => {
  const { handle, advance, calls } = fixture()
  for (let i = 0; i < 5; i++) assert.equal((await handle(request())).status, 200)
  const before = calls.length
  const blocked = await handle(request())
  assert.equal(blocked.status, 429)
  assert.deepEqual(trace(blocked), [])
  await rejected(blocked)
  assert.equal(calls.length, before)
  assert.equal((await handle(request({ ip: '192.0.2.2' }))).status, 200)
  advance(60_001)
  assert.equal((await handle(request())).status, 200)
})

test('a timeout returns a safe error and does not retry', async t => {
  t.mock.method(AbortSignal, 'timeout', () => AbortSignal.abort())
  let calls = 0
  const handle = createHandler({
    getToken: async () => token,
    fetchImpl: async (_, { signal }) => {
      calls++
      signal.throwIfAborted()
    },
  })
  const result = await handle(request())
  assert.equal(result.status, 504)
  assert.deepEqual(trace(result), [])
  await rejected(result)
  assert.equal(calls, 1)
})

test('a missing deployment identity makes no model requests', async () => {
  let called = false
  const handle = createHandler({
    getToken: async () => { throw new Error(token) },
    fetchImpl: async () => { called = true },
  })
  const result = await handle(request())
  assert.equal(result.status, 503)
  await rejected(result)
  assert.equal(called, false)
})

test('the deployed endpoint is off without explicit activation', async () => {
  const old = process.env.VITE_ENABLE_ASK_AI
  delete process.env.VITE_ENABLE_ASK_AI
  try {
    const { default: endpoint } = await import('../api/ask.js')
    const response = await endpoint.fetch(request())
    assert.equal(response.status, 503)
    assert.match((await response.json()).error, /guided mode/)
  } finally {
    if (old !== undefined) process.env.VITE_ENABLE_ASK_AI = old
  }
})

test('the approved store controls the schema, including refunds, and arbitrary dataset names fail', async () => {
  const statement = 'SELECT reason, SUM(refund_amount) AS refunds FROM returns GROUP BY reason;'
  const { handle, calls } = fixture({ content: JSON.stringify({ sql: statement }) })
  const run = dataset => handle(request({ body: JSON.stringify({ dataset, question: 'Total refunds by reason?' }) }))
  assert.equal((await run('other')).status, 400)
  assert.equal((await run('extended')).status, 200)
  const sent = await calls[1].json()
  assert.match(sent.messages[0].content, /CREATE TABLE returns/)
  assert.equal((await handle(request())).status, 422)
  assert.doesNotMatch((await calls[3].json()).messages[0].content, /CREATE TABLE returns/)
})

test('a nonexistent column gets one repair using the same model, schema and price check', async t => {
  let elapsed = 0
  t.mock.method(performance, 'now', () => elapsed)
  const drafts = ['SELECT o.quantity FROM orders o', 'SELECT SUM(i.quantity) FROM order_items i']
  const prompts = []
  let checks = 0
  const handle = createHandler({
    getToken: async () => token,
    fetchImpl: async (url, options) => {
      if (url.endsWith('/models')) {
        elapsed += 1000
        checks++
        return Response.json({ data: catalog })
      }
      const body = JSON.parse(options.body)
      assert.equal(body.model, model)
      prompts.push(body.messages)
      elapsed += 100 * checks
      return { ok: true, json: async () => {
        elapsed += 10.25
        return { choices: [{ message: { content: JSON.stringify({ sql: drafts.shift() }) } }] }
      } }
    },
  })
  const result = await handle(request())
  assert.deepEqual(trace(result), [{ ms: 110, outcome: 'repairable' }, { ms: 210, outcome: 'accepted' }])
  assert.deepEqual(await result.json(), { sql: 'SELECT SUM(i.quantity) FROM order_items i;', model, repaired: true })
  assert.equal(prompts.length, 2)
  assert.equal(checks, 2)
  assert.deepEqual(prompts[0], prompts[1].slice(0, 2))
  assert.match(prompts[1].at(-1).content, /no such column: o.quantity/)
})

test('failed model requests keep elapsed time and never disclose provider content', async t => {
  let elapsed = 0
  t.mock.method(performance, 'now', () => elapsed)
  const controller = new AbortController()
  t.mock.method(AbortSignal, 'timeout', () => controller.signal)
  for (const timeout of [false, true]) {
    const handle = createHandler({
      getToken: async () => token,
      fetchImpl: async url => {
        if (url.endsWith('/models')) return Response.json({ data: catalog })
        elapsed += 247.7
        if (timeout) controller.abort()
        throw new Error('internal failure ' + token)
      },
    })
    const response = await handle(request())
    assert.equal(response.status, timeout ? 504 : 503)
    assert.deepEqual(trace(response), [{ ms: 248, outcome: timeout ? 'timeout' : 'upstream' }])
    await rejected(response)
  }
})

test('the trace distinguishes two failed drafts from a hard rejection', async () => {
  for (const [sql, outcomes] of [
    ['SELECT missing FROM orders', ['repairable', 'repairable']],
    ['SELECT 1', ['rejected']],
  ]) {
    const { handle } = fixture({ content: JSON.stringify({ sql }) })
    const response = await handle(request())
    assert.equal(response.status, 422)
    assert.deepEqual(trace(response).map(r => r.outcome), outcomes)
  }
})

test('a second bad draft stops, while unsafe SQL gets no additional attempt', async () => {
  for (const [statement, expectedCalls] of [['SELECT o.quantity FROM orders o', 4], ['SELECT * FROM sqlite_schema', 2]]) {
    const { handle, calls } = fixture({ content: JSON.stringify({ sql: statement }) })
    assert.equal((await handle(request())).status, 422)
    assert.equal(calls.length, expectedCalls)
  }
})

test('refund reports use the refund period and reject order date substitution', async () => {
  const question = 'Which reasons account for the most refunds in 2025?'
  const wrong = "SELECT r.reason, SUM(r.refund_amount) FROM returns r JOIN orders o ON r.order_id=o.id WHERE o.created_at LIKE '2025%' GROUP BY r.reason"
  assert.equal(checkSql(wrong, true).valid, true)
  assert.equal(checkSql(wrong, true, question).valid, false)
  assert.match(checkSql('SELECT SUM(refund_amount) FROM returns', true, question).repair, /refunded_at/)
  const sql = "SELECT reason, SUM(refund_amount) FROM returns WHERE refunded_at LIKE '2025%' GROUP BY reason"
  const { handle, calls } = fixture({ content: JSON.stringify({ sql }) })
  const response = await handle(request({ body: JSON.stringify({ dataset: 'extended', question }) }))
  assert.equal(response.status, 200)
  const prompt = (await calls[1].json()).messages[0].content
  assert.match(prompt, /CREATE TABLE returns/)
  assert.doesNotMatch(prompt, /CREATE TABLE orders/)
})

test('warehouse stock totals omit unrequested product categories', () => {
  const question = 'How many units are in stock per warehouse?'
  const split = 'SELECT w.name, p.category, SUM(i.stock) FROM inventory i JOIN warehouses w ON w.id=i.warehouse_id JOIN products p ON p.id=i.product_id GROUP BY w.id, p.category'
  assert.equal(checkSql(split, true, question).valid, false)
  assert.equal(checkSql(split, true, question + ' Split by product category.').valid, true)
  assert.equal(checkSql('SELECT COUNT(*) FROM inventory', true, question).valid, false)
  const total = 'SELECT w.name, SUM(i.stock) FROM inventory i JOIN warehouses w ON w.id=i.warehouse_id GROUP BY w.id'
  assert.equal(checkSql(total, true, question).valid, true)
})

test('cross-table questions retain joins and small-store prompts never gain extra tables', () => {
  for (const prompt of ['Refunds by customer city', 'Refunds for orders placed in May', 'Stock by supplier', 'Stock value by category']) {
    assert.equal(schemaFor(true, prompt), schemaFor(true))
  }
  for (const prompt of ['Refund amounts in 2025', 'Stock by warehouse']) {
    assert.equal(schemaFor(false, prompt), schemaFor(false))
  }
})

test('a customer count must not return a separate count for each matching customer', () => {
  const grouped = 'FROM orders GROUP BY user_id HAVING COUNT(*) >= 3'
  const wrong = 'SELECT COUNT(DISTINCT user_id) ' + grouped
  assert.match(checkSql(wrong, false, question).repair, /outer SELECT COUNT/)
  assert.equal(checkSql('SELECT COUNT(*) FROM (SELECT user_id ' + grouped + ')', false, question).valid, true)
  assert.equal(checkSql('WITH buyers AS (SELECT user_id ' + grouped + ') SELECT COUNT(*) FROM buyers', true, question).valid, true)
  assert.equal(checkSql('WITH fake AS (SELECT 1) SELECT COUNT(*) FROM fake', true, question).valid, false)
  const monthly = "SELECT substr(created_at,1,7), COUNT(DISTINCT user_id) FROM orders GROUP BY 1"
  assert.equal(checkSql(monthly, false, 'How many customers placed orders each month?').valid, true)
})

test('controlled repairs use one price-checked completion with the actual validator feedback and no gold SQL', async t => {
  const db = new DatabaseSync(new URL('../public/extended.db', import.meta.url), { readOnly: true })
  t.after(() => db.close())
  assert.deepEqual(repairCases.map(c => c.id), ['R01', 'R02', 'R03', 'R04', 'R05'])
  for (const c of repairCases) {
    const check = checkSql(c.draft, true, c.question)
    assert.ok(!check.valid && check.repair)
    assert.equal(checkSql(c.sql, true, c.question).valid, true)
    const rows = db.prepare(c.sql).all()
    assert.ok(rows.length && rows.length <= 30 && rows.every(row => Object.values(row).every(Boolean)))
    const { handle, calls } = fixture({ content: JSON.stringify({ sql: c.sql }) })
    const response = await handle(request({ body: JSON.stringify({ repairCase: c.id }) }))
    assert.deepEqual(await response.json(), { sql: c.sql + ';', model, repaired: true })
    assert.deepEqual(trace(response).map(r => r.outcome), ['accepted'])
    assert.deepEqual(calls.map(r => new URL(r.url).pathname), ['/v1/models', '/v1/chat/completions'])
    const payload = await calls[1].json()
    assert.equal(payload.model, model)
    assert.deepEqual(payload.messages.map(m => m.role), ['system', 'user', 'assistant', 'user'])
    assert.equal(payload.messages[1].content, c.question)
    assert.deepEqual(JSON.parse(payload.messages[2].content), { sql: c.draft })
    assert.ok(payload.messages[3].content.includes(check.repair))
    assert.ok(payload.messages.every(m => !m.content.includes(c.sql)))
  }
})

test('controlled repair rejects custom bodies and never attempts a second correction', async () => {
  const repairCase = 'R01'
  const { handle, calls } = fixture({ content: JSON.stringify({ sql: repairCases[0].draft }) })
  for (const body of [{ repairCase: 'R06' }, { repairCase: ['R01'] }, { repairCase, question },
    { repairCase, draft: sql }, { repairCase, dataset: 'extended' }, { repairCase, sql }]) {
    assert.equal((await handle(request({ body: JSON.stringify(body) }))).status, 400)
  }
  assert.equal(calls.length, 0)
  const response = await handle(request({ body: JSON.stringify({ repairCase }) }))
  assert.equal(response.status, 422)
  assert.deepEqual(trace(response).map(r => r.outcome), ['repairable'])
  assert.equal(calls.length, 2)
})
