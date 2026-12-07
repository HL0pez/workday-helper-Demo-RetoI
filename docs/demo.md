# Workday Helper – Guion de la demo

## 1. Objetivo de la PoC

Mostrar, con una prueba de concepto local y acotada, cómo sería la experiencia de un asistente conversacional que orienta a los empleados de Megalabs sobre trámites frecuentes de Workday:
- vacaciones;
- recibo de sueldo;
- datos personales;
- rendición de gastos;
- licencia por enfermedad.

La PoC valida tres cosas:
- **Experiencia de uso:** el usuario entiende qué puede hacer el asistente, ve la respuesta mientras se genera, ve en qué fuentes se basa y puede calificarla.
- **Arquitectura de punta a punta:** React → FastAPI con streaming SSE → PostgreSQL, con un contrato explícito entre las partes.
- **Proceso de desarrollo asistido por IA:** etapas con aprobación, subagentes con responsabilidades separadas, TDD, harness de regresión y controles de seguridad.

**Todo es simulado:** no hay LLM, RAG ni conexión con Workday, y las fuentes son ejemplos ficticios.

## 2. Antes de presentar (checklist, unos 10 minutos antes)

1. Docker Desktop abierto y la base levantada con `docker compose up -d`.
2. En `.env`, `STREAM_DELAY_MS=150`, para que el streaming se note sin aburrir.
3. Terminal 1: `cd backend; .\.venv\Scripts\Activate.ps1; uvicorn app.main:app --host 127.0.0.1 --port 8001`.
4. Terminal 2: `cd frontend; npm run dev`.
5. Navegador en http://localhost:5174, con las herramientas de desarrollo listas en la pestaña Red, pero cerradas.
6. Opcional: una terminal con el harness ya corrido (`.\scripts\run-evals.ps1 -Postgres`) para mostrar el resumen en verde. La corrida completa tarda algunos minutos.
7. Para arrancar con la pantalla limpia, usá "Empezar una conversación nueva".

## 3. Guion (unos 5 minutos)

| Tiempo | Qué se hace | Qué se dice |
|---|---|---|
| 0:00 – 0:40 | Mostrar la pantalla inicial. | "Es una PoC de un asistente para trámites de Workday. Arriba hay un aviso permanente: las respuestas son simuladas y las fuentes, ficticias. El panel explica qué puede y qué no puede hacer el asistente, con ejemplos." |
| 0:40 – 1:40 | Clic en el ejemplo "¿Cómo solicito vacaciones?". El texto pasa al cuadro, sin enviarse. Enter. | "El ejemplo no se envía solo: la persona decide. La respuesta llega por streaming, palabra por palabra. Al final aparecen las fuentes, siempre marcadas 'Ejemplo ficticio' y sin enlaces." |
| 1:40 – 2:20 | Calificar "Me sirvió", cambiar a "No me sirvió" y agregar el comentario "Faltan los plazos". | "El feedback se guarda en PostgreSQL. Si cambio de opinión se actualiza el mismo registro, no se duplica." |
| 2:20 – 2:50 | Preguntar "¿Qué tiempo hace hoy?". | "Fuera de los temas previstos, el asistente no inventa: explica su alcance y no muestra fuentes." |
| 2:50 – 3:30 | Recargar la página con F5. | "La conversación vuelve completa, con las fuentes y la calificación, porque se recupera desde la base. En el navegador solo se guarda el id de la conversación." |
| 3:30 – 4:00 | "Empezar una conversación nueva". Preguntar "¿Dónde veo mis recibos?". | "Empezar de nuevo no borra nada: las conversaciones anteriores siguen en PostgreSQL." |
| 4:00 – 5:00 | Mostrar el resumen del harness y, si da el tiempo, `CLAUDE.md` y `.claude/agents/`. | "Lo construimos con Claude Code en ocho etapas, con cinco subagentes, TDD y un harness con cerca de 930 pruebas automatizadas, incluidas las de los hooks de seguridad." |

**Si sobra tiempo, demo de robustez.** Con `STREAM_DELAY_MS` alto, cortar la red desde la pestaña Red ("Sin conexión") durante una respuesta:
1. aparece "Se cortó la conexión…" y el texto parcial queda marcado como incompleto;
2. se vuelve a "Sin limitación" y se toca "Recargar la conversación";
3. la respuesta aparece completa, porque ya estaba guardada.

