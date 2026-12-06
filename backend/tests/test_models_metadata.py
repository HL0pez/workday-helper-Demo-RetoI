import importlib

import pytest
from sqlalchemy import CheckConstraint, UniqueConstraint, create_engine, event
from sqlalchemy.pool import StaticPool

from tests.support import schema_checks
from tests.support.schema_spec import (
    APP_TABLES,
    CHECKS,
    COLUMNS,
    FOREIGN_KEYS,
    INDEX,
    TIMESTAMP_COLUMNS,
    type_matches,
)

pytestmark = pytest.mark.stage(2)


@pytest.fixture
def metadata():
    importlib.import_module("app.models")
    from app.db import Base

    return Base.metadata


@pytest.fixture
def sqlite_engine(metadata):
    engine = create_engine(
        "sqlite+pysqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    metadata.create_all(engine)
    try:
        yield engine
    finally:
        engine.dispose()


def test_ac_2_1_models_expose_contract_classes():
    from app.models import Conversation, Feedback, Message

    assert Conversation.__tablename__ == "conversations"
    assert Message.__tablename__ == "messages"
    assert Feedback.__tablename__ == "feedback"


def test_ac_2_1_metadata_declares_exactly_contract_tables(metadata):
    assert set(metadata.tables) == APP_TABLES


@pytest.mark.parametrize("table_name", sorted(COLUMNS))
def test_ac_2_1_metadata_columns_match_contract(metadata, table_name):
    table = metadata.tables[table_name]
    assert set(table.columns.keys()) == set(COLUMNS[table_name])
    assert [c.name for c in table.primary_key.columns] == ["id"]
    for name, (kind, nullable) in COLUMNS[table_name].items():
        column = table.columns[name]
        assert type_matches(kind, column.type), f"{table_name}.{name}: {column.type!r}"
        if nullable is not None:
            assert column.nullable is nullable, f"{table_name}.{name} nullable"


@pytest.mark.parametrize("table_name, column_name", TIMESTAMP_COLUMNS)
def test_ac_2_2_metadata_timestamps_have_default(metadata, table_name, column_name):
    column = metadata.tables[table_name].columns[column_name]
    assert column.server_default is not None or column.default is not None


@pytest.mark.parametrize("table_name, column_name, target_table, target_column", FOREIGN_KEYS)
def test_ac_2_2_metadata_foreign_keys_cascade(
    metadata, table_name, column_name, target_table, target_column
):
    keys = list(metadata.tables[table_name].columns[column_name].foreign_keys)
    assert len(keys) == 1
    key = keys[0]
    assert key.column.table.name == target_table
    assert key.column.name == target_column
    assert (key.ondelete or "").upper() == "CASCADE"


@pytest.mark.parametrize("table_name, column_name, values", CHECKS)
def test_ac_2_2_metadata_declares_check_constraints(metadata, table_name, column_name, values):
    texts = [
        str(c.sqltext)
        for c in metadata.tables[table_name].constraints
        if isinstance(c, CheckConstraint)
    ]
    assert any(
        column_name in text and all(f"'{value}'" in text for value in values) for text in texts
    ), texts


def test_ac_2_2_metadata_feedback_message_id_is_unique(metadata):
    table = metadata.tables["feedback"]
    column = table.columns["message_id"]
    unique_constraints = [
        [c.name for c in constraint.columns]
        for constraint in table.constraints
        if isinstance(constraint, UniqueConstraint)
    ]
    unique_indexes = [[c.name for c in index.columns] for index in table.indexes if index.unique]
    assert (
        column.unique is True
        or ["message_id"] in unique_constraints
        or ["message_id"] in unique_indexes
    )


def test_ac_2_3_metadata_declares_message_index(metadata):
    table_name, columns = INDEX
    indexes = [[c.name for c in index.columns] for index in metadata.tables[table_name].indexes]
    assert columns in indexes


def test_ac_2_2_sqlite_role_check_is_enforced(sqlite_engine, metadata):
    schema_checks.check_role_constraint(sqlite_engine, metadata.tables)


def test_ac_2_2_sqlite_rating_check_is_enforced(sqlite_engine, metadata):
    schema_checks.check_rating_constraint(sqlite_engine, metadata.tables)


def test_ac_2_2_sqlite_feedback_is_unique_per_message(sqlite_engine, metadata):
    schema_checks.check_feedback_unique_per_message(sqlite_engine, metadata.tables)


def test_ac_2_2_sqlite_foreign_keys_reject_orphans(sqlite_engine, metadata):
    schema_checks.check_foreign_keys_reject_orphans(sqlite_engine, metadata.tables)


def test_ac_2_2_sqlite_delete_cascades(sqlite_engine, metadata):
    schema_checks.check_cascade_delete(sqlite_engine, metadata.tables)


def test_ac_2_2_sqlite_timestamps_get_defaults(sqlite_engine, metadata):
    schema_checks.check_timestamp_defaults(sqlite_engine, metadata.tables)
