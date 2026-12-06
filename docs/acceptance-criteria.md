# Criterios de aceptación

Derivados de `docs/contracts.md` y `CLAUDE.md`. Cada criterio tiene un ID `AC-<etapa>.<n>` y una prioridad: **E** (esencial, se escribe y prueba antes de implementar) o **A** (adicional, se agrega al cierre de la etapa). El ID va en el nombre de cada test (`test_ac_1_3_...` en pytest, `it('AC-1.3 ...')` en Vitest).

Los criterios de etapas futuras son breves y se refinan al inicio de cada etapa.

## Cómo correr el harness

```powershell
.\scripts\run-evals.ps1                    # todas las suites: hooks, backend y frontend
.\scripts\run-evals.ps1 -Suite backend     # una sola suite: hooks | backend | frontend
.\scripts\run-evals.ps1 -Postgres          # agrega las pruebas de migraciones sobre workday_test (desde la etapa 2)
```

Por cada suite muestra aprobadas, fallidas, pendientes y `Req.Postgres`, y PASS o FAIL. Termina con un resumen y sale con código 1 si alguna suite falla. Una suite falla si tiene tests fallidos o con error, si el comando termina con código distinto de 0 o si falta su entorno (`backend\.venv`, `frontend\node_modules` o npm). Los reportes JUnit se escriben en un directorio temporal fuera del repo y se borran al terminar.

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

### Pruebas sobre Postgres

- Se marcan con `@pytest.mark.postgres` (registrado en `backend/pytest.ini`) además de `stage(n)`.
- Solo corren si `HARNESS_POSTGRES=1`. `run-evals.ps1 -Postgres` la define en `1`; sin `-Postgres` la define en `0`, y restaura el valor anterior al terminar. Un valor distinto de vacío, `0` o `1` es un error.
- Sin `-Postgres` se saltean con motivo `requiere -Postgres` y se cuentan en la columna `Req.Postgres`, no en `Pendientes`. Si además su etapa es mayor que la actual, el motivo es `pendiente: etapa n` y cuentan como pendientes.
- Con `-Postgres`, si la configuración no carga o la base no responde, las pruebas postgres terminan en error con un mensaje que indica revisar el `.env` y `docker compose up -d`, y la suite backend es FAIL.
- Cada prueba de migración usa la fixture `migrated_engine`, que deja la base en `head` antes y después de la prueba; las que insertan datos usan `clean_migrated_engine`, que además vacía las tablas antes y después. No hay dependencia de orden.

### Variables de la base de tests

