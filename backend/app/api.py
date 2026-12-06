import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app import content
from app.config import get_settings
from app.db import get_db
from app.models import Conversation, Feedback, Message
from app.schemas import (
    CapabilitiesOut,
    ConversationCreatedOut,
    ConversationOut,
    FeedbackIn,
    FeedbackOut,
    HealthOut,
    MessageIn,
    MessageOut,
)
from app.simulator import simulate
from app.sse import stream_reply

router = APIRouter()


@router.get("/health", response_model=HealthOut)
def health() -> HealthOut:
    return HealthOut(status="ok")


@router.get("/capabilities", response_model=CapabilitiesOut)
def capabilities() -> CapabilitiesOut:
    return CapabilitiesOut(
        capabilities=content.CAPABILITIES,
        limitations=content.LIMITATIONS,
        examples=content.EXAMPLES,
        disclaimer=content.DISCLAIMER,
    )


@router.post("/conversations", response_model=ConversationCreatedOut, status_code=status.HTTP_201_CREATED)
def create_conversation(db: Session = Depends(get_db)) -> ConversationCreatedOut:
    conversation = Conversation(id=uuid.uuid4())
    db.add(conversation)
    db.commit()
    db.refresh(conversation)
    return ConversationCreatedOut.model_validate(conversation)


@router.get("/conversations/{conversation_id}", response_model=ConversationOut)
def get_conversation(conversation_id: uuid.UUID, db: Session = Depends(get_db)) -> ConversationOut:
    conversation = db.get(Conversation, conversation_id)
    if conversation is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversación no encontrada.")
    messages = db.scalars(
        select(Message)
        .where(Message.conversation_id == conversation_id)
        .order_by(Message.created_at, Message.id)
        .options(selectinload(Message.feedback))
    ).all()
    return ConversationOut(
        id=conversation.id,
        created_at=conversation.created_at,
        messages=[MessageOut.model_validate(message) for message in messages],
    )


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _next_timestamp(db: Session, conversation_id: uuid.UUID) -> datetime:
    now = datetime.now(timezone.utc)
    latest = db.scalar(select(func.max(Message.created_at)).where(Message.conversation_id == conversation_id))
    if latest is None:
        return now
    return max(now, _as_utc(latest) + timedelta(microseconds=1))


@router.post("/conversations/{conversation_id}/messages")
def post_message(conversation_id: uuid.UUID, payload: MessageIn, db: Session = Depends(get_db)) -> StreamingResponse:
    conversation = db.get(Conversation, conversation_id)
    if conversation is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversación no encontrada.")
    reply = simulate(payload.content)
    base = _next_timestamp(db, conversation_id)
    user_message = Message(
        id=uuid.uuid4(),
        conversation_id=conversation_id,
        role="user",
        content=payload.content,
        sources=None,
        created_at=base,
    )
    assistant_message = Message(
        id=uuid.uuid4(),
        conversation_id=conversation_id,
        role="assistant",
        content=reply.text,
        sources=reply.sources,
        created_at=base + timedelta(microseconds=1),
    )
    user_id = str(user_message.id)
    assistant_id = str(assistant_message.id)
    db.add_all([user_message, assistant_message])
    db.commit()
    return StreamingResponse(
        stream_reply(user_id, assistant_id, reply.text, reply.sources, get_settings().stream_delay_ms),
        media_type="text/event-stream",
    )


@router.put("/messages/{message_id}/feedback", response_model=FeedbackOut)
def put_feedback(message_id: uuid.UUID, payload: FeedbackIn, db: Session = Depends(get_db)) -> FeedbackOut:
    message = db.get(Message, message_id)
    if message is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Mensaje no encontrado.")
    if message.role != "assistant":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Solo se pueden calificar respuestas del asistente.",
        )
    now = datetime.now(timezone.utc)
    feedback = db.scalars(select(Feedback).where(Feedback.message_id == message_id)).first()
    if feedback is None:
        feedback = Feedback(id=uuid.uuid4(), message_id=message_id, created_at=now)
        db.add(feedback)
    feedback.rating = payload.rating
    feedback.comment = payload.comment
    feedback.updated_at = now
    db.commit()
    return FeedbackOut(
        message_id=feedback.message_id,
        rating=feedback.rating,
        comment=feedback.comment,
        updated_at=feedback.updated_at,
    )
