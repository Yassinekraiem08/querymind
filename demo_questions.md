# Questions to try in QueryMind

These reference results come from running SQL directly against the checked-in [SQLite database](dev.db). They give you something to compare against when you [run the app](README.md#run-locally). Model output can vary.

## Units sold

> Which five products sold the most units in completed orders?

| Product | Units sold |
| --- | ---: |
| Bluetooth Speaker | 455 |
| Insulated Water Bottle | 446 |
| Laptop Sleeve | 444 |
| Lip Balm SPF | 436 |
| Hyaluronic Acid Toner | 432 |

Try changing `SUM(i.quantity)` to `COUNT(*)` in the [reference query](README.md#what-counts-as-a-sale). Bluetooth Speaker stays first, but Monitor Stand moves into second place. Counting order lines changes the ranking.

## Average order value

> What was the average value of a completed order, rounded to two decimal places?

The reference result is **479.74**. Each order should have equal weight, even when one contains five products and another contains one. Add up the items for each order first, then average those totals.

```sql
SELECT ROUND(AVG(total), 2) AS average_order_value
FROM (
    SELECT i.order_id, SUM(i.quantity * i.unit_price) AS total
    FROM order_items AS i
    JOIN orders AS o ON o.id = i.order_id
    WHERE o.status = 'completed'
    GROUP BY i.order_id
)
```

## Order status

> How many orders are there in each status?

The 5,000 orders break down into **2,931 completed**, **1,012 pending** and **1,057 returned**. Joining the items table here can count one order several times.

```sql
SELECT status, COUNT(*) AS orders FROM orders GROUP BY status ORDER BY status
```

## Dates and locations

| Question | Reference result | What to check |
| --- | ---: | --- |
| How many orders created in 2023 were returned? | 397 | Filter `orders.created_at` from January 1, 2023 inclusive to January 1, 2024 exclusive and keep `status = 'returned'`. |
| How many orders did users from New York place? | 162 | Join `orders.user_id` to `users.id` and filter on `users.city`. Include every order status. |

If you regenerate the database or change the filters, run the reference queries again before comparing the numbers.
