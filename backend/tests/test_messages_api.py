import uuid
from datetime import datetime, timezone
from time import perf_counter

import pytest
from sqlalchemy import func, select

from app import content
from tests.support.api_data import MESSAGE_KEYS, add_conversation, parse_datetime
from tests.support.sse import parse_sse, validate_sequence
from tests.support.streaming import (
    FALLBACK_QUESTION,
    TOPIC_QUESTION,
    exchange,
    get_messages,
    hooked_client,
    new_conversation,
    read_first_event,
    send_message,
    stored_messages,
    summarize,
)

pytestmark = pytest.mark.stage(4)


def topic(topic_id):
    return next(item for item in content.TOPICS if item["id"] == topic_id)


def message_count(session):
    from app.models import Message

    session.expire_all()
    return session.scalar(select(func.count()).select_from(Message))


def assert_json_error(response, status_code):
    assert response.status_code == status_code
    assert response.headers["content-type"].startswith("application/json")
    assert not response.content.startswith(b"event:")
    body = response.json()
    assert isinstance(body, dict)
    assert "detail" in body


@pytest.mark.parametrize("question", [TOPIC_QUESTION, FALLBACK_QUESTION], ids=["tema", "respaldo"])
def test_ac_4_1_stream_has_contract_content_type_and_event_order(client, question):
    conversation_id = new_conversation(client)
    response = send_message(client, conversation_id, question)

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    events = validate_sequence(parse_sse(response.content))
    names = [event["event"] for event in events]
    assert names[0] == "meta"
    assert names[-2:] == ["sources", "done"]
    assert names.count("meta") == 1
    assert names.count("token") >= 1
    assert set(names[1:-2]) == {"token"}
    assert events[-1]["data"]["assistant_message_id"] == events[0]["data"]["assistant_message_id"]


@pytest.mark.parametrize(
    "payload",
    [
        {"content": ""},
        {"content": " "},
        {"content": "        "},
        {"content": "x" * 1001},
        {"content": "   " + "x" * 1001 + "   "},
        {},
        {"content": None},
    ],
    ids=["vacio", "un-espacio", "solo-espacios", "1001", "1001-con-espacios", "sin-content", "content-null"],
)
def test_ac_4_2_invalid_content_returns_422_json_without_persisting(client, db_session, payload):
    conversation_id = add_conversation(db_session)
    response = client.post(f"/api/conversations/{conversation_id}/messages", json=payload)
    assert_json_error(response, 422)
    assert message_count(db_session) == 0


@pytest.mark.parametrize(
    "payload",
    [{"content": 123}, {"content": ["hola"]}, {"content": {"text": "hola"}}],
    ids=["numero", "lista", "objeto"],
)
def test_ac_4_2_non_string_content_returns_422_json_without_persisting(client, db_session, payload):
    conversation_id = add_conversation(db_session)
    response = client.post(f"/api/conversations/{conversation_id}/messages", json=payload)
    assert_json_error(response, 422)
    assert message_count(db_session) == 0


@pytest.mark.parametrize(
    ("raw", "stored"),
    [
        ("x" * 1000, "x" * 1000),
        ("    " + "x" * 1000 + "    ", "x" * 1000),
        ("a", "a"),
        ("   hola   ", "hola"),
    ],
    ids=["1000", "1000-con-espacios", "un-caracter", "recortado"],
)
def test_ac_4_2_boundary_content_is_accepted_and_stored_stripped(client, db_session, raw, stored):
    conversation_id = new_conversation(client)
    result = exchange(client, conversation_id, raw)
    rows = {str(row.id): row for row in stored_messages(db_session, conversation_id)}
    assert rows[result["user_id"]].content == stored
    assert get_messages(client, conversation_id)[0]["content"] == stored


def test_ac_4_2_unknown_conversation_returns_404_json_without_persisting(client, db_session):
    existing = add_conversation(db_session)
    response = send_message(client, uuid.uuid4(), TOPIC_QUESTION)
    assert_json_error(response, 404)
    assert message_count(db_session) == 0
    assert send_message(client, existing, TOPIC_QUESTION).status_code == 200


