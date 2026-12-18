# QueryMind

Ask a sales question, read the generated SQL and check the rows behind the answer. QueryMind runs SQLite in a browser worker over **100,000 synthetic orders** from 2021 through 2025. No account or API key is required to explore the store.

[Open the demo](https://querymind-demo.vercel.app/) · [Explore analytics](https://querymind-demo.vercel.app/#analytics) · [Inspect the benchmark](https://querymind-demo.vercel.app/#benchmark) · [Browse nine tables](https://querymind-demo.vercel.app/#schema)

[![2025 revenue compared with 2024, order values and daily sales by month and weekday](docs/analytics.png)](https://querymind-demo.vercel.app/#analytics)

## Three questions to try

- **Did every month grow in 2025?** Revenue from completed orders rose 9.6% for the year, yet December fell 1.1%. In [Analytics](https://querymind-demo.vercel.app/#analytics), select a month or switch between revenue, orders and units.
- **Which categories were bought together?** Open **Question guide** in [Explore](https://querymind-demo.vercel.app/). Beauty and Clothing shared 2,144 completed orders in 2025. The query counts each pair once per basket.
- **What makes a best seller?** Counting units and counting order lines produced the same five leaders over five years. The top five differed in [24 of 60 individual months](https://querymind-demo.vercel.app/#experiment).

## How often did the AI get it right?

On December 17, 2026, NVIDIA Nemotron 3.5 Lightning Free matched the reference rows for **22 of 32 new questions (68.75%)** on the default store. The [questions and scoring rules](https://github.com/Yassinekraiem08/querymind/tree/a9093d2dd327086f6f9c10365fb558474b645adf/frontend) were frozen before the first run.

| Measurement | Result |
| --- | ---: |
| Easy / medium / hard | 8/10 · 10/14 · 4/8 |
| Correct before and after automatic repair | 22/32 → 22/32 |
| Model gateway round trip, median / p95 | 894 ms / 2,152 ms |
| Browser API request, median / p95 | 1,080 ms / 2,244 ms |
| Generated SQL execution, median / p95 | 9.8 ms / 265.9 ms |

Eight answers had different rows, one exceeded the row limit and one request was rate-limited. All 31 returned queries passed validation, so none triggered a retry. **Q04** shows why that matters. The model filtered by both purchase date and refund date, undercounting refunds by $3,069.67.

In a [separate repair check](frontend/benchmark/repairs.json), the model fixed all five deliberately broken drafts in one attempt each. The [corrected queries](frontend/benchmark/repair-run.json) matched all five reference results. This measures recovery from known errors on five examples.

[Study design and limitations](frontend/benchmark/README.md) · [All 32 answers and timings](frontend/benchmark/run.json) · [Replay code](frontend/benchmark/replay.mjs)

## How it works

- **Guided** uses [TypeScript templates](frontend/src/lib/questions.ts). The React interface runs queries locally with SQL.js, renders interactive charts and exports CSV.
- **Ask AI** sends the question and relevant schema to NVIDIA through a [Vercel function](frontend/server/gateway.js). SQLite [checks the draft](frontend/server/schema.js) against an empty schema and allows one correction for a repairable error. Store rows stay in the browser. [NVIDIA logs prompts and output](https://vercel.com/ai-gateway/models/nvidia/nemotron-3.5-lightning-free), so keep private information out of questions.
- The [seeded generator](frontend/scripts/build-store.mjs) creates 20,000 customers, 1,000 products and 354,216 order items. The default store downloads as 6.83 MB compressed. The [5K sample](https://querymind-demo.vercel.app/?dataset=sample) remains available for the [original ranking experiment](docs/ranking-experiment.md).

## Run locally

Use a current Node.js 24 release. Tests, development and builds generate the database automatically.

```bash
cd frontend
npm ci
npm test
npm run benchmark
node --experimental-strip-types benchmark/replay.mjs --repairs
npm run build
npm run dev
```

Open [localhost:8080](http://localhost:8080/). Both benchmark commands replay saved SQL offline. For live AI, verify Vercel AI Gateway access, use [project OIDC](https://vercel.com/docs/ai-gateway/authentication-and-byok/oidc), set `VITE_ENABLE_ASK_AI=true` at build and runtime, then redeploy. The function checks for zero input and output prices before each model call. Never put API keys in Vite variables.

[Optional local FastAPI service](docs/local-api.md) · [MIT license](LICENSE)
