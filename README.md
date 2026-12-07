# Workday Helper – Prueba de concepto académica

Curso RETO, Ingeniería en Informática, Universidad Católica del Uruguay.

Chatbot web inspirado en el proyecto de Megalabs que orienta a los empleados sobre procedimientos de Workday. **Todas las respuestas son simuladas** y las fuentes que se citan son ficticias: aparecen rotuladas como "Ejemplo ficticio". No hay LLM, RAG, integración con Workday ni autenticación corporativa.

El guion de la presentación está en [docs/demo.md](docs/demo.md).

## Estado

Las etapas 0 a 8 están completas y aprobadas. Después del cierre se agregó la ejecución de toda la aplicación en contenedores ([Ejecución con Docker](#ejecución-con-docker-todo-en-contenedores)), sin cambios en la lógica ni en la interfaz. La aplicación:

- muestra capacidades, limitaciones y ejemplos del asistente;
- responde con texto que aparece progresivamente (streaming SSE) y fuentes ficticias;
- guarda en PostgreSQL cada intercambio y la calificación, con un comentario opcional, de cada respuesta;
- recupera la conversación activa al recargar la página (en `localStorage` solo se guarda su id) y permite empezar una conversación nueva sin borrar las anteriores.

## Puertos

| Servicio | Dirección | Notas |
|---|---|---|
| Frontend (Vite) | http://localhost:5174 | `strictPort`: si el puerto está ocupado, Vite falla en lugar de cambiarlo |
| Backend (FastAPI) | http://127.0.0.1:8001 | Swagger en http://127.0.0.1:8001/docs |
| PostgreSQL 16 (Docker) | 127.0.0.1:5433 | Publicado solo en loopback. Base de desarrollo `workday` y de tests `workday_test` |

Los tres servicios escuchan solo en la máquina local. Los puertos son los mismos si la aplicación corre en contenedores o directamente en Windows. Por eso no se pueden usar las dos formas a la vez: antes de arrancar uvicorn o Vite en Windows, ejecutá `docker compose stop backend frontend`.

## Requisitos previos (Windows 10/11)

- Git
- Docker Desktop, en ejecución
- Python 3.11 (`py -3.11` disponible)
- Node.js 20.17. No usar Vite 7 ni @vitejs/plugin-react 5.
- PowerShell 5.1 o superior

## Instalación desde cero

Desde la raíz del repositorio, en PowerShell:

```powershell
Copy-Item .env.example .env
```

Editá `.env` y cambiá al menos `POSTGRES_PASSWORD`.
- `.env` está en `.gitignore` y los hooks impiden que Claude Code lo lea.
- Dejá `POSTGRES_HOST=127.0.0.1`: con `localhost` cada conexión prueba primero IPv6 y tarda unos segundos más.
- `STREAM_DELAY_MS` es la demora simulada entre fragmentos de la respuesta, en milisegundos. Para la demo conviene entre 40 y 300. Los tests la fuerzan a 0.

Para usar solo los contenedores alcanza con esto: seguí en [Ejecución con Docker](#ejecución-con-docker-todo-en-contenedores). Para ejecutar directamente en Windows y correr las pruebas, completá la instalación:

```powershell
docker compose up -d db

cd backend
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
alembic upgrade head
cd ..

cd frontend
npm ci
cd ..
```

La primera vez que se levanta el contenedor, `docker/init/01-create-test-db.sql` crea la base `workday_test`.

## Ejecución con Docker (todo en contenedores)

Solo hace falta Docker Desktop y el archivo `.env` (ver [Instalación desde cero](#instalación-desde-cero); para esta forma no se necesitan Python, Node, el venv ni `npm ci`). Desde la raíz del repositorio:

```powershell
docker compose up -d --build
```

Abrí http://localhost:5174.

Qué levanta:

| Servicio | Imagen | Detalle |
|---|---|---|
| `db` | `postgres:16` | El mismo servicio y el mismo volumen `pgdata` de antes: los datos existentes se conservan |
| `backend` | `backend/Dockerfile` (python:3.11-slim) | Espera a que `db` esté sana, ejecuta `alembic upgrade head` y recién entonces inicia uvicorn. Su healthcheck consulta `/api/health` |
| `frontend` | `frontend/Dockerfile` (node:20.17-slim) | Servidor de Vite. Arranca cuando `backend` está sano y reenvía `/api` a `http://backend:8001` por la red interna de Docker |

- **Red.** Los contenedores se comunican por la red interna de compose usando el nombre de cada servicio (`db:5432`, `backend:8001`). Al host solo se publican los puertos en `127.0.0.1`.
- **Credenciales.** No hay credenciales dentro de las imágenes: compose toma los valores de `.env` y los pasa como variables de entorno al iniciar los contenedores. Los `.dockerignore` excluyen `.env`, claves, `.venv`, `node_modules` y los tests. Los procesos corren con un usuario sin privilegios (`appuser` y `node`).
- **Proxy de Vite.** El destino se toma de la variable `API_PROXY_TARGET`; si no está definida, se usa `http://127.0.0.1:8001`, el valor de la ejecución en Windows.

Comandos útiles:

```powershell
docker compose ps                         # estado y healthchecks
docker compose logs -f backend            # migraciones y peticiones
docker compose up -d                      # aplica un cambio en .env, por ejemplo STREAM_DELAY_MS
docker compose up -d --build              # reconstruye tras cambiar el código (no hay recarga en caliente)
docker compose stop backend frontend      # libera 8001 y 5174 para ejecutar en Windows
docker compose down                       # detiene y elimina los contenedores; el volumen pgdata queda
```

No uses `docker compose down -v`: borra el volumen y, con él, todas las conversaciones.

## Ejecución directa en Windows

Necesitás dos terminales, con la base ya levantada (`docker compose up -d db`). Si los contenedores de la aplicación están corriendo, primero ejecutá `docker compose stop backend frontend`.

**Terminal 1, backend:**
```powershell
cd backend
.\.venv\Scripts\Activate.ps1
alembic upgrade head
uvicorn app.main:app --host 127.0.0.1 --port 8001 --reload
```

**Terminal 2, frontend:**
```powershell
cd frontend
npm run dev
```

Abrí http://localhost:5174. Vite reenvía las llamadas a `/api` hacia `http://127.0.0.1:8001`.

Para detener todo: Ctrl+C en cada terminal y, si querés apagar la base, `docker compose stop`. Los datos quedan en el volumen `pgdata`.

Build de producción del frontend: `cd frontend; npm run build` (genera `frontend/dist`, ignorado por git).

## Arquitectura

```
Navegador (React 19 + Vite 6, puerto 5174)
   │  fetch /api/...  (proxy de Vite)
   ▼
FastAPI (puerto 8001)
   ├── api.py        endpoints REST y POST de mensajes con respuesta SSE
   ├── simulator.py  respuesta simulada a partir de content.py (palabras clave)
   ├── sse.py        formato y emisión de eventos meta / token / sources / done / error
   └── SQLAlchemy 2 + Alembic
   ▼
PostgreSQL 16 en Docker (puerto 5433): conversations, messages, feedback
```

Con `docker compose up -d --build` los tres componentes corren en contenedores. El proxy de Vite apunta a `backend:8001` y el backend se conecta a `db:5432` por la red interna. La arquitectura y el flujo no cambian.

El contrato entre componentes (tablas, endpoints, eventos SSE) está en [docs/contracts.md](docs/contracts.md). Las decisiones de experiencia de uso están en [docs/ux-guidelines.md](docs/ux-guidelines.md).

### Flujo completo de una pregunta

1. **Inicio.** Al abrir la página, la UI pide `GET /api/capabilities` para armar el panel de bienvenida.
   - Si no hay una conversación guardada, crea una con `POST /api/conversations` y guarda su id en `localStorage`.
   - Si hay un id guardado, la recupera con `GET /api/conversations/{id}`.
2. **Envío.** La persona escribe la pregunta y la UI hace `POST /api/conversations/{id}/messages` con `{"content": "..."}` usando `fetch`; no usa EventSource, porque EventSource solo admite GET.
3. **Simulación y guardado.** El backend valida el texto (de 1 a 1000 caracteres) y el simulador normaliza la pregunta (minúsculas, sin tildes) y busca palabras clave de los temas de `content.py`. Si no encuentra ninguna, usa una respuesta de respaldo sin fuentes. El backend guarda el mensaje del usuario y la respuesta completa **en un único commit, antes de emitir el primer evento**.
4. **Streaming.** El backend responde `text/event-stream` con los eventos `meta` (ids), varios `token` (fragmentos del texto, con `STREAM_DELAY_MS` entre ellos), `sources` y `done`.
5. **Lectura en la UI.** La UI lee el cuerpo con `ReadableStream` y un `TextDecoder` incremental, que no rompe los caracteres UTF-8 partidos entre chunks. Valida el orden de los eventos y muestra el texto a medida que llega. Las fuentes aparecen al final con la insignia "Ejemplo ficticio".
6. **Calificación.** Con `done` aparecen los controles. La calificación (y el comentario opcional) se guarda con `PUT /api/messages/{id}/feedback`, que es un upsert: si se cambia de opinión, se actualiza el mismo registro.
7. **Interrupciones.**
   - Si el stream se corta **después** de `meta`, la respuesta ya está guardada: la UI ofrece "Recargar la conversación", que la trae completa con `GET`, sin reenviar la pregunta.
   - Si se corta **antes** de `meta`, la UI ofrece "Reintentar el envío".

## Pruebas

### Harness completo

```powershell
.\scripts\run-evals.ps1
.\scripts\run-evals.ps1 -Postgres
.\scripts\run-evals.ps1 -Suite backend
```

- La primera línea corre los hooks, el backend y el frontend.
- `-Postgres` suma las pruebas sobre `workday_test`; requiere la base levantada.
- `-Suite` corre una sola suite (hooks, backend o frontend).

El harness ejecuta:
- las pruebas de hooks (`.claude/hooks/tests/Test-Hooks.ps1`);
- pytest en el backend;
- Vitest en el frontend.

Al final muestra un resumen por suite con aprobadas, fallidas, pendientes y las salteadas por no usar `-Postgres`, y termina con código 0 solo si todo pasa. La etapa actual se define en `$CurrentStage`, dentro del script.

### Pruebas individuales

```powershell
cd backend; .\.venv\Scripts\Activate.ps1
python -m pytest tests/test_messages_api.py -q
python -m pytest -q -k feedback
```

```powershell
cd frontend
npx vitest run src/App.feedback.test.js
npx vitest run -t "AC-6.1"
```

Sin la variable `HARNESS_STAGE` se ejecutan todas las etapas. Las pruebas marcadas `postgres` solo corren con `$env:HARNESS_POSTGRES='1'` y la base levantada.

### Criterios de aceptación

Cada criterio (AC-x.y) está en [docs/acceptance-criteria.md](docs/acceptance-criteria.md), con su prioridad (E esencial, A adicional), su traza a los tests y su estado. En ese archivo también figuran las verificaciones manuales pendientes.

## Limitaciones conocidas

- **Respuestas simuladas.** No hay modelo de lenguaje: el simulador elige entre cinco temas fijos por palabras clave. Una pregunta fuera de esos temas recibe una respuesta de respaldo que explica el alcance.
- **Feedback concurrente.** Dos `PUT /api/messages/{id}/feedback` simultáneos sobre un mensaje que todavía no tiene feedback pueden chocar con la restricción `UNIQUE` de `message_id`: uno se guarda y el otro responde 500. Con una persona calificando una respuesta no ocurre.
- **Mensajes concurrentes en una conversación.** El orden se garantiza asignando a cada intercambio un `created_at` posterior al último mensaje guardado. Dos envíos simultáneos a la misma conversación podrían recibir el mismo instante. La UI envía un mensaje por vez.
- **Posible duplicado ante un corte previo a `meta`.** El backend guarda el intercambio antes de emitir `meta`. Si la conexión se corta justo después del commit y antes de que llegue `meta`, la UI no puede saber si se guardó y ofrece "Reintentar el envío". Si la persona reintenta, el intercambio queda duplicado. Es poco probable (la ventana es de milisegundos) y no se pierde información; recargar la conversación muestra lo guardado.
- **Una sola conversación activa por navegador.** No hay historial de conversaciones ni usuarios. Cualquiera que conozca el id de una conversación puede leerla, porque no hay autenticación: esta PoC es solo para uso local.
- **Configuración.** Cambiar `STREAM_DELAY_MS` requiere reiniciar uvicorn, o ejecutar `docker compose up -d` si la aplicación corre en contenedores.
- **Contenedores.** El frontend en contenedor usa el servidor de desarrollo de Vite y no un build servido por un servidor web: es lo más simple y conserva el proxy probado, y alcanza para una demo local. El código se copia en la imagen, así que un cambio requiere `--build`. El harness corre en Windows contra la base del contenedor (`127.0.0.1:5433`), no dentro de los contenedores.
- **Palabras clave.** Se buscan por palabra completa, con plurales habituales. Variantes no previstas caen en la respuesta de respaldo.

## Dependencias y vulnerabilidades aceptadas

`npm audit` informa vulnerabilidades en dependencias internas de Vitest 3: `tinypool` (críticas) y `@vitest/mocker` (moderada). La única corrección disponible es Vitest 4, incompatible con la restricción del stack (Node 20.17). Se aceptan **temporalmente y solo para esta PoC local**, porque son herramientas de desarrollo que no se incluyen en el build, y la PoC no maneja datos sensibles ni se expone a Internet.

No ejecutar `npm audit fix --force` ni actualizar dependencias sin autorización.

## Plan por etapas

| Etapa | Contenido |
|---|---|
| 0 | Configuración, CLAUDE.md, subagentes, hooks y pruebas de hooks |
| 1 | Harness de evaluación y criterios de aceptación |
| 2 | Datos (Docker, modelos, migraciones) y guías de UX |
| 3 | API base |
| 4 | Simulador y streaming SSE en el backend |
| 5 | UI base |
| 6 | Streaming en la UI |
| 7 | Feedback y persistencia en la UI |
| 8 | Cierre y revisión final |

Cada etapa siguió el ciclo:
1. qa escribe los criterios y los tests en rojo;
2. el implementador los pone en verde;
3. principal revisa y refactoriza si aporta;
4. qa y ux hacen una revisión independiente;
5. se ejecuta el harness completo.

No se avanzó de etapa sin aprobación explícita.

## Desarrollo con Claude Code

- `CLAUDE.md` fija las reglas del proyecto: stack, comandos, propiedad de archivos por agente, prohibición de commits y de comentarios en el código, y el contrato como fuente de verdad.
- Cinco subagentes en `.claude/agents/` tienen archivos asignados y no pueden editar los de otros:
  - **datos:** PostgreSQL, modelos y migraciones;
  - **backend:** API, simulador y SSE;
  - **frontend:** React;
  - **ux:** guías, microcopy y contenido;
  - **qa:** criterios, tests y harness.

### Hooks

Están configurados en `.claude/settings.json`, en forma exec (`powershell.exe` con `args`, sin shell intermedio), para que la ruta del proyecto, que tiene espacios, llegue como un único argumento.

- `pre-tool-guard.ps1` (PreToolUse) bloquea:
  - los comandos git que escriben historial;
  - el acceso a `.env`, `*.pem`, `*.key` y `*secret*`;
  - el contenido con URLs que incluyen credenciales;
  - la modificación de la configuración de hooks.
- `post-edit-check.ps1` (PostToolUse) compila los `.py` editados, detecta comentarios en `.py` y `.js(x)` y avisa ante cambios en archivos de dependencias.

### Alcance y límites de los hooks

Los hooks son una **red de seguridad educativa, no una garantía de seguridad**:

- Se basan en expresiones regulares sobre comandos y rutas. Se pueden evadir con comandos ofuscados, variables, alias, scripts intermedios u otros intérpretes (por ejemplo `python -c`).
- La autoprotección vive en archivos del mismo repositorio. Una protección fuerte requiere *managed settings* administrados por la organización, que quedan fuera del alcance.
- No actúan sobre lo que hace una persona fuera de Claude Code.
- No cubren la herramienta `NotebookEdit`: el proyecto no usa notebooks.
- En Grep, un glob que podría alcanzar archivos sensibles (por ejemplo `*` o `backend/*`) se bloquea aunque la intención sea otra: usá un glob más específico, como `*.py`.

**Falsos positivos conocidos:**
- un comando que menciona `.claude` y usa `>` (incluso `2>$null`) se trata como escritura sobre la configuración protegida;
- `obj.key` o `event.key` en código inline se toman como archivo de clave;
- `git branch --contains <commit>` sin `--list` se bloquea.

**Lo que no se bloquea o no se detecta:**
- `git stash`, `git clean` y `git checkout -- .` no se bloquean: son destructivos, pero no escriben historial;
- un archivo llamado literalmente `process.env` no se detecta como archivo de entorno;
- la detección de comentarios solo mira el principio de cada línea y, en JS, solo revisa `frontend/src/`.

**Otras limitaciones:**
- el chequeo de sintaxis de `.py` necesita `python` en el PATH o `backend/.venv`;
- `.claude/hooks/tests/fixtures/cases.json` es editable por qa, así que debilitar una expectativa solo lo detecta la revisión humana.

La defensa real es en capas: `.gitignore`, `permissions.deny`, hooks, revisión humana y no tener secretos reales en el entorno del proyecto. Los hooks solo los modifica el usuario, a mano: Claude Code tiene bloqueado hacerlo.
