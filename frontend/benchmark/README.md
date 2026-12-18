# QueryMind · execution benchmark

[Review the results](https://querymind-demo.vercel.app/#benchmark) · [Questions and reference SQL](cases.json) · [Recorded answers](run.json) · [Scoring code](../src/lib/benchmark.ts)

## Results on December 17, 2026

| Difficulty | Questions | Correct on first pass | Correct after validation |
| --- | ---: | ---: | ---: |
| Easy | 10 | 8 | 8 |
| Medium | 14 | 10 | 10 |
| Hard | 8 | 4 | 4 |
| **All** | **32** | **22** | **22** |

**22 of 32 answers matched (68.75%).** Eight had different rows. Q28 returned a row per order instead of a single count and reached the display limit. Q30 received HTTP 429 and stayed in the denominator. All 31 returned drafts passed validation. No automatic correction was attempted, so there is no observed recovery rate on this run.

| Measured interval | Samples | Median | 95th percentile |
| --- | ---: | ---: | ---: |
| Gateway round trip | 31 | 894 ms | 2,152 ms |
| Browser API request, including the 429 | 32 | 1,080 ms | 2,244 ms |
| Generated SQL in SQLite | 31 | 9.8 ms | 265.9 ms |

For Q04 the model filtered both the refund date and order date. The reference counts all refunds issued in the specified period. The extra filter dropped $3,069.67. For Q15 the model counted distinct orders instead of distinct customers. Both queries compiled. Open **Misses** in the live benchmark and select **Compare returned rows** to inspect the differences.

## Separate controlled repair check

The [repair release](https://github.com/Yassinekraiem08/querymind/tree/65dd160aa503575f52edb36bf26f29db9b6c4d69/frontend) fixed five additional questions and deliberately broken drafts before the check. Each [draft](repairs.json) failed the real validator. The server supplied the original question, schema, rejected draft and diagnostic to the same model using the same correction path. It allowed exactly one model call per draft. It sent no reference SQL.

| Case | Injected error | Result | Model call |
| --- | --- | --- | ---: |
| R01 | Unknown refund column | Matched | 612 ms |
| R02 | Ambiguous ID in a join | Matched | 370 ms |
| R03 | Duplicate AND | Matched | 356 ms |
| R04 | Unsupported YEAR function | Matched | 505 ms |
| R05 | One row per buyer instead of one count | Matched | 484 ms |

All [five corrections](repair-run.json) passed validation and matched the reference rows. The median was 484 ms. These chosen errors are separate from the 32-question run and cannot estimate the proportion of real mistakes that will be fixed. In particular, the wrong date filters in Q04 compiled successfully.

To replay, use `node --experimental-strip-types benchmark/replay.mjs --repairs` after generating the data. For a fresh check, open **View repair check** in the dashboard and select **Run 5 repairs**. Both studies share the normal endpoint limits. Save the two reports separately.

## Protocol

The [frozen release](https://github.com/Yassinekraiem08/querymind/tree/a9093d2dd327086f6f9c10365fb558474b645adf/frontend) contains the questions, reference SQL, runtime and scorer used for the first run. A separate authoring agent used the synthetic database without access to the model prompt. A second agent checked the queries and ranking ties. All 32 questions were new to the application evaluation. They have since been published, so future runs are regression checks.

Each question was sent once in file order with a fresh model context. The server supplied the applicable schema and existing SQL rules. No reference answers, database rows or past benchmark outputs went to the model. The app used NVIDIA Nemotron 3.5 Lightning Free through Vercel AI Gateway at temperature 0 with a 480-token output limit. The browser paced question starts at least 13 seconds apart. Every question stays in the denominator, including service errors and timeouts.

1. Prepare the draft against an empty SQLite schema. A validator rejection is a first-pass miss. Allow one correction for a repairable error, using the draft and validation message.
2. Run the accepted SQL in the browser worker on the same 100K store as the reference. The worker has a five-second query deadline and a 200-row display limit. Truncation counts as a miss.
3. Compare values and column positions, ignoring aliases. Keep duplicate rows, enforce sorting when requested, normalize four-digit year strings and round numeric values to two decimals. Only the final accepted SQL runs against the data.
4. Count a recovery only when a rejected attempt gets a second call and the corrected result matches. A query that executes with different values is still wrong.

## Timing

Each model call measures elapsed server time from the gateway POST through decoding the response. This includes network and provider time and excludes the price check, SQLite and browser rendering. The browser also measures the full API request through body decoding. The SQLite column times the generated statement only. Percentiles use the nearest rank. No missing latency is replaced with zero.

## Reproduce

From `frontend` on a current Node.js 24 release, run `npm ci` followed by `npm run benchmark`. This regenerates the seeded store and verifies saved SQL results using SQL.js. It makes no model requests. Latency comes from the original live run. To check the reference SQL alone, run `node --experimental-strip-types benchmark/replay.mjs --check-cases` after building the data.

For a new online run open [Benchmark](https://querymind-demo.vercel.app/#benchmark) and select **Run 32 questions**. Stay on that page. Download the completed JSON and use `node --experimental-strip-types benchmark/replay.mjs path/to/report.json` to verify it. Repeating a prompt can produce a different query or timing.

## Limits

The levels are author-assigned. This is a small, single-schema evaluation using synthetic data. Matching rows on one database cannot establish that two queries are equivalent. For example, the generator never repeats a product in one order, so counting lines can match counting distinct products in Q32. The [six public example answers](../scripts/reference-answers.mjs) and the [Python API protocol](../../BENCHMARK.md) are separate.
