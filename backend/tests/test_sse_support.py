import uuid

import pytest

from tests.support.sse import SSEFormatError, format_event, parse_sse, validate_sequence

pytestmark = pytest.mark.stage(1)

USER_ID = str(uuid.UUID(int=1))
ASSISTANT_ID = str(uuid.UUID(int=2))
META = {"user_message_id": USER_ID, "assistant_message_id": ASSISTANT_ID}
SOURCE = {
    "title": "Guía de vacaciones",
    "url": None,
    "excerpt": "Ejemplo ficticio de política.",
    "is_example": True,
}


def ev(name, data):
    return {"event": name, "data": data}


def body(*events):
    return b"".join(format_event(event["event"], event["data"]) for event in events)


def full_exchange():
    return [
        ev("meta", META),
        ev("token", {"text": "Para pedir "}),
        ev("token", {"text": "vacaciones…"}),
        ev("sources", [SOURCE]),
        ev("done", {"assistant_message_id": ASSISTANT_ID}),
    ]


def test_ac_1_6_parses_contract_format_into_events():
    raw = (
        "event: token\ndata: {\"text\": \"Año\"}\n\n"
        "event: sources\ndata: []\n\n"
    ).encode("utf-8")
    assert parse_sse(raw) == [ev("token", {"text": "Año"}), ev("sources", [])]


def test_ac_1_6_round_trip_of_full_exchange():
    events = full_exchange()
    assert parse_sse(body(*events)) == events


def test_ac_1_6_format_event_keeps_non_ascii_literal():
    raw = format_event("token", {"text": "ñandú"})
    assert "ñandú".encode("utf-8") in raw
    assert b"\\u" not in raw


def test_ac_1_6_empty_body_has_no_events():
    assert parse_sse(b"") == []


@pytest.mark.parametrize(
    "raw",
    [
        b"event: token\ndata: {\"text\": \"a\"}\n",
        b"event: token\ndata: {\"text\": \"a\"}",
        b"event: token\r\ndata: {\"text\": \"a\"}\r\n\r\n",
        b"event:token\ndata: {\"text\": \"a\"}\n\n",
        b"event: token\ndata:{\"text\": \"a\"}\n\n",
        b"data: {\"text\": \"a\"}\nevent: token\n\n",
        b"event: token\n\n",
        b"event: token\nid: 1\ndata: {\"text\": \"a\"}\n\n",
        b"event: token\ndata: {\"text\": \"a\"}\n\n\n\n",
        b"event: ping\ndata: {}\n\n",
        b"event: token\ndata: {text: a}\n\n",
        b"event: token\ndata: {\"text\": \"\xc3\"}\n\n",
    ],
)
def test_ac_1_6_rejects_malformed_frames(raw):
    with pytest.raises(SSEFormatError):
        parse_sse(raw)


def test_ac_1_6_rejects_ascii_escaped_non_ascii():
    raw = b"event: token\ndata: {\"text\": \"A\\u00f1o\"}\n\n"
    with pytest.raises(SSEFormatError, match="no ASCII escapado"):
        parse_sse(raw)


def test_ac_1_6_allows_escaped_control_characters_and_backslashes():
    raw = b"event: token\ndata: {\"text\": \"a\\nb\\u0001\\\\u00f1\"}\n\n"
    assert parse_sse(raw) == [ev("token", {"text": "a\nb\u0001\\u00f1"})]


def test_ac_1_6_valid_full_sequence():
    assert validate_sequence(full_exchange())[-1]["event"] == "done"


def test_ac_1_6_fallback_with_empty_sources_is_valid():
    events = [
        ev("meta", META),
        ev("token", {"text": "Solo puedo orientar sobre Workday."}),
        ev("sources", []),
        ev("done", {"assistant_message_id": ASSISTANT_ID}),
    ]
    validate_sequence(events)


@pytest.mark.parametrize("cut", [1, 2, 3, 4])
def test_ac_1_6_error_can_replace_any_event_after_meta(cut):
    events = full_exchange()[:cut] + [ev("error", {"message": "Falló la generación."})]
    assert validate_sequence(events)[-1]["event"] == "error"


@pytest.mark.parametrize(
    "events",
    [
        [],
        [ev("token", {"text": "x"})],
        [ev("error", {"message": "x"})],
        [ev("meta", META)],
        [ev("meta", META), ev("sources", []), ev("done", {"assistant_message_id": ASSISTANT_ID})],
        [ev("meta", META), ev("token", {"text": "x"}), ev("done", {"assistant_message_id": ASSISTANT_ID})],
        [ev("meta", META), ev("token", {"text": "x"}), ev("sources", [])],
        [ev("meta", META), ev("meta", META)],
        full_exchange() + [ev("token", {"text": "x"})],
        [ev("meta", META), ev("error", {"message": "x"}), ev("token", {"text": "x"})],
        [ev("meta", META), ev("token", {"text": "x"}), ev("sources", []), ev("sources", [])],
    ],
)
def test_ac_1_6_rejects_invalid_order(events):
    with pytest.raises(SSEFormatError):
        validate_sequence(events)


@pytest.mark.parametrize(
    "index, data",
    [
        (0, {"user_message_id": USER_ID}),
        (0, {"user_message_id": "no-uuid", "assistant_message_id": ASSISTANT_ID}),
        (1, {"text": 5}),
        (1, {"text": "x", "extra": 1}),
        (3, {"title": "x"}),
        (3, [dict(SOURCE, url="https://example.invalid")]),
        (3, [dict(SOURCE, is_example=False)]),
        (3, [{k: v for k, v in SOURCE.items() if k != "excerpt"}]),
        (4, {"assistant_message_id": USER_ID}),
    ],
)
def test_ac_1_6_rejects_payloads_outside_contract(index, data):
    events = full_exchange()
    events[index] = ev(events[index]["event"], data)
    with pytest.raises(SSEFormatError):
        validate_sequence(events)


def test_ac_1_6_rejects_error_without_message():
    with pytest.raises(SSEFormatError):
        validate_sequence([ev("meta", META), ev("error", {"detail": "x"})])
