import { useState, type KeyboardEvent } from 'react'
import { CalendarDays, ChartNoAxesCombined, Table2 } from 'lucide-react'
import { extended } from '@/lib/dataset'
import { useSql } from '@/lib/store'
import { analyticsSql, bands, measures, periodFor, summarize, type Measure, type Period } from '@/lib/analytics'
import '@/analytics.css'

type Report = ReturnType<typeof summarize>
type View = { report: Report, period: Period, metric: Measure, table: boolean }
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const colors = ['#1a9a91', '#ebb14c', '#9686ee', '#5146df']
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 })
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
const amount = (m: Measure, n: number) => m === 'cents' ? money.format(n / 100) : number.format(n)
const short = (m: Measure, n: number) => m === 'cents' ? '$' + compact.format(n / 100) : compact.format(n)

// One tab stop per chart. Move within a row or column without wrapping at an edge.
function navigate(event: KeyboardEvent<HTMLDivElement>, columns: number) {
  const buttons = Array.from(event.currentTarget.querySelectorAll('button'))
  const k = buttons.indexOf(event.target as HTMLButtonElement)
  if (k < 0) return
  let next = k
  switch (event.key) {
    case 'ArrowLeft': if (k % columns) next--; break
    case 'ArrowRight': if (k % columns !== columns - 1) next++; break
    case 'ArrowUp': next -= columns; break
    case 'ArrowDown': next += columns; break
    case 'Home': next = 0; break
    case 'End': next = buttons.length - 1; break
    default: return
  }
  event.preventDefault()
  buttons[next]?.focus()
}

function Change({ now, before }: { now: number, before: number }) {
  if (!before) return <span>—</span>
  const delta = (now / before - 1) * 100
  return <span className={'qa-change' + (delta < 0 ? ' qa-down' : '')}>
    {delta > 0 && '+'}{delta.toFixed(1)}%
  </span>
}

function Metrics({ report, period, metric, pick }: Omit<View, 'table'> & { pick: (m: Measure) => void }) {
  return <div className="qa-metrics" role="group" aria-label="Chart metric">
    {(Object.keys(measures) as Measure[]).map(key => {
      const values = report.series.map(row => row[key])
      const min = Math.min(...values)
      const spread = Math.max(...values) - min || 1
      return <button key={key} className="qm-card" onClick={() => pick(key)}
        aria-pressed={key === metric} aria-label={measures[key] + ' ' + amount(key, report.total[key])}>
        <span>{measures[key]}</span>
        <strong>{amount(key, report.total[key])}</strong>
        <small>{report.priorTotal ?
          <><Change now={report.total[key]} before={report.priorTotal[key]} /> vs. {period.prior}</> :
          'First year'}</small>
        <svg viewBox="0 0 104 42" aria-hidden="true">
          <polyline fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round"
            points={values.map((v, i) => (2 + i * 100 / (values.length - 1)) + ',' + (39 - (v - min) * 36 / spread)).join(' ')} />
        </svg>
      </button>
    })}
  </div>
}

function Monthly({ report, period, metric, table }: View) {
  const { series, previous } = report
  const [focus, setFocus] = useState<number | null>(null)
  const selected = focus ?? series.reduce((peak, row, i) => row[metric] > series[peak][metric] ? i : peak, 0)
  const peak = Math.max(...[...series, ...(previous ?? [])].map(row => row[metric]))
  const step = 10 ** Math.floor(Math.log10(peak / 4))
  const max = 4 * step * Math.ceil(peak / (4 * step))
  const pct = (value: number) => (value * 100 / max) + '%'
  return <section className="qm-card qa-month">
    <header>
      <h2>{measures[metric]} by month</h2>
      <div className="qa-key"><span>{period.year}</span>{previous && <span>{period.prior}</span>}</div>
    </header>
    {table ? <div className="qm-scroll" tabIndex={0}>
      <table aria-label="Monthly comparison">
        <thead><tr><th>Month</th><th>{period.year}</th>{previous && <><th>{period.prior}</th><th>Change</th></>}</tr></thead>
        <tbody>{series.map((row, i) => <tr key={i}>
          <td>{months[i]}</td><td>{amount(metric, row[metric])}</td>
          {previous && <><td>{amount(metric, previous[i][metric])}</td>
            <td><Change now={row[metric]} before={previous[i][metric]} /></td></>}
        </tr>)}</tbody>
      </table>
    </div> : <>
      <div className="qa-plot" role="group" aria-label="Monthly totals. Use arrow keys to compare months."
        onKeyDown={event => navigate(event, series.length)}>
        {[0, 1, 2, 3, 4].map(i => <span key={i} style={{ bottom: (i * 25) + '%' }}>
          <i>{short(metric, max * i / 4)}</i>
        </span>)}
        {series.map((row, i) => <button key={i} aria-pressed={i === selected} tabIndex={i === selected ? 0 : -1}
          aria-label={months[i] + ' ' + period.year + ' ' + amount(metric, row[metric])}
          onFocus={() => setFocus(i)} onMouseEnter={() => setFocus(i)} onClick={() => setFocus(i)}>
          <i style={{ height: pct(row[metric]) }} />
          {previous && <i style={{ height: pct(previous[i][metric]) }} />}
          <span>{months[i]}</span>
        </button>)}
      </div>
      <footer aria-live="polite">
        <span>{focus === null && 'Peak · '}{months[selected]} {period.year} <b>{amount(metric, series[selected][metric])}</b></span>
        {previous && <span>{period.prior} <b>{amount(metric, previous[selected][metric])}</b>
          <Change now={series[selected][metric]} before={previous[selected][metric]} /></span>}
      </footer>
    </>}
  </section>
}