## 4. Preguntas de ejemplo y resultados esperados

| Pregunta | Tema que detecta | Fuentes (todas "Ejemplo ficticio") |
|---|---|---|
| ¿Cómo pido vacaciones? | Solicitud de vacaciones | Guía de solicitud de vacaciones, Política de licencia anual |
| ¿Dónde veo mis recibos? | Recibo de sueldo | Cómo consultar tus recibos de pago |
| ¿Cómo actualizo mi dirección? | Datos personales | Actualización de datos de contacto, Cambios de cuenta bancaria para el cobro |
| ¿Cómo rindo un gasto de viaje? | Rendición de gastos | Procedimiento de rendición de gastos |
| Estoy enfermo, ¿qué hago? | Licencia por enfermedad | Guía de ausencias por enfermedad |
| ¿Qué tiempo hace hoy? | Ninguno: respuesta de respaldo | Sin fuentes. Explica los temas disponibles |
| VACACIÓNES (mayúsculas y tilde) | Solicitud de vacaciones | Igual que la primera |

La misma pregunta siempre produce la misma respuesta, porque el simulador es determinístico.

## 5. Tecnologías y justificación

| Capa | Tecnología | Por qué |
|---|---|---|
| Frontend | React 19 + Vite 6 | Componentes simples y estado local. Vite da recarga rápida y un proxy a la API. Usamos Vite 6 y plugin-react 4 porque el entorno tiene Node 20.17. |
| Streaming | `fetch` + `ReadableStream` + `TextDecoder` | El envío es un POST con cuerpo, y EventSource solo admite GET. El decodificador incremental evita romper tildes y emojis partidos entre fragmentos. |
| Backend | FastAPI + Pydantic | Valida los datos en la entrada y en la salida, genera Swagger y tiene `StreamingResponse` para SSE. |
| Datos | PostgreSQL 16 en Docker, SQLAlchemy 2.0 y Alembic | Base relacional con restricciones (FK, CHECK, UNIQUE), migraciones versionadas y reproducibles, y un contenedor aislado publicado solo en localhost. |
| Configuración | pydantic-settings y `.env` | No hay secretos en el código; `.env.example` documenta las variables. |
| Pruebas | pytest, Vitest + jsdom y un harness en PowerShell | Una sola orden ejecuta las tres suites, con criterios trazables por etapa. |
| Desarrollo | Claude Code con subagentes y hooks | Separa responsabilidades y aplica controles automáticos. |

No incorporamos librerías visuales ni de SSE: todo lo hace el código propio, con lo mínimo necesario.

## 6. Cómo aplicamos lo de cada curso

- **Desarrollo web:**
  - SPA en React con componentes accesibles: controles nativos, `label`, `aria-live`, `role="alert"`, foco gestionado y `prefers-reduced-motion`;
  - diseño responsive, con una sola columna pensada desde 360 px;
  - una API REST con un contrato escrito (`docs/contracts.md`);
  - streaming con Server-Sent Events, manejo de errores de red y AbortController;
  - el proxy de desarrollo de Vite.
- **Datos:**
  - modelo relacional normalizado (conversations, messages y feedback) con claves foráneas `ON DELETE CASCADE`, CHECK sobre roles y calificaciones, UNIQUE para el upsert del feedback y un índice por `(conversation_id, created_at)`;
  - migraciones con Alembic, probadas en upgrade y downgrade solo sobre la base `_test`;
  - transacción atómica: el mensaje del usuario y la respuesta se guardan en un solo commit;
  - orden cronológico garantizado aunque PostgreSQL asigne el mismo `now()` dentro de una transacción.
- **Diseño de un chat con IA:** las guías de UX (`docs/ux-guidelines.md`) se basan en las heurísticas de Nielsen (NN/g), el People + AI Guidebook de Google (PAIR) y las Guidelines for Human-AI Interaction de Microsoft (HAX):
  - aviso permanente de simulación, para calibrar la confianza;
  - capacidades y limitaciones visibles;
  - ejemplos que no se envían solos, para que la persona mantenga el control;
  - fuentes explícitas y rotuladas como ficticias, para explicar en qué se basa la respuesta;
  - respuesta de respaldo que acota el alcance en lugar de inventar;
  - feedback granular por respuesta;
  - errores con causa y una acción de recuperación.
