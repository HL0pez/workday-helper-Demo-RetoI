import pytest
from sqlalchemy import MetaData, inspect, text

from tests.support import schema_checks
from tests.support.db_guard import assert_test_database_url
from tests.support.migrations import current_revision, run_alembic, script_directory
from tests.support.schema_spec import (
    APP_TABLES,
    CHECKS,
    COLUMNS,
    FOREIGN_KEYS,
    INDEX,
    TIMESTAMP_COLUMNS,
    type_matches,
)

pytestmark = [pytest.mark.stage(2), pytest.mark.postgres]


def reflected_tables(engine):
    metadata = MetaData()
    metadata.reflect(bind=engine, only=sorted(APP_TABLES))
    return metadata.tables


def app_tables_present(engine):
    return set(inspect(engine).get_table_names()) & APP_TABLES


def test_ac_2_1_upgrade_creates_exactly_contract_tables(migrated_engine):
    names = set(inspect(migrated_engine).get_table_names())
    assert names - {"alembic_version"} == APP_TABLES


def test_ac_2_1_upgrade_leaves_database_at_head(migrated_engine):
    assert current_revision(migrated_engine) == script_directory().get_current_head()


@pytest.mark.parametrize("table_name", sorted(COLUMNS))
def test_ac_2_1_upgrade_columns_types_and_nullability(migrated_engine, table_name):
    inspector = inspect(migrated_engine)
    columns = {c["name"]: c for c in inspector.get_columns(table_name)}
    assert set(columns) == set(COLUMNS[table_name])
    assert inspector.get_pk_constraint(table_name)["constrained_columns"] == ["id"]
    for name, (kind, nullable) in COLUMNS[table_name].items():
        column = columns[name]
        assert type_matches(kind, column["type"]), f"{table_name}.{name}: {column['type']!r}"
        if nullable is not None:
            assert column["nullable"] is nullable, f"{table_name}.{name} nullable"


@pytest.mark.parametrize("table_name, column_name", TIMESTAMP_COLUMNS)
def test_ac_2_2_upgrade_timestamps_default_to_now(migrated_engine, table_name, column_name):
    columns = {c["name"]: c for c in inspect(migrated_engine).get_columns(table_name)}
    default = (columns[column_name]["default"] or "").lower()
    assert "now()" in default or "current_timestamp" in default, default


@pytest.mark.parametrize("table_name, column_name, target_table, target_column", FOREIGN_KEYS)
def test_ac_2_2_upgrade_foreign_keys_cascade(
    migrated_engine, table_name, column_name, target_table, target_column
):
    keys = [
        k
        for k in inspect(migrated_engine).get_foreign_keys(table_name)
        if k["constrained_columns"] == [column_name]
    ]
    assert len(keys) == 1
    assert keys[0]["referred_table"] == target_table
    assert keys[0]["referred_columns"] == [target_column]
    assert (keys[0]["options"].get("ondelete") or "").upper() == "CASCADE"


@pytest.mark.parametrize("table_name, column_name, values", CHECKS)
def test_ac_2_2_upgrade_check_constraints_exist(migrated_engine, table_name, column_name, values):
    texts = [c["sqltext"] for c in inspect(migrated_engine).get_check_constraints(table_name)]
    assert any(
        column_name in t and all(f"'{value}'" in t for value in values) for t in texts
    ), texts


def test_ac_2_2_upgrade_feedback_message_id_unique(migrated_engine):
    inspector = inspect(migrated_engine)
    unique_constraints = [u["column_names"] for u in inspector.get_unique_constraints("feedback")]
    unique_indexes = [i["column_names"] for i in inspector.get_indexes("feedback") if i["unique"]]
    assert ["message_id"] in unique_constraints or ["message_id"] in unique_indexes


def test_ac_2_2_postgres_role_check_is_enforced(clean_migrated_engine):
    schema_checks.check_role_constraint(
        clean_migrated_engine, reflected_tables(clean_migrated_engine)
    )


def test_ac_2_2_postgres_rating_check_is_enforced(clean_migrated_engine):
    schema_checks.check_rating_constraint(
        clean_migrated_engine, reflected_tables(clean_migrated_engine)
    )


def test_ac_2_2_postgres_feedback_is_unique_per_message(clean_migrated_engine):
    schema_checks.check_feedback_unique_per_message(
        clean_migrated_engine, reflected_tables(clean_migrated_engine)
    )


def test_ac_2_2_postgres_foreign_keys_reject_orphans(clean_migrated_engine):
    schema_checks.check_foreign_keys_reject_orphans(
        clean_migrated_engine, reflected_tables(clean_migrated_engine)
    )


def test_ac_2_2_postgres_delete_cascades(clean_migrated_engine):
    schema_checks.check_cascade_delete(
        clean_migrated_engine, reflected_tables(clean_migrated_engine)
    )


def test_ac_2_2_postgres_timestamps_get_server_defaults(clean_migrated_engine):
    schema_checks.check_timestamp_defaults(
        clean_migrated_engine, reflected_tables(clean_migrated_engine)
    )


def test_ac_2_3_upgrade_creates_message_index(migrated_engine):
    table_name, columns = INDEX
    indexes = [i["column_names"] for i in inspect(migrated_engine).get_indexes(table_name)]
    assert columns in indexes


def test_ac_2_4_downgrade_base_then_upgrade_head(migrated_engine):
    url = migrated_engine.url
    run_alembic(url, "downgrade", "base")
    assert app_tables_present(migrated_engine) == set()
    assert current_revision(migrated_engine) is None
    run_alembic(url, "upgrade", "head")
    assert app_tables_present(migrated_engine) == APP_TABLES
    assert current_revision(migrated_engine) == script_directory().get_current_head()


def test_ac_2_4_upgrade_head_is_idempotent(migrated_engine):
    run_alembic(migrated_engine.url, "upgrade", "head")
    assert current_revision(migrated_engine) == script_directory().get_current_head()
    assert app_tables_present(migrated_engine) == APP_TABLES


def test_ac_2_5_fixture_engine_points_to_test_database(postgres_engine):
    assert_test_database_url(postgres_engine.url)
    with postgres_engine.connect() as connection:
        name = connection.execute(text("SELECT current_database()")).scalar_one()
    assert name.endswith("_test")


def test_ac_2_6_development_and_test_databases_exist_and_differ(postgres_engine):
    from app.config import get_settings

    settings = get_settings()
    assert settings.postgres_db != settings.postgres_test_db
    assert settings.postgres_test_db.endswith("_test")
    assert not settings.postgres_db.endswith("_test")
    with postgres_engine.connect() as connection:
        current = connection.execute(text("SELECT current_database()")).scalar_one()
        existing = set(
            connection.execute(
                text("SELECT datname FROM pg_database WHERE datname IN (:dev, :test)"),
                {"dev": settings.postgres_db, "test": settings.postgres_test_db},
            ).scalars()
        )
    assert current == settings.postgres_test_db
    assert existing == {settings.postgres_db, settings.postgres_test_db}
