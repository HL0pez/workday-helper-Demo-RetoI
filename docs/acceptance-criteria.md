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
| AC-4.1 | E | `POST /api/conversations/{id}/messages` → 200 con `content-type` `text/event-stream` y eventos `event: <nombre>\ndata: <json>\n\n` en el orden del contrato: un `meta`, uno o más `token`, un `sources` y un `done` con el mismo `assistant_message_id` que `meta`, tanto para un tema como para el respaldo. `app.sse.format_event(name, data)` devuelve exactamente `event: <name>\ndata: <json ensure_ascii=False>\n\n` como `str`. |
| AC-4.2 | E | 422 JSON (`application/json`, con `detail`, sin stream) y sin persistir nada si `content` falta, es `null`, está vacío, tiene solo espacios o tiene más de 1000 caracteres tras recortar los espacios de los extremos. 1000 caracteres con espacios en los extremos y 1 carácter son válidos, y se persiste el texto recortado. UUID de conversación inexistente → 404 JSON sin persistir nada. |
| AC-4.3 | E | Antes de emitir `meta`, el backend persiste el mensaje del usuario y el del asistente en un único commit: al momento en que el stream fragmenta la respuesta (después de `meta`) los dos mensajes ya están en la base; hay exactamente un commit por intercambio; los IDs de `meta` y `done` son los guardados; el contenido del asistente es la concatenación de los `token` y es igual a `simulate(content).text`; las `sources` guardadas son iguales al evento `sources`; el usuario se guarda con `sources` nulo. Si el commit falla, la respuesta no es un stream (5xx, sin eventos) y no queda ningún mensaje. |
| AC-4.4 | E | `app.simulator`: `normalize` pasa a minúsculas y quita tildes (la ñ puede quedar como `n` o `ñ`); `simulate` elige el tema de `app.content.TOPICS` por palabras clave sobre el texto normalizado (cada keyword selecciona su tema; mayúsculas y tildes no importan; cada tema es alcanzable desde los `EXAMPLES`) y devuelve `text` igual a su `answer` y `sources` iguales a sus fuentes; sin coincidencia devuelve `FALLBACK_ANSWER` con `sources == []`; es determinístico, también por la API. `split_into_chunks` devuelve al menos un fragmento `str`, su concatenación es exactamente el texto, es determinístico y parte en más de un fragmento la respuesta de cada tema. |
| AC-4.5 | E | Cada Source tiene exactamente `title`, `url` nulo, `excerpt` e `is_example` verdadero, en el evento `sources` y en `GET /api/conversations/{id}`, y valida contra `app.schemas.SourceOut`. `SourceOut` y `MessageOut.sources` rechazan una fuente con `url` no nulo, `is_example` falso o sin `title`/`excerpt`; `MessageOut` acepta `sources` nulo o lista vacía. |
| AC-4.6 | A | Si el cliente lee `meta` y cierra el stream, `GET` muestra el intercambio completo (contenido del asistente y fuentes iguales a los del simulador). |
| AC-4.7 | A | El cuerpo del stream es UTF-8 válido y lleva los caracteres no ASCII sin escapar (sin `\u00..`); el texto del usuario con tildes, ñ, signos de apertura y comillas vuelve igual en `GET`. |
| AC-4.8 | E | Orden cronológico: varios intercambios seguidos en la misma conversación aparecen en `GET` como usuario/asistente alternados en el orden de envío, con `created_at` estrictamente creciente; los intercambios de otra conversación no se intercalan. |
| AC-4.9 | E | Recuperación: tras un intercambio, `GET` devuelve exactamente dos mensajes con la forma del contrato, con los IDs de `meta`, el contenido enviado (recortado) para el usuario con `sources` nulo, y para el asistente el contenido y las `sources` emitidos (lista vacía en el respaldo), sin feedback. |
| AC-4.10 | A | El PUT de feedback sobre el mensaje del asistente generado responde 200 y el feedback aparece en `GET`; sobre el mensaje del usuario generado responde 422 JSON. |
| AC-4.11 | E | Si falla la generación del stream después de `meta` (`app.sse.split_into_chunks` lanza una excepción), la secuencia es `meta`, `error` (`{"message": str}` no vacío) y el stream cierra con 200 `text/event-stream`; los dos mensajes quedan persistidos y se ven en `GET`. |
| AC-4.12 | E | `Settings.stream_delay_ms: int` se lee de `STREAM_DELAY_MS`; en los tests vale 0. Con `STREAM_DELAY_MS=40` y 5 fragmentos, el intercambio tarda al menos la mitad de 4 × 40 ms (cota inferior, sin mockear `asyncio.sleep`). |
| AC-4.13 | E | Postgres (`workday_test`): un intercambio completo queda persistido con `timestamptz` y el usuario antes que el asistente; las `sources` (JSON, también la lista vacía del respaldo, guardada como arreglo JSON) y el texto UTF-8 se recuperan iguales; varios intercambios seguidos mantienen el orden con `created_at` estrictamente creciente. |

Decisiones de la etapa 4:

- `STREAM_DELAY_MS=0` en los tests: `conftest.py` la define a nivel de módulo (antes de importar la app) y además una fixture `autouse` (`stream_delay_zero`) la fija con `monkeypatch.setenv` y llama a `get_settings.cache_clear()` antes y después de cada test. Requisito para backend: leer la configuración en cada request con `get_settings()` (directo o con `Depends(get_settings)`), nunca guardarla en una variable de módulo al importar.
- La demora se aplica entre `token` consecutivos (al menos N−1 esperas de `stream_delay_ms` para N fragmentos). Se usa una cota inferior holgada (50 %) porque en Windows `asyncio.sleep` puede despertar hasta un tic de reloj (~15,6 ms) antes.
- Los tests de AC-4.3 (antes de `meta`), AC-4.11 y AC-4.12 reemplazan `app.sse.split_into_chunks` con `monkeypatch`: el generador debe llamarlo por su nombre en el módulo `app.sse`, después de emitir `meta` y dentro del `try` que emite `error`.
- El commit único y la falla de commit se prueban con eventos de SQLAlchemy (`after_commit`, `before_commit`) sobre la sesión inyectada por `get_db`, sin mocks del endpoint. El endpoint debe usar la sesión de `get_db` y llamar a `commit` una sola vez por intercambio.
- El `TestClient` de Starlette junta el cuerpo completo antes de devolverlo, así que AC-4.6 comprueba el resultado de cerrar después de `meta` pero no una desconexión real a mitad del stream. Verificación manual pendiente: cortar el stream desde el navegador o con `curl` y recargar la conversación.
- Las respuestas esperadas se toman de `app.content` y de `app.simulator.simulate`, no se copian en los tests.
- `test_ac_4_5_message_schema_accepts_null_and_empty_sources` ya pasa con el esquema actual (`sources: Any | None`): protege contra una regresión al tipar `sources`.
- Coincidencia de keywords: backend eligió palabra completa (no subcadena). Es compatible con el contrato ("busca palabras clave en el texto normalizado") y con `content.py` (todos los temas son alcanzables desde los `EXAMPLES`). Consecuencia: los plurales que no están como keyword (`recibos`, `facturas`, `comprobantes`, `certificados medicos`) caen en el respaldo. Los tests no fijan palabra completa ni subcadena: solo exigen que cada keyword seleccione su tema, también junto a signos de puntuación.
- Casos adicionales del cierre: `content` no string → 422 (AC-4.2); el generador no usa la sesión después del commit (AC-4.3); un texto con keywords de dos temas devuelve un tema completo y estable (AC-4.4); keywords junto a puntuación (AC-4.4); un intercambio queda después de un mensaje guardado con un reloj posterior (AC-4.8, base = max(ahora, último + 1 µs)).

Verificaciones manuales pendientes de la etapa 4:

