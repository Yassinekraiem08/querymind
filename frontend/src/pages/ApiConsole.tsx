import QueryTerminal from '@/components/QueryTerminal'
import SchemaGraph from '@/components/SchemaGraph'

export default function ApiConsole() {
  return <main className="max-w-5xl mx-auto p-6 space-y-8">
    <a className="text-primary" href="/">← Browser demo</a>
    <h1 className="text-3xl font-semibold">QueryMind API console</h1>
    <p>Uses your configured FastAPI server and model provider. Model calls may incur charges.</p>
    <QueryTerminal />
    <SchemaGraph />
  </main>
}
