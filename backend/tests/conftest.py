import os

import pytest

from tests.support.db_guard import build_test_database_url
from tests.support.stages import marker_stage, parse_stage, pending_reason

os.environ["STREAM_DELAY_MS"] = "0"

CURRENT_STAGE = pytest.StashKey[object]()


def pytest_configure(config):
    try:
        config.stash[CURRENT_STAGE] = parse_stage(os.environ.get("HARNESS_STAGE"))
    except ValueError as exc:
        raise pytest.UsageError(str(exc)) from exc


def pytest_collection_modifyitems(config, items):
    current = config.stash[CURRENT_STAGE]
    for item in items:
        marker = item.get_closest_marker("stage")
        if marker is None:
            continue
        try:
            stage = marker_stage(marker.args, marker.kwargs)
        except ValueError as exc:
            raise pytest.UsageError(f"{item.nodeid}: {exc}") from exc
        reason = pending_reason(stage, current)
        if reason is not None:
            item.add_marker(pytest.mark.skip(reason=reason))


@pytest.fixture
def test_database_url():
    return build_test_database_url(os.environ)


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