1. Desconexión real a mitad del stream (AC-4.6): con `STREAM_DELAY_MS` alto (por ejemplo 500) en el `.env` de desarrollo, enviar un mensaje con `curl -N` (o desde el navegador), cortar después de los primeros `token` y luego `GET /api/conversations/{id}`: la respuesta del asistente debe verse completa y el servidor no debe registrar errores no manejados.
2. Latencia visible: con `STREAM_DELAY_MS` mayor que 0, los `token` llegan espaciados en `curl -N` (sin buffering intermedio).

### Etapa 5: UI base

Fuentes: `docs/contracts.md` y `docs/ux-guidelines.md` (los textos son los de la sección 10, exactos). En los criterios, `clave` se refiere a ese microcopy.

| ID | P | Criterio |
|---|---|---|
| AC-5.1 | E | Estructura: un `<header>` muestra `app.title` y el aviso permanente `notice.simulated`, sin botones (no se puede cerrar), visible mientras cargan las capacidades y aunque `GET /api/capabilities` falle (red o 5xx). `index.html` declara `lang="es"`. |
| AC-5.2 | E | Panel de bienvenida desde `GET /api/capabilities`: mientras espera muestra `welcome.loading`; con 200 muestra `welcome.title`, `welcome.intro`, `welcome.capabilitiesHeading`, `welcome.limitationsHeading`, `welcome.examplesHeading`, cada capacidad y limitación en un `<li>`, cada ejemplo como `<button>` con el texto recibido y el `disclaimer`. Si falla (red o 5xx) muestra `error.capabilities` dentro de `role="alert"` y un botón `action.retry` que repite el GET; el chat sigue disponible. |
| AC-5.3 | E | Ejemplos: activar un ejemplo copia su texto al área de texto, le pone el foco y no envía nada; el texto copiado se puede enviar con Enter. Los ejemplos están deshabilitados hasta que existe la conversación (y mientras hay un envío en curso, AC-5.6). |
| AC-5.4 | E | Conversación: al iniciar se hace un único `POST /api/conversations` sin cuerpo; mientras tanto se ve `composer.preparing` y el área de texto y "Enviar" están deshabilitados. Con 201 se habilita el área, desaparece `composer.preparing` y el foco va al área. Si falla (red o 5xx): `error.createConversation` en `role="alert"` y `action.retry` repite el POST. Los mensajes se envían a `/api/conversations/{id}/messages` con el `id` recibido. |
| AC-5.5 | E | Compositor: `<textarea>` con `<label>` `composer.label`, `placeholder` `composer.placeholder`, sin `maxlength`; contador `composer.counter` (`{n}/1000`, `n` = puntos de código de `texto.trim()`) referenciado por `aria-describedby`; ayuda `composer.hint` visible; un único `<button>` `composer.send`. Vacío o solo espacios: "Enviar" deshabilitado, sin alerta, Enter no envía. 1 a 1000 puntos de código tras el trim (incluidos emojis y espacios en los extremos): válido. Más de 1000: `composer.tooLong` en `role="alert"`, "Enviar" deshabilitado, Enter no envía y el texto no se corta; al volver a un largo válido la alerta desaparece. Enter (`keydown`, con `preventDefault`) envía y Shift+Enter no. El cuerpo es `{"content": texto}` tal como se escribió, con `Content-Type: application/json`. |
| AC-5.6 | E | Envío y espera: mientras el POST está pendiente, la lista muestra el mensaje del usuario y debajo una burbuja del asistente con `status.waiting` dentro de un elemento `aria-hidden="true"`; "Enviar" y los ejemplos están deshabilitados, el área sigue habilitada y editable, un segundo Enter no envía y un contenedor de ambos mensajes lleva `aria-busy="true"`. Al completarse la respuesta se muestra su contenido, el área se vacía, el foco queda en ella y ya no hay `aria-busy="true"`. Varios envíos se ven en orden. Todas las llamadas usan rutas relativas `/api/...` y no hay PUT de feedback. (Revisado en la etapa 6: el mecanismo de la etapa 5, consumir el cuerpo completo y redibujar con `GET`, ya no se fija; lo reemplazan AC-6.2 a AC-6.4.) |
| AC-5.7 | E | Errores antes del stream: red, 500 o 503 → `error.send` en `role="alert"` y botón `action.retrySend` que reenvía el mismo texto a la misma conversación; el texto se conserva, la espera termina y no se hace GET. 404 → `error.conversationNotFound` y `action.newConversation`, que hace un nuevo `POST /api/conversations`, limpia la lista, conserva el texto, devuelve el foco al área y los envíos siguientes van a la nueva conversación. 422 → `error.validation` en `role="alert"`, texto conservado, sin `action.retrySend` y "Enviar" disponible. No se muestran códigos de estado ni el `detail` del backend. |
| AC-5.8 | E | Mensajes: cada mensaje es un `<article>` con el rótulo de texto `message.userLabel` o `message.assistantLabel`. El contenido es texto plano: un contenido con `<b>`, `<i>` o `<img>` se muestra literal (no se crean esos elementos) y los saltos de línea se conservan en el texto; algún archivo de estilos o JSX de `src/` (fuera de los tests) declara `white-space: pre-wrap`. |
| AC-5.9 | E | Fuentes: una respuesta con `sources` no vacío muestra una sección con encabezado (`<h2>` a `<h6>`) `sources.heading` y una tarjeta por fuente con la insignia `sources.badge`, el `title` y el `excerpt`; no hay ningún `<a>`, `[href]` ni `role="link"`. Con `sources` vacío (respaldo) no hay sección ni insignias. El mensaje del usuario no tiene fuentes. |
| AC-5.10 | E | Feedback (visual): cada respuesta completa del asistente muestra `feedback.prompt` y dos `<button>` `feedback.positive` y `feedback.negative` con `aria-pressed` según el `feedback` del GET (`"true"`/`"false"`; ambos `"false"` si es `null`). Sin handler (etapa 5) los botones están deshabilitados y no se hace ningún PUT. No aparecen en mensajes del usuario ni en la burbuja en espera. (Desde la etapa 6, `aria-pressed` con feedback guardado se prueba al recargar la conversación, AC-6.9.) |
| AC-5.11 | E | Anuncios: existe una única región `role="status"` con `aria-live="polite"`, fuera de `aria-hidden`, vacía al inicio y sin anuncio durante la espera. Al completar un envío contiene `a11y.responseDone`, luego el contenido de la respuesta y, si hay fuentes, `a11y.sourcesCount` (con `n`) o `a11y.sourcesCountOne` si hay una; sin fuentes no menciona fuentes. |
| AC-5.12 | E | `src/copy.js` exporta `copy`, un objeto plano cuyas claves son exactamente las de la sección 10 (`'app.title'`, `'composer.counter'`, ...) con sus textos exactos (los textos con `{n}` se guardan con el marcador literal). |
| AC-5.13 | E | Backend (`app.content`, ux): los plurales habituales eligen su tema, solos, dentro de una frase y sin importar mayúsculas, tildes ni puntuación: `recibos`, `sueldos`, `salarios`, `liquidaciones` → `payslip`; `direcciones`, `domicilios`, `telefonos`, `cuentas bancarias`, `contactos de emergencia` → `personal_data_update`; `reembolsos`, `comprobantes`, `facturas` → `expense_report`; `certificados medicos`, `licencias medicas`, `enfermedades` → `sick_leave`; `licencias anuales` → `vacation_request`. Ninguna keyword (normalizada) pertenece a dos temas; `licencias` y `licencia` no son keywords y solas caen en el respaldo; los textos de respaldo siguen en el respaldo; el resultado es determinístico y los `EXAMPLES` siguen alcanzando cada tema. |
| AC-5.14 | A | Retirado en la etapa 6. Fijaba las fallas después del 200 del envío simplificado (ux §6, fila "Etapa 5": `GET` posterior fallido o lectura del cuerpo fallida → `error.streamCut` con `action.reloadConversation`). En la etapa 6 no hay `GET` posterior y una lectura fallida antes de `meta` es `error.send`: el comportamiento lo cubren AC-6.6 (antes de `meta`), AC-6.8 (corte después de `meta`) y AC-6.9 (recarga, incluido el 404). |
| AC-5.15 | A | Foco (ux §9): al activar `action.retry` de capacidades o `action.retrySend` el foco queda en el área de texto; al activar `action.retry` de la creación de la conversación el foco no queda en `body` y termina en el área cuando la conversación está lista; al enviar con el botón "Enviar" el foco pasa al área durante la espera y sigue ahí tras un error. |
| AC-5.16 | A | `error.validation` desaparece al editar el texto. `aria-describedby` del área incluye el texto `composer.tooLong` mientras el texto supera 1000 y deja de incluirlo al volver a un largo válido. |
| AC-5.17 | A | Montada dentro de `<StrictMode>`, la app hace un único `POST /api/conversations` y un único `GET /api/capabilities`, y los envíos van a esa conversación. |
| AC-5.18 | A | ux §7: si la persona editó el área mientras esperaba, el 200 conserva el texto nuevo (solo se vacía si sigue siendo el texto enviado). |

