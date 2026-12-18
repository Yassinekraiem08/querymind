import initSqlJs from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import { query } from './query'

async function openStore() {
  const [SQLite, response] = await Promise.all([
    initSqlJs({ locateFile: () => wasmUrl }),
    fetch('/store.db'),
  ])
  if (!response.ok) throw new Error('Could not download the sample database.')
  return new SQLite.Database(new Uint8Array(await response.arrayBuffer()))
}

// Register before the first await so a cold start cannot lose the initial query.
const store = openStore()
store.then(() => self.postMessage({ ready: true }))
  .catch(() => self.postMessage({ error: 'Could not open SQLite. Check your connection and retry.' }))

self.onmessage = async ({ data: { id, sql } }) => {
  try {
    const db = await store
    self.postMessage({ id, result: query(db, sql) })
  } catch (error) {
    self.postMessage({ id, error: String(error).replace(/^Error: /, '') })
  }
}
