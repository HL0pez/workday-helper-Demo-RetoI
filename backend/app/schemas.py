import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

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


class SourceOut(BaseModel):
    title: str
    url: None
    excerpt: str
    is_example: Literal[True]


class MessageIn(BaseModel):
    content: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]


class MessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    role: Literal["user", "assistant"]
    content: str
    sources: list[SourceOut] | None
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
