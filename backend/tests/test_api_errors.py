import uuid

import pytest

from tests.support.api_data import add_conversation, add_message, at

pytestmark = pytest.mark.stage(3)


def assert_default_error_format(response, status_code):
    assert response.status_code == status_code
    assert response.headers["content-type"].startswith("application/json")
    body = response.json()
    assert isinstance(body, dict)
    assert "detail" in body


@pytest.fixture
def seeded_messages(db_session):
    conversation_id = add_conversation(db_session)
    user_id = add_message(db_session, conversation_id, "user", "Consulta ficticia.", at(1))
    assistant_id = add_message(db_session, conversation_id, "assistant", "Respuesta simulada.", at(2))
    return {"user": user_id, "assistant": assistant_id}


def test_ac_3_6_unknown_conversation_404_uses_detail(client):
    response = client.get(f"/api/conversations/{uuid.uuid4()}")
    assert_default_error_format(response, 404)


def test_ac_3_6_unknown_message_feedback_404_uses_detail(client):
    response = client.put(f"/api/messages/{uuid.uuid4()}/feedback", json={"rating": "positive", "comment": None})
    assert_default_error_format(response, 404)


def test_ac_3_6_user_message_feedback_422_uses_detail(client, seeded_messages):
    response = client.put(
        f"/api/messages/{seeded_messages['user']}/feedback", json={"rating": "positive", "comment": None}
    )
    assert_default_error_format(response, 422)


@pytest.mark.parametrize(
    "payload",
    [{}, {"rating": "neutral"}, {"rating": "positive", "comment": "x" * 501}],
    ids=["sin-rating", "rating-invalido", "comment-largo"],
)
def test_ac_3_6_feedback_validation_422_uses_detail(client, seeded_messages, payload):
    response = client.put(f"/api/messages/{seeded_messages['assistant']}/feedback", json=payload)
    assert_default_error_format(response, 422)
