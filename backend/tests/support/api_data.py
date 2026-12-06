import uuid
from datetime import datetime, timedelta, timezone

BASE_TIME = datetime(2026, 1, 15, 12, 0, 0, tzinfo=timezone.utc)

MESSAGE_KEYS = {"id", "role", "content", "sources", "created_at", "feedback"}
FEEDBACK_KEYS = {"rating", "comment"}
FEEDBACK_RESPONSE_KEYS = {"message_id", "rating", "comment", "updated_at"}
SOURCE_KEYS = {"title", "url", "excerpt", "is_example"}


def fictitious_source(n=1):
    return {
        "title": f"Fuente de prueba {n} (Ejemplo ficticio)",
        "url": None,
        "excerpt": f"Extracto ficticio número {n}.",
        "is_example": True,
    }


def at(minutes):
    return BASE_TIME + timedelta(minutes=minutes)


def add_conversation(session, created_at=None):
    from app.models import Conversation

    conversation = Conversation(id=uuid.uuid4(), created_at=created_at or BASE_TIME)
    session.add(conversation)
    session.commit()
    return conversation.id


def add_message(session, conversation_id, role, content, created_at, sources=None):
    from app.models import Message

    message = Message(
        id=uuid.uuid4(),
        conversation_id=conversation_id,
        role=role,
        content=content,
        sources=sources,
        created_at=created_at,
    )
    session.add(message)
    session.commit()
    return message.id


def add_feedback(session, message_id, rating, comment=None, updated_at=None):
    from app.models import Feedback

    stamp = updated_at or BASE_TIME
    feedback = Feedback(
        id=uuid.uuid4(),
        message_id=message_id,
        rating=rating,
        comment=comment,
        created_at=stamp,
        updated_at=stamp,
    )
    session.add(feedback)
    session.commit()
    return feedback.id


def feedback_rows(session, message_id):
    from sqlalchemy import select

    from app.models import Feedback

    session.expire_all()
    return list(session.scalars(select(Feedback).where(Feedback.message_id == message_id)))


def parse_datetime(value):
    assert isinstance(value, str), value
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return as_utc(parsed)


def as_utc(value):
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def parse_uuid(value):
    assert isinstance(value, str), value
    return uuid.UUID(value)