function Breakdown({ report, metric, table }: View) {
  const [selected, setSelected] = useState<number | null>(null)
  const total = report.total[metric]
  const share = (i: number) => report.mix[i][metric] / total * 100
  const percentage = (i: number) => share(i).toFixed(1) + '%'
  return <section className="qm-card qa-mix">
    <header><h2>{measures[metric]} by order value</h2></header>
    {table ? <div className="qm-scroll" tabIndex={0}>
      <table aria-label="Order value breakdown">
        <thead><tr><th>Order value</th><th>{measures[metric]}</th><th>Share</th></tr></thead>
        <tbody>{bands.map((label, i) => <tr key={label}>
          <td>{label}</td><td>{amount(metric, report.mix[i][metric])}</td><td>{percentage(i)}</td>
        </tr>)}</tbody>
      </table>
    </div> : <div className="qa-split">
      <div className="qa-ring">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          {bands.map((label, i) => <circle key={label} cx="50" cy="50" r="41" fill="none"
            stroke={colors[i]} strokeWidth={selected === i ? 14 : 11} pathLength="100"
            strokeDasharray={Math.max(0, share(i) - .6) + ' 100'}
            strokeDashoffset={-bands.slice(0, i).reduce((s, _, j) => s + share(j), 0)}
            transform="rotate(-90 50 50)" opacity={selected === null || selected === i ? 1 : .38}
            onClick={() => setSelected(selected === i ? null : i)} />)}
        </svg>
        <div><b>{selected === null ? short(metric, total) : percentage(selected)}</b>
          <span>{selected === null ? measures[metric] : bands[selected]}</span></div>
      </div>
      <div className="qa-legend" role="group" aria-label="Order value range">
        {bands.map((label, i) => <button key={label} aria-pressed={selected === i}
          onClick={() => setSelected(selected === i ? null : i)}>
          <i style={{ background: colors[i] }} />{label}<b>{percentage(i)}</b>
        </button>)}
      </div>
    </div>}
    <footer aria-live="polite">{selected === null || table ?
      <span>Average order value <b>{money.format(report.total.cents / report.total.orders / 100)}</b></span> :
      <span>{bands[selected]} · {measures[metric]} <b>{amount(metric, report.mix[selected][metric])}</b></span>}
    </footer>
  </section>
}

