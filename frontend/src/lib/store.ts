import { extended } from './dataset'
import { useQuery } from '@tanstack/react-query'
import type { Result } from './query'

let worker: Worker | undefined
let nextId = 0
let ready = false
const pending = new Map<number, {
  resolve: (value: Result) => void
  reject: (reason: Error) => void
  timer: number
}>()

function reset(message: string) {
  worker?.terminate()
  worker = undefined
  ready = false
  for (const request of pending.values()) {
    window.clearTimeout(request.timer)
    request.reject(new Error(message))
  }
  pending.clear()
}

function deadline() {
  return window.setTimeout(() => reset('Query stopped after 5 seconds. Try a smaller query.'), 5000)
}

export function execute(sql: string, limit: 200 | 1000 = 200): Promise<Result> {
  return new Promise((resolve, reject) => {
    if (!worker) {
      worker = new Worker(new URL('./sqlite.worker.ts', import.meta.url), { type: 'module' })
      worker.onerror = () => reset('Could not start the database. Reload this page to retry.')
      worker.onmessage = ({ data }) => {
        if (data.ready) {
          ready = true
          for (const request of pending.values()) {
            window.clearTimeout(request.timer)
            request.timer = deadline()
          }
          return
        }
        if (!data.id) return reset(data.error)
        const request = pending.get(data.id)
        if (!request) return
        window.clearTimeout(request.timer)
        pending.delete(data.id)
        if (data.error) request.reject(new Error(data.error))
        else request.resolve(data.result)
      }
    }
    const id = ++nextId
    const timer = ready ? deadline() : window.setTimeout(() => reset('Database download timed out. Retry to reconnect.'), 60000)
    pending.set(id, { resolve, reject, timer })
    worker.postMessage({ sql, id, limit, extended })
  })
}

export function useSql(sql: string, run = 0, limit: 200 | 1000 = 200, enabled = true) {
  return useQuery({
    queryKey: ['sqlite', extended, sql, run, limit],
    queryFn: () => execute(sql, limit),
    enabled,
    networkMode: 'always',
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    gcTime: 0,
  })
}
