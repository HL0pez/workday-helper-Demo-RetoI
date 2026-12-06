from contextlib import contextmanager

from tests.support.api_data import parse_uuid
from tests.support.sse import parse_sse, validate_sequence

TOPIC_QUESTION = "¿Cómo pido vacaciones?"
FALLBACK_QUESTION = "¿Qué hora es en Tokio?"


def new_conversation(client):
    response = client.post("/api/conversations")
    assert response.status_code == 201, response.text
    return response.json()["id"]


def send_message(client, conversation_id, content):
    return client.post(f"/api/conversations/{conversation_id}/messages", json={"content": content})


def summarize(events):
    meta = events[0]["data"]
    tokens = [event["data"]["text"] for event in events if event["event"] == "token"]
    sources = [event["data"] for event in events if event["event"] == "sources"]
    return {
        "events": events,
        "names": [event["event"] for event in events],
        "user_id": meta["user_message_id"],
        "assistant_id": meta["assistant_message_id"],
        "tokens": tokens,
        "text": "".join(tokens),
        "sources": sources[0] if sources else None,
    }


def exchange(client, conversation_id, content):
    response = send_message(client, conversation_id, content)
    assert response.status_code == 200, response.text
    assert response.headers["content-type"].startswith("text/event-stream")
    events = validate_sequence(parse_sse(response.content))
    result = summarize(events)
    result["body"] = response.content
    return result


def get_messages(client, conversation_id):
    response = client.get(f"/api/conversations/{conversation_id}")
    assert response.status_code == 200, response.text
    return response.json()["messages"]


def stored_messages(session, conversation_id=None):
    from sqlalchemy import select

    from app.models import Message

    session.expire_all()
    statement = select(Message)
    if conversation_id is not None:
        statement = statement.where(Message.conversation_id == parse_uuid(str(conversation_id)))
    return list(session.scalars(statement))


def read_first_event(response):
    buffer = b""
    for chunk in response.iter_bytes():
        buffer += chunk
        if b"\n\n" in buffer:
            break
    head = buffer.split(b"\n\n", 1)[0] + b"\n\n"
    return parse_sse(head)[0]


@contextmanager
def hooked_client(session_factory, configure_session, raise_server_exceptions=True):
    from fastapi.testclient import TestClient

    from app.db import get_db
    from app.main import app

    def override_get_db():
        session = session_factory()
        configure_session(session)
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app, raise_server_exceptions=raise_server_exceptions) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()
