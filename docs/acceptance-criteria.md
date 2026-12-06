# Criterios de aceptación

Derivados de `docs/contracts.md` y `CLAUDE.md`. Cada criterio tiene un ID `AC-<etapa>.<n>` y una prioridad: **E** (esencial, se escribe y prueba antes de implementar) o **A** (adicional, se agrega al cierre de la etapa). El ID va en el nombre de cada test (`test_ac_1_3_...` en pytest, `it('AC-1.3 ...')` en Vitest).

Los criterios de etapas futuras son breves y se refinan al inicio de cada etapa.

## Cómo correr el harness

```powershell
.\scripts\run-evals.ps1                    # todas las suites: hooks, backend y frontend
.\scripts\run-evals.ps1 -Suite backend     # una sola suite: hooks | backend | frontend
.\scripts\run-evals.ps1 -Postgres          # agrega las pruebas de migraciones sobre workday_test (desde la etapa 2)
```

Por cada suite muestra aprobadas, fallidas y pendientes, y PASS o FAIL. Termina con un resumen y sale con código 1 si alguna suite falla. Una suite falla si tiene tests fallidos o con error, si el comando termina con código distinto de 0 o si falta su entorno (`backend\.venv`, `frontend\node_modules` o npm). Los reportes JUnit se escriben en un directorio temporal fuera del repo y se borran al terminar.

### Etapa actual y tests pendientes

- La única fuente de verdad es `$CurrentStage` en `scripts/run-evals.ps1`. El script la pasa como variable de entorno `HARNESS_STAGE` a pytest y a Vitest, y restaura el valor anterior al terminar.
- pytest: cada test se marca con `@pytest.mark.stage(n)` (o `pytestmark` a nivel de módulo). El marker está registrado en `backend/pytest.ini` con `--strict-markers`. `backend/tests/conftest.py` saltea con motivo `pendiente: etapa n` todo test con `n > HARNESS_STAGE`.
- Vitest: `describeStage(n, nombre, fn)` de `frontend/src/test/stage.js` usa `describe.skipIf` y agrega `(pendiente: etapa n)` al nombre del bloque.
- Pendiente significa salteado, no xfail. Al subir `$CurrentStage`, los tests de esa etapa se ejecutan y quedan en rojo hasta que se implementan.
- Sin `HARNESS_STAGE` (por ejemplo, al correr `pytest` o `npm test` a mano) no se saltea nada: se ejecutan todos los tests, incluidos los de etapas futuras, que fallan. Para reproducir la vista del harness a mano: `$env:HARNESS_STAGE = '1'; pytest`.
- Un `HARNESS_STAGE` inválido (no entero o fuera de 1 a 8) o un marker `stage` mal formado detienen la ejecución con un error claro.

### Activar una etapa

1. qa escribe los criterios E de la etapa en este archivo y sus tests marcados con esa etapa.
2. qa sube `$CurrentStage` en `scripts/run-evals.ps1` y verifica que los tests nuevos están en rojo.
3. El implementador los pone en verde. qa agrega los criterios A y actualiza la matriz.

### Variables de la base de tests

La fixture `test_database_url` arma la URL desde `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_HOST` (por defecto `localhost`), `POSTGRES_PORT` (por defecto `5433`) y `POSTGRES_TEST_DB` (por defecto `workday_test`), y se niega a devolverla si el nombre de la base no termina en `_test`.

## Criterios por etapa

### Etapa 1: harness de evaluación y criterios de aceptación

| ID | P | Criterio |
|---|---|---|
| AC-1.1 | E | `run-evals.ps1` ejecuta las suites hooks, backend y frontend, muestra aprobadas/fallidas/pendientes y PASS/FAIL por suite y un resumen, y sale con 1 si alguna falla o le falta su entorno. |
| AC-1.2 | E | Las 104 pruebas de hooks siguen pasando. |
| AC-1.3 | E | Un test de una etapa mayor que la actual se saltea con motivo `pendiente: etapa N`; sin `HARNESS_STAGE` no se saltea nada; un valor inválido o un marker mal formado es un error. |
| AC-1.4 | E | Los tests corren con `STREAM_DELAY_MS=0`. |
| AC-1.5 | E | La guardia de base rechaza toda base cuyo nombre no termine en `_test`, y la fixture de URL de tests la aplica sin exponer credenciales en el mensaje. |
| AC-1.6 | E | El parser SSE de tests valida estrictamente el formato `event: <nombre>\ndata: <json>\n\n`, JSON UTF-8 sin escapes de caracteres no ASCII, el orden meta → token+ → sources → done (con `error` en lugar de cualquier evento posterior a meta, cerrando el stream) y las formas de cada payload. |
| AC-1.7 | E | Los helpers de fragmentación del backend cortan bytes en tamaños fijos, en todos los cortes de dos partes y dentro de caracteres UTF-8 multibyte, y el original se reconstruye. |
| AC-1.8 | E | Las utilidades del frontend arman eventos SSE con el formato del contrato, fragmentan texto UTF-8 en bytes (incluido el corte dentro de un carácter) y producen un `ReadableStream` de `Uint8Array`. |
| AC-1.9 | A | `-Suite` permite correr una sola suite. |
| AC-1.10 | A | El harness es reproducible: sin red, sin sleeps, sin dependencia de orden, base nueva por test (fixture `client` sobre SQLite en memoria) y reportes fuera del repo. |