- La fixture `test_database_url` (de sesión) usa `app.config.get_settings()`: `settings.database_url(settings.postgres_test_db)`, y le aplica la guardia `_test` antes de devolverla. Las variables `POSTGRES_*` las lee la configuración del backend (proceso y `.env` de la raíz); qa no lee el `.env`.
- Toda ejecución de Alembic en los tests pasa por `tests/support/migrations.py::run_alembic`, que aplica la guardia antes de crear el engine, solo admite `upgrade` y `downgrade` y le pasa la conexión a `env.py` vía `config.attributes["connection"]`.
- `build_test_database_url(env)` se mantiene como helper de la guardia de la etapa 1 (AC-1.5).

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
| AC-2.1 | E | Los modelos (`app.models`: `Conversation`, `Message`, `Feedback` sobre `app.db.Base`) declaran exactamente `conversations`, `messages` y `feedback`, y `alembic upgrade head` sobre `workday_test` las crea (inspección real), con las columnas, tipos y nulabilidad del contrato: `id` UUID PK; fechas `timestamptz` NOT NULL; `role`/`rating` varchar(16); `content` text NOT NULL; `sources` JSON nulable; `comment` varchar(500) nulable; FKs NOT NULL. La base queda en la revisión `head`. |
| AC-2.2 | E | Restricciones del contrato, declaradas en modelos y migración y comprobadas por comportamiento (SQLite con `PRAGMA foreign_keys=ON` y Postgres): CHECK de `role` (`user`, `assistant`) y `rating` (`positive`, `negative`), `feedback.message_id` UNIQUE, FKs a `conversations.id` y `messages.id` con ON DELETE CASCADE (borrar una conversación borra sus mensajes y su feedback; no se aceptan huérfanos), y default `now` en `created_at`/`updated_at` (en la base, server default). |
| AC-2.3 | E | Existe el índice `(conversation_id, created_at)` en `messages`, en modelos y en la base migrada. |
| AC-2.4 | E | Las migraciones tienen un único head y una cadena hasta `base` con `upgrade` y `downgrade` en cada revisión; sobre `workday_test`, `downgrade base` elimina las tablas, `upgrade head` las recrea, y `upgrade head` repetido es idempotente. |
| AC-2.5 | E | Las migraciones de los tests solo corren sobre una base cuyo nombre termina en `_test`: la guardia rechaza cualquier otra (incluida `workday` tomada de la configuración) antes de crear un engine, sin exponer usuario ni clave en el mensaje, y la base a la que apunta la fixture es efectivamente una base `_test`. |
| AC-2.6 | E | Separación de bases: `Settings` lee el `.env` de la raíz (las variables del proceso tienen prioridad), por defecto `postgres_db = workday` y `postgres_test_db = workday_test`; `database_url()` apunta a desarrollo y `database_url(postgres_test_db)` difiere solo en la base; el texto de la URL no muestra la clave. Con Postgres: las dos bases existen, son distintas y la fixture está conectada a la de tests. |
| AC-2.7 | E | `app.content` define `CAPABILITIES`, `LIMITATIONS` y `EXAMPLES` (listas no vacías de str), `DISCLAIMER` y `FALLBACK_ANSWER` (str no vacíos) y `TOPICS` (lista de dicts con exactamente `id`, `keywords`, `answer`, `sources`; ids únicos; keywords en minúsculas, sin tildes y sin repetirse entre temas; al menos una fuente por tema); cada fuente es exactamente `{"title", "url": None, "excerpt", "is_example": True}` con título que indica que es ficticio; cada ejemplo contiene al menos una keyword; todo es serializable a JSON. |
| AC-2.8 | E | `docs/ux-guidelines.md` existe, tiene título y secciones de lenguaje/tono (o microcopy), fuentes, errores y accesibilidad, y menciona el rótulo "Ejemplo ficticio" y el español rioplatense. El contenido del diseño lo revisa ux/principal, no los tests. |
| AC-2.9 | A | Persistencia: los datos de la base de desarrollo sobreviven a `docker compose restart` (volumen nombrado). Verificación manual. |
| AC-2.10 | A | Harness: con `-Postgres` se ejecutan las pruebas `postgres`; sin `-Postgres` se saltean con motivo `requiere -Postgres` y se informan en la columna `Req.Postgres`, separadas de las pendientes; con `-Postgres` y la base caída la suite es FAIL con un mensaje que indica `docker compose up -d`. |
| AC-2.11 | A | Compose: servicio `db` con `postgres:16`, puerto del host 5433 hacia 5432 (literal o como default de `${VAR:-5433}`) publicado solo en `127.0.0.1` (no se acepta `0.0.0.0` ni el mapeo sin IP), `POSTGRES_USER` y `POSTGRES_PASSWORD` tomadas de variables obligatorias `${VAR:?...}` y el resto de las variables también interpoladas (sin valores literales ni URLs con credenciales), volumen nombrado declarado en `/var/lib/postgresql/data`, `docker/init` montado en `/docker-entrypoint-initdb.d` y un script de init que ejecuta `CREATE DATABASE workday_test`. |

Verificaciones manuales de la etapa 2:

1. Persistencia (AC-2.9): `docker compose up -d`; aplicar `alembic upgrade head` sobre `workday`; insertar una conversación; `docker compose restart`; comprobar que la conversación sigue estando.
2. El script de init solo corre cuando el volumen se crea por primera vez: si `pgdata` ya existía antes de agregar `docker/init/01-create-test-db.sql`, `workday_test` no existe y hay que recrear el volumen o crear la base a mano.

### Etapa 3: API base

