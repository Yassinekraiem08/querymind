import { useState } from 'react'
import { ChartNoAxesCombined, Download, Table2, Check, TrendingUp } from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Question } from '@/lib/questions'
import type { Result, Cell } from '@/lib/query'

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 8 })
const month = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })
const monthName = (key: string) => month.format(new Date(key + '-01T00:00Z'))
const format = (value: number, q: Question) => (q.format === 'currency' ? money : number).format(value)

function download(data: Result, name: string) {
  const escape = (v: Cell) => {
    const text = String(v ?? '').replace(/"/g, '""')
    return '"' + (typeof v === 'string' && /^[\s]*[=+@-]/.test(v) ? "'" : '') + text + '"'
  }
  const csv = [data.columns, ...data.rows].map(row => row.map(escape).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'querymind-' + name + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function Revenue({ rows, q }: { rows: Cell[][], q: Question }) {
  const points = rows.map(([key, value]) => ({ name: monthName(String(key)), value: Number(value) }))
  const total = points.reduce((sum, point) => sum + point.value, 0)
  const peak = points.reduce((best, point) => point.value > best.value ? point : best)
  return <>
    <div className="qm-stat">
      <div><span>Total {q.metric.toLowerCase()}</span><strong>{format(total, q)}</strong></div>
      <div className="qm-peak"><span><TrendingUp size={15} /> Peak month</span><b>{peak.name} · {format(peak.value, q)}</b></div>
    </div>
    <div className="qm-plot">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart data={points} margin={{ top: 10, left: 0, right: 14, bottom: 0 }} accessibilityLayer>
          <defs>
            <linearGradient id="qm-area" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#6556ff" stopOpacity=".28" />
              <stop offset="100%" stopColor="#6556ff" stopOpacity=".015" />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="#e4e6ef" strokeDasharray="3 4" />
          <XAxis dataKey="name" tickLine={false} axisLine={false} tickMargin={10} minTickGap={28} interval="preserveStartEnd" />
          <YAxis domain={['auto', 'auto']} width={peak.value >= 100000 ? 52 : 48} axisLine={false} tickLine={false} tickFormatter={v => '$' + +(v / 1000).toFixed(1) + 'k'} />
          <Tooltip cursor={{ stroke: '#8a82ff', strokeDasharray: '4 4' }} formatter={v => [money.format(Number(v)), q.metric]}
            contentStyle={{ borderRadius: 10, border: '1px solid #e2e4ee', fontSize: 13, color: '#161930' }} />
          <Area dataKey="value" type="monotone" stroke="#5949f5" fill="url(#qm-area)" strokeWidth={2.6}
            activeDot={{ r: 5, fill: '#5949f5', strokeWidth: 2 }} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  </>
}

function Graphic({ q, data }: { q: Question, data: Result }) {
  if (q.chart === 'line') return <Revenue q={q} rows={data.rows} />
  if (q.chart === 'number') return <div className="qm-scalar">
    <span>{q.metric}</span>
    <strong>{data.rows[0][1] === null ? 'No matching sales' : format(Number(data.rows[0][1]), q)}</strong>
    <p>{q.description}</p>
  </div>
  return <Bars data={data} label={q.label} metric={q.metric} display={v => format(v, q)} />
}

function Bars({ data, label, metric, display }: {
  data: Result, label: string, metric: string, display: (value: number) => string
}) {
  const max = Math.max(0, ...data.rows.map(r => Number(r[1]))) || 1
  return <div className="qm-bars">
    <div><span>{label}</span><span>{metric}</span></div>
    {data.rows.map(([label, value], i) => <div key={i}>
      <span>{label}</span>
      <div><b style={{ width: (100 * Number(value) / max) + '%' }} /></div>
      <strong>{display(Number(value))}</strong>
    </div>)}
  </div>
}

function columnName(name: string) {
  return name.replace(/_/g, ' ').replace(/^./, first => first.toUpperCase())
}

export default function Results({ q, data, ai = false }: { q: Question | null, data: Result, ai?: boolean }) {
  const single = ai && data.columns.length === 1 && data.rows.length === 1 && typeof data.rows[0][0] === 'number'
  const bars = ai && data.columns.length === 2 && data.rows.length > 1 && data.rows.length <= 20 &&
    data.rows.every(([label, value]) => typeof label === 'string' && label.length <= 28 &&
      typeof value === 'number' && Number.isFinite(value) && value >= 0)
  const graphic = !!q || single || bars
  const [table, setTable] = useState(!graphic)
  const count = data.rows.length
  return <section className="qm-card qm-results" aria-label="Query results">
    <header>
      <h2>{q?.title ?? 'Query results'}</h2>
      <div className="qm-actions">
        {graphic && <div className="qm-tabs">
          <button aria-pressed={!table} onClick={() => setTable(false)}><ChartNoAxesCombined />{single ? 'Value' : 'Chart'}</button>
          <button aria-pressed={table} onClick={() => setTable(true)}><Table2 />Table</button>
        </div>}
        <button onClick={() => download(data, q?.id ?? 'results')} className="qm-icon" title="Download CSV" aria-label="Download CSV"><Download /></button>
      </div>
    </header>
    <div className="qm-body">
      {!count ? <p className="qm-message">No rows matched this query.</p> :
        !table && single ? <div className="qm-scalar">
          <span>{columnName(data.columns[0])}</span>
          <strong>{Number(data.rows[0][0]).toLocaleString('en-US', { maximumFractionDigits: 10 })}</strong>
        </div> :
        !table && bars ? <Bars data={data} label={columnName(data.columns[0])} metric={columnName(data.columns[1])} display={v => number.format(v)} /> :
        !table && q ? <Graphic q={q} data={data} /> :
        <div className="qm-scroll" tabIndex={0}>
          <table><thead><tr>{data.columns.map((column, i) => <th key={i}>{column}</th>)}</tr></thead>
            <tbody>{data.rows.map((row, i) => <tr key={i}>{row.map((v, j) =>
              <td key={j}>{v === null ? 'NULL' : q && j === 1 ? format(Number(v), q) : String(v)}</td>)}</tr>)}</tbody>
          </table>
        </div>}
    </div>
    <footer aria-live="polite">
      <span><Check size={15} />{data.truncated ? 'First 200 rows' : count + (count === 1 ? ' row' : ' rows')} · {data.ms.toFixed(1)} ms</span>
      <span title={q?.description}>{q ? q.description.split('.')[0] : 'Read-only SQL'}</span>
    </footer>
  </section>
}
