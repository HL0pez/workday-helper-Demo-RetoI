# Guías de UX – Workday Helper

Guía para el agente frontend (etapas 5 a 7). Es breve a propósito: esta PoC tiene respuestas simuladas y una sola pantalla. La API y sus campos son los de `docs/contracts.md`; esta guía no agrega endpoints ni campos.

Referencias citadas:
- **HAX**: Microsoft Guidelines for Human-AI Interaction (G1 a G18).
- **NN/g**: las 10 heurísticas de Nielsen (H1 visibilidad del estado del sistema, H3 control y libertad, H5 prevención de errores, H6 reconocer antes que recordar, H8 diseño minimalista, H9 reconocer, diagnosticar y recuperarse de errores).
- **PAIR**: Google People + AI Guidebook (Mental Models, Explainability + Trust, Feedback + Control, Errors + Graceful Failure).

Todos los textos visibles salen de la tabla de microcopy (sección 10). Los que vienen de la API (capacidades, limitaciones, ejemplos, disclaimer, respuestas, fuentes) se muestran tal cual.

## 1. Estructura de la pantalla

De arriba hacia abajo:
1. **Encabezado** con el nombre "Workday Helper", el botón secundario `action.newConversation` (sección 2.4) y el **aviso permanente** de respuestas simuladas.
2. **Lista de mensajes**, que empieza con el **panel de bienvenida**.
3. **Compositor**: área de texto con etiqueta, contador y botón "Enviar".

A 360 px de ancho, el título y el botón comparten una fila que puede envolver (el botón baja a su propia línea si no entra). El aviso permanente va en su propia fila debajo, completo y nunca tapado ni superpuesto por el botón. El botón conserva un área táctil de al menos 24×24 px (WCAG 2.5.8). Si el encabezado fijo crece, la lista y el foco siguen visibles (sección 3, WCAG 2.4.11).

## 2. Experiencia conversacional

### 2.1 Aviso permanente
- Banda fija en el encabezado, siempre visible, sin botón de cerrar. Texto: `notice.simulated`.
- No depende de la API: se muestra aunque `/api/capabilities` falle.
- Fundamento: HAX G2 (aclarar qué tan bien lo hace el sistema), PAIR Mental Models (que nadie crea que habla con Workday real), PAIR Explainability + Trust (calibrar la confianza).

### 2.2 Panel de bienvenida
- Se arma con `GET /api/capabilities`: título `welcome.title`, introducción `welcome.intro`, lista `capabilities` bajo `welcome.capabilitiesHeading`, lista `limitations` bajo `welcome.limitationsHeading`, `examples` como botones bajo `welcome.examplesHeading` y `disclaimer` en un párrafo destacado al final.
- Es el primer elemento de la lista de mensajes y se desplaza con la conversación; no se oculta ni se colapsa (menos estado que manejar).
- Cada ejemplo es un `<button>`. Al activarlo, **copia el texto en el área de texto (reemplaza lo que hubiera) y le pone el foco**; no envía. La persona puede editarlo y enviarlo con Enter o "Enviar".
- Fundamento: HAX G1 (qué puede hacer el sistema), HAX G2 (limitaciones a la vista), NN/g H6 (ejemplos en lugar de adivinar qué preguntar), HAX G7 (invocación eficiente), PAIR Feedback + Control (el ejemplo no se envía sin que la persona decida).

### 2.3 Mensajes
- Mensajes del usuario alineados a un lado y del asistente al otro, con un rótulo de texto (`message.userLabel`, `message.assistantLabel`), no solo con color.
- El contenido se muestra como texto plano respetando los saltos de línea (`white-space: pre-wrap`). No se interpreta HTML ni Markdown.
- La respuesta de respaldo (fuera de tema) se muestra como cualquier respuesta, sin sección de fuentes.
- Fundamento: HAX G10 (ante la duda, el sistema acota su alcance y lo dice), NN/g H8.

