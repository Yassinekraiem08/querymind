# How much does the definition of a sale change the leaderboard?

If a customer buys four speakers on one order line, that is **one line** and **four units**. I ranked products both ways to see how often the choice changes the result.

This experiment uses the [5K store](https://querymind-demo.vercel.app/?dataset=sample#experiment). For the [100K store](https://querymind-demo.vercel.app/#experiment), the top five differ in 24 of 60 months. The [monthly tests](../frontend/tests/ranking.test.mjs) check every product against SQL window functions.

I used the same 2,931 completed orders from [the synthetic SQLite database](../dev.db) for both rankings. They contain 9,277 lines and 23,471 units across 60 products, from January 2022 through September 2024.

## The top five

| Rank | By order lines | Lines | By units sold | Units |
| ---: | --- | ---: | --- | ---: |
| 1 | Bluetooth Speaker | 180 | Bluetooth Speaker | 455 |
| 2 | Monitor Stand | 175 | Insulated Water Bottle | 446 |
| 3 | Bamboo Cutting Board | 171 | Laptop Sleeve | 444 |
| 4 | Insulated Water Bottle | 170 | Lip Balm SPF | 436 |
| 5 | Laptop Sleeve | 170 | Hyaluronic Acid Toner | 432 |

**Three products appear in both lists.** The speaker wins either way. Monitor Stand ranks second by lines and fifteenth by units. Its 175 lines account for 418 units, while the water bottle sold 446 units on five fewer lines.

Across all 60 products, 55 changed rank. Adjustable Dumbbells moved furthest, from 43rd by lines to 24th by units. Ties go to the first product alphabetically, then the lower ID. Neither ranking has a tie between fifth and sixth over the full period.

## Does that hold month by month?

I repeated the comparison for each of the 33 calendar months, using the order creation date. The top five differed in membership in **31 months**. The winner changed in **17 months**.

In 27 months at least one metric tied at the fifth-place cutoff, so the choice of tie-breaker matters. Of the six months without a cutoff tie, five still had different top-five sets. These figures describe the sample data. They measure the effect of an aggregation choice and say nothing about the accuracy of a language model.

## Reproduce it

From the repository root, run the following command with Python 3.10 or newer. It uses only the standard library.

```bash
python3 scripts/ranking_experiment.py
```

The [script](../scripts/ranking_experiment.py) opens the database read-only. It checks each SQL ranking against a separate Python count from the three raw tables, then prints JSON with the rankings, monthly results and database checksum.

To check the full-period ranking by hand, run this SQL once with `SUM(i.quantity)` and once with `COUNT(*)` in its place.

```sql
SELECT p.id, p.name, SUM(i.quantity) AS score
FROM products AS p
JOIN order_items AS i ON i.product_id = p.id
JOIN orders AS o ON o.id = i.order_id
WHERE o.status = 'completed'
GROUP BY p.id, p.name
ORDER BY score DESC, p.name ASC, p.id ASC
LIMIT 5
```

The experiment used the database with SHA-256 `4d88ac4845d4b04f5c5ae89163bd2f44c7915b4b67770f3f0efed5cd4ccac9e2`. Regenerating the data can change the rankings.
