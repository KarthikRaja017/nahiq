"""Database setup — sync SQLAlchemy 2.x, one session per request.

Same code runs on SQLite (local dev, default) and Postgres (Supabase):
only portable column types are used in models, and row-locking uses
``with_for_update()`` which is a no-op on SQLite.

Supabase transaction pooler (port 6543, PgBouncer transaction mode):
- The URL scheme is normalised to ``postgresql+psycopg://`` (psycopg v3)
  even if the Supabase dashboard string is plain ``postgresql://``.
- ``prepare_threshold=0`` disables server-side prepared statements, which
  PgBouncer in transaction mode does not support (psycopg prepares a
  statement on its 2nd execution by default — that fails on a pooled
  connection that may be a different server session next time).
- ``pool_pre_ping=True`` drops dead pooled connections instead of failing
  the first query after an idle period.
"""
from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

from app.core.config import settings


def _normalise_url(url: str) -> str:
    # Supabase dashboard strings are plain postgresql:// — SQLAlchemy would
    # then look for psycopg2, which is not installed. Force psycopg (v3).
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


DATABASE_URL = _normalise_url(settings.DATABASE_URL)

connect_args: dict = {}
engine_kwargs: dict = {"future": True}
if DATABASE_URL.startswith("sqlite"):
    connect_args = {"check_same_thread": False}
else:
    # Postgres (Supabase transaction pooler): no server-side prepared
    # statements, liveness check on checkout, small pool (PgBouncer fronts it).
    connect_args = {"prepare_threshold": 0, "connect_timeout": 10}
    engine_kwargs.update(pool_pre_ping=True, pool_size=5, max_overflow=10,
                         pool_recycle=1800)

engine = create_engine(DATABASE_URL, connect_args=connect_args, **engine_kwargs)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