| ID | P | Criterio |
|---|---|---|
| AC-3.1 | E | `GET /api/health` → 200 con exactamente `{"status": "ok"}`. |
| AC-3.2 | E | `GET /api/capabilities` → 200 JSON con exactamente `capabilities`, `limitations`, `examples` (listas no vacías de str) y `disclaimer` (str no vacío), iguales a `app.content.CAPABILITIES`, `LIMITATIONS`, `EXAMPLES` y `DISCLAIMER`. |
| AC-3.3 | E | `POST /api/conversations` (sin body) → 201 con exactamente `{"id", "created_at"}` (`id` UUID, `created_at` fecha ISO 8601). La conversación queda persistida: un `GET` posterior devuelve 200 con `messages: []`. Cada POST crea una conversación distinta. |
| AC-3.4 | E | `GET /api/conversations/{id}` → 200 con exactamente `{"id", "created_at", "messages"}`. `messages` contiene solo los de esa conversación, ordenados por `created_at` ascendente (independientemente del orden de inserción), cada uno con exactamente `id, role, content, sources, created_at, feedback`; `sources` es la lista guardada (Source) o `null`; `feedback` es exactamente `{"rating", "comment"}` o `null`. UUID válido inexistente → 404. |
| AC-3.5 | E | `PUT /api/messages/{id}/feedback` con `{"rating": "positive" \| "negative", "comment": str \| null}` (`comment` opcional, si falta es `null`; hasta 500 caracteres) → 200 con exactamente `{"message_id", "rating", "comment", "updated_at"}`. Es un upsert: crea el registro o actualiza `rating` y `comment` del existente, siempre queda un solo registro por mensaje y la actualización asigna un `updated_at` posterior al anterior. UUID válido inexistente → 404. 422 sin cambios en la base si falta `rating` o es inválido, si `comment` supera 500 o si el mensaje es del usuario. El feedback se ve luego en el `GET` de la conversación. |
| AC-3.6 | A | Los errores 404 (conversación o mensaje inexistente) y 422 (mensaje del usuario, `rating` faltante o inválido, `comment` mayor a 500) de los endpoints de la etapa 3 responden JSON (`application/json`) con un objeto que tiene la clave `detail`, sin verificar su texto. |

Decisiones de la etapa 3:

- Todas las rutas van bajo `/api`. Los errores usan el formato por defecto de FastAPI `{"detail": ...}`; los tests no verifican el texto de `detail`.
- Un UUID mal formado en la ruta devuelve el 422 por defecto de FastAPI. No es parte del contrato y no se prueba como criterio esencial.
- Las fechas se serializan en ISO 8601, con zona horaria cuando la base la provee. Los tests las parsean (una fecha sin zona se interpreta como UTC) y no dependen del formato exacto ni de la precisión.
- Los tests de orden y de forma insertan los datos directamente en la base (fixture `db_session`) con `created_at` explícitos.
- `updated_at`: el criterio esencial "posterior" se prueba contra un registro sembrado con `updated_at` antiguo (estrictamente mayor) y entre dos PUT consecutivos por la API se exige mayor o igual, porque en Python 3.11 sobre Windows el reloj puede devolver el mismo valor en dos llamadas seguidas y el harness no usa sleeps.
- `POST /api/conversations/{id}/messages` es de la etapa 4 y no se prueba en la etapa 3.
- Fixtures: `client` (SQLite en memoria con `StaticPool` y `PRAGMA foreign_keys=ON`, base nueva por test, override de `app.db.get_db`) y `db_session` comparten la misma base. Las pruebas `postgres` de la etapa usan `postgres_client` y `postgres_session` sobre `workday_test` (vía `clean_migrated_engine`).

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
| 2 | 8 | 3 |
| 3 | 5 | 1 |
| 4 | 5 | 2 |
| 5 | 3 | 1 |
| 6 | 3 | 1 |
| 7 | 2 | 1 |
| 8 | 2 | 1 |

## Matriz de trazabilidad

