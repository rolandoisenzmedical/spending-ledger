import os
from typing import Literal
from psycopg.types.json import Jsonb
from contextlib import asynccontextmanager
from datetime import date, timedelta
from pathlib import Path
from uuid import UUID

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
import psycopg
from psycopg.rows import dict_row
from pydantic import BaseModel, Field, StrictInt, field_validator

BACKEND_DIR = Path(__file__).resolve().parent
DEMO_DIR = BACKEND_DIR.parent / "demo"
PERIODS = {"week", "month"}
SUMMARY_SQL = (BACKEND_DIR / "summary.sql").read_text(encoding="utf-8")


def connect():
    return psycopg.connect(os.environ["EXPENSE_DATABASE_URL"], row_factory=dict_row)


@asynccontextmanager
async def lifespan(_app):
    with connect() as db:
        db.execute((BACKEND_DIR / "schema.sql").read_text(encoding="utf-8"))
    yield


app = FastAPI(lifespan=lifespan)


Account = Literal["Bank", "GCash", "Cash", "Unassigned"]


class Bill(BaseModel):
    id: UUID
    description: str = Field(min_length=1, max_length=120)
    day: int = Field(ge=1, le=31)
    amount: StrictInt = Field(gt=0, le=100000000)
    account: Account
    start: str
    end: str | None = None


class Payday(BaseModel):
    first: int = Field(ge=1, le=30)
    second: int = Field(ge=2, le=31)
    amount: StrictInt = Field(gt=0, le=100000000)


class Goal(BaseModel):
    id: UUID
    name: str = Field(min_length=1, max_length=40)
    target: StrictInt = Field(gt=0, le=100000000)
    saved: StrictInt = Field(ge=0, le=100000000)


class Transfer(BaseModel):
    id: UUID
    date: date
    source: Account = Field(alias="from")
    to: Account
    amount: StrictInt = Field(gt=0, le=100000000)


class Favorite(BaseModel):
    description: str = Field(min_length=1, max_length=120)
    account: Account
    category: str
    income: bool
    amount: StrictInt = Field(ge=-100000000, le=100000000)


class Settings(BaseModel):
    favorites: list[Favorite] = []
    transfers: list[Transfer] = []
    goals: list[Goal] = []
    payday: Payday | None = None
    bills: list[Bill]
    limits: dict[str, StrictInt]


@app.put("/api/settings")
def save_settings(settings: Settings):
    for favorite in settings.favorites:
        if not favorite.description.strip() or not favorite.amount or (favorite.income and favorite.amount < 0):
            raise HTTPException(422, "Invalid favorite transaction.")
    if settings.payday and settings.payday.first >= settings.payday.second:
        raise HTTPException(422, "Invalid paydays.")
    if any(t.source == t.to for t in settings.transfers):
        raise HTTPException(422, "Choose different wallets.")
    months = list(settings.limits)
    for bill in settings.bills:
        months.append(bill.start)
        if bill.end is not None:
            months.append(bill.end)
            if bill.end < bill.start:
                raise HTTPException(422, "Invalid bill dates.")
    try:
        for month in months:
            first = date.fromisoformat(month + "-01")
            if first.year < 1900 or first.isoformat()[:7] != month:
                raise ValueError
    except ValueError:
        raise HTTPException(422, "Invalid month.")
    if any(not 0 < limit <= 100000000 for limit in settings.limits.values()):
        raise HTTPException(422, "Invalid budget.")
    with connect() as db:
        if settings.favorites:
            check_categories(db, {favorite.category for favorite in settings.favorites})
        db.execute("UPDATE ledger_settings SET value = %s WHERE id = 1",
                   (Jsonb(settings.model_dump(mode="json", by_alias=True, exclude_none=True)),))
    return {"updated": True}


class Transaction(BaseModel):
    account: Account = "Unassigned"
    occurrence: str | None = None
    income: bool = False
    id: UUID
    date: date
    description: str = Field(min_length=1, max_length=120)
    amount: int = Field(ge=-100000000, le=100000000, strict=True)
    category: str

    @field_validator("description", mode="before")
    @classmethod
    def trim(cls, value):
        return value.strip() if isinstance(value, str) else value

    @field_validator("amount")
    @classmethod
    def nonzero(cls, value, info):
        if value < 0 and info.data.get('income'):
            raise ValueError('Income must be positive.')
        if value == 0:
            raise ValueError("Enter a nonzero amount.")
        return value


class Category(BaseModel):
    name: str = Field(max_length=32, pattern=r"^[\p{L}\p{N}][\p{L}\p{N} &()._-]*$")
    weekly_budget: StrictInt = Field(ge=0, le=100000000)
    monthly_budget: StrictInt = Field(ge=0, le=100000000)


