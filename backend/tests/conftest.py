import os

import pytest

from tests.support.db_guard import build_settings_test_url
from tests.support.postgres import (
    POSTGRES_SETTINGS_INVALID,
    POSTGRES_UNAVAILABLE,
    parse_postgres_flag,
    postgres_skip_reason,
)
from tests.support.stages import marker_stage, parse_stage, pending_reason

os.environ["STREAM_DELAY_MS"] = "0"

CURRENT_STAGE = pytest.StashKey[object]()
POSTGRES_ENABLED = pytest.StashKey[bool]()


def pytest_configure(config):
    try:
        config.stash[CURRENT_STAGE] = parse_stage(os.environ.get("HARNESS_STAGE"))
        config.stash[POSTGRES_ENABLED] = parse_postgres_flag(os.environ.get("HARNESS_POSTGRES"))
    except ValueError as exc:
        raise pytest.UsageError(str(exc)) from exc


def pytest_collection_modifyitems(config, items):
    current = config.stash[CURRENT_STAGE]
    enabled = config.stash[POSTGRES_ENABLED]
    for item in items:
        reason = None
        marker = item.get_closest_marker("stage")
        if marker is not None:
            try:
                stage = marker_stage(marker.args, marker.kwargs)
            except ValueError as exc:
                raise pytest.UsageError(f"{item.nodeid}: {exc}") from exc
            reason = pending_reason(stage, current)
        if reason is None:
            has_marker = item.get_closest_marker("postgres") is not None
            reason = postgres_skip_reason(has_marker, enabled)
        if reason is not None:
            item.add_marker(pytest.mark.skip(reason=reason))


@pytest.fixture(scope="session")
def test_database_url():
    from pydantic import ValidationError

    from app.config import get_settings

    settings = None
    try:
        settings = get_settings()
    except ValidationError:
        pass
    if settings is None:
        pytest.fail(POSTGRES_SETTINGS_INVALID, pytrace=False)
    return build_settings_test_url(settings)


@pytest.fixture(scope="session")
def postgres_engine(test_database_url):
    from sqlalchemy import create_engine, text
    from sqlalchemy.exc import OperationalError
    from sqlalchemy.pool import NullPool

    engine = create_engine(test_database_url, poolclass=NullPool)
    reachable = False
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        reachable = True
    except OperationalError:
        engine.dispose()
    if not reachable:
        pytest.fail(POSTGRES_UNAVAILABLE, pytrace=False)
    yield engine
    engine.dispose()


@pytest.fixture
def migrated_engine(postgres_engine):
    from tests.support.migrations import run_alembic

    run_alembic(postgres_engine.url, "upgrade", "head")
    try:
        yield postgres_engine
    finally:
        run_alembic(postgres_engine.url, "upgrade", "head")


@pytest.fixture
def clean_migrated_engine(migrated_engine):
    from sqlalchemy import text

    from tests.support.db_guard import assert_test_database_url

    def truncate():
        assert_test_database_url(migrated_engine.url)
        with migrated_engine.begin() as connection:
            connection.execute(text("TRUNCATE feedback, messages, conversations"))

    truncate()
    try:
        yield migrated_engine
    finally:
        truncate()


@pytest.fixture
def client():
    from fastapi.testclient import TestClient
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool

    from app.db import Base, get_db
    from app.main import app

    engine = create_engine(
        "sqlite+pysqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    session_factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

    def override_get_db():
        session = session_factory()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()
        engine.dispose()
