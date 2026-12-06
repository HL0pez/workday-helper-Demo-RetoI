from sqlalchemy import types as sqltypes

APP_TABLES = {"conversations", "messages", "feedback"}

COLUMNS = {
    "conversations": {
        "id": ("uuid", False),
        "created_at": ("timestamptz", False),
    },
    "messages": {
        "id": ("uuid", False),
        "conversation_id": ("uuid", False),
        "role": ("varchar16", None),
        "content": ("text", False),
        "sources": ("json", True),
        "created_at": ("timestamptz", False),
    },
    "feedback": {
        "id": ("uuid", False),
        "message_id": ("uuid", False),
        "rating": ("varchar16", None),
        "comment": ("varchar500", True),
        "created_at": ("timestamptz", False),
        "updated_at": ("timestamptz", False),
    },
}

TIMESTAMP_COLUMNS = [
    ("conversations", "created_at"),
    ("messages", "created_at"),
    ("feedback", "created_at"),
    ("feedback", "updated_at"),
]

FOREIGN_KEYS = [
    ("messages", "conversation_id", "conversations", "id"),
    ("feedback", "message_id", "messages", "id"),
]

CHECKS = [
    ("messages", "role", ("user", "assistant")),
    ("feedback", "rating", ("positive", "negative")),
]

INDEX = ("messages", ["conversation_id", "created_at"])


def _varchar(type_, length):
    return (
        isinstance(type_, sqltypes.String)
        and not isinstance(type_, sqltypes.Text)
        and type_.length == length
    )


def type_matches(kind, type_):
    if kind == "uuid":
        return isinstance(type_, sqltypes.Uuid)
    if kind == "timestamptz":
        return isinstance(type_, sqltypes.DateTime) and type_.timezone is True
    if kind == "varchar16":
        return _varchar(type_, 16)
    if kind == "varchar500":
        return _varchar(type_, 500)
    if kind == "text":
        return isinstance(type_, sqltypes.Text)
    if kind == "json":
        return isinstance(type_, sqltypes.JSON)
    raise ValueError(f"tipo desconocido: {kind}")
