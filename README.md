# Workday Helper – Prueba de concepto académica

Curso RETO, Ingeniería en Informática, Universidad Católica del Uruguay.

Chatbot web inspirado en el proyecto de Megalabs que orienta a los empleados sobre procedimientos de Workday. **Todas las respuestas son simuladas** y las fuentes que se citan son ficticias: aparecen rotuladas como ejemplo. No hay LLM, RAG, integración con Workday ni autenticación corporativa.

## Estado

Etapa 7 (feedback y persistencia en la UI) completa, pendiente de aprobación. Etapas 0 a 6 cerradas. La UI muestra la respuesta a medida que llega, permite calificarla y comentarla, y recupera la conversación activa al recargar la página (en `localStorage` solo se guarda su id).

## Plan por etapas

| Etapa | Contenido |
|---|---|
| 0 | Configuración, CLAUDE.md, subagentes, hooks y pruebas de hooks |
| 1 | Harness de evaluación y criterios de aceptación |
| 2 | Datos (Docker, modelos, migraciones) y guías de UX |
| 3 | API base |
| 4 | Streaming SSE en el backend |
| 5 | UI base |
| 6 | Streaming en la UI |
| 7 | Feedback y persistencia en la UI |
| 8 | Cierre y revisión final |

No se avanza de etapa sin aprobación explícita.

## Configuración local

```powershell
Copy-Item .env.example .env
```

Editá `.env` con tus valores locales. Ese archivo está en `.gitignore` y los hooks impiden que Claude Code lo lea. Usá `POSTGRES_HOST=127.0.0.1` y no `localhost`: PostgreSQL se publica solo en la interfaz IPv4 de loopback, y `localhost` prueba primero IPv6, lo que agrega unos segundos a cada conexión.

`STREAM_DELAY_MS` (opcional, en `.env`) controla la demora simulada entre fragmentos de la respuesta. Los tests la fuerzan a 0.

## Levantar el backend

El backend usa el puerto **8001** (el 8000 suele estar ocupado por Docker Desktop o WSL).

```powershell
docker compose up -d
cd backend
.\.venv\Scripts\Activate.ps1
alembic upgrade head
uvicorn app.main:app --reload --port 8001
```

La documentación interactiva (Swagger) queda en http://127.0.0.1:8001/docs.

## Levantar el frontend

Con el backend corriendo en el puerto 8001, en otra terminal:

```powershell
cd frontend
npm install
npm run dev
```

Abrí http://localhost:5174. Vite reenvía las llamadas a `/api` hacia `http://127.0.0.1:8001`.

## Limitaciones conocidas

- **Feedback concurrente:** dos `PUT /api/messages/{id}/feedback` simultáneos sobre un mensaje que todavía no tiene feedback pueden chocar con la restricción `UNIQUE` de `message_id`. Uno se guarda y el otro responde 500. En el uso normal (una persona calificando una respuesta) no ocurre, y no se resuelve en esta PoC.
- **Mensajes concurrentes en una misma conversación:** el orden cronológico se garantiza asignando a cada intercambio un `created_at` posterior al último mensaje guardado. Dos envíos simultáneos a la misma conversación podrían recibir el mismo instante. La UI envía un mensaje por vez, así que no se resuelve en esta PoC.

## Dependencias y vulnerabilidades conocidas

`npm audit` informa vulnerabilidades en dependencias internas de Vitest 3 (`tinypool`, críticas; `@vitest/mocker`, moderada). La única corrección disponible es Vitest 4, incompatible con la restricción del stack (Node 20.17). Se aceptan **temporalmente y solo para esta PoC local**, que no maneja datos sensibles ni se expone a Internet. No ejecutar `npm audit fix --force` ni actualizar dependencias sin autorización.

## Harness de evaluación

```powershell
.\scripts\run-evals.ps1
```

Ejecuta las pruebas de hooks (`.claude/hooks/tests/Test-Hooks.ps1`), del backend (pytest) y del frontend (Vitest). Las pruebas de etapas posteriores a la actual quedan pendientes. Con `-Postgres` agrega las pruebas sobre `workday_test` (la base tiene que estar levantada) y con `-Suite` ejecuta una sola suite.

## Hooks de Claude Code

Configurados en `.claude/settings.json`, en forma exec (`powershell.exe` con `args`, sin shell intermedio). Así la ruta del proyecto, que contiene espacios, se pasa como un único argumento.

- `pre-tool-guard.ps1` (PreToolUse): bloquea comandos git que escriben historial, el acceso a `.env`, `*.pem`, `*.key` y `*secret*`, el contenido con URLs que incluyen credenciales y la modificación de la configuración de hooks.
- `post-edit-check.ps1` (PostToolUse): compila los `.py` editados, detecta comentarios en `.py` y `.js(x)` y avisa ante cambios en archivos de dependencias.

### Límites de los hooks

Los hooks son una **red de seguridad educativa, no una garantía de seguridad**:

- Se basan en expresiones regulares sobre comandos y rutas. Se pueden evadir con comandos ofuscados, variables, alias, scripts intermedios u otros intérpretes (por ejemplo `python -c`).
- La autoprotección vive en archivos del mismo repositorio. Una protección fuerte requiere *managed settings* administrados por la organización, que quedan fuera del alcance.
- No actúan sobre lo que hace una persona fuera de Claude Code.
- La detección de comentarios solo mira el principio de cada línea.
- Los hooks no cubren la herramienta `NotebookEdit`: el proyecto no usa notebooks y queda fuera del alcance de esta PoC.
- En Grep, un glob que podría alcanzar archivos sensibles (por ejemplo `*` o `backend/*`) se bloquea aunque la intención sea otra: usá un glob más específico, como `*.py`.
- Limitaciones menores conocidas, aceptadas para esta PoC:
  - Falsos positivos: un comando que menciona `.claude` y usa `>` (incluso `2>$null`) se trata como escritura sobre la configuración protegida; `obj.key` en código inline se toma como archivo de clave; `git branch --contains <commit>` sin `--list` se bloquea.
  - Comandos git destructivos que no escriben historial y no se bloquean: `git stash`, `git clean` y `git checkout -- .`.
  - Un archivo literalmente llamado `process.env` no se detectaría como archivo de entorno en un comando.
  - El chequeo de sintaxis de `.py` necesita `python` en el PATH o `backend/.venv`; sin eso, cualquier `.py` se reporta como error de sintaxis.
  - La detección de comentarios en JS solo revisa `frontend/src/`.
  - `.claude/hooks/tests/fixtures/cases.json` es editable por qa: debilitar una expectativa solo lo detecta la revisión humana.
- La defensa real es en capas: `.gitignore`, `permissions.deny`, hooks, revisión humana y no tener secretos reales en el entorno del proyecto.

Para modificar los hooks después de la etapa 0, editá los archivos a mano. Claude Code tiene bloqueado hacerlo.
