import asyncio
import json
from collections.abc import AsyncIterator
from typing import Any

from app.simulator import split_into_chunks

STREAM_ERROR_MESSAGE = "No se pudo completar la respuesta. Recargá la conversación para verla completa."


def format_event(name: str, data: Any) -> str:
    return f"event: {name}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


async def stream_reply(
    user_message_id: str,
    assistant_message_id: str,
    text: str,
    sources: list[dict],
    delay_ms: int,
) -> AsyncIterator[str]:
    yield format_event(
        "meta",
        {"user_message_id": user_message_id, "assistant_message_id": assistant_message_id},
    )
    try:
        chunks = split_into_chunks(text)
        for index, chunk in enumerate(chunks):
            if index > 0 and delay_ms > 0:
                await asyncio.sleep(delay_ms / 1000)
            yield format_event("token", {"text": chunk})
        yield format_event("sources", sources)
        yield format_event("done", {"assistant_message_id": assistant_message_id})
    except Exception:
        yield format_event("error", {"message": STREAM_ERROR_MESSAGE})
