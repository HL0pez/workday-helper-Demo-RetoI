from datetime import datetime, timezone

import pytest
from sqlalchemy import text

from tests.support.api_data import (
    add_feedback,
    add_message,
    at,
    feedback_rows,
    fictitious_source,
    parse_datetime,
    parse_uuid,
)

pytestmark = [pytest.mark.stage(3), pytest.mark.postgres]

OLD_STAMP = datetime(2020, 1, 1, 0, 0, 0, tzinfo=timezone.utc)


def test_ac_3_3_postgres_create_conversation_is_persisted(postgres_client, postgres_session):
    created = postgres_client.post("/api/conversations")
    assert created.status_code == 201
    conversation_id = parse_uuid(created.json()["id"])
    stored = postgres_session.execute(
        text("SELECT created_at FROM conversations WHERE id = :id"), {"id": conversation_id}
    ).scalar_one()
    assert stored.tzinfo is not None
    response = postgres_client.get(f"/api/conversations/{conversation_id}")
    assert response.status_code == 200
    assert response.json()["messages"] == []
    difference = parse_datetime(response.json()["created_at"]) - stored.astimezone(timezone.utc)
    assert abs(difference.total_seconds()) < 1


def test_ac_3_5_postgres_feedback_upsert_updates_timestamptz(postgres_client, postgres_session):
    conversation_id = parse_uuid(postgres_client.post("/api/conversations").json()["id"])
    message_id = add_message(
        postgres_session, conversation_id, "assistant", "Respuesta simulada.", at(1), [fictitious_source()]
    )
    feedback_id = add_feedback(postgres_session, message_id, "positive", "Opinión previa.", updated_at=OLD_STAMP)

    response = postgres_client.put(
        f"/api/messages/{message_id}/feedback", json={"rating": "negative", "comment": "Opinión nueva."}
    )

    assert response.status_code == 200
    assert parse_datetime(response.json()["updated_at"]) > OLD_STAMP
    rows = feedback_rows(postgres_session, message_id)
    assert [row.id for row in rows] == [feedback_id]
    assert (rows[0].rating, rows[0].comment) == ("negative", "Opinión nueva.")
    assert rows[0].updated_at.tzinfo is not None
    assert rows[0].updated_at > OLD_STAMP

    second = postgres_client.put(f"/api/messages/{message_id}/feedback", json={"rating": "positive"})
    assert second.status_code == 200
    assert parse_datetime(second.json()["updated_at"]) >= parse_datetime(response.json()["updated_at"])
    rows = feedback_rows(postgres_session, message_id)
    assert len(rows) == 1
    assert (rows[0].rating, rows[0].comment) == ("positive", None)
