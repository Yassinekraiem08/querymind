import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Download, Play, Square } from 'lucide-react'
import cases from '../../benchmark/cases.json'
import { summarize, type Run } from '@/lib/benchmark'
import { model, observe } from '@/lib/runBenchmark'
import '../benchmark.css'

const live = import.meta.env.VITE_ENABLE_ASK_AI === 'true'
const revision = import.meta.env.VITE_VERCEL_GIT_COMMIT_SHA || 'local'
const key = 'querymind:benchmark:37084356:' + revision
const seconds = (ms: number | null) => ms == null ? '—' : (ms / 1000).toFixed(2) + ' s'
const label = { match: 'Matched', mismatch: 'Different rows', truncated: 'Over 200 rows', sql_error: 'SQL error',
  no_sql: 'No valid SQL', http_error: 'API error', network_error: 'Network error', timeout: 'Timed out' }

function cached(): Run | null {
  try { return JSON.parse(sessionStorage.getItem(key) || 'null') }
  catch { return null }
}

function save(run: Run) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(run, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'querymind-run.json'
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function Benchmark() {
  const [run, setRun] = useState(cached)
  const [running, setRunning] = useState(false)
  const [notice, setNotice] = useState('')
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  const rows = run?.records ?? []
  const metrics = summarize(rows)
  const complete = rows.length === cases.length

  async function start() {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setRunning(true)
    setNotice('')
    let next: Run = run && !complete ? run : { revision, model, startedAt: new Date().toISOString(), records: [] }
    setRun(next)
    try {
      while (!controller.signal.aborted && next.records.length < cases.length) {
        const before = performance.now()
        const record = await observe(cases[next.records.length], controller.signal)
        if (controller.signal.aborted) break
        next = { ...next, records: [...next.records, record] }
        setRun(next)
        try { sessionStorage.setItem(key, JSON.stringify(next)) } catch { /* Private browsing */ }
        if (next.records.length === cases.length) break
        const interval = record.http === 429 ? 61000 : 13000
        await new Promise(resolve => window.setTimeout(resolve, Math.max(0, interval - (performance.now() - before))))
      }
    } catch {
      if (!controller.signal.aborted) setNotice('Reference data or model timing unavailable. Check the connection and resume.')
    } finally {
      if (active.current === controller) {
        active.current = null
        setRunning(false)
      }
    }
  }

  return <div className="qm-bench">
    <div className="qm-heading"><div>
      <h1>SQL benchmark</h1>
      <p>32 questions · 100,000 orders · NVIDIA Nemotron 3.5 Lightning Free</p>
    </div>
    {live && (running ? <button className="qm-primary" onClick={() => {
      active.current?.abort()
      active.current = null
      setRunning(false)
    }}><Square size={15} />Stop run</button> :
      <button className="qm-primary" onClick={start}><Play size={16} />{complete ? 'Run again' : rows.length ? 'Resume run' : 'Run 32 questions'}</button>)}
    </div>
    <div className="qm-bench-cards">
      {[
        ['First pass', rows.length ? metrics.firstCorrect + ' / ' + rows.length : '—', 'Correct without a retry'],
        ['After validation', rows.length ? metrics.correct + ' / ' + rows.length : '—', 'Correct including repairs'],
        ['Successful repairs', metrics.repairs ? metrics.recovered + ' / ' + metrics.repairs : '—', 'Correct after one retry'],
        ['Median model call', seconds(metrics.gateway.p50), '95th percentile  ' + seconds(metrics.gateway.p95)],
      ].map(([title, value, detail]) => <section className="qm-card" key={title}><span>{title}</span><strong>{value}</strong><small>{detail}</small></section>)}
    </div>
    <section className="qm-card qm-bench-log">
      <header>
        <h2 role="status">{complete ? <><CheckCircle2 />Run complete</> : running ? 'Running ' + cases[rows.length].id : 'Test questions'} · {rows.length} / {cases.length}</h2>
        {run && rows.length > 0 && <button onClick={() => save(run)}><Download />Save JSON</button>}
      </header>
      <progress max={cases.length} value={rows.length} aria-label="Questions evaluated" />
      {notice && <p role="alert">{notice}</p>}
      <p>{live ? 'A live run takes about seven minutes. Keep this tab open. NVIDIA logs each synthetic question and response. ' : 'Live runs require an AI-enabled deployment. '}
        Reference SQL runs locally. Only the question and schema go to the model. Open a question to inspect the SQL.</p>
      {rows.length > 0 && <details className="qm-bench-raw"><summary>Run data</summary><pre>{JSON.stringify(run)}</pre></details>}
      {cases.map((item, index) => {
        const row = rows[index]
        return <details key={item.id} className="qm-case">
          <summary>
            <span>{item.id}</span><span>{item.question}</span>
            <small>{item.level}</small>
            <b data-result={row?.status}>{row ? label[row.status] : running && index === rows.length ? 'Running' : 'Pending'}</b>
          </summary>
          {row && <p>API {seconds(row.requestMs)} · Model calls {row.attempts.map(a => seconds(a.ms) + ' (' + a.outcome + ')').join(', ') || '—'} · SQLite {row.dbMs == null ? '—' : row.dbMs + ' ms'}</p>}
          {row?.sql && <><h3>Generated SQL</h3><pre>{row.sql}</pre></>}
          <h3>Reference SQL</h3><pre>{item.sql}</pre>
        </details>
      })}
    </section>
  </div>
}
