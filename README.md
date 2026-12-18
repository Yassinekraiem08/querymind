# QueryMind

[Explore 100,000 orders](https://querymind-demo.vercel.app/) · [Open the smaller demo](https://querymind-demo.vercel.app/?dataset=sample) · [Compare product rankings](https://querymind-demo.vercel.app/?dataset=extended#experiment)

Ask a question about sales, inspect the SQL and check the answer against the rows. Both stores use synthetic data and run SQLite in your browser. Visitors need no account or API key.

| Store | Orders | Customers | Products | Order items | Tables | Dates |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| [5K](dev.db) | 5,000 | 1,000 | 60 | 15,839 | 4 | Jan 2022–Sep 2024 |
| [100K](frontend/scripts/build-store.mjs) | 100,000 | 20,000 | 1,000 | 354,216 | 9 | Jan 2021–Dec 2025 |

The demo opens with 100,000 orders. Only the selected store downloads. The 100K version adds suppliers, warehouses, inventory, promotions and returns in a 6.8 MB compressed download. Try **Ask AI** and ask “Which three return reasons had the largest total refund amounts in 2025?” Check that the SQL uses the refund date, since an order can be returned the next year.

## What counts as a sale?

In the 100K store, counting units sold and counting order lines put the same five products at the top over five years. The top five differed in [24 of the 60 individual months](frontend/tests/ranking.test.mjs). Select December 2025 to see the winner change.

In the 5K store, try **Which products sold the most units?** Then ask **Which products appeared on the most order lines?**

Bluetooth Speaker leads both lists with 455 units on 180 lines. Monitor Stand moves from second by lines to fifteenth by units. Only **three products** appear in both top-five lists.

The [experiment](docs/ranking-experiment.md) holds the 2,931 completed orders fixed and switches between `SUM(quantity)` and `COUNT(*)`. To reproduce the rankings and cross-check them in Python, run `python3 scripts/ranking_experiment.py` from the repository root with Python 3.10 or newer. The Python script runs both rankings in SQL. The browser computes both totals in one query and sorts the result twice. Neither uses a model.

## Optional AI mode

The public demo starts in guided mode. **Ask AI** sends your question and the selected store’s schema to NVIDIA through Vercel AI Gateway when you choose **Generate SQL**. [NVIDIA logs prompts and output at this free endpoint](https://vercel.com/ai-gateway/models/nvidia/nemotron-3.5-lightning-free). Leave out private information. The database rows and results stay in the browser.

The [validator](frontend/server/schema.js) prepares the draft against an empty copy of the selected schema. Simple refund and stock questions use a smaller set of tables so the model can’t confuse refund dates with order dates or add unrelated product categories. For a repairable mistake such as an unknown column, the model gets one retry. A valid query can still answer the wrong question. Inspect the joins, dates and aggregation in the SQL panel.

The [server function](frontend/api/ask.js) authenticates with [Vercel OIDC](https://vercel.com/docs/ai-gateway/authentication-and-byok/oidc). To enable it on another deployment, verify AI Gateway access, set `VITE_ENABLE_ASK_AI=true` for build and runtime, and redeploy. Leave it unset to disable the controls and endpoint. Keep credentials out of Vite environment variables.

The [handler](frontend/server/gateway.js) only requests `nvidia/nemotron-3.5-lightning-free` after checking that both token prices are zero. Requests stop if the model disappears or prices cannot be confirmed. Each warm function instance allows five questions per IP per minute and 30 total per minute. These limits are local to each instance. Guided mode and the SQL editor still work if AI is unavailable.

## Guided questions

The [TypeScript parser](frontend/src/lib/questions.ts) matches supported phrases to SQL templates. It defaults to completed orders and declines questions it cannot match. Try changing the year, status or number of results.

- **Monthly revenue for 2023**
- **Top 10 customers by total spend**
- **How many pending orders in 2023?**
- **Orders by city in 2024**

## Run locally

Use the latest Node.js 24 release. The [seeded generator](frontend/scripts/build-store.mjs) uses Node’s built-in SQLite library to create the 100K database and its compressed copy locally. It runs automatically before tests, builds and development. Run `npm run data` in `frontend` to regenerate just the data.

```bash
cd frontend
npm ci
npm test
npm run build
npm run dev
```

Open [localhost:8080](http://localhost:8080/). Vite alone serves the guided demo and SQL editor. Ask AI requires the Vercel function runtime with project OIDC and access to the free model. The automated endpoint tests mock the gateway. The SQL editor accepts one read-only SELECT or CTE, displays up to 200 rows and stops queries after five seconds. Put comments after SELECT and use semicolons only at the end.

### Check the six examples

From `frontend`, run `node scripts/reference-answers.mjs` after generating the store. The [reference SQL](frontend/scripts/reference-answers.mjs) runs offline. Select each [example](frontend/src/lib/ask.ts) in **Ask AI**, click **Generate SQL** and compare the rows using the table view. Check amounts to the cent, average units to two decimals and counts exactly. Match warehouse totals by name and check the order of ranked lists. Record failed requests separately from wrong answers. These examples helped develop the prompts, so they measure regressions on familiar questions only.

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
