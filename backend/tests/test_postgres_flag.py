import pytest

from tests.support.postgres import (
    POSTGRES_SETTINGS_INVALID,
    POSTGRES_SKIP_REASON,
    POSTGRES_UNAVAILABLE,
    parse_postgres_flag,
    postgres_skip_reason,
)

pytestmark = pytest.mark.stage(2)


@pytest.mark.parametrize("value", [None, "", " ", "0"])
def test_ac_2_10_postgres_disabled_by_default(value):
    assert parse_postgres_flag(value) is False


def test_ac_2_10_postgres_enabled_with_one():
    assert parse_postgres_flag("1") is True


@pytest.mark.parametrize("value", ["si", "true", "2", "-1"])
def test_ac_2_10_invalid_postgres_flag_is_rejected(value):
    with pytest.raises(ValueError, match="HARNESS_POSTGRES invalida"):
        parse_postgres_flag(value)


def test_ac_2_10_postgres_tests_skip_with_distinct_reason():
    assert postgres_skip_reason(True, False) == "requiere -Postgres"
    assert POSTGRES_SKIP_REASON == "requiere -Postgres"
    assert not POSTGRES_SKIP_REASON.startswith("pendiente")


@pytest.mark.parametrize("marker, enabled", [(True, True), (False, False), (False, True)])
def test_ac_2_10_other_tests_are_not_skipped_for_postgres(marker, enabled):
    assert postgres_skip_reason(marker, enabled) is None


def test_ac_2_10_unavailable_message_points_to_docker_compose():
    assert "docker compose up -d" in POSTGRES_UNAVAILABLE
    assert "docker compose up -d" in POSTGRES_SETTINGS_INVALID


def test_ac_2_10_postgres_marker_is_registered(request):
    assert any(line.startswith("postgres:") for line in request.config.getini("markers"))
