"""Compare product rankings in the sample SQLite database, with a Python cross-check."""

import hashlib
import json
import sqlite3
from collections import Counter, defaultdict
from contextlib import closing
from pathlib import Path

DATABASE = Path(__file__).resolve().parents[1] / "dev.db"
TOP = 5
METRICS = {"units": "SUM(i.quantity)", "lines": "COUNT(*)"}


def rank(db, metric, month=None):
    """Use a fixed aggregation expression and bind the optional month as data."""
    sql = f"""
        SELECT p.id, p.name, {METRICS[metric]} AS score
        FROM products AS p
        JOIN order_items AS i ON i.product_id = p.id
        JOIN orders AS o ON o.id = i.order_id
        WHERE o.status = 'completed'
          AND (:month IS NULL OR substr(o.created_at, 1, 7) = :month)
        GROUP BY p.id, p.name
        ORDER BY score DESC, p.name ASC, p.id ASC
    """
    return db.execute(sql, {"month": month}).fetchall()


def reference_counts(db):
    """Read each table separately. Apply the filter and count raw items in Python."""
    names = dict(db.execute("SELECT id, name FROM products"))
    months = {
        order: date[:7]
        for order, date, status in db.execute("SELECT id, created_at, status FROM orders")
        if status == "completed"
    }
    counts = defaultdict(lambda: {"units": Counter(), "lines": Counter()})
    for order, product, quantity in db.execute("SELECT order_id, product_id, quantity FROM order_items"):
        if order in months:
            for window in (None, months[order]):
                counts[window]["units"][product] += quantity
                counts[window]["lines"][product] += 1
    return names, len(months), counts


def compare(db, names, counts, month=None):
    rankings = {}
    for metric in METRICS:
        rows = rank(db, metric, month)
        expected = sorted(
            ((pid, names[pid], score) for pid, score in counts[month][metric].items()),
            key=lambda row: (-row[2], row[1], row[0]),
        )
        if rows != expected:
            raise ValueError(f"SQL and Python disagree for {metric} in {month or 'full period'}")
        if len(rows) < TOP:
            raise ValueError(f"Fewer than {TOP} products in {month or 'full period'}")
        rankings[metric] = rows
    return rankings


def summarize(rankings):
    units, lines = rankings["units"], rankings["lines"]
    sets = [{r[0] for r in rows[:TOP]} for rows in (units, lines)]
    return {
        "overlap": len(sets[0] & sets[1]),
        "same_winner": units[0][0] == lines[0][0],
        "tied_cutoff": any(
            len(rows) > TOP and rows[TOP - 1][2] == rows[TOP][2] for rows in (units, lines)
        ),
    }


def experiment(db):
    names, completed, counts = reference_counts(db)
    overall = compare(db, names, counts)
    line_ranks = {pid: i for i, (pid, _, _) in enumerate(overall["lines"], 1)}
    rows = [
        {
            "product": name, "units": units, "units_rank": i,
            "lines": counts[None]["lines"][pid], "lines_rank": line_ranks[pid],
        }
        for i, (pid, name, units) in enumerate(overall["units"], 1)
    ]
    monthly = {
        m: summarize(compare(db, names, counts, m))
        for m in sorted(m for m in counts if m is not None)
    }
    return {
        "completed_orders": completed,
        "lines": counts[None]["lines"].total(),
        "units": counts[None]["units"].total(),
        "products": len(rows),
        "top_k": TOP,
        "overall": summarize(overall),
        "rank_changes": sum(r["units_rank"] != r["lines_rank"] for r in rows),
        "largest_shift": max(rows, key=lambda r: abs(r["lines_rank"] - r["units_rank"])),
        "top_by_units": rows[:TOP],
        "top_by_lines": sorted(rows, key=lambda r: r["lines_rank"])[:TOP],
        "months": len(monthly),
        "different_sets": sum(m["overlap"] < TOP for m in monthly.values()),
        "different_winners": sum(not m["same_winner"] for m in monthly.values()),
        "tied_cutoffs": sum(m["tied_cutoff"] for m in monthly.values()),
        "monthly": monthly,
    }


if __name__ == "__main__":
    with closing(sqlite3.connect(DATABASE.as_uri() + "?mode=ro", uri=True)) as db:
        results = experiment(db)
    results["database_sha256"] = hashlib.sha256(DATABASE.read_bytes()).hexdigest()
    print(json.dumps(results, indent=2))