### 2.4 Recuperación al recargar y conversación nueva
- **Qué se guarda**: solo el id de la conversación, en `localStorage['workday-helper.conversationId']`. Nunca mensajes, borradores ni datos personales. La clave se escribe únicamente con el 201 de `POST /api/conversations` (al iniciar, con `action.newConversation` o con el botón del encabezado).
- **Al iniciar**:
  - Sin clave: flujo normal (`POST /api/conversations`, sección 3).
  - Clave con un UUID válido: `GET /api/conversations/{id}` en lugar del `POST`, con `conversation.loading` y el compositor deshabilitado. Con 200 se redibuja el historial con sus fuentes y el feedback guardado, sin anuncio en la región live, y el foco va al área de texto. Si el historial no está vacío, la lista se desplaza hasta el final para mostrar el último intercambio (el foco no se mueve): si quedara arriba, el panel de bienvenida taparía la conversación y parecería perdida (NN/g H1).
  - Clave con un valor que no es UUID: se descarta en silencio y se crea una conversación nueva. No se muestra mensaje: la persona no puede hacer nada al respecto.
  - 404: se borra la clave y se muestra `error.conversationNotFound` con `action.newConversation`.
  - Red o 5xx: `error.reload` con `action.retry`, que repite el mismo `GET`. La clave se conserva: el fallo puede ser pasajero y la conversación sigue existiendo.
- **Botón `action.newConversation` del encabezado**: secundario (menos peso visual que "Enviar").
  - Deshabilitado mientras hay un envío, una recarga o una carga inicial en curso (el `GET` o el `POST` de inicio).
  - Al activarlo: limpia la lista (el panel de bienvenida queda), hace `POST /api/conversations` con `composer.preparing` y guarda el nuevo id. Las conversaciones anteriores quedan en PostgreSQL; la UI no las lista.
  - Conserva el borrador del compositor y lleva el foco al área de texto.
  - No pide confirmación: no se borra nada (NN/g H3 sin fricción innecesaria).
  - Mientras dura el `POST`, el área de texto sigue editable (tiene el foco y el borrador); solo se bloquean "Enviar", Enter, los ejemplos y el botón del encabezado.
  - Si el `POST` falla, se aplica la fila "API caída al crear la conversación" (sección 6); la clave anterior sigue hasta que haya un 201. El área de texto sigue editable con el borrador, para que el foco no quede en `body` (sección 9).
  - Si al limpiar quedaba un `PUT` de feedback en curso, su respuesta se ignora.
- Fundamento: NN/g H1 (`conversation.loading` muestra que se está recuperando), NN/g H3 (salir a una conversación nueva en cualquier momento), PAIR Feedback + Control, PAIR Errors + Graceful Failure (un id roto o inexistente no bloquea la app), privacidad por diseño acorde a `notice.simulated` (solo un identificador opaco en el navegador).

## 3. Estados de la interfaz

| Estado | Qué se ve | Qué se deshabilita |
|---|---|---|
| Inicial / cargando capacidades | Aviso permanente; en el panel, `welcome.loading`. En paralelo se crea la conversación (`POST /api/conversations`) y el compositor muestra `composer.preparing`. | Área de texto, "Enviar" y ejemplos hasta que exista la conversación. |
| Cargando conversación guardada | Al iniciar con un id guardado válido (sección 2.4), `conversation.loading` en la lista. Las capacidades se cargan en paralelo. | Compositor completo, ejemplos y botón del encabezado. |
| Creando conversación nueva (botón del encabezado) | Lista limpia con el panel de bienvenida; el compositor muestra `composer.preparing`. El borrador se conserva. | "Enviar", Enter, ejemplos y botón del encabezado hasta el 201. El área de texto sigue editable, también si el `POST` falla. |
| Listo | Panel de bienvenida, historial, compositor activo. | "Enviar" solo si el mensaje es inválido (sección 7). |
| Esperando respuesta (enviado, antes del primer `token`, también después de `meta`) | El mensaje del usuario ya aparece en la lista. Debajo, una burbuja del asistente con el indicador `status.waiting` y tres puntos animados. | "Enviar", Enter y ejemplos. El área de texto sigue editable para escribir la próxima pregunta. |
| Streaming (llegan `token`) | El indicador se reemplaza por el texto que va creciendo, con un cursor al final y la etiqueta discreta `status.streaming`. | Lo mismo que en espera. |
| Completo (`done`) | Texto final, sección de fuentes (si hay) y controles de feedback. Desaparecen cursor y etiqueta. | Nada. Se reactiva "Enviar". |
| Error | Mensaje de error con su acción de recuperación (sección 6). | Depende del caso; nunca queda la UI bloqueada sin una acción disponible. |