Interfaz que implementa frontend (los tests se escriben contra ella):

- `src/App.jsx` con `export default App`. Los tests lo montan con `createRoot` de `react-dom/client` y `act` de `react`, sin `StrictMode`, en jsdom (salvo AC-5.17, que lo envuelve en `<StrictMode>`).
- `src/copy.js` con `export const copy = { 'app.title': 'Workday Helper', ... }` (AC-5.12).
- `src/api/client.js` llama a `fetch(ruta, init)` con una ruta relativa string que empieza con `/api/`; método en `init.method`; cuerpo JSON string en `init.body` con `Content-Type: application/json`. Los tests reemplazan `globalThis.fetch` con `vi.fn` (`vi.stubGlobal`) y devuelven `Response` reales (JSON, `ReadableStream` para el stream, promesas pendientes para observar la espera y `TypeError` para la falla de red).
- Componentes en `src/components/` (por ejemplo `SourceList.jsx` y `FeedbackControls.jsx`). Los tests no importan componentes: los ejercitan a través de `App`.
- Localización por rol, label y texto visible: `<header>`, `<label>` asociado (`for`/`id` o anidado), `<button>` por nombre accesible (texto visible sin los nodos `aria-hidden`, o `aria-label`), `<article>` por mensaje, `role="alert"`, `role="status"`, `aria-busy="true"`, `aria-describedby`, `aria-pressed`. No se usan clases.
- Enter se detecta en `keydown` del área de texto (`event.key === 'Enter'` sin `shiftKey`).
- El mismo texto puede aparecer como ejemplo (botón) y como mensaje; los tests buscan los mensajes dentro de su `<article>`.

Decisiones de la etapa 5:

- Helpers propios, sin `@testing-library`: `src/test/dom.js` (montaje, consultas, `setFieldValue` con el setter nativo de `value` y evento `input`, `pressKey`, `click`, `waitFor`), `src/test/fakeApi.js` (API falsa con estado que respeta el contrato: crea conversaciones, valida `content`, guarda los mensajes, responde el stream SSE y el GET; permite encolar respuestas por ruta), `src/test/app.js` (consultas de la app) y `src/test/microcopy.js` (copia de la sección 10 tomada de `docs/ux-guidelines.md`; los tests de UI la usan en lugar de importar `src/copy.js`).
- `waitFor` y `settle` ceden el turno con `setTimeout(0)` dentro de `act`, con un máximo de iteraciones: no hay esperas por tiempo. Con la funcionalidad ausente cada test agota sus iteraciones (la suite frontend tarda más en rojo que en verde).
- AC-5.6 fijaba el comportamiento simplificado de esta etapa (consumir el cuerpo sin interpretarlo y redibujar desde el GET). En la etapa 6 esos tests se revisaron (ver "Tests de la etapa 5 revisados en la etapa 6").
- Los datos de prueba son ficticios y propios de los tests (capacidades, fuentes y respuestas de prueba); no se copian de `app.content`.
- AC-5.13 no fija cómo se agregan los plurales (como keywords nuevas u otra técnica dentro de `content.py`/`simulator.py`); solo el comportamiento. `test_ac_5_13_licencias_alone_is_not_a_keyword` sí exige que `licencias` y `licencia` no estén en ninguna lista de keywords.
- `index.html` ya declara `lang="es"`: ese test pasa desde el paso RED. También pasan desde el inicio los tests de AC-5.13 que protegen lo existente (respaldo, `licencias` sola, unicidad de keywords, ejemplos y determinismo).
- Casos adicionales del cierre (AC-5.14 a AC-5.18) en `src/App.recovery.test.js`. En jsdom `click()` no mueve el foco: los tests de AC-5.15 enfocan el botón antes de activarlo, y el foco en `body` es lo que queda si el botón enfocado se quita o se deshabilita sin mover el foco. La lectura de cuerpo fallida se simula con un `ReadableStream` que llama a `controller.error`. AC-5.17 corre en el build de desarrollo de React (Vitest), donde StrictMode duplica los efectos.
- jsdom no calcula layout: el scroll (`scrollIntoView`, "estaba al final"), el layout a 360 px y el contraste se verifican a mano.

Verificaciones manuales pendientes de la etapa 5 (con `docker compose up -d`, backend en 8001 y `npm run dev`):

1. Visual a 360 px (DevTools, modo responsive) y en escritorio: encabezado con el aviso y compositor fijos, una sola columna, la lista con scroll propio, sin scroll horizontal; el aviso no se puede cerrar; las fuentes no parecen enlaces (sin subrayado ni cursor de mano).
2. Scroll: con el panel de bienvenida ocupando la pantalla, al enviar la lista se desplaza hasta el mensaje del usuario y la burbuja de espera; al completar, si estaba al final se ve el comienzo de la respuesta; si subió a leer durante la espera (`STREAM_DELAY_MS` alto), no se la mueve.
3. Foco con teclado: recorrido con Tab en orden (ejemplos, botones de feedback deshabilitados omitidos, área de texto, Enviar); anillo de foco visible en todos los controles; tras "Reintentar", "Reintentar el envío", "Recargar la conversación" y "Empezar una conversación nueva" el foco nunca queda en `body` (probar cortando el backend); el encabezado y el compositor fijos no tapan el elemento con foco (WCAG 2.4.11).
4. Contraste de los deshabilitados (`opacity: 0.7`): "Enviar" deshabilitado queda cerca de 3,5:1 (blanco sobre azul atenuado), y los ejemplos y feedback deshabilitados también bajan. WCAG 1.4.3 exime a los controles inactivos, pero ux debe confirmar que se distinguen y se leen.
5. StrictMode en desarrollo (`main.jsx` lo usa): en la pestaña Red, al cargar hay un solo `POST /api/conversations` y un solo `GET /api/capabilities`.
6. Lector de pantalla (NVDA o Narrador): se anuncia `a11y.responseDone` con la respuesta y la cantidad de fuentes una sola vez; los errores se anuncian como alerta.

### Etapa 6: streaming en la UI

Fuentes: `docs/contracts.md` §3 y §4 y `docs/ux-guidelines.md` §3, §4, §5, §6, §7 y §9 (microcopy de la §10). "Corte" significa que la respuesta termina sin `done`; antes de `meta` se trata como "API caída al enviar" y después de `meta` como "Stream cortado".

