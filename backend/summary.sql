WITH totals AS (
    SELECT category,
           COALESCE(SUM(amount) FILTER (WHERE date BETWEEN %(start)s AND %(end)s), 0) AS spent,
           COALESCE(SUM(amount) FILTER (WHERE date BETWEEN %(previous)s AND %(previous_end)s), 0) AS prior
    FROM transactions
    WHERE NOT income AND date BETWEEN %(previous)s AND %(end)s
    GROUP BY category
)
SELECT name, weekly_budget, monthly_budget, COALESCE(spent, 0) AS spent,
       COALESCE(prior, 0) AS prior
FROM categories LEFT JOIN totals ON name = category
ORDER BY spent DESC, name;