def test_ac_4_3_meta_and_done_ids_match_the_stored_messages(client, db_session):
    conversation_id = new_conversation(client)
    result = exchange(client, conversation_id, "  " + TOPIC_QUESTION + "  ")

    rows = stored_messages(db_session, conversation_id)
    assert len(rows) == 2
    by_id = {str(row.id): row for row in rows}
    assert set(by_id) == {result["user_id"], result["assistant_id"]}
    assert result["events"][-1]["data"]["assistant_message_id"] == result["assistant_id"]
    user = by_id[result["user_id"]]
    assistant = by_id[result["assistant_id"]]
    assert (user.role, assistant.role) == ("user", "assistant")
    assert user.content == TOPIC_QUESTION
    assert user.sources is None
    assert assistant.content == result["text"]
    assert assistant.sources == result["sources"]
    assert str(user.conversation_id) == conversation_id
    assert str(assistant.conversation_id) == conversation_id


@pytest.mark.parametrize("question", [TOPIC_QUESTION, FALLBACK_QUESTION], ids=["tema", "respaldo"])
def test_ac_4_3_stored_assistant_message_matches_the_simulator(client, db_session, question):
    from app.simulator import simulate

    conversation_id = new_conversation(client)
    result = exchange(client, conversation_id, question)
    expected = simulate(question)
    assistant = {str(row.id): row for row in stored_messages(db_session, conversation_id)}[result["assistant_id"]]
    assert result["text"] == expected.text
    assert result["sources"] == expected.sources
    assert assistant.content == expected.text
    assert assistant.sources == expected.sources


def test_ac_4_3_messages_are_stored_before_meta_is_emitted(client, api_session_factory, monkeypatch):
    import app.sse

    original = app.sse.split_into_chunks
    seen = []

    def spy(*args, **kwargs):
        session = api_session_factory()
        try:
            seen.append({(str(row.id), row.role) for row in stored_messages(session)})
        finally:
            session.close()
        return original(*args, **kwargs)

    monkeypatch.setattr(app.sse, "split_into_chunks", spy)
    conversation_id = new_conversation(client)
    result = exchange(client, conversation_id, TOPIC_QUESTION)

    assert len(seen) == 1
    assert seen[0] == {(result["user_id"], "user"), (result["assistant_id"], "assistant")}


def test_ac_4_3_exchange_is_persisted_with_a_single_commit(api_session_factory, db_session):
    from sqlalchemy import event

    conversation_id = add_conversation(db_session)
    commits = []

    def configure(session):
        event.listen(session, "after_commit", lambda current: commits.append(current))

    with hooked_client(api_session_factory, configure) as hooked:
        result = exchange(hooked, conversation_id, TOPIC_QUESTION)

    assert len(commits) == 1
    assert {str(row.id) for row in stored_messages(db_session, conversation_id)} == {
        result["user_id"],
        result["assistant_id"],
    }


def test_ac_4_3_stream_does_not_use_the_session_after_meta(api_session_factory, db_session, monkeypatch):
    import app.sse
    from sqlalchemy import event

    conversation_id = add_conversation(db_session)
    log = []
    original = app.sse.split_into_chunks

    def spy(*args, **kwargs):
        log.append("stream")
        return original(*args, **kwargs)

    def configure(session):
        event.listen(session, "do_orm_execute", lambda state: log.append("execute"))
        event.listen(session, "before_flush", lambda current, context, instances: log.append("flush"))
        event.listen(session, "after_commit", lambda current: log.append("commit"))

    monkeypatch.setattr(app.sse, "split_into_chunks", spy)
    with hooked_client(api_session_factory, configure) as hooked:
        exchange(hooked, conversation_id, TOPIC_QUESTION)

    assert log.count("commit") == 1
    assert log.count("stream") == 1
    assert "execute" in log[:log.index("commit")]
    assert "flush" in log[:log.index("commit")]
    assert log.index("commit") < log.index("stream")
    assert log[log.index("stream"):] == ["stream"]


