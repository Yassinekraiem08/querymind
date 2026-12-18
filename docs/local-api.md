# Optional Python API

The public site uses a Vercel function. To run the separate FastAPI pipeline against the 5K store, start the [frontend](../README.md#run-locally) and open another terminal at the repository root with Python 3.12.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
```

Create a root `.env` file. The [query terminal](../frontend/src/components/QueryTerminal.tsx) requests OpenAI. The API also supports Anthropic. Model requests can incur charges and send the provider your question, schema details and a preview of the results.

```dotenv
LLM_PROVIDER=openai
OPENAI_API_KEY=your-key-here
LLM_MODEL=gpt-4o-mini
DATABASE_URL=sqlite:///./dev.db
```

Run `python -m uvicorn app.api.main:app --reload --reload-dir app`. Open the [local API terminal](http://localhost:8080/api-mode), [API docs](http://127.0.0.1:8000/docs) or [health check](http://127.0.0.1:8000/health). To use a different API host, set `VITE_API_URL` before starting Vite.

The [streaming route](../app/api/routes/stream.py) checks the cache, builds a prompt from schema relationships and similar questions, then validates the generated SQL. On execution errors the model gets up to two retries. [Reference queries](../demo_questions.md) help check the resulting rows.

Run `python -m pytest tests/ -q` in the virtual environment. The [Python evaluation guide](../BENCHMARK.md) covers the 21-question demo protocol. Its scores are separate from the browser benchmark.
