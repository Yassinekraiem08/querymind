import initSqlJs from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import { query } from './query'

async function loadSnapshot(large: boolean) {
  const compressed = large && typeof DecompressionStream !== 'undefined'
  const response = await fetch(large ? (compressed ? '/extended.db.gz' : '/extended.db') : '/store.db')
  if (!response.ok) throw new Error('Store download failed')
  const bytes = new Uint8Array(await response.arrayBuffer())
  // Some hosts decompress gzip in transit and some serve the file as-is.
  if (compressed && bytes[0] === 0x1f && bytes[1] === 0x8b) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
    return new Uint8Array(await new Response(stream).arrayBuffer())
  }
  return bytes
}

async function openStore(large: boolean) {
  const [SQLite, bytes] = await Promise.all([
    initSqlJs({ locateFile: () => wasmUrl }),
    loadSnapshot(large),
  ])
  const db = new SQLite.Database(bytes)
  // Fail clearly if a static host returns a fallback HTML page or stale snapshot.
  const count = db.exec('SELECT COUNT(*) FROM orders')[0]?.values[0]?.[0]
  if (count !== (large ? 100000 : 5000)) throw new Error('Unexpected database')
  self.postMessage({ ready: true })
  return db
}

let store: ReturnType<typeof openStore> | undefined
self.onmessage = async ({ data: { id, sql, limit, extended } }) => {
  store ??= openStore(extended)
  const db = await store.catch(() => null)
  if (!db) {
    self.postMessage({ error: 'Could not open the store. Check your connection and retry.' })
    return
  }
  try {
    self.postMessage({ id, result: query(db, sql, limit) })
  } catch (error) {
    self.postMessage({ id, error: String(error).replace(/^Error: /, '') })
  }
}