def test_ac_4_3_failed_commit_emits_no_stream_and_stores_nothing(api_session_factory, db_session):
    from sqlalchemy import event
    from sqlalchemy.exc import OperationalError

    conversation_id = add_conversation(db_session)

    def fail(session):
        raise OperationalError("COMMIT", {}, RuntimeError("fallo simulado de commit"))

    def configure(session):
        event.listen(session, "before_commit", fail)

    with hooked_client(api_session_factory, configure, raise_server_exceptions=False) as hooked:
        response = send_message(hooked, conversation_id, TOPIC_QUESTION)

    assert response.status_code >= 500
    assert b"event:" not in response.content
    assert message_count(db_session) == 0


@pytest.mark.parametrize(
    ("question", "topic_id"),
    [("VACACIÓNES", "vacation_request"), ("¿Dónde veo mi LIQUIDACIÓN?", "payslip")],
)
def test_ac_4_4_stream_uses_normalized_topic_matching(client, question, topic_id):
    conversation_id = new_conversation(client)
    result = exchange(client, conversation_id, question)
    assert result["text"] == topic(topic_id)["answer"]
    assert result["sources"] == topic(topic_id)["sources"]


def test_ac_4_4_stream_fallback_has_empty_sources(client):
    conversation_id = new_conversation(client)
    result = exchange(client, conversation_id, FALLBACK_QUESTION)
    assert result["text"] == content.FALLBACK_ANSWER
    assert result["sources"] == []
    assert get_messages(client, conversation_id)[1]["sources"] == []


@pytest.mark.parametrize("question", [TOPIC_QUESTION, FALLBACK_QUESTION], ids=["tema", "respaldo"])
def test_ac_4_4_same_question_produces_the_same_stream(client, question):
    first = exchange(client, new_conversation(client), question)
    second = exchange(client, new_conversation(client), question)
    assert first["tokens"] == second["tokens"]
    assert first["sources"] == second["sources"]


def test_ac_4_5_sources_have_null_url_and_are_examples_in_event_and_get(client):
    from app.schemas import SourceOut

    conversation_id = new_conversation(client)
    result = exchange(client, conversation_id, TOPIC_QUESTION)
    assistant = get_messages(client, conversation_id)[1]

    assert result["sources"]
    assert assistant["sources"] == result["sources"]
    for source in result["sources"] + assistant["sources"]:
        assert set(source) == {"title", "url", "excerpt", "is_example"}
        assert source["url"] is None
        assert source["is_example"] is True
        validated = SourceOut.model_validate(source)
        assert validated.model_dump() == source


@pytest.mark.parametrize(
    "change",
    [
        {"url": "https://ejemplo.invalid/guia"},
        {"is_example": False},
        {"title": None},
        {"excerpt": None},
    ],
    ids=["url-no-nulo", "no-ejemplo", "sin-titulo", "sin-extracto"],
)
def test_ac_4_5_source_schema_rejects_non_contract_sources(change):
    from pydantic import ValidationError

    from app.schemas import MessageOut, SourceOut

    source = {"title": "Guía (Ejemplo ficticio)", "url": None, "excerpt": "Extracto ficticio.", "is_example": True}
    source.update(change)
    with pytest.raises(ValidationError):
        SourceOut.model_validate(source)
    with pytest.raises(ValidationError):
        MessageOut(
            id=uuid.uuid4(),
            role="assistant",
            content="Respuesta simulada.",
            sources=[source],
            created_at=datetime.now(timezone.utc),
            feedback=None,
        )


def test_ac_4_5_message_schema_accepts_null_and_empty_sources():
    from app.schemas import MessageOut

    for sources in (None, []):
        message = MessageOut(
            id=uuid.uuid4(),
            role="assistant",
            content="Respuesta simulada.",
            sources=sources,
            created_at=datetime.now(timezone.utc),
            feedback=None,
        )
        assert message.sources == sources