### Etapa 2: datos y guías de UX

| ID | P | Criterio |
|---|---|---|
| AC-2.1 | E | `alembic upgrade head` sobre `workday_test` crea `conversations`, `messages` y `feedback` con las columnas, tipos y nulabilidad del contrato. |
| AC-2.2 | E | Restricciones: CHECK de `role` y `rating`, `feedback.message_id` UNIQUE, FKs con ON DELETE CASCADE, defaults `now` en las fechas. |
| AC-2.3 | E | Existe el índice `(conversation_id, created_at)` en `messages`. |
| AC-2.4 | E | `downgrade base` seguido de `upgrade head` funciona y solo corre sobre una base `_test`. |
| AC-2.5 | A | `content.py` define temas con palabras clave y fuentes con `url` nulo, `is_example` verdadero y rótulo "Ejemplo ficticio"; `docs/ux-guidelines.md` existe. |

### Etapa 3: API base

| ID | P | Criterio |
|---|---|---|
| AC-3.1 | E | `GET /api/health` → 200 `{"status": "ok"}`. |
| AC-3.2 | E | `GET /api/capabilities` → 200 con `capabilities`, `limitations`, `examples` (listas de str) y `disclaimer` (str). |
| AC-3.3 | E | `POST /api/conversations` → 201 `{"id", "created_at"}`. |
| AC-3.4 | E | `GET /api/conversations/{id}` → 200 con mensajes ordenados por `created_at` ascendente en la forma Message; 404 si no existe. |
| AC-3.5 | E | `PUT /api/messages/{id}/feedback` hace upsert y devuelve 200 `{"message_id", "rating", "comment", "updated_at"}`; 404 si no existe; 422 si el mensaje no es del asistente, si `rating` es inválido o si `comment` supera 500. |
| AC-3.6 | A | Los errores usan `{"detail": ...}`. |

### Etapa 4: streaming SSE en el backend

| ID | P | Criterio |
|---|---|---|
| AC-4.1 | E | `POST /api/conversations/{id}/messages` → 200 `text/event-stream` con el formato y el orden del contrato. |
| AC-4.2 | E | 422 JSON antes del stream si `content` tiene 0 o más de 1000 caracteres sin contar los espacios de los extremos; 404 si la conversación no existe. |
| AC-4.3 | E | Los mensajes del usuario y del asistente se persisten en un solo commit antes de `meta`; los IDs de `meta` y `done` coinciden con los guardados. |
| AC-4.4 | E | El simulador es determinístico, normaliza minúsculas y tildes, y si no hay tema responde con el respaldo y `sources` vacío. |
| AC-4.5 | E | Cada Source tiene `url` nulo e `is_example` verdadero. |
| AC-4.6 | A | Una desconexión durante el stream no borra la respuesta almacenada. |
| AC-4.7 | A | El JSON de los eventos lleva los caracteres no ASCII sin escapar. |

### Etapa 5: UI base

| ID | P | Criterio |
|---|---|---|
| AC-5.1 | E | La UI muestra capacidades, limitaciones, ejemplos y disclaimer obtenidos de `/api/capabilities`. |
| AC-5.2 | E | La UI crea una conversación y permite enviar un mensaje de 1 a 1000 caracteres sin contar los espacios de los extremos. |
| AC-5.3 | E | Los textos visibles están en español rioplatense. |
| AC-5.4 | A | Un error de la API se muestra con un mensaje en español. |

### Etapa 6: streaming en la UI

