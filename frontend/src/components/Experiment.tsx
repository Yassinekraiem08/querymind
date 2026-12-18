import { useState } from 'react'
import { ArrowUpRight, CalendarDays } from 'lucide-react'
import { extended } from '@/lib/dataset'
import { compare, extendedMonths, months, rankingSql } from '@/lib/ranking'
import { useSql } from '@/lib/store'

const colors = ['#584ae6', '#0d9488', '#d47722', '#b550b8', '#2573cb']
const periods = extended ? extendedMonths : months
const repo = 'https://github.com/Yassinekraiem08/nl-to-sql-analytics-system/blob/main/'

function Comparison({ result, month }: { result: ReturnType<typeof compare>, month: string }) {
  const [showAll, setShowAll] = useState(false)
  const { lines, units, shared, moved, tied, focus, unitRank } = result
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
            const end = 30 + 60 * (unitRank(p) - 1)
            return <path key={p.name} d={'M0 ' + start + ' C 42 ' + start + ' 58 ' + end + ' 100 ' + end}
              stroke={colors[i]} fill="none" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
          })}
        </svg>
        {side('units', units)}
      </div>
      <p className="qm-finding">
        <b>{focus.name}</b> ranks <b>#{lines.indexOf(focus) + 1}</b> by lines and <b>#{unitRank(focus)}</b> by units.
        {' '}Shoppers bought {focus.units} units across {focus.lines} order lines.
        {tied && ' At least one ranking has a tie at fifth place.'}
      </p>
      <details onToggle={event => setShowAll(event.currentTarget.open)}>
        <summary>Compare all {lines.length} products</summary>
        {showAll && <div className="qm-scroll" tabIndex={0}>
          <table>
            <thead><tr><th>Product</th><th>Lines</th><th>Line rank</th><th>Units</th><th>Unit rank</th></tr></thead>
            <tbody>{lines.map((p, i) => <tr key={p.name}><td>{p.name}</td><td>{p.lines}</td><td>{i + 1}</td><td>{p.units}</td><td>{unitRank(p)}</td></tr>)}</tbody>
          </table>
        </div>}
      </details>
      <details>
        <summary>Inspect the SQL and ranking method</summary>
        <pre>{rankingSql(month, extended)}</pre>
        <p>Sort the same result twice from highest to lowest, once by lines and once by units. Break ties by product name and then by ID. Only products in completed orders count.</p>
      </details>
    </section>
    <section className="qm-notes">
      <h2>What happened across {periods.length} months?</h2>
      {extended ?
        <p>The same five products led both rankings over five years. Month by month, the top five differed in 24 months and the winner changed in 22. Five months had a tie at fifth place. Among the remaining 55 months, the top five differed in 20.</p> :
        <p>Using the same synthetic orders, the top five differed in 31 months. Ties at fifth place affected 27 months. Among the six months without a cutoff tie, the lists still differed five times.</p>}
      <a href={repo + (extended ? 'frontend/tests/ranking.test.mjs' : 'docs/ranking-experiment.md')} target="_blank" rel="noreferrer">
        {extended ? 'See how the 60 monthly results were checked' : 'Read the experiment and reproduce it'} <ArrowUpRight size={16} />
      </a>
    </section>
  </>
}

export default function Experiment() {
  const [month, setMonth] = useState('')
  const { data, error, refetch } = useSql(rankingSql(month, extended), 0, extended ? 1000 : 200)
  return <div className="qm-experiment">
    <div className="qm-heading">
      <div>
        <h1>What makes a best seller?</h1>
        <p>One order line for four speakers counts as four units sold. {extended ?
          'Try December 2025 to see a different winner.' : 'See how that changes the top five.'}</p>
      </div>
      <label className="qm-month"><CalendarDays size={17} />
        <select value={month} onChange={e => setMonth(e.target.value)} aria-label="Experiment month">
          <option value="">All {periods.length} months</option>
          {periods.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
        </select>
      </label>
    </div>
    {data ? data.truncated || data.rows.length < 5 ?
      <p role="alert">The query returned an incomplete ranking. Choose another month.</p> :
      <Comparison key={month} result={compare(data.rows)} month={month} /> :
      <p role="status">{error ? <button onClick={() => refetch()}>{error.message} Retry</button> : 'Ranking products…'}</p>}
  </div>
}