def test_ac_4_6_disconnect_after_meta_keeps_the_complete_answer(client):
    from app.simulator import simulate

    conversation_id = new_conversation(client)
    url = f"/api/conversations/{conversation_id}/messages"
    with client.stream("POST", url, json={"content": TOPIC_QUESTION}) as response:
        assert response.status_code == 200
        first = read_first_event(response)

    assert first["event"] == "meta"
    messages = get_messages(client, conversation_id)
    expected = simulate(TOPIC_QUESTION)
    assert [m["id"] for m in messages] == [first["data"]["user_message_id"], first["data"]["assistant_message_id"]]
    assert messages[0]["content"] == TOPIC_QUESTION
    assert messages[1]["content"] == expected.text
    assert messages[1]["sources"] == expected.sources


def test_ac_4_7_stream_body_is_utf8_without_escaped_non_ascii(client):
    question = "¿Cómo pido vacaciones? «Ñandú» \"comillas\" ‘simples’ ¡ya!"
    conversation_id = new_conversation(client)
    result = exchange(client, conversation_id, question)

    body = result["body"]
    body.decode("utf-8")
    assert "á".encode("utf-8") in body
    assert b"\\u00" not in body
    assert "Entrá" in result["text"]
    assert any("Guía" in source["title"] for source in result["sources"])


def test_ac_4_7_non_ascii_user_text_round_trips_through_get(client):
    question = "¿Cómo pido vacaciones? «Ñandú» \"comillas\" ‘simples’ ¡ya!"
    conversation_id = new_conversation(client)
    result = exchange(client, conversation_id, question)
    response = client.get(f"/api/conversations/{conversation_id}")

    response.content.decode("utf-8")
    messages = response.json()["messages"]
    assert messages[0]["content"] == question
    assert messages[1]["content"] == result["text"]


def test_ac_4_8_consecutive_exchanges_keep_chronological_order(client):
    conversation_id = new_conversation(client)
    questions = [
        "¿Cómo pido vacaciones?",
        "¿Dónde veo mi recibo de sueldo?",
        "¿Qué hora es en Tokio?",
        "¿Cómo rindo un gasto de viaje?",
        "¿Cómo aviso una licencia por enfermedad?",
    ]
    results = [exchange(client, conversation_id, question) for question in questions]

    messages = get_messages(client, conversation_id)
    expected_ids = [item for result in results for item in (result["user_id"], result["assistant_id"])]
    assert [m["id"] for m in messages] == expected_ids
    assert [m["role"] for m in messages] == ["user", "assistant"] * len(questions)
    assert [m["content"] for m in messages[0::2]] == questions
    assert [m["content"] for m in messages[1::2]] == [result["text"] for result in results]
    stamps = [parse_datetime(m["created_at"]) for m in messages]
    assert all(earlier < later for earlier, later in zip(stamps, stamps[1:]))


def test_ac_4_8_exchange_goes_after_a_message_stored_with_a_later_clock(client, db_session):
    from datetime import timedelta

    from tests.support.api_data import add_message

    conversation_id = add_conversation(db_session)
    later = datetime.now(timezone.utc) + timedelta(days=1)
    previous = add_message(db_session, conversation_id, "assistant", "Respuesta simulada previa.", later, sources=[])
    result = exchange(client, conversation_id, TOPIC_QUESTION)

    messages = get_messages(client, conversation_id)
    assert [m["id"] for m in messages] == [str(previous), result["user_id"], result["assistant_id"]]
    stamps = [parse_datetime(m["created_at"]) for m in messages]
    assert all(earlier < following for earlier, following in zip(stamps, stamps[1:]))


def test_ac_4_8_exchanges_in_other_conversations_do_not_interleave(client):
    first_conversation = new_conversation(client)
    second_conversation = new_conversation(client)
    first = exchange(client, first_conversation, TOPIC_QUESTION)
    other = exchange(client, second_conversation, FALLBACK_QUESTION)
    second = exchange(client, first_conversation, FALLBACK_QUESTION)

    assert [m["id"] for m in get_messages(client, first_conversation)] == [
        first["user_id"],
        first["assistant_id"],
        second["user_id"],
        second["assistant_id"],
    ]
    assert [m["id"] for m in get_messages(client, second_conversation)] == [other["user_id"], other["assistant_id"]]


