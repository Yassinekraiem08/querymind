import { useState, useEffect, useRef, lazy, Suspense } from 'react'
import { ArrowRight, ArrowUpRight, Boxes, CalendarDays, ChartNoAxesCombined, ChartColumn, CircleHelp, Database,
  Factory, Warehouse, Undo2, FileText, FlaskConical, Github, LayoutGrid, MapPin, Play, Search, Users, X, Compass, Sparkles, ListFilter, LoaderCircle, ClipboardCheck } from 'lucide-react'
import { dataset, extended } from '@/lib/dataset'
import { parseQuestion, questions, extendedQuestions, type Question } from '@/lib/questions'
import { examplesAI, generateSql } from '@/lib/ask'
import { useSql } from '@/lib/store'
import Results from '@/components/Results'
import SqlEditor from '@/components/SqlEditor'
import Schema from '@/components/Schema'
import Experiment from '@/components/Experiment'

// Only advertise AI on deployments provisioned for live inference.
const aiEnabled = import.meta.env.VITE_ENABLE_ASK_AI === 'true'

const Benchmark = lazy(() => import('@/components/Benchmark'))
const Analytics = lazy(() => import('@/components/Analytics'))
const tabs = [
  { id: 'explore', title: 'Explore', icon: Compass },
  { id: 'analytics', title: 'Analytics', icon: ChartColumn },
  { id: 'experiment', title: 'Experiment', icon: FlaskConical },
  { id: 'schema', title: 'Schema', icon: Database },
  ...(extended ? [{ id: 'benchmark', title: 'Benchmark', icon: ClipboardCheck }] : []),
]
const [units, monthly, categories, customers, cities, lines] = questions
const expandedIcons = [ChartNoAxesCombined, Boxes, Factory, Undo2, Warehouse, Users]
const examples = extended ? extendedQuestions.map((q, i) => ({ q, icon: expandedIcons[i] })) : [
  { q: monthly, icon: ChartNoAxesCombined }, { q: units, icon: Boxes },
  { q: categories, icon: LayoutGrid }, { q: customers, icon: Users },
  { q: cities, icon: MapPin }, { q: lines, icon: FileText },
]
function DatasetPicker({ page }: { page: string }) {
  const hash = page === 'explore' ? '' : '#' + page
  return <div className="qm-picker" role="group" aria-label="Store size">
    <a href={'/' + hash} aria-current={extended ? 'true' : undefined} title="100,000 orders · 9 tables · 6.8 MB">100K orders</a>
    <a href={'/?dataset=sample' + (page === 'benchmark' ? '' : hash)} aria-current={!extended ? 'true' : undefined} title="5,000 orders · 4 tables">5K orders</a>
  </div>
}

const currentPage = () => tabs.find(tab => '#' + tab.id === location.hash)?.id ?? 'explore'