Reglas:
- Hay como máximo **un stream activo**. El envío se bloquea desde el clic hasta `done`, `error` o el corte del stream.
- Los controles de feedback aparecen solo en respuestas completas (recibieron `done` o vienen de `GET /api/conversations/{id}`).
- Mientras hay un stream, la lista de mensajes lleva `aria-busy="true"`.
- Al enviar, la lista se desplaza para mostrar el mensaje del usuario y la burbuja de espera: la persona acaba de actuar y tiene que ver el efecto, aunque el panel de bienvenida ocupe toda la pantalla. El foco no se mueve.
- Durante el streaming, al completar la respuesta y al mostrar un error en la burbuja (`error.stream`, `error.streamCut`), se hace scroll automático solo si la persona ya estaba al final; si subió a leer, no se la mueve. Si la respuesta es más alta que el espacio visible, se muestra su comienzo y se deja de seguir.
- El encabezado y el compositor fijos no deben tapar el elemento con foco ni el final de la lista (WCAG 2.4.11).
- Consumo del stream: cada `token` se dibuja apenas llega y la respuesta final es la del stream, sin `GET` posterior. Solo vale el orden del contrato (`meta`, `token`+, `sources`, `done`, o `error` después de `meta`). Un evento fuera de orden o mal formado se trata como corte (después de `meta`) o como "API caída al enviar" (antes de `meta`), y se deja de leer. Los eventos que lleguen después de `done` se ignoran sin mostrar nada: la respuesta ya está completa y guardada, y avisar un corte sería una falsa alarma.
- Mientras dura la recarga de `action.reloadConversation`, "Enviar" y Enter se bloquean como durante un envío (el área sigue editable): la recarga reemplaza el historial y no debe pisar un intercambio nuevo.
- El botón `action.newConversation` del encabezado se deshabilita durante un envío, una recarga o la carga inicial; queda habilitado cuando se muestra un error de inicio, como salida alternativa (NN/g H3).
- No hay botón para detener la respuesta: el contrato no lo contempla y las respuestas simuladas son cortas.
- Fundamento: NN/g H1 (visibilidad del estado), HAX G3 y PAIR Feedback + Control (no interrumpir la lectura), NN/g H5 (bloquear envíos dobles evita mensajes duplicados).

## 4. Indicadores de espera y streaming
- Espera: tres puntos animados más el texto `status.waiting`. El texto es visible, no solo la animación.
- Streaming: el texto aparece token a token; cursor parpadeante al final y `status.streaming` en tono secundario.
- Las animaciones se desactivan con `prefers-reduced-motion: reduce` (puntos estáticos, cursor fijo).
- Los indicadores llevan `aria-hidden="true"`: el anuncio para lectores de pantalla se hace solo al completar (sección 8).
- Fundamento: NN/g H1, PAIR Feedback + Control.

## 5. Fuentes
- Debajo de cada respuesta completa con `sources` no vacío, una sección con el encabezado `sources.heading`.
- Cada fuente es una tarjeta de **texto plano** con:
  - la insignia visible `sources.badge` ("Ejemplo ficticio"), siempre, para toda fuente con `is_example: true` (en este contrato, todas);
  - el `title`;
  - el `excerpt`.
- `url` siempre es `null`: **no se renderiza ningún enlace**, ni `<a>`, ni ícono de enlace externo, ni cursor de mano. Nada debe sugerir que la fuente se puede abrir.
- Los títulos de `content.py` ya terminan en "(Ejemplo ficticio)". La insignia se muestra igual: la redundancia es intencional.
- Si `sources` es una lista vacía (respuesta de respaldo), la sección no se muestra.
- Durante el streaming no se muestran fuentes; aparecen al recibir el evento `sources`.
- Fundamento: HAX G11 (mostrar en qué se basa la respuesta), PAIR Explainability + Trust (dejar claro que la evidencia es ficticia), PAIR Mental Models, HAX G2.

## 6. Errores y recuperación