| ID | P | Criterio |
|---|---|---|
| AC-6.1 | E | `src/api/sse.js` exporta `async function* parseSseStream(stream)`, que recibe un `ReadableStream<Uint8Array>` y emite `{ event, data }` (exactamente esas claves, `data` ya parseado como JSON) en orden, apenas cada evento está completo (sin esperar el fin del stream). Emite los mismos eventos con cualquier fragmentación: el cuerpo entero en un chunk, todos los cortes en dos partes, chunks de 1 byte, de tamaños fijos y variados, varios eventos en un chunk, un evento repartido en varios chunks, el separador `\n\n` partido y cortes dentro de caracteres UTF-8 (á, ñ, ¿, emoji de 4 bytes; todos los cortes de `multibyteSplits`). Un evento incompleto al final del stream no se emite. Exporta `class SseFormatError extends Error`, que lanza ante un bloque sin `event:`, sin `data:`, con JSON inválido o con un nombre de evento fuera de `meta`, `token`, `sources`, `done`, `error`; los eventos anteriores ya se emitieron y los posteriores no. Si el reader falla, el error se propaga después de los eventos ya emitidos. |
| AC-6.2 | E | Envío: un solo `POST` con el texto tal cual y un `AbortSignal` sin abortar en `init.signal`. Antes del primer `token` (también después de `meta`) se ven el mensaje del usuario y la burbuja del asistente con `status.waiting` dentro de `aria-hidden="true"`. Mientras dura el stream, "Enviar", Enter y los ejemplos están bloqueados, el área sigue editable y con el foco, y la lista tiene `aria-busy="true"` (contiene ambos mensajes). El área se vacía al recibir `meta` (no antes) y solo si su texto sigue siendo el enviado. `meta` no dispara ningún `GET`. |
| AC-6.3 | E | Render progresivo: con cada `token` el texto del asistente crece (un elemento de la burbuja tiene como `textContent` exactamente el texto acumulado, observado entre chunks) y se ve `status.streaming` dentro de `aria-hidden="true"`; `status.waiting` desaparece con el primer `token`. Un `token` repartido en chunks se muestra recién completo. El elemento del texto no está dentro de `aria-live`, `role="status"`, `role="log"` ni `role="alert"`, y la región `role="status"` no recibe los tokens. No hay fuentes durante el streaming: aparecen al recibir `sources` (encabezado `sources.heading` en `<h2>`–`<h6>`, insignia `sources.badge`, título y extracto por fuente, sin `<a>`, `[href]` ni `role="link"`); con lista vacía no hay sección. El texto final es exacto y sin `U+FFFD` con caracteres UTF-8 partidos entre chunks y con cualquier fragmentación del cuerpo (chunks de 1, 2, 3, 7, 13 y 64 bytes, una muestra de cortes en dos partes que incluye todos los bordes de evento y varios eventos por chunk). |
| AC-6.4 | E | `done`: hasta `done` no hay controles de feedback; con `done` desaparecen `status.streaming` y el cursor, no hay `message.incomplete` y aparecen `feedback.prompt` y los dos botones deshabilitados con `aria-pressed="false"` (como en la etapa 5). La región `role="status"` recibe, solo en ese momento, `a11y.responseDone`, el contenido completo y el conteo de fuentes. Se libera el envío (Enviar y ejemplos habilitados), se quita `aria-busy`, el foco queda en el área y no se hace ningún `GET`: la respuesta se muestra desde el stream aunque el `GET` devolvería otro texto. |
| AC-6.5 | E | Orden: la App acepta solo `meta`, `token`+, `sources`, `done` (con el `assistant_message_id` de `meta`), y `error` en cualquier momento después de `meta`. Después de `meta`, una secuencia inválida (`done` sin `sources`, `done` con otro id, `sources` o `done` sin `token`, `token` después de `sources`, un segundo `meta`) o un `SseFormatError` (evento desconocido, JSON inválido, bloque sin `data:`) se trata como corte (AC-6.8): los eventos inválidos y los posteriores no se aplican, se aborta la señal del `POST` aunque el stream siga abierto y no hay reenvío ni `GET`. Antes de `meta`, un `token`, `sources`, `done` o `error`, o un `SseFormatError`, se trata como `error.send` (AC-6.6), sin mostrar nada de esos eventos, con la señal abortada y sin reenvío. |
| AC-6.6 | E | Errores antes de `meta`: red, 500 o 503, un stream que termina o falla sin eventos o con `meta` incompleto y un 200 con cuerpo vacío → `error.send` en `role="alert"` con `action.retrySend`; el mensaje del usuario sigue visible, el texto se conserva en el área, sin `status.waiting` ni `aria-busy`, sin `error.streamCut` ni `action.reloadConversation`. No hay reenvío automático: "Reintentar el envío" hace el segundo `POST` con el mismo texto a la misma conversación, el intercambio se completa por stream sin `GET` y el mensaje del usuario no se duplica. 404 → `error.conversationNotFound` con `action.newConversation`; 422 → `error.validation` sin `action.retrySend`; ambos sin reenvío ni `GET`. |
| AC-6.7 | E | Evento `error` después de `meta`: en la burbuja del asistente, `error.stream` dentro de `role="alert"` y el `message` recibido; el texto parcial se conserva con `message.incomplete`; sin controles de feedback, sin `status.streaming`, sin `error.streamCut` ni `action.retrySend`, con un `action.reloadConversation`; sin anuncio `a11y.responseDone`. Se aborta la señal del `POST`: los eventos que lleguen después no cambian la burbuja. Sin reenvío ni `GET`. Se libera el envío y el siguiente mensaje va a la misma conversación. |
| AC-6.8 | E | Corte después de `meta` sin `done` ni `error` (el stream termina, el reader falla, termina con un evento incompleto o después de `sources`, o justo después de `meta`; también un cuerpo 200 que termina tras un `token`): `error.streamCut` en `role="alert"` dentro de la burbuja del asistente, con `action.reloadConversation`, el texto parcial y `message.incomplete` (cuando hubo texto); sin `action.retrySend`, `error.send`, controles de feedback, `status.waiting` ni `status.streaming`; sin `aria-busy`; sin anuncio; el área ya vacía (hubo `meta`). Sin reenvío ni `GET`. |
| AC-6.9 | E | Recuperación de la respuesta persistida: "Recargar la conversación" (tras un corte o un evento `error`) hace `GET /api/conversations/{id}` y redibuja el historial desde esa respuesta: la respuesta completa guardada, con sus fuentes y los controles de feedback (con `aria-pressed` según el feedback guardado), sin `message.incomplete`, sin el error ni el botón de recarga; sin `POST`; sin anuncio en `role="status"`; el foco termina en el área. Cada mensaje aparece una vez. Un envío posterior se agrega al historial. Un 404 en ese `GET` muestra `error.conversationNotFound` con `action.newConversation`, que crea otra conversación y limpia la lista. |
| AC-6.10 | E | Sin duplicados: tras `done` hay exactamente dos mensajes y cada texto aparece una vez; un doble Enter o un doble clic en "Enviar" dentro del mismo turno de eventos (sin re-render intermedio) hacen un solo `POST`; eventos extra después de `done` no duplican ni agregan texto ni fuentes; dos intercambios seguidos muestran cuatro mensajes en orden, cada uno una vez, sin `GET`. |
| AC-6.11 | E | AbortController por envío: la señal de cada `POST` es propia (distinta de la del envío anterior) y empieza sin abortar; se aborta al desmontar la App, tanto durante el stream como con el `POST` pendiente, y al recibir `error`, una secuencia inválida o un `SseFormatError` (AC-6.5, AC-6.7). Montada en `<StrictMode>`, el stream se completa y la señal no se aborta. Una respuesta completa no deja reintentos, recargas ni pedidos posteriores. |
| AC-6.12 | A | Sin streams abiertos: `parseSseStream` libera el lock del reader al terminar el stream (sin cancelarlo), al lanzar `SseFormatError`, si el reader falla y si el consumidor deja de leer; en estos dos casos (`SseFormatError` y corte del consumidor) cancela el stream. La App, al recibir `done` con el stream todavía abierto, cancela el cuerpo de la respuesta. |
| AC-6.13 | A | Eventos después de `done` (un `token`, un evento desconocido, un `error`, el cierre del stream o una falla del reader) se ignoran sin mostrar un corte: la respuesta queda completa con sus fuentes, controles de feedback y anuncio `a11y.responseDone`; no hay `role="alert"`, `message.incomplete` ni `action.reloadConversation`, ni reenvío o `GET`. |
| AC-6.14 | A | `action.reloadConversation` es único aunque haya varias respuestas interrumpidas, y la recarga las completa todas sin duplicar; está deshabilitado mientras hay un envío posterior en curso y se habilita al terminar; si el `GET` de la recarga falla (red o 500) sigue habiendo un solo botón, habilitado, con el texto parcial y `message.incomplete`, sin mensajes duplicados, y un segundo intento redibuja la respuesta completa. |
| AC-6.15 | A | Un 200 sin cuerpo (`body` nulo) se trata como `error.send` (AC-6.6). |
| AC-6.16 | A | Un envío hecho mientras el `GET` de la recarga está pendiente no se pierde: al final hay exactamente cuatro mensajes (los dos recargados y los dos del envío), cada texto una vez. Vale cualquiera de las dos soluciones: bloquear el envío mientras la recarga está pendiente o no dejar que una respuesta de recarga anterior al envío pise el historial. Con AC-6.18 la solución elegida es el bloqueo. |
| AC-6.17 | A | Falla del `GET` de la recarga (red, 500 o 503; ux §6): `error.reload` aparece dentro del mismo `role="alert"` de la burbuja interrumpida (el de `error.streamCut` o el de `error.stream`), con el texto parcial, `message.incomplete` y el `message` del evento `error` conservados; el mismo `action.reloadConversation` es el único botón de esa alerta y de la pantalla. Al reintentar, `error.reload` se quita mientras el `GET` está pendiente y reaparece si vuelve a fallar; si el reintento funciona, se redibuja la respuesta completa y no queda `error.reload`. El foco termina en el área de texto. |
| AC-6.18 | A | Con el `GET` de la recarga pendiente: "Enviar", Enter y los ejemplos están bloqueados (no hay `POST`), el área sigue habilitada y editable, y la lista tiene `aria-busy="true"` (contiene los mensajes). Los clics repetidos en `action.reloadConversation` no hacen otro `GET` (uno solo). Al terminar la recarga se quita `aria-busy`, se libera el envío, el texto escrito se conserva y el foco queda en el área. |
| AC-6.19 | A | Fuentes mal formadas: si el evento `sources` trae algún elemento que no es un objeto con `title` y `excerpt` string, `url` `null` e `is_example` `true` (incluido `null`, un string, una clave faltante o de otro tipo, `url` no nula o ausente, `is_example` falso, o una válida seguida de una inválida), se trata como secuencia inválida después de `meta` (AC-6.5, AC-6.8): `error.streamCut` con el texto parcial, sin fuentes, con la señal abortada, sin reenvío ni `GET`, y la App sigue montada. |

