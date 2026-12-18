# Local Python API evaluation

For the public demo, see the [32-question benchmark](frontend/benchmark/README.md). This separate guide covers the Python API on the smaller store and Spider. These commands can incur model charges.

The [evaluator](app/core/evaluator.py) runs the reference and generated SQL on the same database and compares sets of rows. Two queries can match on one database even if they differ elsewhere. This check ignores row order and duplicate counts, which matters for ranking and aggregation questions.

---

## Quick start — demo DB (no download needed)

Start with the included `dev.db`. The generator attempts 21 reference queries and keeps only those that execute. Check how many it writes before reporting a denominator.

```bash
python scripts/create_mini_benchmark.py

python scripts/evaluate_spider.py --demo --output eval_results/demo_baseline.json
```

The script saves results incrementally to `eval_results/demo_baseline.json`. Use a new output file for each run. The default pipeline already allows two retries after the first attempt. A single-attempt comparison would require setting `max_retries=0` in the evaluation pipeline and running it again.

---

## Spider benchmark

The [Spider dataset](https://yale-lily.github.io/spider) tests SQL generation across different databases. The local evaluator uses its data format and a simplified scoring rule. Keep these scores separate from official leaderboard results.

### Download

```bash
pip install gdown
python - <<'EOF'
import gdown, zipfile, pathlib
out = pathlib.Path("spider")
out.mkdir(exist_ok=True)
gdown.download(
    "https://drive.google.com/uc?id=1TqleXec_OykOYFREKKtschzY29dUcVAQ",
    str(out / "spider_data.zip"), quiet=False
)
with zipfile.ZipFile(out / "spider_data.zip") as z:
    z.extractall(out)
(out / "spider_data.zip").unlink()
print("Done:", list(out.iterdir()))
EOF
```

### Run evaluation

```bash
# Request 50 examples
python scripts/evaluate_spider.py \
    --data spider/spider/dev.json \
    --db-dir spider/spider/database \
    --n 50 \
    --output eval_results/spider_baseline.json

# Full dev set (1034 examples)
python scripts/evaluate_spider.py \
    --data spider/spider/dev.json \
    --db-dir spider/spider/database \
    --n 1034 \
    --output eval_results/spider_full.json
```

### Provider selection

```bash
# OpenAI
python scripts/evaluate_spider.py --demo --provider openai

# Anthropic
python scripts/evaluate_spider.py --demo --provider anthropic
```

---

## How to report a run

1. Record the commit, provider, model version, dataset, question order and retry limit. Preserve the output JSON.
2. Report the number requested, the number evaluated, and any missing databases. The [runner](scripts/evaluate_spider.py) skips missing databases. Within evaluated cases, count a failed prediction as a miss.
3. Divide matching results by evaluated cases. Report errors separately and give denominators for each difficulty level. Difficulty is a local heuristic.
4. For an independent test, freeze the example store using training examples only. The optional `--rag` mode learns from earlier answers marked correct in the same run. Label it as an online experiment and report the question order.
5. Before publishing latency, time every attempt through success or failure. The current runner records zero milliseconds and zero retries on pipeline exceptions, so the aggregate percentiles and retry rate can understate the work. Report failure counts and separate cache hits from misses when testing the application.

To claim a speedup from caching, replay the same workload with caching off and on. Record the warm-up procedure, cache hit rate, median and p95 end-to-end times, and check that cached answers still match the reference results. The SQL evaluation script alone does not measure this.
