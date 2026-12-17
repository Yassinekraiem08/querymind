# QueryMind

Ask a question in plain English and see the SQL behind the answer. QueryMind streams the query to a React interface, runs it against a relational database, then shows the rows, a summary and a chart when the data fits.

## What counts as a sale?

> Which five products sold the most units in completed orders?

In the [sample database](dev.db), Bluetooth Speaker appears on **180 order lines** but sold **455 units**. Both numbers come from valid SQL. Only one answers the question.

Here’s a reference query you can compare with the model’s output.

```sql
SELECT p.name, SUM(i.quantity) AS units_sold
FROM order_items AS i
JOIN products AS p ON p.id = i.product_id
JOIN orders AS o ON o.id = i.order_id
WHERE o.status = 'completed'
GROUP BY p.id, p.name
ORDER BY units_sold DESC, p.name
LIMIT 5
```

The distinction is easy to miss in a chart. Inspect the join, the order status and the use of `SUM` before trusting the ranking. [More examples](demo_questions.md) cover averages, dates and joins.

## Run locally

The demo uses Python 3.12, Node.js 22, SQLite and an OpenAI API key. The included database contains synthetic data. Model calls can incur charges and send the provider your question, schema details and a preview of the results.

```bash
git clone https://github.com/Yassinekraiem08/nl-to-sql-analytics-system.git
cd nl-to-sql-analytics-system
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
```

Create a `.env` file in the repository root. The [React client](frontend/src/components/QueryTerminal.tsx) requests OpenAI explicitly. The API also supports Anthropic.

```dotenv
LLM_PROVIDER=openai
OPENAI_API_KEY=your-key-here
LLM_MODEL=gpt-4o-mini
DATABASE_URL=sqlite:///./dev.db
```

Start FastAPI from the repository root.

```bash
python -m uvicorn app.api.main:app --reload --reload-dir app
```

In a second terminal, start the frontend from the same repository. The inline URL overrides the hosted address in `frontend/.env`.

```bash
cd frontend
npm ci
VITE_API_URL=http://127.0.0.1:8000 npm run dev
```

Open [QueryMind](http://localhost:8080), [API docs](http://127.0.0.1:8000/docs) or the [database health check](http://127.0.0.1:8000/health).

## Inside a request

- The [streaming route](app/api/routes/stream.py) checks the cache first. On a miss, the [prompt builder](app/core/prompt_builder.py) supplies table relationships and similar past queries.
- The [SQL validator](app/core/sql_validator.py) checks for a single `SELECT` statement. If execution fails, the model gets the database error and up to two retries.
- The [trace](app/models/schemas.py) records selected tables, relationships and corrections. A query can execute successfully and still count the wrong thing.

## Tests and evaluation

From the repository root, run `python -m pytest tests/ -q` in the virtual environment. The [API tests](tests/test_api.py) use SQLite and mock model calls.

The [evaluation guide](BENCHMARK.md) explains how to run the 21-question mini benchmark and compare results with reference queries. Its scorer ignores row order and duplicate rows, so check rankings separately.

[MIT license](LICENSE)
