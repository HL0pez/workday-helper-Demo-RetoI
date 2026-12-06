import uuid
from datetime import datetime, timezone

import pytest

from tests.support.api_data import (
    FEEDBACK_RESPONSE_KEYS,
    add_conversation,
    add_feedback,
    add_message,
    at,
    feedback_rows,
    fictitious_source,
    parse_datetime,
    parse_uuid,
)

pytestmark = pytest.mark.stage(3)

OLD_STAMP = datetime(2020, 1, 1, 0, 0, 0, tzinfo=timezone.utc)


def fictitious_comment(length):
    base = "comentario ficticio "
    return (base * (length // len(base) + 1))[:length]


@pytest.fixture
def assistant_message(db_session):
    conversation_id = add_conversation(db_session)
    add_message(db_session, conversation_id, "user", "¿Cómo pido vacaciones?", at(1))
    return add_message(db_session, conversation_id, "assistant", "Respuesta simulada.", at(2), [fictitious_source()])


@pytest.fixture
def user_message(db_session):
    conversation_id = add_conversation(db_session)
    return add_message(db_session, conversation_id, "user", "Consulta ficticia.", at(1))


def put_feedback(client, message_id, payload):
    return client.put(f"/api/messages/{message_id}/feedback", json=payload)


def test_ac_3_5_create_feedback_returns_200_with_exact_shape(client, db_session, assistant_message):
    response = put_feedback(client, assistant_message, {"rating": "positive", "comment": "Me sirvió."})
    assert response.status_code == 200
    body = response.json()
    assert set(body) == FEEDBACK_RESPONSE_KEYS
    assert parse_uuid(body["message_id"]) == assistant_message
    assert body["rating"] == "positive"
    assert body["comment"] == "Me sirvió."
    parse_datetime(body["updated_at"])


def test_ac_3_5_create_feedback_persists_one_row(client, db_session, assistant_message):
    put_feedback(client, assistant_message, {"rating": "negative", "comment": "No me sirvió."})
    rows = feedback_rows(db_session, assistant_message)
    assert len(rows) == 1
    assert rows[0].rating == "negative"
    assert rows[0].comment == "No me sirvió."


@pytest.mark.parametrize("rating", ["positive", "negative"])
def test_ac_3_5_accepts_both_ratings(client, db_session, assistant_message, rating):
    response = put_feedback(client, assistant_message, {"rating": rating, "comment": None})
    assert response.status_code == 200
    assert response.json()["rating"] == rating
    assert response.json()["comment"] is None


def test_ac_3_5_comment_is_optional_and_defaults_to_null(client, db_session, assistant_message):
    response = put_feedback(client, assistant_message, {"rating": "positive"})
    assert response.status_code == 200
    assert response.json()["comment"] is None
    assert feedback_rows(db_session, assistant_message)[0].comment is None


def test_ac_3_5_comment_of_500_characters_is_accepted(client, db_session, assistant_message):
    comment = fictitious_comment(500)
    response = put_feedback(client, assistant_message, {"rating": "negative", "comment": comment})
    assert response.status_code == 200
    assert response.json()["comment"] == comment


def test_ac_3_5_second_put_updates_the_same_record(client, db_session, assistant_message):
    first = put_feedback(client, assistant_message, {"rating": "positive", "comment": "Primera opinión."})
    second = put_feedback(client, assistant_message, {"rating": "negative", "comment": "Segunda opinión."})
    assert first.status_code == 200
    assert second.status_code == 200
    assert second.json()["rating"] == "negative"
    assert second.json()["comment"] == "Segunda opinión."
    assert parse_datetime(second.json()["updated_at"]) >= parse_datetime(first.json()["updated_at"])
    rows = feedback_rows(db_session, assistant_message)
    assert len(rows) == 1
    assert (rows[0].rating, rows[0].comment) == ("negative", "Segunda opinión.")


def test_ac_3_5_update_assigns_a_newer_updated_at(client, db_session, assistant_message):
    feedback_id = add_feedback(db_session, assistant_message, "positive", "Opinión previa.", updated_at=OLD_STAMP)
    response = put_feedback(client, assistant_message, {"rating": "negative", "comment": None})
    assert response.status_code == 200
    assert parse_datetime(response.json()["updated_at"]) > OLD_STAMP
    rows = feedback_rows(db_session, assistant_message)
    assert [row.id for row in rows] == [feedback_id]
    assert (rows[0].rating, rows[0].comment) == ("negative", None)


def test_ac_3_5_feedback_is_visible_in_conversation(client, db_session, assistant_message):
    put_feedback(client, assistant_message, {"rating": "positive", "comment": "Clara."})
    conversation_id = feedback_rows(db_session, assistant_message)[0].message.conversation_id
    messages = client.get(f"/api/conversations/{conversation_id}").json()["messages"]
    assert messages[1]["feedback"] == {"rating": "positive", "comment": "Clara."}


def test_ac_3_5_unknown_message_returns_404(client, db_session, assistant_message):
    response = put_feedback(client, uuid.uuid4(), {"rating": "positive", "comment": None})
    assert response.status_code == 404


def test_ac_3_5_user_message_returns_422_without_creating_feedback(client, db_session, user_message):
    response = put_feedback(client, user_message, {"rating": "positive", "comment": None})
    assert response.status_code == 422
    assert feedback_rows(db_session, user_message) == []


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"comment": "Sin calificación."},
        {"rating": None},
        {"rating": "neutral"},
        {"rating": "POSITIVE"},
        {"rating": ""},
        {"rating": 1},
    ],
    ids=["vacio", "sin-rating", "rating-null", "rating-desconocido", "mayusculas", "rating-vacio", "rating-numero"],
)
def test_ac_3_5_invalid_rating_returns_422(client, db_session, assistant_message, payload):
    response = put_feedback(client, assistant_message, payload)
    assert response.status_code == 422
    assert feedback_rows(db_session, assistant_message) == []


def test_ac_3_5_comment_longer_than_500_returns_422(client, db_session, assistant_message):
    response = put_feedback(client, assistant_message, {"rating": "positive", "comment": fictitious_comment(501)})
    assert response.status_code == 422
    assert feedback_rows(db_session, assistant_message) == []


def test_ac_3_5_invalid_update_keeps_previous_feedback(client, db_session, assistant_message):
    put_feedback(client, assistant_message, {"rating": "positive", "comment": "Válido."})
    response = put_feedback(client, assistant_message, {"rating": "neutral", "comment": "Inválido."})
    assert response.status_code == 422
    rows = feedback_rows(db_session, assistant_message)
    assert [(row.rating, row.comment) for row in rows] == [("positive", "Válido.")]
