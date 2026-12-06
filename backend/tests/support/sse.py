import json
import re
import uuid

EVENT_NAMES = ("meta", "token", "sources", "done", "error")
SOURCE_KEYS = {"title", "url", "excerpt", "is_example"}
_NON_ASCII_ESCAPE = re.compile(r"(?<!\\)(?:\\\\)*\\u([0-9a-fA-F]{4})")

_TRANSITIONS = {
    None: {"meta"},
    "meta": {"token", "error"},
    "token": {"token", "sources", "error"},
    "sources": {"done", "error"},
    "done": set(),
    "error": set(),
}


class SSEFormatError(ValueError):
    pass


def format_event(name, data):
    return f"event: {name}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n".encode("utf-8")


def parse_sse(body):
    try:
        text = body.decode("utf-8") if isinstance(body, bytes) else body
    except UnicodeDecodeError as exc:
        raise SSEFormatError("el cuerpo no es UTF-8 valido") from exc
    if "\r" in text:
        raise SSEFormatError("el cuerpo contiene retornos de carro")
    if text == "":
        return []
    if not text.endswith("\n\n"):
        raise SSEFormatError("el ultimo evento no termina con una linea en blanco")
    events = []
    for index, block in enumerate(text[:-2].split("\n\n")):
        lines = block.split("\n")
        if len(lines) != 2:
            raise SSEFormatError(f"evento {index}: se esperan exactamente las lineas event y data")
        name_line, data_line = lines
        if not name_line.startswith("event: "):
            raise SSEFormatError(f"evento {index}: falta 'event: '")
        name = name_line[len("event: "):]
        if name not in EVENT_NAMES:
            raise SSEFormatError(f"evento {index}: nombre desconocido {name!r}")
        if not data_line.startswith("data: "):
            raise SSEFormatError(f"evento {index}: falta 'data: '")
        raw = data_line[len("data: "):]
        for match in _NON_ASCII_ESCAPE.finditer(raw):
            if int(match.group(1), 16) >= 0x80:
                raise SSEFormatError(f"evento {index}: caracter no ASCII escapado en el JSON")
        try:
            data = json.loads(raw)
        except json.JSONDecodeError as exc:
            raise SSEFormatError(f"evento {index}: JSON invalido") from exc
        events.append({"event": name, "data": data})
    return events


def _require(condition, message):
    if not condition:
        raise SSEFormatError(message)


def _is_uuid(value):
    if not isinstance(value, str):
        return False
    try:
        uuid.UUID(value)
    except ValueError:
        return False
    return True


def _check_payload(name, data, meta):
    if name == "meta":
        _require(
            isinstance(data, dict)
            and set(data) == {"user_message_id", "assistant_message_id"}
            and all(_is_uuid(value) for value in data.values()),
            "meta invalido",
        )
    elif name == "token":
        _require(
            isinstance(data, dict) and set(data) == {"text"} and isinstance(data["text"], str),
            "token invalido",
        )
    elif name == "sources":
        _require(isinstance(data, list), "sources debe ser una lista")
        for source in data:
            _require(
                isinstance(source, dict)
                and set(source) == SOURCE_KEYS
                and isinstance(source["title"], str)
                and source["url"] is None
                and isinstance(source["excerpt"], str)
                and source["is_example"] is True,
                "source invalida",
            )
    elif name == "done":
        _require(
            isinstance(data, dict)
            and set(data) == {"assistant_message_id"}
            and data["assistant_message_id"] == meta["assistant_message_id"],
            "done invalido o con assistant_message_id distinto al de meta",
        )
    elif name == "error":
        _require(
            isinstance(data, dict) and set(data) == {"message"} and isinstance(data["message"], str),
            "error invalido",
        )


def validate_sequence(events):
    state = None
    meta = None
    for index, event in enumerate(events):
        name = event["event"]
        _require(
            name in _TRANSITIONS[state],
            f"evento {index}: {name!r} no puede seguir a {state!r}",
        )
        _check_payload(name, event["data"], meta)
        if name == "meta":
            meta = event["data"]
        state = name
    _require(state in ("done", "error"), f"el stream termina en {state!r} sin done ni error")
    return events
