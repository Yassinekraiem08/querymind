import { useState } from 'react'
import { Check, Code2, Copy, Pencil, Play, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'

function syntax(sql: string) {
  const tokens = /('[^']*'|\b(?:SELECT|AS|WHERE|FROM|JOIN|ON|GROUP BY|ORDER BY|LIMIT|DESC|ASC|AND|COUNT|SUM|ROUND|AVG|strftime|WITH|BY|DISTINCT)\b|\b\d+\b)/gi
  return sql.split('\n').map((line, index) => <span className="qm-line" key={index}>
    <i>{index + 1}</i>
    <span>{line.split(tokens).map((t, j) => j % 2 ?
      <b key={j} className={/^['\d]/.test(t) ? 'literal' : /^(COUNT|SUM|ROUND|AVG|strftime)$/i.test(t) ? 'func' : ''}>{t}</b> : t)}</span>
  </span>)
}

type Props = { sql: string, reset: () => void, onRun: (sql: string) => void, busy: boolean, source: 'guided' | 'ai' | 'custom' }

export default function SqlEditor({ sql, reset, onRun, busy, source }: Props) {
  const [draft, setDraft] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(draft ?? sql)
      setCopied(true)
      setTimeout(() => setCopied(false), 1700)
    } catch {
      toast.error('Select the SQL and copy it manually.')
    }
  }
  const submit = () => {
    if (!draft?.trim() || busy) return
    setDraft(null)
    onRun(draft)
  }
  return <section className="qm-code qm-card" aria-label="SQL editor">
    <header>
      <h2><Code2 size={20} /> {source === 'custom' ? 'Custom SQL' : source === 'ai' ? 'AI-generated SQL' : 'Guided SQL'}</h2>
      <button className="qm-copy" onClick={copy} aria-label="Copy SQL">
        {copied ? <Check /> : <Copy />} {copied ? 'Copied' : 'Copy'}
      </button>
    </header>
    {draft !== null ?
      <textarea value={draft} aria-label="Edit SQL" autoFocus spellCheck={false}
        onChange={e => setDraft(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Escape') setDraft(null)
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') submit()
        }} /> :
      <pre tabIndex={0}><code>{syntax(sql)}</code></pre>}
    <footer>
      {draft !== null ? <>
        <button onClick={() => setDraft(null)}>Cancel</button>
        <button className="qm-edit" disabled={!draft.trim() || busy} onClick={submit}><Play />Run SQL</button>
      </> : <>
        {source !== 'guided' ? <button onClick={reset}><RotateCcw />Reset query</button> : <span>SQLite</span>}
        <button className="qm-edit" disabled={busy} onClick={() => setDraft(sql)}><Pencil />Edit SQL</button>
      </>}
    </footer>
  </section>
}