- **Claude Code:**
  - `CLAUDE.md` como memoria del proyecto;
  - cinco subagentes con archivos propios;
  - hooks PreToolUse y PostToolUse;
  - un harness que define el "terminado";
  - etapas que no avanzan sin la aprobación humana.
- **AI Fluency:**
  - **Delegación:** decidimos qué hacía la IA y qué quedaba a cargo de una persona (crear el `.env`, aprobar etapas y dependencias, editar los hooks).
  - **Descripción:** pedidos precisos por etapa, con criterios de aceptación.
  - **Discernimiento:** revisión independiente de qa y ux, y verificaciones manuales que no se dan por aprobadas sin hacerlas.
  - **Diligencia:**
    - no hay secretos en el repositorio;
    - el contenido está rotulado como simulado;
    - las vulnerabilidades aceptadas y las limitaciones están documentadas;
    - la IA no hace commits.

## 7. Proceso: subagentes, CLAUDE.md, hooks, harness y TDD

- **CLAUDE.md** fija el stack, los comandos y las reglas obligatorias (sin commits, sin comentarios en el código, sin secretos, sin dependencias no acordadas, el contrato como fuente de verdad), además de la tabla de propiedad de archivos por agente.
- **Los cinco subagentes** (`.claude/agents/`):

  | Subagente | Responsabilidad |
  |---|---|
  | datos | PostgreSQL, modelos SQLAlchemy, migraciones Alembic y docker-compose |
  | backend | FastAPI, esquemas, simulador y SSE |
  | frontend | React, consumo del streaming, feedback y persistencia en el navegador |
  | ux | Guías de interacción, microcopy y contenido simulado |
  | qa | Criterios de aceptación, tests, harness y revisión contra el contrato |

  El agente principal coordina, revisa y refactoriza solo si aporta, y edita la documentación general.
- **Hooks:**
  - **PreToolUse** bloquea commits, push y otras escrituras de historial, el acceso a `.env`, claves y secretos, las URLs con credenciales y la modificación de los propios hooks.
  - **PostToolUse** verifica la sintaxis, detecta comentarios en el código y avisa ante cambios de dependencias.
  - Tienen 104 casos de prueba propios.
  - Son una red de seguridad educativa basada en expresiones regulares, no una garantía.
  - Durante el proyecto bloquearon acciones reales (por ejemplo, leer el `.env` para una validación) y los agentes no intentaron esquivarlos.
- **TDD por etapa:**
  1. qa escribe los criterios y los tests, y verifica que fallan por ausencia de la funcionalidad (rojo);
  2. el implementador los pone en verde sin tocar los tests;
  3. principal revisa;
  4. qa y ux hacen una revisión independiente;
  5. si aparece un bug, primero se escribe un test en rojo y después se corrige.
- **Harness y regresión:** `scripts/run-evals.ps1` corre hooks, pytest y Vitest.
  - Las pruebas de etapas futuras quedan como "pendientes", no como fallidas.
  - Cada etapa vuelve a correr todo lo anterior, así que cualquier regresión se ve enseguida.
  - Con `-Postgres` suma migraciones e integración sobre `workday_test`.

## 8. Simulado frente a la solución real para Megalabs

| Aspecto | PoC | Solución real (propuesta) |
|---|---|---|
| Respuestas | Textos fijos elegidos por palabras clave | LLM con RAG sobre la documentación oficial de RR. HH. y Workday |
| Fuentes | Ficticias, sin enlace | Documentos reales con enlace, versión y fecha, y control de acceso |
| Datos del empleado | Ninguno | Integración con la API de Workday (por ejemplo, saldo de vacaciones), con permisos mínimos |
| Identidad | Sin autenticación | SSO corporativo y conversaciones asociadas al usuario |
| Despliegue | Local (localhost) | Infraestructura corporativa con HTTPS, monitoreo y logs |
| Calidad | Tests deterministas | Además: evaluación de respuestas, detección de alucinaciones y el feedback como insumo de mejora |
| Privacidad | No se piden datos personales | Política de retención, anonimización y cumplimiento normativo |

Lo que sí se reutilizaría:
- el contrato de eventos SSE: un LLM también emite tokens y fuentes;
- el modelo de datos de conversaciones y feedback;
- las guías de UX;
- la UI de streaming y de recuperación ante errores.

## 9. Fuera del alcance, a propósito

