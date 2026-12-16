CREATE TABLE IF NOT EXISTS categories (
    name text PRIMARY KEY,
    weekly_budget integer NOT NULL CHECK (weekly_budget >= 0),
    monthly_budget integer NOT NULL CHECK (monthly_budget >= 0)
);

CREATE TABLE IF NOT EXISTS transactions (
    id uuid PRIMARY KEY,
    date date NOT NULL,
    description text NOT NULL,
    amount integer NOT NULL CHECK (amount <> 0),
    category text NOT NULL REFERENCES categories(name)
);

CREATE INDEX IF NOT EXISTS transactions_date ON transactions(date);

INSERT INTO categories VALUES
    ('Food', 250000, 1000000),
    ('Transport', 150000, 600000),
    ('Bills', 200000, 800000),
    ('Shopping', 125000, 500000),
    ('Other', 100000, 400000)
ON CONFLICT DO NOTHING;