Interfaz que implementa frontend (los tests se escriben contra ella):

- `src/api/sse.js`: `export async function* parseSseStream(stream)` y `export class SseFormatError extends Error` (AC-6.1). Un solo `TextDecoder` con `decode(chunk, { stream: true })` y un `decode()` final; buffer separado por `\n\n`. Los tests lo importan con `import()` dinámico (como `copy.js` en la etapa 5).
- `src/api/client.js`: `sendMessage(id, content, signal)` pasa `signal` en `init.signal` de `fetch`. Sin `EventSource` ni librerías SSE.
- `App` valida el orden, crea un `AbortController` por envío y lo aborta al desmontar, al iniciar una conversación nueva y al recibir `error`, una secuencia inválida o un `SseFormatError`.
- Texto en streaming: un elemento de la burbuja contiene solo el texto acumulado (su `textContent` es exactamente ese texto; el cursor y `status.streaming` van fuera de ese elemento y con `aria-hidden="true"`). Es el mismo requisito que el contenido final de la etapa 5.
- Errores de la burbuja (`error.stream`, `error.streamCut`): dentro del `<article>` del asistente, en un contenedor `role="alert"`; `message.incomplete` también dentro del `<article>`. `action.reloadConversation` es un `<button>` único en la pantalla.
- `error.send` (antes de `meta`): el mensaje del usuario queda visible (una sola vez, también después de reintentar).
- El doble envío se evita con una guarda que no dependa del re-render (por ejemplo, un `ref`): los tests disparan dos `keydown` o dos `click` dentro del mismo `act`.

Decisiones de la etapa 6:

- `src/test/fakeApi.js` ahora emula la cancelación de `fetch`: registra `signal` en cada llamada; si la señal se aborta, rechaza el `fetch` pendiente con `AbortError` y hace fallar el cuerpo con `AbortError`. `controlledStreamResponse` acepta `Uint8Array`, ignora `push` después de cerrar o cancelar y agrega `error(reason)`. `api.queueExchange(build)` persiste el intercambio como el `POST` real (para que la recarga devuelva la respuesta completa) y deja que el test arme el cuerpo. Nuevo `src/test/stream.js` con eventos y consultas comunes.
- `sendAndWait` (`src/test/app.js`) ya no espera un `GET`: espera el `POST`, sin `aria-busy`, sin `status.waiting` y sin `status.streaming`. Sirve para la implementación de la etapa 5 y para la de la etapa 6.
- La muestra de cortes en dos partes en la App (37 casos) incluye todos los bordes de evento (±1 byte) y un corte cada 29 bytes; todos los cortes se prueban en el parser (AC-6.1), donde no hace falta montar la App.
- Eventos después de `done`: la interfaz los lista como secuencia inválida, pero `done` ya completó la respuesta. Los tests solo exigen que no dupliquen ni agreguen texto o fuentes; no fijan si se ignoran (dejar de leer en `done`) o si se muestran como corte.
- "Al iniciar una conversación nueva" no se puede disparar desde la UI con un stream activo (`action.newConversation` solo aparece tras un 404, sin stream); no tiene test.
- No se prueban directamente el id de `meta` en el mensaje del usuario (no es observable en el DOM; lo cubren la recarga sin duplicados y la etapa 7), el cursor (no tiene rol ni texto), el tono secundario del `message` ni el uso de un solo `TextDecoder` (el `decode()` final no es observable: si el stream termina dentro de un carácter, ese evento está incompleto y no se emite de todos modos).
- El scroll automático durante el streaming sigue la regla de la etapa 5; jsdom no lo verifica.
- Pasan desde el paso RED, porque protegen comportamiento que la etapa 5 ya tiene: `AC-6.2 antes del primer token ...`, `AC-6.6 404 ...` y `AC-6.6 422 ...`.
- Casos adicionales del cierre (AC-6.12 a AC-6.16): en `src/api/sse.test.js` (AC-6.12, parser) y al final de `src/App.streamErrors.test.js` (AC-6.12 App y AC-6.13 a AC-6.16). AC-6.13 fija ahora lo que la decisión anterior dejaba abierto: los eventos después de `done` se ignoran y no se muestran como corte (es lo que implementó frontend y lo que pide ux §3: `done` completa la respuesta).
- `\r\n` como separador no se prueba: el contrato (§3) fija `\n\n` y el backend emite solo `\n`. `parseSseStream` acepta `\r\n` como extensión; un test lo fijaría como requisito sin respaldo en el contrato.
- AC-6.16 nació de un defecto observable contra AC-6.9 ("un envío posterior se agrega al historial"): si el `GET` de la recarga se resolvía después de un envío, `reloadConversation` reemplazaba el historial con una instantánea anterior y el intercambio nuevo desaparecía de la pantalla (seguía guardado en el backend). Frontend lo corrigió bloqueando el envío durante la recarga (AC-6.18).
- El falso `GET` de AC-6.16 toma la instantánea de la conversación al recibir el pedido y la devuelve recién cuando el test resuelve la promesa, para reproducir sin esperas por tiempo una respuesta de red lenta.
- Ajustes surgidos de la revisión de qa y de ux, cuyos tests se escribieron antes de la corrección de frontend: AC-6.17 (ux agregó la clave `error.reload` en la §10 y la fila "Falla el `GET` de `action.reloadConversation`" en la §6; `src/test/microcopy.js` la incluye, así que `AC-5.12` exige la clave en `src/copy.js`), AC-6.18 (bloqueo durante la recarga, que resuelve AC-6.16) y AC-6.19 (fuentes mal formadas; antes, `[null]` rompía el render de `SourceList` y desmontaba la App).
- AC-6.16 sigue siendo válido con la solución por bloqueo: el test acepta que el `Enter` durante la recarga no envíe y reenvía después de la recarga. Se mantiene como prueba de regresión del escenario original.
- AC-6.17 simula el reintento pendiente con una promesa diferida que se resuelve con la falla, para observar sin esperas que `error.reload` se quita mientras tanto. En jsdom `click()` no mueve el foco: el test enfoca el botón antes de activarlo, como en AC-5.15.
- AC-6.18 activa la recarga con clics repetidos sobre los botones que haya: no fija si el botón se deshabilita, se oculta o ignora el clic mientras el `GET` está pendiente, solo que haya un único `GET`.
- AC-6.19 no fija el orden de las claves ni prohíbe claves extra en la fuente: exige solo las cuatro del contrato con sus tipos. `url` ausente cuenta como inválida porque el contrato la define siempre presente y `null`.
- El scroll al mostrar `error.reload` u otro error no se puede verificar en jsdom: va a las verificaciones manuales.

