from sqlalchemy.engine import URL, make_url

TEST_SUFFIX = "_test"


def assert_test_database_url(url):
    parsed = make_url(url) if isinstance(url, str) else url
    name = parsed.database or ""
    if not name.endswith(TEST_SUFFIX):
        raise RuntimeError(
            f"Base rechazada: '{name}' no termina en '{TEST_SUFFIX}'. "
            "Las pruebas de migraciones solo corren sobre una base de tests."
        )
    return parsed


def build_test_database_url(env):
    url = URL.create(
        "postgresql+psycopg",
        username=env.get("POSTGRES_USER"),
        password=env.get("POSTGRES_PASSWORD"),
        host=env.get("POSTGRES_HOST", "localhost"),
        port=int(env.get("POSTGRES_PORT", "5433")),
        database=env.get("POSTGRES_TEST_DB", "workday_test"),
    )
    return assert_test_database_url(url)


def build_settings_test_url(settings):
    return assert_test_database_url(settings.database_url(settings.postgres_test_db))
