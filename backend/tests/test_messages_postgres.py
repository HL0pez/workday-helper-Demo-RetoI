import pytest
from sqlalchemy import text

from app import content
from tests.support.api_data import parse_datetime
from tests.support.streaming import FALLBACK_QUESTION, TOPIC_QUESTION, exchange, get_messages, new_conversation

pytestmark = [pytest.mark.stage(4), pytest.mark.postgres]

UTF8_QUESTION = "¿Cómo pido vacaciones? «Ñandú» \"comillas\" ‘simples’ ¡ya!"


def stored_rows(session, conversation_id):
    session.expire_all()
    return session.execute(
        text(
            "SELECT id::text AS id, role, content, sources, created_at FROM messages "
            "WHERE conversation_id = CAST(:id AS uuid) ORDER BY created_at, id"
        ),
        {"id": conversation_id},
    ).all()


def test_ac_4_13_postgres_full_exchange_is_persisted(postgres_client, postgres_session):
    conversation_id = new_conversation(postgres_client)
    result = exchange(postgres_client, conversation_id, "  " + UTF8_QUESTION + "  ")

    rows = stored_rows(postgres_session, conversation_id)
    assert [(row.id, row.role) for row in rows] == [
        (result["user_id"], "user"),
        (result["assistant_id"], "assistant"),
    ]
    assert rows[0].content == UTF8_QUESTION
    assert rows[0].sources is None
    assert rows[1].content == result["text"]
    assert rows[1].sources == result["sources"]
    assert all(row.created_at.tzinfo is not None for row in rows)
    assert rows[0].created_at < rows[1].created_at


def test_ac_4_13_postgres_sources_json_and_utf8_are_recovered(postgres_client, postgres_session):
    conversation_id = new_conversation(postgres_client)
    result = exchange(postgres_client, conversation_id, UTF8_QUESTION)
    fallback = exchange(postgres_client, conversation_id, FALLBACK_QUESTION)

    messages = get_messages(postgres_client, conversation_id)
    assert messages[0]["content"] == UTF8_QUESTION
    assert messages[1]["content"] == result["text"]
    assert messages[1]["sources"] == result["sources"]
    assert any("Guía" in source["title"] for source in messages[1]["sources"])
    assert messages[3]["content"] == content.FALLBACK_ANSWER
    assert messages[3]["sources"] == fallback["sources"] == []
    rows = stored_rows(postgres_session, conversation_id)
    assert rows[3].sources == []
    kinds = postgres_session.execute(
        text("SELECT json_typeof(sources) FROM messages WHERE id = CAST(:id AS uuid)"),
        {"id": fallback["assistant_id"]},
    ).scalar_one()
    assert kinds == "array"


def test_ac_4_13_postgres_consecutive_exchanges_keep_order(postgres_client):
    conversation_id = new_conversation(postgres_client)
    questions = [TOPIC_QUESTION, FALLBACK_QUESTION, "¿Dónde veo mi recibo de sueldo?", TOPIC_QUESTION]
    results = [exchange(postgres_client, conversation_id, question) for question in questions]

    messages = get_messages(postgres_client, conversation_id)
    assert [m["id"] for m in messages] == [
        item for result in results for item in (result["user_id"], result["assistant_id"])
    ]
    assert [m["role"] for m in messages] == ["user", "assistant"] * len(questions)
    assert [m["content"] for m in messages[0::2]] == questions
    stamps = [parse_datetime(m["created_at"]) for m in messages]
    assert all(earlier < later for earlier, later in zip(stamps, stamps[1:]))
