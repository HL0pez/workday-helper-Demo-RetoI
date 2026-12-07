import pytest
from sqlalchemy import text

from tests.support.streaming import FALLBACK_QUESTION, TOPIC_QUESTION, exchange, get_messages, new_conversation

pytestmark = [pytest.mark.stage(7), pytest.mark.postgres]

COMMENT = "Comentario de prueba: ¿sirvió? «sí» ñ"


def put_feedback(client, message_id, rating, comment):
    response = client.put(f"/api/messages/{message_id}/feedback", json={"rating": rating, "comment": comment})
    assert response.status_code == 200, response.text
    return response.json()


def feedback_rows(session, message_id):
    session.expire_all()
    return session.execute(
        text("SELECT rating, comment FROM feedback WHERE message_id = CAST(:id AS uuid)"),
        {"id": message_id},
    ).all()


def test_ac_7_15_postgres_conversation_is_rebuilt_with_messages_sources_and_feedback(postgres_client, postgres_session):
    conversation_id = new_conversation(postgres_client)
    result = exchange(postgres_client, conversation_id, TOPIC_QUESTION)

    saved = put_feedback(postgres_client, result["assistant_id"], "positive", COMMENT)
    assert saved["message_id"] == result["assistant_id"]
    assert saved["rating"] == "positive"
    assert saved["comment"] == COMMENT

    response = postgres_client.get(f"/api/conversations/{conversation_id}")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["id"] == conversation_id
    messages = body["messages"]
    assert [m["id"] for m in messages] == [result["user_id"], result["assistant_id"]]
    assert [m["role"] for m in messages] == ["user", "assistant"]
    assert messages[0]["content"] == TOPIC_QUESTION
    assert messages[0]["sources"] is None
    assert messages[0]["feedback"] is None
    assert messages[1]["content"] == result["text"]
    assert messages[1]["sources"] == result["sources"]
    assert len(messages[1]["sources"]) > 0
    assert messages[1]["feedback"] == {"rating": "positive", "comment": COMMENT}
    assert feedback_rows(postgres_session, result["assistant_id"]) == [("positive", COMMENT)]


def test_ac_7_15_postgres_second_put_updates_without_duplicating(postgres_client, postgres_session):
    conversation_id = new_conversation(postgres_client)
    result = exchange(postgres_client, conversation_id, TOPIC_QUESTION)

    put_feedback(postgres_client, result["assistant_id"], "positive", None)
    put_feedback(postgres_client, result["assistant_id"], "negative", COMMENT)
    put_feedback(postgres_client, result["assistant_id"], "negative", None)

    assert feedback_rows(postgres_session, result["assistant_id"]) == [("negative", None)]
    total = postgres_session.execute(text("SELECT count(*) FROM feedback")).scalar_one()
    assert total == 1
    messages = get_messages(postgres_client, conversation_id)
    assert messages[1]["feedback"] == {"rating": "negative", "comment": None}


def test_ac_7_15_postgres_new_conversation_keeps_the_previous_one(postgres_client, postgres_session):
    first_id = new_conversation(postgres_client)
    first = exchange(postgres_client, first_id, TOPIC_QUESTION)
    put_feedback(postgres_client, first["assistant_id"], "positive", COMMENT)

    second_id = new_conversation(postgres_client)
    assert second_id != first_id
    second = exchange(postgres_client, second_id, FALLBACK_QUESTION)

    first_messages = get_messages(postgres_client, first_id)
    assert [m["id"] for m in first_messages] == [first["user_id"], first["assistant_id"]]
    assert first_messages[1]["feedback"] == {"rating": "positive", "comment": COMMENT}
    second_messages = get_messages(postgres_client, second_id)
    assert [m["id"] for m in second_messages] == [second["user_id"], second["assistant_id"]]
    assert second_messages[1]["feedback"] is None
    conversations = postgres_session.execute(text("SELECT count(*) FROM conversations")).scalar_one()
    assert conversations == 2