- LLM, RAG, integración con Workday y autenticación.
- Historial o listado de conversaciones anteriores, y varios usuarios.
- Detener o regenerar una respuesta, editar mensajes y borrar feedback.
- Enlaces en las fuentes, Markdown en las respuestas y adjuntos.
- Despliegue en un servidor, HTTPS e internacionalización.
- Librerías visuales o de componentes.

## 10. Posibles preguntas del profesor

**¿Por qué no usaron EventSource?**
Porque EventSource solo hace GET y no permite enviar un cuerpo. El envío del mensaje es un POST con JSON, así que leemos el stream con `fetch` y `ReadableStream`, e interpretamos el formato SSE con un parser propio y probado.

**¿Qué pasa si se corta la conexión en medio de la respuesta?**
El backend guarda la pregunta y la respuesta completa antes de emitir el primer evento. Si el corte llega después de `meta`, la UI marca la respuesta como incompleta y ofrece recargar la conversación: la respuesta aparece entera desde la base y no se reenvía la pregunta. Si el corte es antes de `meta`, ofrece reintentar el envío.

**¿Puede duplicarse un mensaje?**
La UI bloquea el doble envío (un solo POST por pregunta) y el feedback es un upsert. Queda un caso documentado: si la conexión se corta justo entre el commit y la llegada de `meta`, un reintento manual duplicaría el intercambio. La ventana es de milisegundos y lo aceptamos para la PoC.

**¿Cómo garantizan el orden de los mensajes si PostgreSQL da el mismo `now()` en una transacción?**
El backend no depende de `now()`: asigna `created_at` explícitos. Al usuario le asigna el máximo entre la hora actual y el último mensaje de la conversación más 1 µs, y al asistente 1 µs más. Lo probamos con intercambios consecutivos en PostgreSQL.

**¿Cómo manejan los caracteres UTF-8 partidos entre fragmentos?**
Con un único `TextDecoder` en modo `stream: true`, que retiene los bytes incompletos hasta recibir el resto. Los tests cortan el stream en todas las posiciones posibles, incluido el medio de "á", "ñ", "¿" y un emoji de 4 bytes.

**¿Qué guardan en el navegador?**
Solo el id de la conversación (`workday-helper.conversationId`). Mensajes, fuentes y calificaciones se recuperan de PostgreSQL. Si el id es inválido se descarta, y si la conversación no existe se ofrece empezar una nueva.

**¿Cómo evitaron que la IA filtrara secretos o rompiera el repositorio?**
Con controles en capas:
- `.env` está ignorado por git y en `permissions.deny`;
- hooks que bloquean la lectura de `.env` y claves, los commits y la edición de los hooks;
- una regla explícita en CLAUDE.md;
- revisión humana de cada etapa.

Los hooks son expresiones regulares y se pueden evadir; lo documentamos como limitación.

**¿Por qué TDD con agentes?**
Porque los tests escritos antes, por un agente distinto (qa), definen qué significa "terminado" sin depender de la implementación. El implementador no puede modificarlos, y el harness detecta regresiones en cada etapa. También encontró bugs reales: por ejemplo, un envío hecho durante una recarga hacía desaparecer el mensaje.

**¿Cuántas pruebas tienen y qué cubren?**
Unas 930: 104 de hooks, 476 de backend (incluidas las de PostgreSQL) y 353 de frontend. Cubren:
- el contrato de la API;
- el simulador;
- el formato y el orden de los eventos SSE;
- la persistencia atómica;
- la fragmentación del stream;
- los errores antes y después de `meta`;
- el feedback, la recuperación con localStorage y la accesibilidad básica.

Lo visual, el scroll y los lectores de pantalla quedan como verificación manual.

**¿Hay vulnerabilidades conocidas?**
`npm audit` reporta vulnerabilidades en dependencias internas de Vitest 3, que es solo de desarrollo y no entra en el build. La corrección exige Vitest 4, incompatible con Node 20.17. Las aceptamos de forma explícita y documentada, solo para esta PoC local.

**¿Qué harían para llevarlo a producción?**
- Reemplazar el simulador por un LLM con RAG, manteniendo el contrato SSE.
- Agregar autenticación SSO y asociar las conversaciones al usuario.
- Integrar Workday con permisos mínimos.
- Agregar evaluación de calidad de respuestas.
- Desplegar con HTTPS, monitoreo y una política de retención de datos.