@app.post("/api/categories")
def create_category(item: Category):
    with connect() as db:
        db.execute("LOCK TABLE categories IN SHARE ROW EXCLUSIVE MODE")
        names = {r["name"].lower() for r in db.execute("SELECT name FROM categories")}
        if item.name.strip() != item.name or item.name.lower() in names | {"income", "overall", "monthlylimit"}:
            raise HTTPException(422, "Choose a unique category name.")
        db.execute("INSERT INTO categories (name, weekly_budget, monthly_budget) VALUES (%s, %s, %s)",
                   (item.name, item.weekly_budget, item.monthly_budget))
    return {"created": True}


def check_categories(db, names):
    if not names.issubset({r["name"] for r in db.execute("SELECT name FROM categories")}):
        raise HTTPException(422, "Unknown category.")


def reporting_dates(period: str, today: date) -> dict[str, date]:
    if period == "week":
        start = today - timedelta(days=today.weekday())
        previous = start - timedelta(days=7)
    else:
        start = today.replace(day=1)
        previous = (start - timedelta(days=1)).replace(day=1)
    previous_end = min(previous + (today - start), start - timedelta(days=1))
    return dict(start=start, end=today, previous=previous, previous_end=previous_end)


@app.get("/api/dashboard")
def dashboard(as_of: date, period: str):
    if period not in PERIODS or as_of.year < 1900:
        raise HTTPException(422, "Choose a valid week or month.")
    bounds = reporting_dates(period, as_of)
    with connect() as db:
        db.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
        categories = db.execute(SUMMARY_SQL, bounds).fetchall()
        transactions = db.execute(
            "SELECT * FROM transactions ORDER BY date DESC, description, id"
        ).fetchall()
        settings = db.execute("SELECT value FROM ledger_settings WHERE id = 1").fetchone()["value"]
    return {"categories": categories, "transactions": transactions, "settings": settings}


@app.post("/api/transactions")
def add_transactions(transactions: list[Transaction]):
    if len(transactions) > 1000:
        raise HTTPException(422, "Import up to 1,000 transactions at a time.")
    with connect() as db, db.cursor() as cursor:
        check_categories(db, {row.category for row in transactions})
        cursor.executemany(
            """INSERT INTO transactions (id, date, description, amount, category, account, income, occurrence)
               VALUES (%(id)s, %(date)s, %(description)s, %(amount)s, %(category)s, %(account)s, %(income)s, %(occurrence)s)
               ON CONFLICT DO NOTHING""",
            [row.model_dump() for row in transactions],
        )
        inserted = cursor.rowcount
    return {"inserted": inserted}


@app.put("/api/transactions/{transaction_id}")
def update_transaction(transaction_id: UUID, item: Transaction):
    if transaction_id != item.id:
        raise HTTPException(422, "Transaction IDs must match.")
    with connect() as db:
        check_categories(db, {item.category})
        result = db.execute(
            """UPDATE transactions SET date = %(date)s, description = %(description)s,
               amount = %(amount)s, category = %(category)s, account = %(account)s,
               income = %(income)s WHERE id = %(id)s""",
            item.model_dump(),
        )
        if not result.rowcount:
            raise HTTPException(404, "Transaction not found.")
    return {"updated": True}


@app.delete("/api/transactions/{transaction_id}")
def delete_transaction(transaction_id: UUID):
    with connect() as db:
        db.execute("DELETE FROM transactions WHERE id = %s", (transaction_id,))
    return {"deleted": True}


@app.put("/api/budgets/{period}")
def update_budgets(period: str, amounts: dict[str, StrictInt], month: str | None = None, limit: int = 0):
    if month is not None:
        try:
            first = date.fromisoformat(month + "-01")
            if first.isoformat()[:7] != month or first.year < 1900 or period != "month" or not 0 <= limit <= 100000000:
                raise ValueError
        except ValueError:
            raise HTTPException(422, "Invalid monthly limit.")
    if period not in PERIODS:
        raise HTTPException(422, "Choose a valid period and category.")
    if any(not 0 <= amount <= 100000000 for amount in amounts.values()):
        raise HTTPException(422, "Enter budgets between zero and one million pesos.")
    query = {
        "week": "UPDATE categories SET weekly_budget = %s WHERE name = %s",
        "month": "UPDATE categories SET monthly_budget = %s WHERE name = %s",
    }
    with connect() as db, db.cursor() as cursor:
        if set(amounts) != {r["name"] for r in db.execute("SELECT name FROM categories")}:
            raise HTTPException(422, "Refresh category budgets.")
        if month is not None:
            settings = cursor.execute("SELECT value FROM ledger_settings WHERE id = 1 FOR UPDATE").fetchone()["value"]
            if limit:
                settings["limits"][month] = limit
            else:
                settings["limits"].pop(month, None)
            cursor.execute("UPDATE ledger_settings SET value = %s WHERE id = 1", (Jsonb(settings),))
        cursor.executemany(query[period], [(amount, category) for category, amount in amounts.items()])
    return {"updated": True}


@app.get("/api/mode")
def mode():
    return {"database": "postgresql"}


if DEMO_DIR.is_dir():
    app.mount("/", StaticFiles(directory=DEMO_DIR, html=True), name="app")
