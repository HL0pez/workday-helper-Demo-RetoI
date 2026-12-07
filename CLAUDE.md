# Workday Helper – PoC académica (RETO, UCU)

Chatbot web que orienta sobre procedimientos de Workday con respuestas SIMULADAS.
No hay LLM, RAG, integración con Workday ni autenticación. Las fuentes son ficticias y se rotulan "Ejemplo ficticio".

## Modo de trabajo
- Se trabaja una etapa a la vez (ver README, "Plan por etapas"). No se empieza la siguiente sin aprobación explícita del usuario.
- Al cerrar cada etapa se reportan: agentes usados, tareas delegadas, archivos creados o modificados, pruebas con sus resultados, decisiones técnicas con su porqué y las verificaciones manuales pendientes.
- Ciclo de cada etapa: qa escribe los criterios esenciales y sus tests (en rojo) → el implementador los pone en verde → qa agrega los casos adicionales y revisa → ux revisa si hubo UI.

## Stack
- Frontend: React 19 + Vite 6 + Vitest 3 + jsdom 26. Node 20.17: NO usar Vite 7 ni @vitejs/plugin-react 5.
- Backend: Python 3.11, FastAPI, SQLAlchemy 2.0, Alembic, psycopg 3, pydantic-settings.
- DB: PostgreSQL 16 en Docker, puerto 5433 del host. Base de desarrollo `workday`, base de tests `workday_test`.

## Shell
Windows 10. Preferí la herramienta PowerShell (Windows PowerShell 5.1: no hay `&&` ni `||`; usá `;` y `if ($?) { }`).
La herramienta Bash es Git Bash. Desde PowerShell, `bash` es el bash de WSL: no lo invoques.

## Comandos (PowerShell)
- Todo en contenedores: docker compose up -d --build   (db + backend + frontend; liberar 8001 y 5174 con `docker compose stop backend frontend` antes de correr en Windows)
- DB:       docker compose up -d db
- Backend:  cd backend; .\.venv\Scripts\Activate.ps1; alembic upgrade head; uvicorn app.main:app --host 127.0.0.1 --port 8001 --reload
- Frontend: cd frontend; npm run dev   (http://localhost:5174, proxy /api → 127.0.0.1:8001)
- Harness:  .\scripts\run-evals.ps1   (-Postgres agrega las pruebas de migraciones sobre workday_test)

## Hooks (.claude/settings.json)
- PreToolUse bloquea comandos git que escriben historial (commit, push, merge, rebase, tag, reset --hard), el acceso a .env, *.pem, *.key y *secret*, las URLs con credenciales literales y la modificación de la propia configuración de hooks.
- PostToolUse valida los .py y .js(x) editados (sintaxis y ausencia de comentarios) y avisa ante cambios de dependencias.
- Son una red de seguridad basada en expresiones regulares, no una garantía. Si un hook te bloquea, no intentes esquivarlo: informalo.

## Reglas obligatorias
- No escribir comentarios en el código.
- No hacer commits, push ni crear ramas.
- No guardar secretos: usar .env (ignorado por git) y mantener .env.example con valores de ejemplo.
- No agregar dependencias, abstracciones ni funcionalidades fuera de lo acordado.
- La UI va en español rioplatense; los identificadores de código, en inglés.
- docs/contracts.md es la fuente de verdad de la API. Cambiarlo requiere aprobación del usuario.
- Las migraciones, y en especial el downgrade, solo se prueban sobre una base cuyo nombre termina en `_test`.

## Propiedad de archivos (cada agente edita solo lo suyo)
| Agente    | Archivos |
|-----------|----------|
| datos     | backend/app/db.py, backend/app/models.py, backend/alembic/**, backend/alembic.ini, docker-compose.yml, docker/** |
| backend   | backend/app/{main,config,schemas,api,sse,simulator}.py, backend/requirements*.txt, backend/.env.example |
| frontend  | frontend/** excepto *.test.* y src/test/** |
| ux        | docs/ux-guidelines.md, backend/app/content.py |
| qa        | backend/tests/**, backend/pytest.ini, frontend/**/*.test.*, frontend/src/test/**, scripts/run-evals.ps1, .claude/hooks/tests/**, docs/acceptance-criteria.md |
| principal | CLAUDE.md, README.md, docs/contracts.md, .gitignore, .env.example, .claude/agents/**, .claude/settings.json, .claude/hooks/*.ps1 |

`.claude/settings.json` y `.claude/hooks/*.ps1` están protegidos por el propio hook: solo el usuario los modifica.

## Definición de terminado (por etapa)
Los criterios esenciales de la etapa están escritos y probados antes de implementar, `.\scripts\run-evals.ps1` termina en verde, qa revisó y se entregó el reporte de la etapa.