| ID | P | Criterio |
|---|---|---|
| AC-6.1 | E | `src/api/sse.js` interpreta eventos con cualquier fragmentación de bytes, incluido el corte dentro de un carácter multibyte. |
| AC-6.2 | E | El texto se muestra a medida que llegan los `token` y las fuentes se muestran rotuladas "Ejemplo ficticio". |
| AC-6.3 | E | Un evento `error` muestra el mensaje y termina la respuesta. |
| AC-6.4 | A | Un stream que termina sin `done` ni `error` se informa como error. |

### Etapa 7: feedback y persistencia en la UI

| ID | P | Criterio |
|---|---|---|
| AC-7.1 | E | El usuario califica una respuesta del asistente como positiva o negativa, con comentario opcional de hasta 500 caracteres, vía `PUT /api/messages/{id}/feedback`. |
| AC-7.2 | E | La conversación se reconstruye desde `GET /api/conversations/{id}` con sus mensajes, fuentes y feedback. |
| AC-7.3 | A | Cambiar una calificación existente la actualiza. |

### Etapa 8: cierre y revisión final

| ID | P | Criterio |
|---|---|---|
| AC-8.1 | E | `.\scripts\run-evals.ps1 -Postgres` termina en verde con todas las etapas activas. |
| AC-8.2 | E | Revisión: sin comentarios en el código, sin secretos, sin dependencias fuera de CLAUDE.md, sin desvíos del contrato ni funcionalidades fuera del alcance. |
| AC-8.3 | A | El README describe cómo levantar y probar el proyecto. |

### Resumen de cantidades

| Etapa | E | A |
|---|---|---|
| 1 | 8 | 2 |
| 2 | 4 | 1 |
| 3 | 5 | 1 |
| 4 | 5 | 2 |
| 5 | 3 | 1 |
| 6 | 3 | 1 |
| 7 | 2 | 1 |
| 8 | 2 | 1 |

## Matriz de trazabilidad

Estados: **Aprobado**, **Fallido**, **Pendiente (etapa N)**. Última ejecución: etapa actual 1.

| Criterio | Test(s) | Estado |
|---|---|---|
| AC-1.1 | Ejecución de `.\scripts\run-evals.ps1` (resumen por suite y código de salida; verificado también el camino FAIL con una etapa mayor) | Aprobado |
| AC-1.2 | `.claude/hooks/tests/Test-Hooks.ps1` (104/104) | Aprobado |
| AC-1.3 | `backend/tests/test_stage_mechanism.py::test_ac_1_3_*`; `frontend/src/test/stage.test.js` (`AC-1.3 ...`); salteo observado en `test_api_health.py` y `test_stream_order.py` | Aprobado |
| AC-1.4 | `backend/tests/test_environment.py::test_ac_1_4_stream_delay_is_zero_in_tests` | Aprobado |
| AC-1.5 | `backend/tests/test_db_guard.py::test_ac_1_5_*` | Aprobado |
| AC-1.6 | `backend/tests/test_sse_support.py::test_ac_1_6_*` | Aprobado |
| AC-1.7 | `backend/tests/test_chunks_support.py::test_ac_1_7_*` | Aprobado |
| AC-1.8 | `frontend/src/test/sse.test.js` (`AC-1.8 ...`) | Aprobado |
| AC-1.9 | Ejecución de `.\scripts\run-evals.ps1 -Suite backend` | Aprobado |
| AC-1.10 | Revisión del harness (fixtures `client` y `test_database_url`, sin red ni sleeps) | Aprobado |
| AC-2.1 a AC-2.5 | Test a escribir en etapa 2 | Pendiente (etapa 2) |
| AC-3.1 | `backend/tests/test_api_health.py::test_ac_3_1_health_returns_ok` | Pendiente (etapa 3) |
| AC-3.2 a AC-3.6 | Test a escribir en etapa 3 | Pendiente (etapa 3) |
| AC-4.1 | `backend/tests/test_stream_order.py::test_ac_4_1_message_stream_follows_contract_format_and_order` | Pendiente (etapa 4) |
| AC-4.2 a AC-4.7 | Test a escribir en etapa 4 | Pendiente (etapa 4) |
| AC-5.1 a AC-5.4 | Test a escribir en etapa 5 | Pendiente (etapa 5) |
| AC-6.1 a AC-6.4 | Test a escribir en etapa 6 | Pendiente (etapa 6) |
| AC-7.1 a AC-7.3 | Test a escribir en etapa 7 | Pendiente (etapa 7) |
| AC-8.1 a AC-8.3 | Test a escribir en etapa 8 | Pendiente (etapa 8) |
