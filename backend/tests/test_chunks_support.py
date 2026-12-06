import pytest

from tests.support.chunks import chunk_fixed, multibyte_splits, two_part_splits
from tests.support.sse import format_event, parse_sse

pytestmark = pytest.mark.stage(1)

SAMPLE = "Año ñ € 𝄞".encode("utf-8")


@pytest.mark.parametrize("size", [1, 2, 3, 7, 100])
def test_ac_1_7_fixed_chunks_rebuild_original(size):
    chunks = chunk_fixed(SAMPLE, size)
    assert b"".join(chunks) == SAMPLE
    assert all(0 < len(chunk) <= size for chunk in chunks)


def test_ac_1_7_fixed_chunks_of_empty_data():
    assert chunk_fixed(b"", 4) == []


def test_ac_1_7_fixed_chunks_reject_non_positive_size():
    with pytest.raises(ValueError):
        chunk_fixed(SAMPLE, 0)


def test_ac_1_7_two_part_splits_cover_every_cut():
    splits = two_part_splits(b"abcd")
    assert splits == [(b"a", b"bcd"), (b"ab", b"cd"), (b"abc", b"d")]


def test_ac_1_7_two_part_splits_rebuild_original():
    splits = two_part_splits(SAMPLE)
    assert len(splits) == len(SAMPLE) - 1
    assert all(head + tail == SAMPLE for head, tail in splits)


def test_ac_1_7_multibyte_splits_cut_inside_characters():
    splits = multibyte_splits(SAMPLE)
    assert len(splits) == 1 + 1 + 2 + 3
    for head, tail in splits:
        assert head + tail == SAMPLE
        with pytest.raises(UnicodeDecodeError):
            head.decode("utf-8")


def test_ac_1_7_multibyte_splits_require_multibyte_data():
    with pytest.raises(ValueError):
        multibyte_splits(b"solo ascii")


def test_ac_1_7_fragmented_stream_reassembles_to_same_events():
    raw = format_event("token", {"text": "Pedí días libres €"}) + format_event("sources", [])
    expected = parse_sse(raw)
    for head, tail in two_part_splits(raw):
        assert parse_sse(head + tail) == expected
