import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Download, Play, Square } from 'lucide-react'
import questions from '../../benchmark/cases.json'
import repairs from '../../benchmark/repairs.json'
import published from '../../benchmark/run.json'
import publishedRepairs from '../../benchmark/repair-run.json'
import { summarize, type Run, type Case } from '@/lib/benchmark'
import { model, observe } from '@/lib/runBenchmark'
import { execute } from '@/lib/store'
import type { Result } from '@/lib/query'
import '../benchmark.css'

const live = import.meta.env.VITE_ENABLE_ASK_AI === 'true'
const revision = import.meta.env.VITE_VERCEL_GIT_COMMIT_SHA || 'local'
const repairReport = publishedRepairs as Run
const seconds = (ms: number | null) => ms == null ? '—' : (ms / 1000).toFixed(2) + ' s'
const label = { match: 'Matched', mismatch: 'Different rows', truncated: 'Over 200 rows', sql_error: 'SQL error',
  no_sql: 'No valid SQL', http_error: 'API error', network_error: 'Network error', timeout: 'Timed out' }

function cached(key: string): Run | null {
  try { return JSON.parse(sessionStorage.getItem(key) || 'null') }
  catch { return null }
}

function save(run: Run) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(run, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = run.records[0]?.id === 'R01' ? 'querymind-repair-run.json' : 'querymind-run.json'
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function CompareRows({ reference, sql }: { reference: string, sql: string }) {
  const [pair, setPair] = useState<Result[]>([])
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  async function compare() {
    setBusy(true)
    try {
      const expected = await execute(reference)
      const actual = await execute(sql)
      setPair([expected, actual])
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  if (!pair.length) return <button className="qb-compare" disabled={busy} onClick={compare}>
    {busy ? 'Running both queries…' : failed ? 'Could not compare. Retry' : 'Compare returned rows'}
  </button>
  return <div className="qb-pair">
    {pair.map(({ columns, rows }, i) => <div key={i}>
      <h3>{i ? 'Model' : 'Reference'} · {rows.length} {rows.length === 1 ? 'row' : 'rows'}</h3>
      <div tabIndex={0}><table aria-label={i ? 'Model rows' : 'Reference rows'}>
        <thead><tr>{columns.map((column,j) => <th key={j}>{column}</th>)}</tr></thead>
        <tbody>{rows.map((row,j) => <tr key={j}>{row.map((value,k) =>
          <td key={k}>{value === null ? 'NULL' : String(value)}</td>)}</tr>)}</tbody>
      </table></div>
    </div>)}
  </div>
}

export default function Benchmark() {
  const [study, setStudy] = useState(false)
  return <Evaluation key={String(study)} study={study} switchStudy={() => setStudy(!study)} />
}

function Evaluation({ study, switchStudy }: { study: boolean, switchStudy: () => void }) {
  const cases: (Case & { draft?: string })[] = study ? repairs : questions
  const key = 'querymind:' + (study ? 'repairs:' : 'benchmark:37084356:') + revision
  const [personal, setRun] = useState(() => cached(key))
  const saved: Run | null = study ? repairReport : published as Run
  const [recorded, setRecorded] = useState(!personal && !!saved)
  const [filter, setFilter] = useState('all')
  const run = recorded ? saved : personal
  const [running, setRunning] = useState(false)
  const [notice, setNotice] = useState('')
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  const rows = run?.records ?? []
  const metrics = summarize(rows)
  const complete = rows.length === cases.length

  async function start() {
    if (active.current) return
    setRecorded(false)
    setFilter('all')
    const controller = new AbortController()
    active.current = controller
    setRunning(true)
    setNotice('')
    let next: Run = personal && personal.records.length < cases.length ? personal : { revision, model, startedAt: new Date().toISOString(), records: [] }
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
      <h1>{study ? 'Controlled repair check' : 'SQL benchmark'}</h1>
      <p>{study ? '5 deliberately broken drafts' : '32 independent questions'} · 100,000 orders · NVIDIA Nemotron 3.5 Lightning Free</p>
    </div>
    {live && (running ? <button className="qm-primary" onClick={() => {
      active.current?.abort()
      active.current = null
      setRunning(false)
    }}><Square size={15} />Stop run</button> :
      <button className="qm-primary" onClick={start}><Play size={16} />{personal && personal.records.length < cases.length ? 'Resume run' : study ? 'Run 5 repairs' : 'Run 32 questions'}</button>)}
    </div>
    <div className="qb-caption">
      <span>{!run ? 'Ready to run' : recorded ? 'Published run' : 'Your run'} {run && ' · '} {run && new Date(run.startedAt).toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric' })}</span>
      {!running && <button onClick={switchStudy}>{study ? 'View 32 questions' : 'View repair check'}</button>}
      {saved && personal && !running && <button onClick={() => { setRecorded(!recorded); setNotice(''); setFilter('all') }}>
        {recorded ? 'View your run' : 'View published run'}
      </button>}
    </div>
    <div className="qm-bench-cards">
      {(study ? [
        ['Broken drafts', String(cases.length), 'Deliberate SQL mistakes'],
        ['Valid after repair', rows.length ? metrics.firstAccepted + ' / ' + rows.length : '—', 'Passed the validator'],
        ['Correct after repair', rows.length ? metrics.correct + ' / ' + rows.length : '—', 'Matched reference rows'],
        ['Median repair call', seconds(metrics.gateway.p50), 'One call per draft'],
      ] : [
        ['First pass', rows.length ? metrics.firstCorrect + ' / ' + rows.length : '—', 'Correct without a retry'],
        ['Final answers', rows.length ? metrics.correct + ' / ' + rows.length : '—', 'Correct including repairs'],
        ['Successful repairs', metrics.repairs ? metrics.recovered + ' / ' + metrics.repairs : '—', metrics.repairs ? 'Correct after one retry' : 'No retries attempted'],
        ['Median model call', seconds(metrics.gateway.p50), '95th percentile  ' + seconds(metrics.gateway.p95)],
      ]).map(([title, value, detail]) => <section className="qm-card" key={title}><span>{title}</span><strong>{value}</strong><small>{detail}</small></section>)}
    </div>
    {!study && <div className="qb-groups">
      {['easy','medium','hard'].map(level => {
        const subset = rows.filter((_, i) => cases[i].level === level)
        const { correct, total } = summarize(subset)
        return <div key={level}><b>{level}</b>
          <div><span style={{ width: (total ? 100 * correct / total : 0) + '%' }} /></div>
          <span>{correct} / {total}</span>
        </div>
      })}
    </div>}
    <section className="qm-card qm-bench-log">
      <header>
        <h2 role="status">{complete ? <><CheckCircle2 />Run complete</> : running ? 'Running ' + cases[rows.length].id : 'Test questions'} · {rows.length} / {cases.length}</h2>
        {run && rows.length > 0 && <button onClick={() => save(run)}><Download />Save JSON</button>}
      </header>
      <progress max={cases.length} value={rows.length} aria-label="Questions evaluated" />
      {notice && <p role="alert">{notice}</p>}
      <p>{study && 'The model starts with a known invalid draft and a validation error. This checks repair in isolation and is scored separately. '}Each answer is checked against reference rows in SQLite. The scorer checks duplicates, column order and requested sorting.
        Model timings include the gateway round trip. Open a question to inspect the SQL.
        {' '}{live ? 'A new run takes about ' + (study ? 'one minute' : 'seven minutes') + '. Keep this tab open. NVIDIA logs synthetic prompts and responses.' : 'Live runs require an AI-enabled deployment.'}</p>
      <div className="qb-filters" role="group" aria-label="Filter questions">
        {[['all', 'All questions'], ['miss', 'Misses'], ...(study ? [] : [['retry', 'Retried']])].map(([key, name]) =>
          <button key={key} aria-pressed={key === filter} onClick={() => setFilter(key)}>
            {name} {key === 'all' ? cases.length : key === 'miss' ? rows.length - metrics.correct : metrics.repairs}
          </button>)}
      </div>
      {((filter === 'miss' && rows.length === metrics.correct) || (filter === 'retry' && !metrics.repairs)) && <p>No matching questions in this run.</p>}
      {rows.length > 0 && <details className="qm-bench-raw"><summary>Run data</summary><pre>{JSON.stringify(run)}</pre></details>}
      {cases.map((item, index) => {
        const row = rows[index]
        if (filter === 'miss' && (!row || row.status === 'match')) return null
        if (filter === 'retry' && row?.attempts.length !== 2) return null
        return <details key={item.id + run?.startedAt} className="qm-case">
          <summary>
            <span>{item.id}</span><span>{item.question}</span>
            <small>{item.level}</small>
            <b data-result={row?.status}>{row ? row.http === 429 ? 'Rate limited' : label[row.status] : running && index === rows.length ? 'Running' : 'Pending'}</b>
          </summary>
          {row && <p>API {seconds(row.requestMs)} · Model calls {row.attempts.map(a => seconds(a.ms) + ' (' + a.outcome + ')').join(', ') || '—'} · SQLite {row.dbMs == null ? '—' : row.dbMs + ' ms'}</p>}
          {row?.sql && ['match', 'mismatch'].includes(row.status) && <CompareRows sql={row.sql} reference={item.sql} />}
          {item.draft && <><h3>Supplied draft</h3><pre>{item.draft}</pre></>}
          {row?.sql && <><h3>Generated SQL</h3><pre>{row.sql}</pre></>}
          <h3>Reference SQL</h3><pre>{item.sql}</pre>
        </details>
      })}
    </section>
  </div>
}
