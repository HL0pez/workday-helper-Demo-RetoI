import uuid

import pytest

from tests.support.db_guard import assert_test_database_url, build_test_database_url

pytestmark = pytest.mark.stage(1)


@pytest.mark.parametrize(
    "url",
    [
        "postgresql+psycopg://localhost:5433/workday_test",
        "postgresql+psycopg://db.example.invalid/otra_base_test",
    ],
)
def test_ac_1_5_accepts_database_ending_in_test(url):
    assert assert_test_database_url(url).database.endswith("_test")


@pytest.mark.parametrize(
    "url",
    [
        "postgresql+psycopg://localhost:5433/workday",
        "postgresql+psycopg://localhost:5433/workday_test_copia",
        "postgresql+psycopg://localhost:5433/workday_TEST",
        "postgresql+psycopg://localhost:5433/test",
        "postgresql+psycopg://localhost:5433/",
        "sqlite+pysqlite://",
    ],
)
def test_ac_1_5_rejects_database_not_ending_in_test(url):
    with pytest.raises(RuntimeError, match="no termina en '_test'"):
        assert_test_database_url(url)


def test_ac_1_5_builds_default_test_url_from_environment():
    url = build_test_database_url({})
    assert url.drivername == "postgresql+psycopg"
    assert url.host == "localhost"
    assert url.port == 5433
    assert url.database == "workday_test"


def test_ac_1_5_fixture_builder_refuses_development_database():
    with pytest.raises(RuntimeError, match="Base rechazada: 'workday'"):
        build_test_database_url({"POSTGRES_TEST_DB": "workday"})


def test_ac_1_5_rejection_does_not_leak_credentials():
    fake_user = "usuario_" + uuid.uuid4().hex[:8]
    fake_password = "ficticia_" + uuid.uuid4().hex
    env = {
        "POSTGRES_USER": fake_user,
        "POSTGRES_PASSWORD": fake_password,
        "POSTGRES_TEST_DB": "workday",
    }
    with pytest.raises(RuntimeError) as excinfo:
        build_test_database_url(env)
    assert fake_password not in str(excinfo.value)
    assert fake_user not in str(excinfo.value)


def test_ac_1_5_accepted_url_keeps_fake_credentials_out_of_its_text():
    fake_password = "ficticia_" + uuid.uuid4().hex
    url = build_test_database_url({"POSTGRES_USER": "usuario", "POSTGRES_PASSWORD": fake_password})
    assert url.password == fake_password
    assert fake_password not in str(url)