Cada error dice qué pasó y ofrece **una** acción concreta. Los errores se muestran en un contenedor con `role="alert"`, junto al lugar donde ocurrieron. El texto que escribió la persona nunca se borra por un error.

Clave para elegir la acción: según el contrato, el backend guarda el mensaje del usuario y la respuesta completa **antes** de emitir `meta`. Por lo tanto:
- si el error ocurre **antes de recibir `meta`**, no se guardó nada y se puede reenviar;
- si ocurre **después de `meta`**, la respuesta completa ya está guardada: la acción es recargar la conversación, no reenviar (reenviar duplicaría el intercambio).

| Caso | Dónde | Texto | Acción |
|---|---|---|---|
| API caída al cargar capacidades | Panel de bienvenida | `error.capabilities` | `action.retry`: repite `GET /api/capabilities`. El aviso permanente y el chat siguen disponibles. |
| API caída al crear la conversación | Compositor | `error.createConversation` | `action.retry`: repite `POST /api/conversations`. |
| API caída al enviar (falla de red, 5xx, o un stream que termina, falla o trae otro evento antes de `meta`) | Debajo del mensaje del usuario | `error.send` | `action.retrySend`: reenvía el mismo texto. Mientras tanto, el texto se conserva. |
| 404 de conversación (al enviar, al recargarla o al recuperarla al iniciar) | Lista de mensajes | `error.conversationNotFound` | `action.newConversation`: `POST /api/conversations`, limpia la lista, guarda el nuevo id y conserva el texto del compositor. Al iniciar, además, se borra la clave de `localStorage` apenas llega el 404. |
| Red o 5xx al recuperar la conversación guardada al iniciar | Lista de mensajes | `error.reload` | `action.retry`: repite el mismo `GET /api/conversations/{id}`. La clave se conserva. El compositor sigue deshabilitado; el botón del encabezado queda disponible. |
| Id guardado que no es UUID | — | Ninguno | Se descarta y se crea una conversación nueva sin avisar (no hay nada que la persona pueda hacer). |
| 422 de validación al enviar | Compositor | `error.validation` | Sin reintento automático: el texto queda en el área para corregirlo. Normalmente no ocurre porque la validación local lo evita (sección 7). |
| Evento SSE `error` | En la burbuja del asistente | `error.stream` y, debajo, el `message` recibido en tono secundario | `action.reloadConversation`: `GET /api/conversations/{id}` y se redibuja el historial. Se conserva el texto parcial con la marca `message.incomplete` hasta recargar. |
| Stream cortado sin `done` ni `error`, o con un evento fuera de orden o mal formado después de `meta` | En la burbuja del asistente | `error.streamCut` | `action.reloadConversation`, igual que el caso anterior. Si el corte fue antes de `meta`, se trata como "API caída al enviar". |
| Falla el `GET` de `action.reloadConversation` (red o 5xx) | En la misma alerta de la burbuja, debajo del texto del error | `error.reload` | El mismo botón `action.reloadConversation` sirve de reintento. El texto parcial y la alerta original se conservan. Al reintentar, `error.reload` se quita y vuelve a aparecer si falla otra vez (así se anuncia de nuevo). Un 404 en ese `GET` se trata como "404 de conversación". |
| Fallo al guardar feedback (red, 5xx) | Junto a los controles de feedback | `error.feedback` | `action.retry`: repite exactamente el mismo `PUT` (misma calificación y mismo comentario). La selección anterior confirmada se mantiene visible. Si falló al guardar un comentario, el área sigue abierta con el texto escrito hasta que el reintento dé 200. |
| 404 al guardar feedback | Junto a los controles | `error.feedbackNotFound` | `action.reloadConversation`. |
| 422 al guardar feedback | Junto al comentario | `error.feedbackValidation` | El comentario queda en el campo para corregirlo. |

Las respuestas incompletas no tienen controles de feedback hasta recargar.

El botón `action.reloadConversation` aparece una sola vez, en la burbuja interrumpida más reciente: la recarga redibuja todo el historial, así que un botón recupera todas las respuestas. Las burbujas interrumpidas anteriores conservan su alerta, sin botón. El botón se deshabilita mientras hay un envío en curso (NN/g H5).

