import uuid

import pytest

from tests.support.api_data import (
    FEEDBACK_KEYS,
    MESSAGE_KEYS,
    SOURCE_KEYS,
    add_conversation,
    add_feedback,
    add_message,
    at,
    fictitious_source,
    parse_datetime,
    parse_uuid,
)

pytestmark = pytest.mark.stage(3)


def test_ac_3_3_create_conversation_returns_201_with_id_and_created_at(client):
    response = client.post("/api/conversations")
    assert response.status_code == 201
    body = response.json()
    assert set(body) == {"id", "created_at"}
    parse_uuid(body["id"])
    parse_datetime(body["created_at"])


def test_ac_3_3_created_conversation_is_persisted_and_empty(client):
    created = client.post("/api/conversations").json()
    response = client.get(f"/api/conversations/{created['id']}")
    assert response.status_code == 200
    body = response.json()
    assert body["id"] == created["id"]
    assert body["messages"] == []
    parse_datetime(body["created_at"])


def test_ac_3_3_each_post_creates_a_distinct_conversation(client):
    first = client.post("/api/conversations").json()["id"]
    second = client.post("/api/conversations").json()["id"]
    assert first != second
    assert client.get(f"/api/conversations/{first}").status_code == 200
    assert client.get(f"/api/conversations/{second}").status_code == 200


def test_ac_3_4_get_conversation_returns_exact_keys(client, db_session):
    conversation_id = add_conversation(db_session, created_at=at(0))
    response = client.get(f"/api/conversations/{conversation_id}")
    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"id", "created_at", "messages"}
    assert parse_uuid(body["id"]) == conversation_id
    assert parse_datetime(body["created_at"]) == at(0)


def test_ac_3_4_messages_are_ordered_by_created_at_ascending(client, db_session):
    conversation_id = add_conversation(db_session, created_at=at(0))
    third = add_message(db_session, conversation_id, "assistant", "tercero", at(30), [fictitious_source()])
    first = add_message(db_session, conversation_id, "user", "primero", at(10))
    fourth = add_message(db_session, conversation_id, "user", "cuarto", at(40))
    second = add_message(db_session, conversation_id, "assistant", "segundo", at(20), [fictitious_source()])

    messages = client.get(f"/api/conversations/{conversation_id}").json()["messages"]

    assert [parse_uuid(m["id"]) for m in messages] == [first, second, third, fourth]
    assert [m["content"] for m in messages] == ["primero", "segundo", "tercero", "cuarto"]
    stamps = [parse_datetime(m["created_at"]) for m in messages]
    assert stamps == [at(10), at(20), at(30), at(40)]


def test_ac_3_4_message_has_exact_contract_shape(client, db_session):
    conversation_id = add_conversation(db_session)
    add_message(db_session, conversation_id, "user", "¿Cómo pido vacaciones?", at(1))
    add_message(
        db_session,
        conversation_id,
        "assistant",
        "Respuesta simulada de prueba.",
        at(2),
        [fictitious_source(1), fictitious_source(2)],
    )

    user, assistant = client.get(f"/api/conversations/{conversation_id}").json()["messages"]

    for message in (user, assistant):
        assert set(message) == MESSAGE_KEYS
        parse_uuid(message["id"])
        parse_datetime(message["created_at"])
    assert user["role"] == "user"
    assert user["content"] == "¿Cómo pido vacaciones?"
    assert user["sources"] is None
    assert user["feedback"] is None
    assert assistant["role"] == "assistant"
    assert assistant["content"] == "Respuesta simulada de prueba."
    assert assistant["sources"] == [fictitious_source(1), fictitious_source(2)]
    assert all(set(source) == SOURCE_KEYS for source in assistant["sources"])
    assert assistant["feedback"] is None


def test_ac_3_4_message_includes_its_feedback(client, db_session):
    conversation_id = add_conversation(db_session)
    rated = add_message(db_session, conversation_id, "assistant", "con feedback", at(1), [fictitious_source()])
    commented = add_message(db_session, conversation_id, "assistant", "con comentario", at(2), [fictitious_source()])
    add_message(db_session, conversation_id, "assistant", "sin feedback", at(3), [fictitious_source()])
    add_feedback(db_session, rated, "positive")
    add_feedback(db_session, commented, "negative", "Comentario ficticio de prueba.")

    messages = client.get(f"/api/conversations/{conversation_id}").json()["messages"]

    assert messages[0]["feedback"] == {"rating": "positive", "comment": None}
    assert messages[1]["feedback"] == {"rating": "negative", "comment": "Comentario ficticio de prueba."}
    assert set(messages[1]["feedback"]) == FEEDBACK_KEYS
    assert messages[2]["feedback"] is None


def test_ac_3_4_only_messages_of_the_requested_conversation(client, db_session):
    own = add_conversation(db_session)
    other = add_conversation(db_session)
    add_message(db_session, other, "user", "ajeno", at(1))
    mine = add_message(db_session, own, "user", "propio", at(2))

    messages = client.get(f"/api/conversations/{own}").json()["messages"]

    assert [parse_uuid(m["id"]) for m in messages] == [mine]


def test_ac_3_4_unknown_conversation_returns_404(client, db_session):
    add_conversation(db_session)
    response = client.get(f"/api/conversations/{uuid.uuid4()}")
    assert response.status_code == 404