const ramp = ['#efeffc', '#dddbff', '#c3bffd', '#a59bf7', '#8173ef', '#5b4ad8', '#3d2e9c']
function Heatmap({ report, metric, table }: View) {
  const { series } = report
  const [active, setActive] = useState<number | null>(null)
  const values = weekdays.flatMap((_, d) => series.map(row => row.weekdays[d][metric] / row.weekdays[d].days))
  const min = Math.min(...values)
  const max = Math.max(...values)
  const index = active ?? values.indexOf(max)
  const month = index % series.length
  const day = Math.floor(index / series.length)
  const title = metric === 'units' ? 'units sold' : measures[metric].toLowerCase()
  return <section className="qm-card qa-calendar">
    <header><h2>Average daily {title}</h2>
      {!table && <div className="qa-key">{short(metric, min)}<div>{ramp.map(color => <i key={color} style={{ background: color }} />)}</div>{short(metric, max)}</div>}
    </header>
    {table ? <div className="qm-scroll" tabIndex={0}>
      <table aria-label="Daily averages by weekday and month">
        <thead><tr><th>Month</th>{weekdays.map(d => <th key={d}>{d.slice(0, 3)}</th>)}</tr></thead>
        <tbody>{series.map((row, i) => <tr key={i}>
          <td>{months[i]}</td>{row.weekdays.map((d, j) => <td key={j}>{amount(metric, d[metric] / d.days)}</td>)}
        </tr>)}</tbody>
      </table>
    </div> : <>
      <div className="qa-grid" role="group" aria-label="Daily averages. Use arrow keys to compare months and weekdays."
        onKeyDown={event => navigate(event, series.length)}
        style={{ gridTemplateColumns: 'auto repeat(' + series.length + ',minmax(0,1fr))' }}>
        <span />{series.map((_, i) => <span key={i}>{months[i]}</span>)}
        {weekdays.map((label, d) => <div key={label}>
          <span>{label.slice(0, 3)}</span>{series.map((_, i) => {
            const j = d * series.length + i
            const color = Math.round((values[j] - min) / (max - min || 1) * (ramp.length - 1))
            return <button key={j} aria-pressed={j === index} tabIndex={j === index ? 0 : -1}
              onFocus={() => setActive(j)} onMouseEnter={() => setActive(j)} onClick={() => setActive(j)}
              aria-label={label + ' in ' + months[i] + ' ' + amount(metric, values[j])}
              style={{ background: ramp[color] }} />
          })}
        </div>)}
      </div>
      <footer aria-live="polite"><span>{active === null && 'Highest · '}{weekdays[day].slice(0, 3)} in {months[month]}
        <b>{amount(metric, values[index])}</b></span>
        <span>{amount(metric, series[month].weekdays[day][metric])} over {series[month].weekdays[day].days} {weekdays[day]}s</span>
      </footer>
    </>}
  </section>
}

export default function Analytics() {
  const [year, setYear] = useState(extended ? 2025 : 2024)
  const [metric, setMetric] = useState<Measure>('cents')
  const [table, setTable] = useState(false)
  const period = periodFor(extended, year)
  const sql = analyticsSql(period)
  const { data, error, refetch } = useSql(sql, 0, 1000)
  const report = data && !data.truncated ? summarize(data.rows, period) : null
  const label = period.months === 9 ? 'Jan–Sep ' : ''
  return <div className="qa">
    <div className="qm-heading">
      <div><h1>Store analytics</h1>
        <p>Completed orders · {label}{year}{period.prior ? ' vs. ' + label + period.prior : ' · First year of data'}</p>
      </div>
      <div className="qa-tools">
        <div className="qm-tabs" role="group" aria-label="Analytics display">
          <button onClick={() => setTable(false)} aria-pressed={!table}><ChartNoAxesCombined />Charts</button>
          <button onClick={() => setTable(true)} aria-pressed={table}><Table2 />Tables</button>
        </div>
        <label className="qm-month"><CalendarDays size={16} />
          <select aria-label="Analytics year" value={year} onChange={e => setYear(Number(e.target.value))}>
            {period.years.map(y => <option key={y}>{y}</option>)}
          </select>
        </label>
      </div>
    </div>
    {report ? <>
      <Metrics report={report} period={period} metric={metric} pick={setMetric} />
      <div className="qa-panels" key={metric + year}>
        <Monthly {...{ report, period, metric, table }} />
        <Breakdown {...{ report, period, metric, table }} />
        <Heatmap {...{ report, period, metric, table }} />
      </div>
    </> : <div className="qm-card qm-message" role="status">
      {error || data?.truncated ?
        <button onClick={() => refetch()}>{error?.message ?? 'Incomplete result.'} Retry</button> :
        'Calculating sales for ' + year + '…'}
    </div>}
    <details className="qa-method">
      <summary>Inspect SQL and calculations</summary>
      <p>Each completed order counts once on its order date. The query totals the units and sales in cents for each order, then groups orders into four value ranges, starting at $0, $100, $200 and $400. Weekdays run from Monday (0) to Sunday (6). Each average includes every matching calendar day, even days with no sales.</p>
      <pre tabIndex={0}>{sql}</pre>
    </details>
  </div>
}