Fundamento: NN/g H9 (lenguaje claro, causa y salida), PAIR Errors + Graceful Failure (degradar sin bloquear: sin capacidades, el chat funciona igual), NN/g H3 (siempre hay una salida), NN/g H5 (no duplicar el intercambio).

## 7. Validación del mensaje
- Se valida el texto **sin los espacios de los extremos** (`trim`). Válido: de 1 a 1000 caracteres. Contar en puntos de código (`[...texto.trim()].length`) para coincidir con el backend.
- Contador visible debajo del área: `composer.counter` (por ejemplo "12/1000"), asociado al área con `aria-describedby`.
- Vacío o solo espacios: "Enviar" deshabilitado y Enter no hace nada; no se muestra mensaje de error (es el estado normal antes de escribir).
- Más de 1000: el contador cambia a color de error **y** aparece el texto `composer.tooLong` (en un contenedor con `role="alert"`); "Enviar" queda deshabilitado. No se usa `maxlength` para no cortar texto pegado sin aviso.
- Se envía el texto tal como lo escribió la persona; la validación solo decide si se puede enviar.
- Al enviar con éxito (al recibir `meta`) se vacía el área de texto **solo si su contenido sigue siendo el texto enviado**; si la persona lo editó mientras esperaba, se conserva lo nuevo. Si falla antes de `meta`, el texto se conserva.
- Fundamento: NN/g H5 (prevenir el 422 antes de que ocurra), NN/g H1 (el contador muestra el límite), HAX G2.

## 8. Feedback sobre las respuestas
- Debajo de cada respuesta completa: la pregunta `feedback.prompt` y dos botones, `feedback.positive` y `feedback.negative`, con `aria-pressed` según la calificación guardada. Los íconos acompañan, pero el botón tiene nombre accesible de texto.
- Flujo:
  1. Al elegir una calificación se hace `PUT /api/messages/{id}/feedback` con `{"rating": ..., "comment": null}` (o con el comentario ya guardado, si existe). Mientras tanto, los dos botones se deshabilitan.
  2. Con 200 se muestra la confirmación `feedback.thanks` y el botón `feedback.addComment`.
  3. `feedback.addComment` despliega un área de texto (etiqueta `feedback.commentLabel`, contador `feedback.commentCounter`, máximo 500 caracteres) con `feedback.submitComment` y `feedback.cancel`. Al guardar, se repite el `PUT` con la calificación actual y el comentario (texto vacío o solo espacios se envía como `null`). Con 200, `feedback.commentSaved`. Si ya hay un comentario guardado, el botón dice `feedback.editComment` y el área se abre con ese texto. Más de 500 caracteres: `feedback.commentTooLong` y "Guardar comentario" deshabilitado (mismas reglas que la sección 7). Mientras hay un `PUT` en curso se muestra `feedback.saving`.
  4. **Cambiar la calificación**: presionar el otro botón hace un nuevo `PUT` con la nueva calificación y el comentario existente. Es un upsert: no hay duplicados. Presionar el botón ya seleccionado no hace nada (el contrato no permite borrar la calificación).
- Si la conversación se reconstruye desde `GET` (recarga o recuperación al iniciar), los controles reflejan el `feedback` guardado (`aria-pressed` y, si hay comentario, el botón `feedback.editComment`). No se muestran `feedback.thanks` ni `feedback.commentSaved`: confirman una acción recién hecha, no un estado previo.
- Precisiones para implementar:
  - Mientras hay un `PUT` en curso (calificación o comentario), se deshabilitan los dos botones de calificación y "Guardar comentario"; el área de comentario sigue editable.
  - Cambiar la calificación con el área de comentario abierta envía el comentario **guardado**, no el borrador; el borrador queda en el área.
  - `feedback.cancel` cierra el área y descarta el borrador; al volver a abrirla se muestra el comentario guardado.
  - El `PUT` siempre usa el último valor confirmado por un 200 para el dato que no cambia. Si falla, la UI no muestra como guardado lo que no se guardó.
  - Al reintentar o al hacer un nuevo `PUT`, se quita `error.feedback` y vuelve a aparecer si falla otra vez (para que se anuncie de nuevo), igual que `error.reload`.
  - Mientras el área de comentario está abierta, el botón `feedback.addComment`/`feedback.editComment` se oculta (no hay dos controles para lo mismo); al cerrarla vuelve y recibe el foco.
  - La calificación seleccionada no depende solo del color: borde más grueso, fondo, texto en negrita y una marca "✓" decorativa (sin texto alternativo, porque `aria-pressed` ya comunica el estado).
  - `feedback.saving`, `feedback.thanks` y `feedback.commentSaved` se muestran en un párrafo propio de cada respuesta con `aria-live="polite"` (ver sección 9).
