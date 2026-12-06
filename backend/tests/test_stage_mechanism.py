import pytest

from tests.support.stages import marker_stage, parse_stage, pending_reason

pytestmark = pytest.mark.stage(1)


@pytest.mark.parametrize("value", [None, "", "   "])
def test_ac_1_3_undefined_stage_means_no_pending(value):
    assert parse_stage(value) is None
    assert pending_reason(8, parse_stage(value)) is None


@pytest.mark.parametrize("value, expected", [("1", 1), (" 4 ", 4), ("8", 8)])
def test_ac_1_3_valid_stage_is_parsed(value, expected):
    assert parse_stage(value) == expected


@pytest.mark.parametrize("value", ["0", "9", "-1", "uno", "2.5", "²"])
def test_ac_1_3_invalid_stage_is_rejected(value):
    with pytest.raises(ValueError, match="HARNESS_STAGE invalida"):
        parse_stage(value)


def test_ac_1_3_higher_stage_is_pending_with_reason():
    assert pending_reason(3, 1) == "pendiente: etapa 3"


@pytest.mark.parametrize("test_stage, current", [(1, 1), (2, 3), (8, 8)])
def test_ac_1_3_current_or_lower_stage_runs(test_stage, current):
    assert pending_reason(test_stage, current) is None


@pytest.mark.parametrize(
    "args, kwargs",
    [((), {}), ((1, 2), {}), (("3",), {}), ((True,), {}), ((0,), {}), ((9,), {}), ((), {"n": 2})],
)
def test_ac_1_3_malformed_stage_marker_is_rejected(args, kwargs):
    with pytest.raises(ValueError, match="marker stage"):
        marker_stage(args, kwargs)


def test_ac_1_3_stage_marker_is_registered_and_strict(request):
    assert request.config.option.strict_markers is True
    assert any(line.startswith("stage(n)") for line in request.config.getini("markers"))
