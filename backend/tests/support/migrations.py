from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.pool import NullPool

from tests.support.db_guard import assert_test_database_url

BACKEND_DIR = Path(__file__).resolve().parents[2]
ALEMBIC_INI = BACKEND_DIR / "alembic.ini"
ALEMBIC_DIR = BACKEND_DIR / "alembic"


def alembic_config():
    from alembic.config import Config

    config = Config(str(ALEMBIC_INI))
    config.set_main_option("script_location", str(ALEMBIC_DIR))
    return config


def script_directory():
    from alembic.script import ScriptDirectory

    return ScriptDirectory.from_config(alembic_config())


def run_alembic(url, action, revision):
    from alembic import command

    if action not in ("upgrade", "downgrade"):
        raise ValueError(f"accion de alembic no permitida: {action}")
    safe_url = assert_test_database_url(url)
    engine = create_engine(safe_url, poolclass=NullPool)
    try:
        with engine.begin() as connection:
            config = alembic_config()
            config.attributes["connection"] = connection
            getattr(command, action)(config, revision)
    finally:
        engine.dispose()


def current_revision(engine):
    from alembic.runtime.migration import MigrationContext

    assert_test_database_url(engine.url)
    with engine.connect() as connection:
        return MigrationContext.configure(connection).get_current_revision()