- Fundamento: HAX G15 (feedback granular por respuesta), HAX G16 (confirmar el efecto de la acción), PAIR Feedback + Control (la persona puede cambiar de opinión), HAX G9 (corrección eficiente), NN/g H1.

## 9. Accesibilidad

### Anuncios (aria-live)
- Una única región visualmente oculta con `role="status"` y `aria-live="polite"`.
- Se escribe en ella **solo al recibir `done`**: `a11y.responseDone` seguido del contenido completo de la respuesta y, si tiene fuentes, `a11y.sourcesCount`.
- El contenedor del texto en streaming **no** es una región live: anunciar cada token sería ilegible.
- Las respuestas que se cargan desde `GET` no se anuncian.
- Excepción: los errores usan `role="alert"` (sección 6) porque requieren acción.
- Excepción: las confirmaciones del feedback (`feedback.saving`, `feedback.thanks`, `feedback.commentSaved`) van en un párrafo con `aria-live="polite"` dentro de cada respuesta, sin `role="status"` (la región `role="status"` sigue siendo única). Ese párrafo existe en el DOM desde que aparecen los controles, vacío, y nunca se oculta con `display: none`, `hidden` ni `visibility: hidden`: una región live que se agrega o se hace visible junto con su texto no se anuncia de forma confiable. Al reconstruir desde `GET` queda vacío (sección 8).
- Fundamento: NN/g H1 sin ruido, PAIR Feedback + Control.

### Foco
- Al quedar lista la conversación, el foco va al área de texto. Esto incluye la recuperación al iniciar (200 del `GET`) y la conversación nueva creada con el botón del encabezado o con `action.newConversation`.
- Al activar el botón del encabezado, el foco pasa al área de texto en el momento del clic (el botón queda deshabilitado mientras dura el `POST`, así que el foco no puede quedarse en él).
- Después de enviar, el foco **se queda** en el área de texto (no salta a la respuesta). Si se envió con el botón "Enviar", el foco pasa al área de texto en el momento del envío.
- Cuando el botón que tenía el foco desaparece o se deshabilita (por ejemplo, un `action.retry` o `action.retrySend` al activarse), el foco va al área de texto si está habilitada; nunca queda en `body`.
- Al activar un ejemplo, el foco va al área de texto con el ejemplo cargado.
- Al abrir el comentario de feedback, el foco va a su área de texto; al guardar o cancelar, vuelve al botón `feedback.addComment` (o al de la calificación).
- Al calificar, los botones se deshabilitan durante el `PUT` y el foco se pierde. Cuando el `PUT` termina (200 o error), si el foco quedó en `body`, vuelve al botón de calificación que se presionó.
- Al activar `action.retry` de `error.feedback`, el botón desaparece y el foco va al área de texto del compositor (regla general de esta sección).
- Al recuperarse de un error, el foco va al área de texto del compositor; si la acción recargó o creó la conversación, también.
- Foco siempre visible (`:focus-visible` con contraste suficiente); nunca `outline: none` sin reemplazo.

### Teclado
- Todo es operable con teclado y en orden lógico: encabezado (botón `action.newConversation`), ejemplos, mensajes (botones de feedback), área de texto, "Enviar".
- En el área de texto del mensaje: Enter envía; Shift+Enter inserta un salto de línea. La ayuda `composer.hint` se muestra debajo del área.
- En el área de comentario: Enter inserta salto de línea (es texto libre); Escape cancela y cierra.
- Controles nativos (`<button>`, `<textarea>`, `<label>`), sin `div` clicables.

### Otros
- `lang="es"` en el documento.
- Contraste mínimo WCAG AA (4,5:1 en texto). La insignia "Ejemplo ficticio" y los errores no dependen solo del color.
- Las áreas de texto tienen `<label>` (puede estar visualmente oculto en el compositor).

