# Contratos entre componentes

Fuente de verdad para frontend, backend, datos y qa. Cualquier cambio requiere aprobación del usuario.

## 1. Modelo de datos (PostgreSQL)

### conversations
| Columna | Tipo | Restricciones |
|---|---|---|
| id | UUID | PK |
| created_at | timestamptz | NOT NULL, default now |

### messages
| Columna | Tipo | Restricciones |
|---|---|---|
| id | UUID | PK |
| conversation_id | UUID | FK → conversations.id, ON DELETE CASCADE, NOT NULL |
| role | varchar(16) | CHECK role IN ('user', 'assistant') |
| content | text | NOT NULL |
| sources | JSON | NULL (solo en mensajes del asistente) |
| created_at | timestamptz | NOT NULL, default now |

Índice: (conversation_id, created_at).

### feedback
| Columna | Tipo | Restricciones |
|---|---|---|
| id | UUID | PK |
| message_id | UUID | FK → messages.id, ON DELETE CASCADE, UNIQUE, NOT NULL |
| rating | varchar(16) | CHECK rating IN ('positive', 'negative') |
| comment | varchar(500) | NULL |
| created_at | timestamptz | NOT NULL, default now |
| updated_at | timestamptz | NOT NULL, default now |

## 2. API REST

Prefijo `/api`. JSON en request y response. Los errores usan el formato por defecto de FastAPI: `{"detail": ...}`.

| Método y ruta | Request | Respuestas |
|---|---|---|
| GET /health | — | 200 `{"status": "ok"}` |
| GET /capabilities | — | 200 `{"capabilities": [str], "limitations": [str], "examples": [str], "disclaimer": str}` |
| POST /conversations | — | 201 `{"id": uuid, "created_at": datetime}` |
| GET /conversations/{id} | — | 200 `{"id", "created_at", "messages": [Message]}` · 404 |
| POST /conversations/{id}/messages | `{"content": str}` (1 a 1000 caracteres, sin contar los espacios de los extremos) | 200 `text/event-stream` · 404 · 422 (JSON, antes de iniciar el stream) |
| PUT /messages/{id}/feedback | `{"rating": "positive" \| "negative", "comment": str \| null}` (comment ≤ 500) | 200 `{"message_id", "rating", "comment", "updated_at"}` · 404 · 422 si el mensaje no es del asistente |

Message:
```json
{
  "id": "uuid",
  "role": "user | assistant",
  "content": "texto",
  "sources": [Source] | null,
  "created_at": "datetime",
  "feedback": {"rating": "positive | negative", "comment": "texto | null"} | null
}
```

Los mensajes se devuelven ordenados por `created_at` ascendente. El PUT de feedback es un upsert: crea el registro, o actualiza el existente si ya hay uno para ese mensaje.

## 3. Eventos SSE

Cada evento tiene la forma `event: <nombre>\ndata: <json>\n\n`. El JSON va en UTF-8 sin escapar los caracteres no ASCII (`ensure_ascii=False`).

Orden obligatorio:
1. `meta`: `{"user_message_id": uuid, "assistant_message_id": uuid}`
2. `token` (se repite una o más veces): `{"text": str}`
3. `sources`: `[Source]` (lista vacía en la respuesta de respaldo)
4. `done`: `{"assistant_message_id": uuid}`

`error`: `{"message": str}`. Puede aparecer en lugar de cualquier evento posterior a `meta`, y cierra el stream.

Source:
```json
{"title": str, "url": null, "excerpt": str, "is_example": true}
```

## 4. Persistencia del intercambio

- El backend genera la respuesta simulada completa y persiste el mensaje del usuario y el del asistente en una única transacción (un solo commit), antes de emitir `meta`. Se guardan los dos o ninguno.
- Si el cliente se desconecta durante el stream, la respuesta ya almacenada no se elimina. Al recargar la conversación se ve completa.

## 5. Simulador

- Busca palabras clave en el texto normalizado (minúsculas, sin tildes) y elige uno de los temas definidos en `backend/app/content.py`.
- Si ningún tema coincide, devuelve una respuesta de respaldo que explica el alcance del asistente, sin fuentes.
- Es determinístico: la misma entrada produce siempre la misma salida.
- La latencia simulada se controla con `STREAM_DELAY_MS`, que vale 0 en los tests.
