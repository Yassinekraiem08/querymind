export const examplesAI = [
  { title: 'City revenue', prompt: 'Which three cities generated the most revenue from completed orders in 2023?' },
  { title: 'Repeat buyers', prompt: 'How many customers placed at least three completed orders in 2023?' },
  { title: 'Order size', prompt: 'What was the average number of units per completed order in each quarter of 2023?' },
]

export async function generateSql(question: string, signal: AbortSignal): Promise<string> {
  const response = await fetch('/api/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question }),
    signal,
  })
  const data = await response.json().catch(() => null)
  if (!response.ok || typeof data?.sql !== 'string' || !data.sql.trim()) {
    throw new Error(data?.error || 'AI is unavailable. Use a guided question or edit SQL.')
  }
  return data.sql
}