Tests de la etapa 5 revisados en la etapa 6:

| Test (etapa 5) | Cambio | Motivo |
|---|---|---|
| `App.send.test.js` `AC-5.6 con respuesta ok hace GET de la conversación, redibuja ...` | Adaptado y renombrado `AC-5.6 al completarse la respuesta la muestra, vacía el área, deja el foco en ella y libera el envío`; sin las aserciones del `GET`. | El `GET` posterior desaparece en la etapa 6; lo demás vale para ambas. |
| `AC-5.6 consume el cuerpo completo antes de pedir la conversación` | Eliminado. | Contradice el render progresivo; lo reemplazan AC-6.3 y `AC-6.4 ... no hace GET`. |
| `AC-5.6 la lista se redibuja desde el GET y no desde el texto del stream` | Eliminado. | Contradice la etapa 6; lo reemplaza el inverso `AC-6.4 la respuesta se muestra desde el stream y no desde un GET`. |
| `AC-5.6 varios envíos muestran los mensajes en el orden del GET` | Renombrado `... en orden`. | El orden ya no depende del `GET`. |
| `AC-5.7 %s muestra error.send con Reintentar el envío ...` | El reintento espera la respuesta completa (sin `aria-busy`, con el texto) en lugar de un `GET`. | Neutral entre etapas. |
| `App.recovery.test.js` `AC-5.14` (4 tests) | Eliminados; criterio retirado. | Describían la falla del `GET` posterior y la lectura fallida tratada como corte, que en la etapa 6 son AC-6.6, AC-6.8 y AC-6.9 (la recarga y su 404 se movieron allí). |
| `AC-5.18 si se editó el área mientras esperaba ...` | La respuesta pendiente se resuelve con un SSE válido en lugar de `{}`. | Con la etapa 6 un 200 sin `meta` es `error.send`; con SSE vale para ambas. |
| `App.messages.test.js` `exchangeWithSaved` (AC-5.8, AC-5.10) | Encola también el `POST` con un SSE del mismo contenido que el `GET` y envía el texto del usuario guardado. | La etapa 5 dibuja desde el `GET` y la 6 desde el stream: el resultado es el mismo. |
| `AC-5.10 con feedback guardado %s aria-pressed lo refleja` (2 tests) | Movido a `AC-6.9 la recarga refleja el feedback guardado %s en aria-pressed`. | En la etapa 6 el feedback guardado solo llega por el `GET` de la recarga. |

Verificaciones manuales pendientes de la etapa 6 (con `docker compose up -d`, `STREAM_DELAY_MS` alto en el `.env` de desarrollo, por ejemplo 300 a 500, backend reiniciado y `npm run dev`):

1. Streaming visible: los tokens aparecen de a uno en el navegador (sin buffering del proxy de Vite), primero `status.waiting` con los puntos y después el texto con el cursor y `status.streaming`; con `done` desaparecen cursor y etiqueta y aparecen fuentes y feedback. En la pestaña Red, un solo `POST` de mensajes y ningún `GET /api/conversations/{id}`.
2. Scroll: estando al final de la lista, la respuesta en streaming se sigue mostrando; si se sube a leer durante el streaming, la lista no se mueve; con una respuesta más alta que el área visible se ve su comienzo.
3. Cursor y `prefers-reduced-motion`: con la emulación de DevTools (Rendering → `prefers-reduced-motion: reduce`) el cursor queda fijo y los puntos de espera, estáticos; sin la emulación, parpadean.
4. Lector de pantalla (NVDA o Narrador): durante el streaming no se lee cada token; con `done` se anuncia una sola vez `a11y.responseDone`, la respuesta y la cantidad de fuentes; `error.stream` y `error.streamCut` se anuncian como alerta; la recarga no anuncia nada.
5. Corte real a mitad del stream: con `STREAM_DELAY_MS` alto, enviar y detener el backend (Ctrl+C en uvicorn) después de los primeros tokens: se ve `error.streamCut` con el texto parcial y `message.incomplete`; levantar el backend y activar "Recargar la conversación": se ve la respuesta completa con fuentes y feedback, sin duplicados, y el foco queda en el área de texto. Repetir cortando antes de `meta` (backend detenido al enviar): `error.send` con "Reintentar el envío".
6. Desmontaje: recargar la pestaña del navegador durante un stream no deja errores en la consola ni en el log del backend.
7. Recarga fallida (AC-6.17): tras un corte, detener el backend y activar "Recargar la conversación": aparece `error.reload` dentro de la alerta de la burbuja, el lector de pantalla lo anuncia y, al reintentar con el backend todavía detenido, se anuncia de nuevo; si la alerta queda fuera de la vista, la lista se desplaza para mostrarla. Con el backend levantado, el reintento redibuja la respuesta completa.
8. Recarga lenta (AC-6.18): con el throttling de red de DevTools, durante el `GET` de la recarga "Enviar" y los ejemplos se ven deshabilitados, el área sigue editable y un doble clic en "Recargar la conversación" hace un solo `GET` en la pestaña Red.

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
| 4 | 10 | 3 |
| 5 | 13 | 5 (AC-5.14 retirado en la etapa 6) |
| 6 | 11 | 8 |
| 7 | 2 | 1 |
| 8 | 2 | 1 |

## Matriz de trazabilidad

