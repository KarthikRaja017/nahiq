"""Tests for SQLite local-dev column sync (sync_sqlite_schema)."""
import sqlite3
import tempfile
from pathlib import Path

from sqlalchemy import create_engine, inspect, text

from app.core.database import Base, sync_sqlite_schema
import app.models  # noqa: F401


def test_sync_sqlite_schema_adds_missing_columns_and_preserves_rows():
    with tempfile.TemporaryDirectory() as tmpdir:
        db_path = Path(tmpdir) / "legacy.db"
        conn = sqlite3.connect(db_path)
        conn.executescript(
            """
            CREATE TABLE menu_items (
                id INTEGER PRIMARY KEY,
                restaurant_id INTEGER NOT NULL,
                name VARCHAR(255) NOT NULL,
                price_paise INTEGER NOT NULL,
                created_at DATETIME NOT NULL,
                updated_at DATETIME NOT NULL
            );
            INSERT INTO menu_items (id, restaurant_id, name, price_paise, created_at, updated_at)
            VALUES (1, 2, 'Masala Dosa', 9000, '2026-01-01', '2026-01-01');

            CREATE TABLE orders (
                id INTEGER PRIMARY KEY,
                user_id INTEGER NOT NULL,
                restaurant_id INTEGER NOT NULL,
                status VARCHAR(50) NOT NULL,
                payment_status VARCHAR(50) NOT NULL,
                subtotal_paise INTEGER NOT NULL,
                gst_paise INTEGER NOT NULL,
                total_paise INTEGER NOT NULL,
                discount_paise INTEGER NOT NULL,
                created_at DATETIME NOT NULL,
                updated_at DATETIME NOT NULL
            );
            INSERT INTO orders (id, user_id, restaurant_id, status, payment_status, subtotal_paise, gst_paise, total_paise, discount_paise, created_at, updated_at)
            VALUES (1, 1, 2, 'COLLECTED', 'PAID', 9000, 450, 9450, 0, '2026-01-01', '2026-01-01');

            CREATE TABLE coupons (
                id INTEGER PRIMARY KEY,
                code VARCHAR(50) NOT NULL,
                discount_type VARCHAR(20) NOT NULL,
                discount_value INTEGER NOT NULL,
                min_order_paise INTEGER NOT NULL,
                used_count INTEGER NOT NULL,
                is_active BOOLEAN NOT NULL,
                created_at DATETIME NOT NULL,
                updated_at DATETIME NOT NULL
            );
            """
        )
        conn.close()

        eng = create_engine(f"sqlite:///{db_path}", future=True)
        try:
            Base.metadata.create_all(bind=eng)
            sync_sqlite_schema(eng)
            # Idempotent on second call
            sync_sqlite_schema(eng)

            insp = inspect(eng)
            for tbl_name in ("menu_items", "orders", "coupons"):
                cols = {c["name"] for c in insp.get_columns(tbl_name)}
                expected = {c.name for c in Base.metadata.tables[tbl_name].columns}
                assert expected.issubset(cols), f"{tbl_name} missing {expected - cols}"

            with eng.connect() as c:
                row = c.execute(
                    text("SELECT name, cost_price_paise FROM menu_items WHERE id = 1")
                ).fetchone()
                assert row == ("Masala Dosa", None)

                order_row = c.execute(
                    text(
                        "SELECT offer_id, discount_funding_source, pickup_mode, source "
                        "FROM orders WHERE id = 1"
                    )
                ).fetchone()
                assert order_row == (None, "restaurant_funded", "quick", "nahiq")
        finally:
            eng.dispose()
