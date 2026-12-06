import json

import pytest

from tests.support.sse import format_event as reference_format_event
from tests.support.sse import parse_sse

pytestmark = pytest.mark.stage(4)


@pytest.mark.parametrize(
    ("name", "data"),
    [
        ("meta", {"user_message_id": "00000000-0000-4000-8000-000000000001", "assistant_message_id": "00000000-0000-4000-8000-000000000002"}),
        ("token", {"text": "¿Cómo va? Señal «ñandú» \"comillas\" y ‘simples’\n"}),
        ("sources", [{"title": "Guía (Ejemplo ficticio)", "url": None, "excerpt": "Extracto ficticio.", "is_example": True}]),
        ("sources", []),
        ("done", {"assistant_message_id": "00000000-0000-4000-8000-000000000002"}),
        ("error", {"message": "Ocurrió un error simulado."}),
    ],
)
def test_ac_4_1_format_event_matches_contract(name, data):
    from app.sse import format_event

    formatted = format_event(name, data)
    assert isinstance(formatted, str)
    assert formatted == f"event: {name}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"
    assert formatted.encode("utf-8") == reference_format_event(name, data)
    assert parse_sse(formatted) == [{"event": name, "data": data}]


def test_ac_4_7_format_event_keeps_non_ascii_unescaped():
    from app.sse import format_event

    formatted = format_event("token", {"text": "áéíóú ñ ¿? ¡! «» “”"})
    assert "áéíóú ñ ¿? ¡! «» “”" in formatted
    assert "\\u" not in formatted
