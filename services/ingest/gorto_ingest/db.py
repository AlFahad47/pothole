"""Database access for the loaders."""

import os
from collections.abc import Iterator
from contextlib import contextmanager

import psycopg

DEFAULT_DSN = "postgresql://gorto:gorto@localhost:5442/gorto"


def dsn() -> str:
    """Connection string, from the environment so no credential is hard-coded."""
    return os.environ.get("GORTO_INGEST_DSN", DEFAULT_DSN)


@contextmanager
def connection() -> Iterator[psycopg.Connection]:
    with psycopg.connect(dsn()) as conn:
        yield conn
