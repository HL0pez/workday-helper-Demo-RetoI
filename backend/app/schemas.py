import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

Rating = Literal["positive", "negative"]


class HealthOut(BaseModel):
    status: str


class CapabilitiesOut(BaseModel):
    capabilities: list[str]
    limitations: list[str]
    examples: list[str]
    disclaimer: str


class ConversationCreatedOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    created_at: datetime


class FeedbackSummaryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    rating: Rating
    comment: str | None


class MessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    role: Literal["user", "assistant"]
    content: str
    sources: Any | None
    created_at: datetime
    feedback: FeedbackSummaryOut | None


class ConversationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    created_at: datetime
    messages: list[MessageOut]


class FeedbackIn(BaseModel):
    rating: Rating
    comment: str | None = Field(default=None, max_length=500)


class FeedbackOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    message_id: uuid.UUID
    rating: Rating
    comment: str | None
    updated_at: datetime