Estados: **Aprobado**, **Fallido**, **Pendiente (etapa N)**, **Verificación manual**. Última ejecución: 2026-12-06, etapa actual 3, cierre de la etapa 3 (aprobadas/fallidas/pendientes/Req.Postgres). `.\scripts\run-evals.ps1 -Postgres`: hooks 104/0/0/0, backend 261/0/1/0 (suite backend 378 s), frontend 40/0/0/0, PASS. `.\scripts\run-evals.ps1`: hooks 104/0/0/0, backend 234/0/1/27 (suite backend 1,7 s), frontend 40/0/0/0, PASS. Paso RED de la etapa 3: backend 220/35/1/0, FAIL esperado por falta de `app.main`. Cierre de la etapa 2 (etapa actual 2): `-Postgres` hooks 104/0/0/0, backend 214/0/2/0, frontend 40/0/0/0, PASS.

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
| AC-2.1 | `test_models_metadata.py::test_ac_2_1_*`; `test_migrations_postgres.py::test_ac_2_1_*` (postgres) | Aprobado |
| AC-2.2 | `test_models_metadata.py::test_ac_2_2_*` (metadata y SQLite); `test_migrations_postgres.py::test_ac_2_2_*` (postgres); comprobaciones compartidas en `tests/support/schema_checks.py` | Aprobado |
| AC-2.3 | `test_models_metadata.py::test_ac_2_3_*`; `test_migrations_postgres.py::test_ac_2_3_*` (postgres) | Aprobado |
| AC-2.4 | `test_migration_scripts.py::test_ac_2_4_*`; `test_migrations_postgres.py::test_ac_2_4_*` (postgres, sobre `workday_test`) | Aprobado |
| AC-2.5 | `test_settings_databases.py::test_ac_2_5_*`; `test_migrations_postgres.py::test_ac_2_5_*` (postgres: `current_database()` es `workday_test`) | Aprobado |
| AC-2.6 | `test_settings_databases.py::test_ac_2_6_*`; `test_migrations_postgres.py::test_ac_2_6_*` (postgres) | Aprobado |
| AC-2.7 | `test_content.py::test_ac_2_7_*` | Aprobado |
| AC-2.8 | `test_ux_guidelines.py::test_ac_2_8_*` | Aprobado |
| AC-2.9 | Verificación manual (ver arriba): verificación manual del usuario, 2026-12-06 | Aprobado |
| AC-2.10 | `test_postgres_flag.py::test_ac_2_10_*`; ejecución de `run-evals.ps1` con `-Postgres` (25 postgres ejecutadas) y sin `-Postgres` (25 en `Req.Postgres`, 2 pendientes de etapas 3 y 4) | Aprobado |
| AC-2.11 | `test_compose.py::test_ac_2_11_*` (revisión estática de `docker-compose.yml` y `docker/init`, sin leer el `.env`; incluye casos negativos con valores ficticios armados en tiempo de ejecución; `test_ac_2_11_db_port_is_published_only_on_loopback` exige `127.0.0.1`) | Aprobado |
| AC-3.1 | `test_api_health.py::test_ac_3_1_health_returns_ok` | Aprobado |
| AC-3.2 | `test_api_capabilities.py::test_ac_3_2_*` | Aprobado |
| AC-3.3 | `test_api_conversations.py::test_ac_3_3_*`; `test_api_postgres.py::test_ac_3_3_*` (postgres) | Aprobado |
| AC-3.4 | `test_api_conversations.py::test_ac_3_4_*` | Aprobado |
| AC-3.5 | `test_api_feedback.py::test_ac_3_5_*`; `test_api_postgres.py::test_ac_3_5_*` (postgres) | Aprobado |
| AC-3.6 | `test_api_errors.py::test_ac_3_6_*` (404 de conversación y de mensaje; 422 por mensaje del usuario, `rating` faltante o inválido y `comment` largo) | Aprobado |
| AC-4.1 | `backend/tests/test_stream_order.py::test_ac_4_1_message_stream_follows_contract_format_and_order` | Pendiente (etapa 4) |
| AC-4.2 a AC-4.7 | Test a escribir en etapa 4 | Pendiente (etapa 4) |
| AC-5.1 a AC-5.4 | Test a escribir en etapa 5 | Pendiente (etapa 5) |
| AC-6.1 a AC-6.4 | Test a escribir en etapa 6 | Pendiente (etapa 6) |
| AC-7.1 a AC-7.3 | Test a escribir en etapa 7 | Pendiente (etapa 7) |
| AC-8.1 a AC-8.3 | Test a escribir en etapa 8 | Pendiente (etapa 8) |