Estados: **Aprobado**, **Fallido**, **Pendiente (etapa N)**, **Verificación manual**. Última ejecución: 2026-12-06, etapa actual 6, cierre de la etapa 6 tras la corrección de frontend (aprobadas/fallidas/pendientes/Req.Postgres). `.\scripts\run-evals.ps1 -Postgres` (con `POSTGRES_HOST=127.0.0.1`, corrida por principal): hooks 104/0/0/0, backend 473/0/0/0, frontend 303/0/0/0, PASS, código de salida 0. `.\scripts\run-evals.ps1 -Suite frontend` (verificación de qa): frontend 303/0/0/0, PASS, código de salida 0. Frontend: 271 tests de los criterios E y 32 casos adicionales (AC-6.12 a AC-6.19), todos aprobados. Paso anterior, ajustes de la revisión escritos antes de la corrección: frontend 285/18/0/0, FAIL esperado (18 fallas por ausencia de la funcionalidad en `AC-5.12`, `AC-6.16`, `AC-6.17`, `AC-6.18` y `AC-6.19`). Primera corrida del cierre de la etapa 6 (aprobadas/fallidas/pendientes/Req.Postgres). `.\scripts\run-evals.ps1 -Postgres` (con `POSTGRES_HOST=127.0.0.1`): hooks 104/0/0/0, backend 473/0/0/0, frontend 286/1/0/0, FAIL. `.\scripts\run-evals.ps1`: hooks 104/0/0/0, backend 443/0/0/30, frontend 286/1/0/0, FAIL. Frontend: 271 tests del paso RED (todos aprobados) más 16 casos adicionales (AC-6.12 a AC-6.16); la única falla es `AC-6.16 un envío hecho mientras la recarga está pendiente ...`, un defecto real de `App.jsx` (`reloadConversation` reemplazaba el historial con una respuesta anterior al envío), corregido después (AC-6.18). Una corrida con `--sequence.shuffle` da el mismo resultado (286/1). Paso RED de la etapa 6 (aprobadas/fallidas/pendientes/Req.Postgres). `.\scripts\run-evals.ps1`: hooks 104/0/0/0, backend 443/0/0/30, frontend 118/153/0/0, FAIL esperado. `.\scripts\run-evals.ps1 -Postgres` (con `POSTGRES_HOST=127.0.0.1`): hooks 104/0/0/0, backend 473/0/0/0, frontend 118/153/0/0, FAIL esperado. Frontend: 115 tests de las etapas 1 a 5 (123 del cierre de la etapa 5 menos 8 eliminados o movidos: 2 de AC-5.6, 4 de AC-5.14 y 2 de AC-5.10), todos aprobados, y 156 de la etapa 6: 153 fallan por ausencia de la funcionalidad (`src/api/sse.js` inexistente; la App de la etapa 5 no interpreta SSE, espera el cierre del cuerpo y hace `GET`, no pasa `signal` a `fetch`, vacía el área con el 200 y no tiene guarda de doble envío) y 3 pasan porque protegen comportamiento existente (`AC-6.2 antes del primer token ...`, `AC-6.6 404 ...`, `AC-6.6 422 ...`). Los tests se validaron contra una implementación descartable fuera del repo (271/271, tres corridas con `--sequence.shuffle`; 8 de 9 mutaciones detectadas; la no detectada quita el `decode()` final, que no es observable), ya borrada. Cierre de la etapa 5 (etapa actual 5) (aprobadas/fallidas/pendientes/Req.Postgres). `.\scripts\run-evals.ps1 -Postgres` (con `POSTGRES_HOST=127.0.0.1`): hooks 104/0/0/0, backend 473/0/0/0, frontend 123/0/0/0, PASS. `.\scripts\run-evals.ps1`: hooks 104/0/0/0, backend 443/0/0/30, frontend 123/0/0/0, PASS. Frontend: 111 tests de los criterios E más 12 casos adicionales (AC-5.14 a AC-5.18); la suite también pasó tres veces con `--sequence.shuffle`. Paso RED de la etapa 5 (aprobadas/fallidas/pendientes/Req.Postgres). `.\scripts\run-evals.ps1`: hooks 104/0/0/0, backend 385/42/0/30, frontend 41/70/0/0, FAIL esperado. `.\scripts\run-evals.ps1 -Postgres` (con `POSTGRES_HOST=127.0.0.1`): hooks 104/0/0/0, backend 415/42/0/0, frontend 41/70/0/0, FAIL esperado. Todos los fallos son de tests de la etapa 5 y se deben a la ausencia de la funcionalidad: backend, plurales que caen en el respaldo (`test_simulator_plurals.py`, 42 de 69); frontend, `src/copy.js` inexistente y elementos inexistentes en el placeholder `<main></main>` (sin `<header>`, sin `<label>` "Tu pregunta", sin panel, sin estilos `pre-wrap`). Pasan desde el inicio 27 tests de AC-5.13 que protegen lo existente y `AC-5.1 index.html declara lang="es"`. Las etapas 1 a 4 siguen en verde. Los tests de la etapa 5 se validaron contra una implementación descartable fuera del repo (frontend 111/111 en tres corridas y con orden aleatorio; backend 166/166 con los plurales agregados en memoria), ya borrada. Cierre de la etapa 4 (etapa actual 4) (aprobadas/fallidas/pendientes/Req.Postgres). `.\scripts\run-evals.ps1 -Postgres` (con `POSTGRES_HOST=127.0.0.1`): hooks 104/0/0/0, backend 388/0/0/0, frontend 40/0/0/0, PASS. `.\scripts\run-evals.ps1`: hooks 104/0/0/0, backend 358/0/0/30, frontend 40/0/0/0, PASS. Incluye 11 casos adicionales del cierre. Paso RED de la etapa 4 (aprobadas/fallidas/pendientes/Req.Postgres). `.\scripts\run-evals.ps1`: hooks 104/0/0/0, backend 235/112/0/30, frontend 40/0/0/0, FAIL esperado. `.\scripts\run-evals.ps1 -Postgres`: hooks 104/0/0/0, backend 262/115/0/0, frontend 40/0/0/0, FAIL esperado. Todos los fallos son de tests de la etapa 4 y se deben a la ausencia de la funcionalidad (`app.simulator` y `app.sse` inexistentes, `SourceOut` y `stream_delay_ms` faltantes, ruta de mensajes inexistente → 404); las etapas 1 a 3 siguen en verde. Cierre de la etapa 3 (etapa actual 3) (aprobadas/fallidas/pendientes/Req.Postgres). `.\scripts\run-evals.ps1 -Postgres`: hooks 104/0/0/0, backend 261/0/1/0 (suite backend 378 s), frontend 40/0/0/0, PASS. `.\scripts\run-evals.ps1`: hooks 104/0/0/0, backend 234/0/1/27 (suite backend 1,7 s), frontend 40/0/0/0, PASS. Paso RED de la etapa 3: backend 220/35/1/0, FAIL esperado por falta de `app.main`. Cierre de la etapa 2 (etapa actual 2): `-Postgres` hooks 104/0/0/0, backend 214/0/2/0, frontend 40/0/0/0, PASS.

