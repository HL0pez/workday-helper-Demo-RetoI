import os

import pytest

pytestmark = pytest.mark.stage(1)


def test_ac_1_4_stream_delay_is_zero_in_tests():
    assert os.environ["STREAM_DELAY_MS"] == "0"
