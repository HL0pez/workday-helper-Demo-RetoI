import uuid
from pathlib import Path

import pytest

from tests.support import migrations
from tests.support.db_guard import build_settings_test_url

pytestmark = pytest.mark.stage(2)

ROOT_DIR = Path(__file__).resolve().parents[2]
ENV_NAMES = (
    "POSTGRES_USER",
    "POSTGRES_PASSWORD",
    "POSTGRES_HOST",
    "POSTGRES_PORT",
    "POSTGRES_DB",
    "POSTGRES_TEST_DB",
)


def fake_credentials():
    return "usuario_" + uuid.uuid4().hex[:8], "ficticia_" + uuid.uuid4().hex


@pytest.fixture
def make_settings(monkeypatch):
    from app.config import Settings

    def factory(env_file=None, **values):
        for name in ENV_NAMES:
            monkeypatch.delenv(name, raising=False)
        for name, value in values.items():
            monkeypatch.setenv(name, value)
        return Settings(_env_file=env_file)

    return factory


@pytest.fixture
def base_env():
    user, password = fake_credentials()
    return {
        "POSTGRES_USER": user,
        "POSTGRES_PASSWORD": password,
        "POSTGRES_HOST": "db.example.invalid",
        "POSTGRES_PORT": "6543",
    }


def test_ac_2_6_get_settings_is_exposed():
    from app.config import Settings, get_settings

    assert callable(get_settings)
    assert isinstance(Settings, type)


def test_ac_2_6_default_database_names_are_separate(make_settings, base_env):
    settings = make_settings(**base_env)
    assert settings.postgres_db == "workday"
    assert settings.postgres_test_db == "workday_test"


def test_ac_2_6_database_url_targets_development_by_default(make_settings, base_env):
    from sqlalchemy.engine import URL

    settings = make_settings(**base_env)
    url = settings.database_url()
    assert isinstance(url, URL)
    assert url.drivername == "postgresql+psycopg"
    assert url.database == "workday"
    assert url.username == base_env["POSTGRES_USER"]
    assert url.password == base_env["POSTGRES_PASSWORD"]
    assert url.host == "db.example.invalid"
    assert url.port == 6543


def test_ac_2_6_test_url_differs_only_in_database(make_settings, base_env):
    settings = make_settings(**base_env)
    development = settings.database_url()
    testing = settings.database_url(settings.postgres_test_db)
    assert testing.database == "workday_test"
    assert development.database != testing.database
    assert testing.set(database=development.database) == development


def test_ac_2_6_url_text_hides_password(make_settings, base_env):
    settings = make_settings(**base_env)
    for url in (settings.database_url(), settings.database_url(settings.postgres_test_db)):
        assert base_env["POSTGRES_PASSWORD"] not in str(url)
        assert base_env["POSTGRES_PASSWORD"] not in repr(url)


def test_ac_2_6_process_variables_override_env_file(make_settings, base_env, tmp_path):
    env_file = tmp_path / "ficticio.env"
    env_file.write_text(
        "POSTGRES_DB=desde_archivo\nPOSTGRES_TEST_DB=desde_archivo_test\n", encoding="utf-8"
    )
    settings = make_settings(env_file=env_file, POSTGRES_DB="desde_proceso", **base_env)
    assert settings.postgres_db == "desde_proceso"
    assert settings.postgres_test_db == "desde_archivo_test"


def test_ac_2_6_settings_read_env_file_at_repository_root():
    from app.config import Settings

    configured = Settings.model_config.get("env_file")
    candidates = configured if isinstance(configured, (list, tuple)) else [configured]
    resolved = {Path(c).resolve() for c in candidates if c is not None}
    assert (ROOT_DIR / ".env").resolve() in resolved


def test_ac_2_5_test_url_builder_accepts_test_database(make_settings, base_env):
    settings = make_settings(**base_env)
    assert build_settings_test_url(settings).database == "workday_test"


@pytest.mark.parametrize("database", ["workday", "workday_test_copia", "produccion"])
def test_ac_2_5_test_url_builder_refuses_non_test_database(make_settings, base_env, database):
    settings = make_settings(POSTGRES_TEST_DB=database, **base_env)
    with pytest.raises(RuntimeError, match="no termina en '_test'") as excinfo:
        build_settings_test_url(settings)
    assert base_env["POSTGRES_PASSWORD"] not in str(excinfo.value)
    assert base_env["POSTGRES_USER"] not in str(excinfo.value)


@pytest.mark.parametrize("action, revision", [("downgrade", "base"), ("upgrade", "head")])
def test_ac_2_5_migrations_refuse_development_database_before_connecting(
    make_settings, base_env, monkeypatch, action, revision
):
    def forbidden(*args, **kwargs):
        raise AssertionError("no debe crear un engine para una base que no es de tests")

    monkeypatch.setattr(migrations, "create_engine", forbidden)
    settings = make_settings(**base_env)
    with pytest.raises(RuntimeError, match="Base rechazada: 'workday'") as excinfo:
        migrations.run_alembic(settings.database_url(settings.postgres_db), action, revision)
    assert base_env["POSTGRES_PASSWORD"] not in str(excinfo.value)


def test_ac_2_5_migration_helper_only_allows_upgrade_and_downgrade():
    with pytest.raises(ValueError):
        migrations.run_alembic("postgresql+psycopg://localhost:5433/workday_test", "stamp", "base")