function Guide({ ask }: { ask: (text: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  return <>
    <button className="qm-guide" onClick={() => ref.current?.showModal()}><CircleHelp />Question guide</button>
    <dialog ref={ref} aria-label="Question guide">
      <header><h2>Question guide</h2><button aria-label="Close guide" onClick={() => ref.current?.close()}><X /></button></header>
      <p>Guided questions use SQL templates in your browser and default to completed orders.</p>
      {aiEnabled && <p>Ask AI uses NVIDIA Nemotron to draft SQL from a question and the store schema. Check the SQL before relying on an answer.</p>}
      <p>Try a year from {extended ? '2021 to 2025' : '2022 to 2024'}, a status (completed, pending or returned), or a top list of up to 50. {extended ? 'Promotional discounts are included in the checkout price.' : 'The data ends in September 2024.'}</p>
      {['Top 3 products by units sold in 2024', extended ? 'Return reasons in 2025' : 'How many pending orders in 2023?', 'Average order value', 'Total revenue in 2022',
        'Which category pairs occur together most often in ' + (extended ? '2025?' : '2023?'),
        'How many orders were first vs repeat purchases in ' + (extended ? '2025?' : '2023?')].map(text =>
        <button className="qm-suggestion" key={text} onClick={() => { ref.current?.close(); ask(text) }}>{text}<ArrowRight size={16} /></button>)}
      <p>To write a query yourself, choose Edit SQL. Run a single read-only SELECT, with up to 200 rows displayed.</p>
    </dialog>
  </>
}

export default function Index() {
  const [page, setPage] = useState(currentPage)
  const [text, setText] = useState(monthly.prompt)
  const [mode, setMode] = useState<'guided' | 'ai'>('guided')
  const [hint, setHint] = useState('')
  const [generating, setGenerating] = useState(false)
  const active = useRef<AbortController | null>(null)
  const ai = mode === 'ai'
  const [request, setRequest] = useState<{ question: Question | null, sql: string, run: number, aiPrompt?: string, repaired?: boolean }>({
    question: monthly, sql: monthly.sql, run: 0,
  })
  const { question, sql, run } = request
  const { data, error, isFetching, refetch } = useSql(sql, run, 200, page === 'explore')
  useEffect(() => {
    const navigate = () => {
      cancelAI()
      setPage(currentPage())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', navigate)
    return () => {
      window.removeEventListener('hashchange', navigate)
      active.current?.abort()
    }
  }, [])
  function cancelAI() {
    active.current?.abort()
    active.current = null
    setGenerating(false)
  }

  function ask(prompt: string) {
    cancelAI()
    setMode('guided')
    const q = parseQuestion(prompt, dataset)
    setText(prompt)
    setHint(q ? '' : aiEnabled ? 'This question needs more than a template.' :
      'Try a guided question like “Top 3 products in 2023” or edit the SQL below.')
    if (q) setRequest({ question: q, sql: q.sql, run: run + 1 })
  }

  function switchToAI(prompt: string) {
    cancelAI()
    setHint('')
    setMode('ai')
    setText(prompt)
  }

  async function runAI(prompt: string) {
    cancelAI()
    const controller = new AbortController()
    active.current = controller
    setGenerating(true)
    setText(prompt)
    setHint('')
    const timeout = window.setTimeout(() => controller.abort(), 22_000)
    try {
      const generated = await generateSql(prompt, controller.signal)
      if (active.current !== controller) return
      setRequest({ question: null, sql: generated.sql, repaired: generated.repaired, run: run + 1, aiPrompt: prompt })
    } catch (err) {
      if (active.current !== controller) return
      setHint(controller.signal.aborted ? 'AI took too long. Please try again.' :
        err instanceof Error && err.name !== 'TypeError' ? err.message : 'Connection lost. Try guided mode.')
    } finally {
      window.clearTimeout(timeout)
      if (active.current === controller) {
        active.current = null
        setGenerating(false)
      }
    }
  }

  function submit() {
    if (generating || !text.trim() || isFetching) return
    if (ai) void runAI(text.trim())
    else ask(text)
  }

  function custom(statement: string) {
    cancelAI()
    setMode('guided')
    setHint('')
    setText('')
    setRequest({ question: null, sql: statement, run: run + 1 })
    if (page !== 'explore') location.hash = 'explore'
  }
  return <div className="qm">
    <header className="qm-nav">
      <div className="qm-width">
        <a className="qm-logo" href="#explore"><img src="/favicon.svg" alt="" />QueryMind</a>
        <nav aria-label="Main">
          {tabs.map(({ id, title, icon: Icon }) =>
            <a key={id} href={'#' + id} aria-current={page === id ? 'page' : undefined}><Icon />{title}</a>)}
        </nav>
        <div className="qm-links">
          <DatasetPicker page={page} />
          <a href="https://github.com/Yassinekraiem08/nl-to-sql-analytics-system" target="_blank" rel="noreferrer" aria-label="View on GitHub"><Github /><b>GitHub</b><ArrowUpRight /></a>
        </div>
      </div>
    </header>
    <main className="qm-width">
      {page === 'analytics' ? <Suspense fallback={<p role="status">Loading analytics…</p>}><Analytics /></Suspense> :
       page === 'benchmark' ? <Suspense fallback={<p role="status">Loading benchmark…</p>}><Benchmark /></Suspense> :
       page === 'experiment' ? <Experiment /> : page === 'schema' ? <Schema preview={custom} /> : <>
        <div className="qm-heading">
          <div><h1>Sales explorer</h1>
            <p>{extended ? '100,000 synthetic orders · 20,000 customers · 1,000 products · 9 tables' : 'Explore 5,000 synthetic orders or switch to the five-year store.'}</p></div>
          <div className="qm-heading-side">
            <div className="qm-dates"><CalendarDays size={16} />{extended ? 'Jan 2021 – Dec 2025' : 'Jan 2022 – Sep 2024'}</div>
            {aiEnabled && <div className="qm-tabs qm-modes" role="group" aria-label="Question mode">
              <button aria-pressed={!ai} onClick={() => { if (ai) ask(monthly.prompt) }}><ListFilter />Guided</button>
              <button aria-pressed={ai} onClick={() => {
                if (!ai) switchToAI(text && text !== question?.prompt ? text : examplesAI[0].prompt)
              }}><Sparkles />Ask AI</button>
            </div>}
          </div>
        </div>
        <form className="qm-search" onSubmit={e => { e.preventDefault(); submit() }}>
          {ai ? <Sparkles aria-hidden size={22} /> : <Search aria-hidden size={22} />}
          <textarea rows={1} aria-label="Sales question" placeholder={ai ? 'Ask a question about the store' : 'Try “Monthly revenue for 2023”'} autoComplete="off" maxLength={240}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                submit()
              }
            }}
            value={text} onChange={e => { cancelAI(); setText(e.target.value); setHint('') }} />
          {generating ? <button className="qm-primary" type="button" key="cancel" onClick={cancelAI}>
            <LoaderCircle size={15} className="animate-spin" />Cancel
          </button> : <button className="qm-primary" key="submit" type="submit" disabled={!text.trim() || isFetching}>
            <Play size={15} fill="currentColor" />{ai ? 'Generate SQL' : 'Run query'}
          </button>}
        </form>
        {ai && <p className="qm-notice">NVIDIA logs the question and generated SQL for this free demo. Leave out private information. Your results stay in your browser.</p>}
        {hint && <p role="alert" className="qm-warning">{hint}{' '}
          {aiEnabled && !ai && <button onClick={() => switchToAI(text)}>Switch to Ask AI <ArrowRight /></button>}
          {' '}The previous result is unchanged.</p>}
        <div className="qm-options">
          {ai ? examplesAI.map(example =>
            <button key={example.title} aria-pressed={text === example.prompt} onClick={() => switchToAI(example.prompt)}>
              <Sparkles />{example.title}
            </button>) : examples.map(({ q, icon: Icon }) =>
            <button key={q.id} aria-pressed={q.sql === sql} onClick={() => ask(q.prompt)}><Icon />{q.title}</button>)}
          <Guide ask={ask} />
        </div>
        {generating ? <p className="qm-status" role="status">Writing SQL with NVIDIA Nemotron… Previous result below.</p> :
          request.aiPrompt && <p className="qm-status" role="status"><b>AI query{request.repaired ? ' · corrected once' : ''}</b> · {request.aiPrompt}</p>}
        <div className="qm-work">
          {data ? <Results key={'result-' + run} q={question} data={data} ai={!!request.aiPrompt} /> :
            <section className="qm-card qm-message" role="status">
              {error ? <><h2>Query couldn’t run</h2><p>{error.message}</p><button onClick={() => refetch()}>Try again</button></> : (extended && run === 0 ? 'Opening the 100,000-order store (6.8 MB)…' : 'Running query…')}
            </section>}
          <SqlEditor key={'editor-' + run} sql={sql} source={request.aiPrompt ? 'ai' : question ? 'guided' : 'custom'} busy={isFetching || generating} reset={() => ask(monthly.prompt)} onRun={custom} />
        </div>
        <a className="qm-banner" href="#experiment">
          <div className="qm-lab"><FlaskConical size={23} /></div>
          <div><h2>What makes a best seller?</h2>
            <p>{extended ? 'The top five match over five years, but differ in 24 of the 60 months.' : 'Only three products make the top five by both order lines and units sold.'}</p></div>
          <svg aria-hidden="true" viewBox="0 0 116 54">
            {[['#5748ec', 9, 9], ['#16a18b', 27, 45], ['#a28cf5', 45, 27]].map(([color, a, b]) =>
              <g key={color} stroke={String(color)} strokeWidth="2.5" fill="white">
                <path d={'M6 ' + a + ' C60 ' + a + ' 56 ' + b + ' 110 ' + b} fill="none" />
                <circle cx="6" cy={a} r="4" /><circle cx="110" cy={b} r="4" />
              </g>)}
          </svg>
          <span>View experiment <ArrowRight size={17} /></span>
        </a>
      </>}
    </main>
  </div>
}