@pytest.mark.parametrize("question", [TOPIC_QUESTION, FALLBACK_QUESTION], ids=["tema", "respaldo"])
def test_ac_4_9_get_returns_exactly_what_was_streamed(client, question):
    conversation_id = new_conversation(client)
    result = exchange(client, conversation_id, question)

    messages = get_messages(client, conversation_id)
    assert len(messages) == 2
    user, assistant = messages
    for message in messages:
        assert set(message) == MESSAGE_KEYS
        parse_datetime(message["created_at"])
        assert message["feedback"] is None
    assert (user["id"], user["role"], user["content"], user["sources"]) == (
        result["user_id"],
        "user",
        question,
        None,
    )
    assert (assistant["id"], assistant["role"], assistant["content"], assistant["sources"]) == (
        result["assistant_id"],
        "assistant",
        result["text"],
        result["sources"],
    )


def test_ac_4_10_feedback_on_generated_assistant_message(client):
    conversation_id = new_conversation(client)
    result = exchange(client, conversation_id, TOPIC_QUESTION)

    response = client.put(
        f"/api/messages/{result['assistant_id']}/feedback",
        json={"rating": "positive", "comment": "Me sirvió, gracias."},
    )

    assert response.status_code == 200
    assert response.json()["message_id"] == result["assistant_id"]
    assistant = get_messages(client, conversation_id)[1]
    assert assistant["feedback"] == {"rating": "positive", "comment": "Me sirvió, gracias."}


def test_ac_4_10_feedback_on_generated_user_message_returns_422(client):
    conversation_id = new_conversation(client)
    result = exchange(client, conversation_id, TOPIC_QUESTION)

    response = client.put(f"/api/messages/{result['user_id']}/feedback", json={"rating": "negative"})

    assert_json_error(response, 422)
    assert get_messages(client, conversation_id)[0]["feedback"] is None


def test_ac_4_11_failure_after_meta_emits_error_and_keeps_messages(client, monkeypatch):
    import app.sse

    def broken(*args, **kwargs):
        raise RuntimeError("fallo simulado al fragmentar")

    monkeypatch.setattr(app.sse, "split_into_chunks", broken)
    conversation_id = new_conversation(client)
    response = send_message(client, conversation_id, TOPIC_QUESTION)

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    events = validate_sequence(parse_sse(response.content))
    assert [event["event"] for event in events] == ["meta", "error"]
    assert isinstance(events[1]["data"]["message"], str)
    assert events[1]["data"]["message"].strip()
    meta = summarize(events)
    messages = get_messages(client, conversation_id)
    assert [m["id"] for m in messages] == [meta["user_id"], meta["assistant_id"]]
    assert messages[1]["content"] == topic("vacation_request")["answer"]


def test_ac_4_12_settings_read_stream_delay_ms(monkeypatch):
    from app.config import Settings, get_settings

    assert get_settings().stream_delay_ms == 0
    monkeypatch.setenv("STREAM_DELAY_MS", "25")
    settings = Settings()
    assert isinstance(settings.stream_delay_ms, int)
    assert settings.stream_delay_ms == 25


def test_ac_4_12_stream_delay_ms_is_applied_between_tokens(client, monkeypatch):
    import app.sse
    from app.config import get_settings

    delay_ms = 40
    pieces = 5

    def five_chunks(text):
        size = -(-len(text) // pieces)
        return [text[start:start + size] for start in range(0, len(text), size)]

    monkeypatch.setattr(app.sse, "split_into_chunks", five_chunks)
    conversation_id = new_conversation(client)
    monkeypatch.setenv("STREAM_DELAY_MS", str(delay_ms))
    get_settings.cache_clear()

    started = perf_counter()
    result = exchange(client, conversation_id, TOPIC_QUESTION)
    elapsed = perf_counter() - started

    assert len(result["tokens"]) == pieces
    assert result["text"] == topic("vacation_request")["answer"]
    assert elapsed >= (pieces - 1) * delay_ms / 1000 * 0.5
