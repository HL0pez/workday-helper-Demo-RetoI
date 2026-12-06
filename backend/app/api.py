import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app import content
from app.db import get_db
from app.models import Conversation, Feedback, Message
from app.schemas import (
    CapabilitiesOut,
    ConversationCreatedOut,
    ConversationOut,
    FeedbackIn,
    FeedbackOut,
    HealthOut,
    MessageOut,
)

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
