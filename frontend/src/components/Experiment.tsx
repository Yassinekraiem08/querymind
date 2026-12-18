import { useState } from 'react'
import { ArrowUpRight, CalendarDays } from 'lucide-react'
import { compare, months, rankingSql } from '@/lib/ranking'
import { useSql } from '@/lib/store'

const colors = ['#584ae6', '#0d9488', '#d47722', '#b550b8', '#2573cb']

function Comparison({ result, month }: { result: ReturnType<typeof compare>, month: string }) {
  const { lines, units, shared, moved, tied } = result
  const focus = lines.slice(0, 5).find(p => units.indexOf(p) >= 5)
    ?? lines.slice(0, 5).find((p, i) => units.indexOf(p) !== i)
    ?? lines[0]
  const side = (metric: 'lines' | 'units', products: typeof lines) =>
    <div className="qm-ranklist">
      <h3>{metric === 'lines' ? 'Order lines' : 'Units sold'}<code>{metric === 'lines' ? 'COUNT(*)' : 'SUM(quantity)'}</code></h3>
      <ol>{products.slice(0, 5).map((p, index) =>
        <li key={p.name} style={{ borderColor: colors[shared.indexOf(p)] ?? '#d8dce7' }}>
          <span>{index + 1}</span>
          <b>{p.name}</b>
          <strong>{p[metric]}</strong>
        </li>)}</ol>
    </div>
  return <>
    <section className="qm-card qm-comparison">
      <div className="qm-summary">
        <h2>{shared.length} of 5 products appear in both lists</h2>
        <span>{moved} of {lines.length} products changed rank</span>
      </div>
      <div className="qm-ranks">
        {side('lines', lines)}
        <svg aria-hidden="true" viewBox="0 0 100 300" preserveAspectRatio="none">
          {shared.map((p, i) => {
            const start = 30 + 60 * lines.indexOf(p)
            const end = 30 + 60 * units.indexOf(p)
            return <path key={p.name} d={'M0 ' + start + ' C 42 ' + start + ' 58 ' + end + ' 100 ' + end}
              stroke={colors[i]} fill="none" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
          })}
        </svg>
        {side('units', units)}
      </div>
      <p className="qm-finding">
        <b>{focus.name}</b> ranks <b>#{lines.indexOf(focus) + 1}</b> by lines and <b>#{units.indexOf(focus) + 1}</b> by units.
        {' '}Shoppers bought {focus.units} units across {focus.lines} order lines.
        {tied && ' At least one ranking has a tie at fifth place.'}
      </p>
      <details>
        <summary>Compare all {lines.length} products</summary>
        <div className="qm-scroll">
          <table>
            <thead><tr><th>Product</th><th>Lines</th><th>Line rank</th><th>Units</th><th>Unit rank</th></tr></thead>
            <tbody>{lines.map((p, i) => <tr key={p.name}><td>{p.name}</td><td>{p.lines}</td><td>{i + 1}</td><td>{p.units}</td><td>{units.indexOf(p) + 1}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
      <details>
        <summary>Inspect the SQL and ranking method</summary>
        <pre>{rankingSql(month)}</pre>
        <p>Sort the same result twice from highest to lowest, once by lines and once by units. Break ties by product name and then by ID. Only products in completed orders count.</p>
      </details>
    </section>
    <section className="qm-notes">
      <h2>What happened across 33 months?</h2>
      <p>Using the same synthetic orders, the top five differed in 31 months. Ties at fifth place affected 27 months. Among the six months without a cutoff tie, the lists still differed five times.</p>
      <a href="https://github.com/Yassinekraiem08/nl-to-sql-analytics-system/blob/main/docs/ranking-experiment.md" target="_blank" rel="noreferrer">
        Read the experiment and reproduce it <ArrowUpRight size={16} />
      </a>
    </section>
  </>
}

export default function Experiment() {
  const [month, setMonth] = useState('')
  const { data, error, refetch } = useSql(rankingSql(month))
  return <div className="qm-experiment">
    <div className="qm-heading">
      <div>
        <h1>What makes a best seller?</h1>
        <p>One order line for four speakers counts as four units sold. See how that changes the top five.</p>
      </div>
      <label className="qm-month"><CalendarDays size={17} />
        <select value={month} onChange={e => setMonth(e.target.value)} aria-label="Experiment month">
          <option value="">All 33 months</option>
          {months.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
        </select>
      </label>
    </div>
    {data ? <Comparison result={compare(data.rows)} month={month} /> :
      <p role="status">{error ? <button onClick={() => refetch()}>{error.message} Retry</button> : 'Ranking products…'}</p>}
  </div>
}
