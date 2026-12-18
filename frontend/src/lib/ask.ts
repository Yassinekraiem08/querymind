import { extended } from './dataset'

export const examplesAI = extended ? [
  { title: 'Refunds', prompt: 'Which three return reasons had the largest total refund amounts in 2025?' },
  { title: 'Promotions', prompt: 'Which five promotions generated the most revenue on completed orders in 2024?' },
  { title: 'Inventory', prompt: 'How many units are currently in stock at each warehouse?' },
] : [
  { title: 'City revenue', prompt: 'Which three cities generated the most revenue from completed orders in 2023?' },
  { title: 'Repeat buyers', prompt: 'How many customers placed at least three completed orders in 2023?' },
  { title: 'Order size', prompt: 'What was the average number of units per completed order in each quarter of 2023?' },
]

export async function generateSql(question: string, signal: AbortSignal): Promise<{ sql: string, repaired: boolean }> {
  const response = await fetch('/api/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(extended ? { question, dataset: 'extended' } : { question }),
    signal,
  })
  const data = await response.json().catch(() => null)
  if (!response.ok || typeof data?.sql !== 'string' || !data.sql.trim()) {
    throw new Error(data?.error || 'AI is unavailable. Use a guided question or edit SQL.')
  }
  return { sql: data.sql, repaired: data.repaired === true }
}