| Criterio | Test(s) | Estado |
|---|---|---|
| AC-1.1 | Ejecución de `.\scripts\run-evals.ps1` (resumen por suite y código de salida; verificado también el camino FAIL con una etapa mayor) | Aprobado |
| AC-1.2 | `.claude/hooks/tests/Test-Hooks.ps1` (104/104) | Aprobado |
| AC-1.3 | `backend/tests/test_stage_mechanism.py::test_ac_1_3_*`; `frontend/src/test/stage.test.js` (`AC-1.3 ...`); salteo observado en `test_api_health.py` y `test_stream_order.py` | Aprobado |
| AC-1.4 | `backend/tests/test_environment.py::test_ac_1_4_stream_delay_is_zero_in_tests`; fixture `autouse` `stream_delay_zero` (etapa 4) | Aprobado |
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
| AC-4.1 | `test_stream_order.py::test_ac_4_1_message_stream_follows_contract_format_and_order`; `test_messages_api.py::test_ac_4_1_*`; `test_sse_format.py::test_ac_4_1_*` | Aprobado |
| AC-4.2 | `test_messages_api.py::test_ac_4_2_*` (422 parametrizado, `content` no string, bordes válidos, 404 con control de ruta existente) | Aprobado |
| AC-4.3 | `test_messages_api.py::test_ac_4_3_*` (IDs, simulador, persistencia antes de `meta`, commit único, sin uso de la sesión después del commit, commit fallido) | Aprobado |
| AC-4.4 | `test_simulator.py::test_ac_4_4_*` (incluye keywords junto a puntuación y keywords de dos temas); `test_messages_api.py::test_ac_4_4_*` | Aprobado |
| AC-4.5 | `test_messages_api.py::test_ac_4_5_*` | Aprobado |
| AC-4.6 | `test_messages_api.py::test_ac_4_6_disconnect_after_meta_keeps_the_complete_answer` | Aprobado (test); desconexión real: Verificación manual pendiente |
| AC-4.7 | `test_messages_api.py::test_ac_4_7_*`; `test_sse_format.py::test_ac_4_7_*` | Aprobado |
| AC-4.8 | `test_messages_api.py::test_ac_4_8_*` (incluye mensaje previo con reloj posterior); `test_messages_postgres.py::test_ac_4_13_postgres_consecutive_exchanges_keep_order` (postgres) | Aprobado |
| AC-4.9 | `test_messages_api.py::test_ac_4_9_*` | Aprobado |
| AC-4.10 | `test_messages_api.py::test_ac_4_10_*` | Aprobado |
| AC-4.11 | `test_messages_api.py::test_ac_4_11_failure_after_meta_emits_error_and_keeps_messages` | Aprobado |
| AC-4.12 | `test_messages_api.py::test_ac_4_12_*`; fixture `stream_delay_zero` en `conftest.py`; `test_environment.py::test_ac_1_4_*` | Aprobado |
| AC-4.13 | `test_messages_postgres.py::test_ac_4_13_*` (postgres) | Aprobado |
| AC-5.1 | `frontend/src/App.welcome.test.js` (`AC-5.1 ...`: encabezado, aviso con capacidades pendientes y fallidas, sin botón de cerrar, `lang="es"`) | Aprobado |
| AC-5.2 | `frontend/src/App.welcome.test.js` (`AC-5.2 ...`) | Aprobado |
| AC-5.3 | `frontend/src/App.welcome.test.js` (`AC-5.3 ...`) | Aprobado |
| AC-5.4 | `frontend/src/App.composer.test.js` (`AC-5.4 ...`) | Aprobado |
| AC-5.5 | `frontend/src/App.composer.test.js` (`AC-5.5 ...`) | Aprobado |
| AC-5.6 | `frontend/src/App.send.test.js` (`AC-5.6 ...`, 5 tests; revisados en la etapa 6) | Aprobado (tests); scroll: Verificación manual pendiente |
| AC-5.7 | `frontend/src/App.send.test.js` (`AC-5.7 ...`) | Aprobado |
| AC-5.8 | `frontend/src/App.messages.test.js` (`AC-5.8 ...`) | Aprobado |
| AC-5.9 | `frontend/src/App.messages.test.js` (`AC-5.9 ...`) | Aprobado |
| AC-5.10 | `frontend/src/App.messages.test.js` (`AC-5.10 ...`); `aria-pressed` con feedback guardado movido a AC-6.9 | Aprobado |
| AC-5.11 | `frontend/src/App.messages.test.js` (`AC-5.11 ...`) | Aprobado (tests); lector de pantalla: Verificación manual pendiente |
| AC-5.12 | `frontend/src/copy.test.js` (`AC-5.12 ...`); textos usados en todos los tests de UI desde `src/test/microcopy.js` | Aprobado (desde la etapa 6 incluye la clave `error.reload` de ux §10) |
| AC-5.13 | `backend/tests/test_simulator_plurals.py::test_ac_5_13_*` | Aprobado (69/69) |
| AC-5.14 | Retirado en la etapa 6 (tests eliminados; cubierto por AC-6.6, AC-6.8 y AC-6.9) | Retirado |
| AC-5.15 | `frontend/src/App.recovery.test.js` (`AC-5.15 ...`: Reintentar de capacidades y de la conversación, Enviar con el botón, Reintentar el envío) | Aprobado (tests); teclado real: Verificación manual pendiente |
| AC-5.16 | `frontend/src/App.recovery.test.js` (`AC-5.16 ...`) | Aprobado |
| AC-5.17 | `frontend/src/App.recovery.test.js` (`AC-5.17 ...`) | Aprobado (test); `npm run dev`: Verificación manual pendiente |
| AC-5.18 | `frontend/src/App.recovery.test.js` (`AC-5.18 ...`) | Aprobado |
| Etapa 5, visual y contraste | Verificaciones manuales 1, 2 y 4 de la etapa 5 | Verificación manual pendiente |
| AC-6.1 | `frontend/src/api/sse.test.js` (`AC-6.1 ...`, 38 tests) | Aprobado |
| AC-6.2 | `frontend/src/App.stream.test.js` (`AC-6.2 ...`, 5 tests) | Aprobado |
| AC-6.3 | `frontend/src/App.stream.test.js` (`AC-6.3 ...`, 55 tests: 6 cortes multibyte, 6 tamaños de chunk, 37 cortes en dos partes y 6 de render y fuentes) | Aprobado (tests); streaming visible y scroll: Verificación manual pendiente |
| AC-6.4 | `frontend/src/App.stream.test.js` (`AC-6.4 ...`, 5 tests) | Aprobado (tests); lector de pantalla: Verificación manual pendiente |
| AC-6.5 | `frontend/src/App.streamErrors.test.js` (`AC-6.5 ...`, 15 tests) | Aprobado |
| AC-6.6 | `frontend/src/App.streamErrors.test.js` (`AC-6.6 ...`, 10 tests) | Aprobado |
| AC-6.7 | `frontend/src/App.streamErrors.test.js` (`AC-6.7 ...`, 4 tests) | Aprobado |
| AC-6.8 | `frontend/src/App.streamErrors.test.js` (`AC-6.8 ...`, 7 tests) | Aprobado (tests); corte real del backend: Verificación manual pendiente |
| AC-6.9 | `frontend/src/App.streamErrors.test.js` (`AC-6.9 ...`, 7 tests) | Aprobado (tests); ver AC-6.16 |
| AC-6.10 | `frontend/src/App.stream.test.js` (`AC-6.10 ...`, 5 tests) | Aprobado |
| AC-6.11 | `frontend/src/App.streamErrors.test.js` (`AC-6.11 ...`, 5 tests) | Aprobado |
| AC-6.12 | `frontend/src/api/sse.test.js` (`AC-6.12 ...`, 4 tests: fin, corte del consumidor, `SseFormatError`, falla del reader); `frontend/src/App.streamErrors.test.js` (`AC-6.12 ...`, 1 test: cancelación del cuerpo tras `done`) | Aprobado |
| AC-6.13 | `frontend/src/App.streamErrors.test.js` (`AC-6.13 ...`, 5 tests) | Aprobado |
| AC-6.14 | `frontend/src/App.streamErrors.test.js` (`AC-6.14 ...`, 4 tests) | Aprobado |
| AC-6.15 | `frontend/src/App.streamErrors.test.js` (`AC-6.15 ...`, 1 test) | Aprobado |
| AC-6.16 | `frontend/src/App.streamErrors.test.js` (`AC-6.16 ...`, 1 test) | Aprobado (resuelto por el bloqueo de AC-6.18) |
| AC-6.17 | `frontend/src/App.streamErrors.test.js` (`AC-6.17 ...`, 4 tests: red, 500 y 503 tras un corte; red tras un evento `error`) | Aprobado (tests); anuncio y scroll del error: Verificación manual pendiente |
| AC-6.18 | `frontend/src/App.streamErrors.test.js` (`AC-6.18 ...`, 2 tests) | Aprobado |
| AC-6.19 | `frontend/src/App.streamErrors.test.js` (`AC-6.19 ...`, 10 tests) | Aprobado |
| Etapa 6, verificaciones manuales | Verificaciones manuales 1 a 8 de la etapa 6 (streaming visible, scroll, cursor y reduced-motion, lector de pantalla, corte real y recarga, desmontaje, recarga fallida con scroll y anuncio, recarga lenta) | Verificación manual pendiente |
| AC-7.1 a AC-7.3 | Test a escribir en etapa 7 | Pendiente (etapa 7) |
| AC-8.1 a AC-8.3 | Test a escribir en etapa 8 | Pendiente (etapa 8) |
