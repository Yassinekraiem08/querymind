import { extended } from '@/lib/dataset'
import { ArrowRight, KeyRound, Table2 } from 'lucide-react'
import { useSql } from '@/lib/store'

const tables = ['orders', 'order_items', 'products', 'users']
if (extended) tables.push('suppliers', 'warehouses', 'inventory', 'promotions', 'returns')
const schemaSql = tables.map(table => `SELECT '${table}' AS tbl, c.name, c.type,
  (SELECT COUNT(*) FROM ${table}) AS n, f."table", c.pk
  FROM pragma_table_info('${table}') c
  LEFT JOIN pragma_foreign_key_list('${table}') f ON c.name = f."from"`
).join(' UNION ALL ')

export default function Schema({ preview }: { preview: (sql: string) => void }) {
  const { data, error, refetch } = useSql(schemaSql)
  return <>
    <div className="qm-heading">
      <div><h1>Database schema</h1>
        <p>{extended ? 'Nine tables · 20,000 customers · 1,000 products.' : 'Four tables of synthetic store data.'} Preview any table, then edit its SQL in the explorer.</p></div>
    </div>
    {!data && <p role="status">{error ? <button onClick={() => refetch()}>{error.message} Retry</button> : 'Reading schema…'}</p>}
    <div className="qm-schema">
      {data && tables.map(table => {
        const rows = data.rows.filter(r => r[0] === table)
        return <section className="qm-card" key={table}>
          <header><h2><Table2 size={18} />{table}</h2><span>{Number(rows[0][3]).toLocaleString('en-US')} rows</span></header>
          <ul>{rows.map(([, column, type, , foreign, primary]) =>
            <li key={String(column)}><code>{column}</code>{!!primary && <KeyRound size={14} aria-label="Primary key" />}
              {foreign && <small>→ {foreign}.id</small>}<span>{type}</span>
            </li>)}</ul>
          <footer><button onClick={() => preview('SELECT *\nFROM ' + table + '\nLIMIT 10;')}>Preview {table}<ArrowRight size={15} /></button></footer>
        </section>
      })}
    </div>
  </>
}
