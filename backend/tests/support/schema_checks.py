import uuid

import pytest
from sqlalchemy import delete, func, insert, select
from sqlalchemy.exc import IntegrityError


def add_conversation(engine, tables):
    conversation_id = uuid.uuid4()
    with engine.begin() as conn:
        conn.execute(insert(tables["conversations"]).values(id=conversation_id))
    return conversation_id


def add_message(engine, tables, conversation_id, role="assistant"):
    message_id = uuid.uuid4()
    with engine.begin() as conn:
        conn.execute(
            insert(tables["messages"]).values(
                id=message_id,
                conversation_id=conversation_id,
                role=role,
                content="Texto ficticio de prueba",
            )
        )
    return message_id


def add_feedback(engine, tables, message_id, rating="positive"):
    feedback_id = uuid.uuid4()
    with engine.begin() as conn:
        conn.execute(
            insert(tables["feedback"]).values(
                id=feedback_id, message_id=message_id, rating=rating, comment=None
            )
        )
    return feedback_id


def count_rows(engine, table):
    with engine.connect() as conn:
        return conn.execute(select(func.count()).select_from(table)).scalar_one()


def check_role_constraint(engine, tables):
    conversation_id = add_conversation(engine, tables)
    add_message(engine, tables, conversation_id, role="user")
    add_message(engine, tables, conversation_id, role="assistant")
    for invalid in ("system", "USER", ""):
        with pytest.raises(IntegrityError):
            add_message(engine, tables, conversation_id, role=invalid)
    assert count_rows(engine, tables["messages"]) == 2


def check_rating_constraint(engine, tables):
    conversation_id = add_conversation(engine, tables)
    first = add_message(engine, tables, conversation_id)
    second = add_message(engine, tables, conversation_id)
    add_feedback(engine, tables, first, rating="positive")
    add_feedback(engine, tables, second, rating="negative")
    third = add_message(engine, tables, conversation_id)
    for invalid in ("neutral", "POSITIVE", ""):
        with pytest.raises(IntegrityError):
            add_feedback(engine, tables, third, rating=invalid)
    assert count_rows(engine, tables["feedback"]) == 2


def check_feedback_unique_per_message(engine, tables):
    conversation_id = add_conversation(engine, tables)
    message_id = add_message(engine, tables, conversation_id)
    add_feedback(engine, tables, message_id, rating="positive")
    with pytest.raises(IntegrityError):
        add_feedback(engine, tables, message_id, rating="negative")
    assert count_rows(engine, tables["feedback"]) == 1


def check_foreign_keys_reject_orphans(engine, tables):
    with pytest.raises(IntegrityError):
        add_message(engine, tables, uuid.uuid4())
    with pytest.raises(IntegrityError):
        add_feedback(engine, tables, uuid.uuid4())


def check_cascade_delete(engine, tables):
    kept = add_conversation(engine, tables)
    kept_message = add_message(engine, tables, kept)
    add_feedback(engine, tables, kept_message)
    doomed = add_conversation(engine, tables)
    doomed_message = add_message(engine, tables, doomed)
    add_message(engine, tables, doomed, role="user")
    add_feedback(engine, tables, doomed_message)
    with engine.begin() as conn:
        conn.execute(delete(tables["conversations"]).where(tables["conversations"].c.id == doomed))
    assert count_rows(engine, tables["messages"]) == 1
    assert count_rows(engine, tables["feedback"]) == 1
    with engine.begin() as conn:
        conn.execute(delete(tables["messages"]).where(tables["messages"].c.id == kept_message))
    assert count_rows(engine, tables["feedback"]) == 0
    assert count_rows(engine, tables["conversations"]) == 1


def check_timestamp_defaults(engine, tables):
    conversation_id = add_conversation(engine, tables)
    message_id = add_message(engine, tables, conversation_id)
    feedback_id = add_feedback(engine, tables, message_id)
    with engine.connect() as conn:
        conversation = conn.execute(
            select(tables["conversations"]).where(tables["conversations"].c.id == conversation_id)
        ).mappings().one()
        message = conn.execute(
            select(tables["messages"]).where(tables["messages"].c.id == message_id)
        ).mappings().one()
        feedback = conn.execute(
            select(tables["feedback"]).where(tables["feedback"].c.id == feedback_id)
        ).mappings().one()
    assert conversation["created_at"] is not None
    assert message["created_at"] is not None
    assert message["sources"] is None
    assert feedback["created_at"] is not None
    assert feedback["updated_at"] is not None
