import type { Database } from 'sql.js'

export type Cell = string | number | null
export type Result = { columns: string[], rows: Cell[][], truncated: boolean, ms: number }

export function query(db: Database, sql: string, limit: 200 | 1000 = 200): Result {
  const statement = sql.trim().replace(/;$/, '')
  if (!/^(SELECT|WITH)\b/i.test(statement) || statement.includes(';')) {
    throw new Error('Run a single SELECT statement. Remove extra semicolons and comments before SELECT.')
  }
  db.run('PRAGMA query_only = ON')
  const start = performance.now()
  const stmt = db.prepare(statement)
  try {
    const columns = stmt.getColumnNames()
    if (!columns.length) throw new Error('This workspace only supports queries that return columns.')
    if (columns.length > 60) throw new Error('Select up to 60 columns at a time.')
    const rows: Cell[][] = []
    while (rows.length < limit && stmt.step()) {
      rows.push(stmt.get().map(value => {
        if (value instanceof Uint8Array) return '[binary data]'
        if (typeof value === 'string' && value.length > 4096) throw new Error('Use substr() to shorten long text values.')
        return value
      }))
    }
    const truncated = rows.length === limit && stmt.step()
    return { columns, rows, truncated, ms: performance.now() - start }
  } finally {
    stmt.free()
  }
}
