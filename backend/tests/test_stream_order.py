import pytest

from tests.support.sse import parse_sse, validate_sequence

pytestmark = pytest.mark.stage(4)


def test_ac_4_1_message_stream_follows_contract_format_and_order(client):
    created = client.post("/api/conversations")
    assert created.status_code == 201
    conversation_id = created.json()["id"]

    response = client.post(
        f"/api/conversations/{conversation_id}/messages",
        json={"content": "¿Cómo pido vacaciones?"},
    )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    events = validate_sequence(parse_sse(response.content))
    assert events[-1]["event"] == "done"