## 10. Microcopy

Textos exactos. `{n}` es un número que inserta la UI.

| Clave | Texto |
|---|---|
| app.title | Workday Helper |
| notice.simulated | Respuestas simuladas con fines académicos. Las fuentes son ejemplos ficticios. No ingreses datos personales. |
| welcome.title | Hola, soy Workday Helper |
| welcome.intro | Te oriento con pasos generales sobre trámites frecuentes de Workday. |
| welcome.capabilitiesHeading | Qué puedo hacer |
| welcome.limitationsHeading | Qué no puedo hacer |
| welcome.examplesHeading | Probá con alguna de estas preguntas |
| welcome.loading | Cargando información del asistente… |
| conversation.loading | Cargando la conversación… |
| composer.label | Tu pregunta |
| composer.placeholder | Escribí tu pregunta sobre Workday |
| composer.preparing | Preparando la conversación… |
| composer.send | Enviar |
| composer.hint | Enter para enviar · Shift+Enter para un salto de línea |
| composer.counter | {n}/1000 |
| composer.tooLong | Tu mensaje supera los 1000 caracteres. Acortalo para poder enviarlo. |
| message.userLabel | Vos |
| message.assistantLabel | Workday Helper |
| message.incomplete | Respuesta incompleta |
| status.waiting | Buscando una respuesta… |
| status.streaming | Escribiendo… |
| sources.heading | Fuentes |
| sources.badge | Ejemplo ficticio |
| feedback.prompt | ¿Te sirvió esta respuesta? |
| feedback.positive | Me sirvió |
| feedback.negative | No me sirvió |
| feedback.thanks | ¡Gracias! Guardamos tu opinión. |
| feedback.addComment | Agregar un comentario |
| feedback.editComment | Editar el comentario |
| feedback.commentLabel | Comentario (opcional) |
| feedback.commentPlaceholder | Contanos qué te sirvió o qué faltó |
| feedback.commentCounter | {n}/500 |
| feedback.commentTooLong | El comentario supera los 500 caracteres. Acortalo para poder guardarlo. |
| feedback.submitComment | Guardar comentario |
| feedback.cancel | Cancelar |
| feedback.commentSaved | Guardamos tu comentario. |
| feedback.saving | Guardando… |
| error.capabilities | No pudimos cargar la información del asistente. Igual podés hacer tu pregunta. |
| error.createConversation | No pudimos iniciar la conversación. Revisá tu conexión e intentá de nuevo. |
| error.send | No pudimos enviar tu mensaje. Tu texto sigue en el cuadro. |
| error.conversationNotFound | Esta conversación ya no existe. Podés empezar una nueva. |
| error.validation | El mensaje tiene que tener entre 1 y 1000 caracteres. |
| error.stream | La respuesta se interrumpió. |
| error.streamCut | Se cortó la conexión antes de terminar la respuesta. |
| error.reload | No pudimos recargar la conversación. Revisá tu conexión e intentá de nuevo. |
| error.feedback | No pudimos guardar tu opinión. |
| error.feedbackNotFound | No encontramos esta respuesta. Recargá la conversación. |
| error.feedbackValidation | El comentario puede tener hasta 500 caracteres. |
| action.retry | Reintentar |
| action.retrySend | Reintentar el envío |
| action.newConversation | Empezar una conversación nueva |
| action.reloadConversation | Recargar la conversación |
| a11y.responseDone | Workday Helper respondió: |
| a11y.sourcesCount | Incluye {n} fuentes de ejemplo ficticio. |
| a11y.sourcesCountOne | Incluye 1 fuente de ejemplo ficticio. |

Fundamento del tono: voseo rioplatense, frases cortas, sin jerga técnica ni códigos de estado en pantalla (NN/g H2 y H9, HAX G5 sobre normas sociales y culturales).

## 11. Fuera del alcance
No agregar: detener o regenerar respuestas, historial o listado de conversaciones anteriores (el botón del encabezado solo empieza una nueva), confirmación al empezar una conversación nueva, guardar en el navegador algo más que el id de la conversación, enlaces en las fuentes, Markdown, edición de mensajes, borrado de feedback ni cualquier llamada que no esté en `docs/contracts.md`.
