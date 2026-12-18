import { useState, useEffect, useRef } from 'react'
import { ArrowRight, ArrowUpRight, Boxes, CalendarDays, ChartNoAxesCombined, CircleHelp, Database,
  FileText, FlaskConical, Github, LayoutGrid, MapPin, Play, Search, Users, X, Compass } from 'lucide-react'
import { parseQuestion, questions, type Question } from '@/lib/questions'
import { useSql } from '@/lib/store'
import Results from '@/components/Results'
import SqlEditor from '@/components/SqlEditor'
import Schema from '@/components/Schema'
import Experiment from '@/components/Experiment'

const tabs = [
  { id: 'explore', title: 'Explore', icon: Compass },
  { id: 'experiment', title: 'Experiment', icon: FlaskConical },
  { id: 'schema', title: 'Schema', icon: Database },
]
const [units, monthly, categories, customers, cities, lines] = questions
const examples = [
  { q: monthly, icon: ChartNoAxesCombined }, { q: units, icon: Boxes },
  { q: categories, icon: LayoutGrid }, { q: customers, icon: Users },
  { q: cities, icon: MapPin }, { q: lines, icon: FileText },
]
const currentPage = () => tabs.find(tab => '#' + tab.id === location.hash)?.id ?? 'explore'

function Guide({ ask }: { ask: (text: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  return <>
    <button className="qm-guide" onClick={() => ref.current?.showModal()}><CircleHelp />Question guide</button>
    <dialog ref={ref} aria-label="Question guide">
      <header><h2>Question guide</h2><button aria-label="Close guide" onClick={() => ref.current?.close()}><X /></button></header>
      <p>Each supported phrase maps to a SQL template. The public demo runs SQLite in this browser without a language model. It starts with completed orders.</p>
      <p>Try a year from 2022 to 2024, a status (completed, pending or returned), or a top list of up to 50. The data ends in September 2024.</p>
      {['Top 3 products by units sold in 2024', 'How many pending orders in 2023?', 'Average order value', 'Total revenue in 2022'].map(text =>
        <button className="qm-suggestion" key={text} onClick={() => { ref.current?.close(); ask(text) }}>{text}<ArrowRight size={16} /></button>)}
      <p>For other questions, choose Edit SQL. Run a single read-only SELECT, with up to 200 rows displayed.</p>
    </dialog>
  </>
}

export default function Index() {
  const [page, setPage] = useState(currentPage)
  const [text, setText] = useState(monthly.prompt)
  const [hint, setHint] = useState(false)
  const [request, setRequest] = useState<{ question: Question | null, sql: string, run: number }>({
    question: monthly, sql: monthly.sql, run: 0,
  })
  const { question, sql, run } = request
  const { data, error, isFetching, refetch } = useSql(sql, run)
  useEffect(() => {
    const navigate = () => {
      setPage(currentPage())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  function ask(prompt: string) {
    const q = parseQuestion(prompt)
    setText(prompt)
    setHint(!q)
    if (q) setRequest({ question: q, sql: q.sql, run: run + 1 })
  }
  function custom(statement: string) {
    setHint(false)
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
          <span><i />Browser SQLite</span>
          <a href="https://github.com/Yassinekraiem08/nl-to-sql-analytics-system" target="_blank" rel="noreferrer" aria-label="View on GitHub"><Github />GitHub<ArrowUpRight /></a>
        </div>
      </div>
    </header>
    <main className="qm-width">
      {page === 'experiment' ? <Experiment /> : page === 'schema' ? <Schema preview={custom} /> : <>
        <div className="qm-heading">
          <div><h1>Sales explorer</h1>
            <p>Ask a guided question or write SQL to explore 5,000 synthetic orders.</p></div>
          <div className="qm-dates"><CalendarDays size={16} />Jan 2022 – Sep 2024</div>
        </div>
        <form className="qm-search" onSubmit={e => { e.preventDefault(); ask(text) }}>
          <Search aria-hidden size={22} />
          <textarea rows={1} aria-label="Sales question" placeholder="Try “Monthly revenue for 2023”" autoComplete="off" maxLength={240}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                if (text.trim() && !isFetching) ask(text)
              }
            }}
            value={text} onChange={e => { setText(e.target.value); setHint(false) }} />
          <button className="qm-primary" type="submit" disabled={!text.trim() || isFetching}><Play size={15} fill="currentColor" />Run query</button>
        </form>
        {hint && <p role="alert" className="qm-warning">That question didn’t match a template. Try “Top 3 products in 2023” or edit the SQL below. The last result is still shown.</p>}
        <div className="qm-options">
          {examples.map(({ q, icon: Icon }) =>
            <button key={q.id} aria-pressed={q.sql === sql} onClick={() => ask(q.prompt)}><Icon />{q.title}</button>)}
          <Guide ask={ask} />
        </div>
        <div className="qm-work">
          {data ? <Results key={'result-' + run} q={question} data={data} /> :
            <section className="qm-card qm-message" role="status">
              {error ? <><h2>Query couldn’t run</h2><p>{error.message}</p><button onClick={() => refetch()}>Try again</button></> : 'Running query…'}
            </section>}
          <SqlEditor key={'editor-' + run} sql={sql} custom={!question} busy={isFetching} reset={() => ask(monthly.prompt)} onRun={custom} />
        </div>
        <a className="qm-banner" href="#experiment">
          <div className="qm-lab"><FlaskConical size={23} /></div>
          <div><h2>What makes a best seller?</h2>
            <p>Only three products make the top five by both order lines and units sold.</p></div>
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
