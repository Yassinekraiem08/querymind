# QueryMind

[Open QueryMind](https://querymind-demo.vercel.app/) · [Compare two rankings](https://querymind-demo.vercel.app/#experiment)

Ask a question about a store’s sales, inspect the SQL and check the answer against the underlying rows. The public demo runs SQLite in your browser with [synthetic data](dev.db) covering 5,000 orders from January 2022 through September 2024. Visitors do not need an account or API key.

## What counts as a sale?

Try **Which products sold the most units?** Then ask **Which products appeared on the most order lines?**

Bluetooth Speaker leads both lists with 455 units on 180 lines. Monitor Stand moves from second by lines to fifteenth by units. Only **three products** appear in both top-five lists.

The [experiment](docs/ranking-experiment.md) holds the 2,931 completed orders fixed and switches between `SUM(quantity)` and `COUNT(*)`. To reproduce the rankings and cross-check them in Python, run `python3 scripts/ranking_experiment.py` from the repository root with Python 3.10 or newer. The Python script runs both rankings in SQL. The browser computes both totals in one query and sorts the result twice. Neither uses a model.

## Optional AI mode

The public demo defaults to guided questions. To enable AI on a deployment, verify AI Gateway access for the Vercel project, set the non-secret flag `VITE_ENABLE_ASK_AI=true` for build and runtime, and redeploy. Leave it unset to disable both the controls and endpoint. Never put credentials in Vite environment variables.

On an enabled deployment, choose **Ask AI** and try “Which three cities generated the most revenue from completed orders in 2023?” Inspect the generated SQL, then compare the chart with the table. The model writes a query. SQLite computes the answer in the browser.

The [server function](frontend/api/ask.js) authenticates with [Vercel OIDC](https://vercel.com/docs/ai-gateway/authentication-and-byok/oidc). It sends the question and a fixed schema description to NVIDIA through Vercel AI Gateway. Prompts may be retained. Keep private information out of questions.

The [handler](frontend/server/gateway.js) only requests `nvidia/nemotron-3.5-lightning-free` after checking that both token prices are zero. Requests stop if the model disappears or prices cannot be confirmed. Each warm function instance allows five questions per IP per minute and 30 total per minute. These limits are local to each instance. Guided mode and the SQL editor still work if AI is unavailable.

## Guided questions

The [TypeScript parser](frontend/src/lib/questions.ts) matches supported phrases to SQL templates. It defaults to completed orders and declines questions it cannot match. Try changing the year, status or number of results.

- **Monthly revenue for 2023**
- **Top 10 customers by total spend**
- **How many pending orders in 2023?**
- **Orders by city in 2024**

## Run locally

Use Node.js 24. From the repository root, install the frontend, run the tests, build the production bundle and start Vite.

```bash
cd frontend
npm ci
npm test
npm run build
npm run dev
```

Open [localhost:8080](http://localhost:8080/). Vite alone serves the guided demo and SQL editor. Ask AI requires the Vercel function runtime with project OIDC and access to the free model. The automated endpoint tests mock the gateway. The SQL editor accepts one read-only SELECT or CTE, displays up to 200 rows and stops queries after five seconds. Put comments after SELECT and use semicolons only at the end.

## Optional model-backed API

For open-ended questions, keep Vite running and open a second terminal in the repository root. Use Python 3.12.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
```

Create a root `.env` file. The [query terminal](frontend/src/components/QueryTerminal.tsx) requests OpenAI. The API also supports Anthropic. Model requests can incur charges and send the provider your question, schema details and a preview of the results.

```dotenv
LLM_PROVIDER=openai
OPENAI_API_KEY=your-key-here
LLM_MODEL=gpt-4o-mini
DATABASE_URL=sqlite:///./dev.db
```

Run `python -m uvicorn app.api.main:app --reload --reload-dir app`. Open the [local API terminal](http://localhost:8080/api-mode), [API docs](http://127.0.0.1:8000/docs) or [health check](http://127.0.0.1:8000/health). To use a different API host, set `VITE_API_URL` before starting Vite.

The [streaming route](app/api/routes/stream.py) checks the cache, builds a prompt from schema relationships and similar questions, then validates the generated SQL. On execution errors the model gets up to two retries. [Reference queries](demo_questions.md) help check the resulting rows.

Run `python -m pytest tests/ -q` in the virtual environment. The [evaluation guide](BENCHMARK.md) explains the 21-question benchmark and why rankings need a separate check.

[MIT license](LICENSE)
