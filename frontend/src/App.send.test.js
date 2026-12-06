import { afterEach, beforeEach, expect, it } from 'vitest'
import { describeStage } from './test/stage.js'
import { COPY } from './test/microcopy.js'
import { sseEvent } from './test/sse.js'
import {
  CAPABILITIES,
  VACATION_ANSWER,
  controlledStreamResponse,
  deferred,
  jsonResponse,
  networkError,
  sseResponse,
} from './test/fakeApi.js'
import {
  click,
  closestAlert,
  getButton,
  getByText,
  pressKey,
  queryAllButtons,
  queryAllByExactContent,
  queryAllByText,
  setFieldValue,
  settle,
  waitFor,
} from './test/dom.js'
import {
  assistantMessages,
  conversationGets,
  getComposer,
  getSendButton,
  installFakeApi,
  messageArticles,
  messagePosts,
  renderReadyApp,
  renderReadyAppWithWelcome,
  sendAndWait,
  teardown,
  typeAndSend,
  userMessages,
} from './test/app.js'

let api

beforeEach(() => {
  api = installFakeApi()
})

afterEach(async () => {
  await teardown()
})

function busyRegion() {
  return document.querySelector('[aria-busy="true"]')
}

describeStage(5, 'AC-5.6 envío simplificado sin parsear SSE', () => {
  it('AC-5.6 mientras espera muestra el mensaje del usuario y una burbuja del asistente con status.waiting', async () => {
    const pending = deferred()
    api.queue('POST /api/conversations/:id/messages', () => pending.promise)
    await renderReadyApp()
    await typeAndSend('¿Cómo pido vacaciones?')
    await waitFor(() => {
      expect(userMessages()).toHaveLength(1)
      expect(assistantMessages()).toHaveLength(1)
    })
    expect(queryAllByText('¿Cómo pido vacaciones?', userMessages()[0])).toHaveLength(1)
    const waiting = getByText(COPY['status.waiting'], assistantMessages()[0])
    const hidden = waiting.closest('[aria-hidden="true"]')
    expect(hidden).not.toBeNull()
    expect(hidden.contains(userMessages()[0])).toBe(false)
    expect(messageArticles().indexOf(userMessages()[0])).toBeLessThan(messageArticles().indexOf(assistantMessages()[0]))
  })

  it('AC-5.6 mientras espera Enviar y los ejemplos se deshabilitan, el área sigue editable y la lista lleva aria-busy="true"', async () => {
    const pending = deferred()
    api.queue('POST /api/conversations/:id/messages', () => pending.promise)
    await renderReadyAppWithWelcome(CAPABILITIES.examples)
    await typeAndSend('¿Cómo pido vacaciones?')
    await waitFor(() => {
      expect(busyRegion()).not.toBeNull()
    })
    expect(busyRegion().contains(userMessages()[0])).toBe(true)
    expect(busyRegion().contains(assistantMessages()[0])).toBe(true)
    expect(getSendButton().disabled).toBe(true)
    for (const example of CAPABILITIES.examples) {
      expect(getButton(example).disabled, example).toBe(true)
    }
    const composer = getComposer()
    expect(composer.disabled).toBe(false)
    expect(composer.readOnly).toBe(false)
    await setFieldValue(composer, 'Próxima pregunta')
    expect(composer.value).toBe('Próxima pregunta')
    expect(getSendButton().disabled).toBe(true)
    await pressKey(composer, 'Enter')
    await settle()
    expect(messagePosts(api)).toHaveLength(1)
  })

  it('AC-5.6 con respuesta ok hace GET de la conversación, redibuja la lista, vacía el área y deja el foco en ella', async () => {
    await renderReadyApp()
    const id = api.lastConversationId()
    await sendAndWait(api, '¿Cómo pido vacaciones?')
    const gets = conversationGets(api)
    expect(gets.at(-1).path).toBe(`/api/conversations/${id}`)
    expect(api.calls.indexOf(gets.at(-1))).toBeGreaterThan(api.calls.indexOf(messagePosts(api)[0]))
    await waitFor(() => {
      expect(userMessages()).toHaveLength(1)
      expect(assistantMessages()).toHaveLength(1)
    })
    expect(queryAllByExactContent(VACATION_ANSWER, assistantMessages()[0]).length).toBeGreaterThan(0)
    expect(queryAllByText(COPY['status.waiting'])).toHaveLength(0)
    const composer = getComposer()
    expect(composer.value).toBe('')
    expect(document.activeElement).toBe(composer)
    expect(busyRegion()).toBeNull()
    await setFieldValue(composer, 'otra')
    expect(getSendButton().disabled).toBe(false)
  })

  it('AC-5.6 consume el cuerpo completo antes de pedir la conversación', async () => {
    const stream = controlledStreamResponse()
    api.queue('POST /api/conversations/:id/messages', () => stream.response)
    await renderReadyApp()
    const id = api.lastConversationId()
    api.queue('GET /api/conversations/:id', () =>
      jsonResponse({ id, created_at: '2026-01-01T12:00:00Z', messages: [] }),
    )
    await typeAndSend('hola')
    await waitFor(() => {
      expect(messagePosts(api)).toHaveLength(1)
    })
    stream.push(sseEvent('meta', { user_message_id: 'u-1', assistant_message_id: 'a-1' }))
    stream.push(sseEvent('token', { text: 'Hola' }))
    await settle()
    expect(conversationGets(api)).toHaveLength(0)
    expect(queryAllByText(COPY['status.waiting'])).toHaveLength(1)
    stream.push(sseEvent('sources', []))
    stream.push(sseEvent('done', { assistant_message_id: 'a-1' }))
    stream.close()
    await waitFor(() => {
      expect(conversationGets(api)).toHaveLength(1)
    })
  })

  it('AC-5.6 la lista se redibuja desde el GET y no desde el texto del stream', async () => {
    await renderReadyApp()
    const id = api.lastConversationId()
    api.queue('POST /api/conversations/:id/messages', () =>
      sseResponse([
        ['meta', { user_message_id: 'u-1', assistant_message_id: 'a-1' }],
        ['token', { text: 'TEXTO-DEL-STREAM' }],
        ['sources', []],
        ['done', { assistant_message_id: 'a-1' }],
      ]),
    )
    api.queue('GET /api/conversations/:id', () =>
      jsonResponse({
        id,
        created_at: '2026-01-01T12:00:00Z',
        messages: [
          { id: 'u-1', role: 'user', content: 'Pregunta guardada', sources: null, created_at: '2026-01-01T12:00:01Z', feedback: null },
          { id: 'a-1', role: 'assistant', content: 'Respuesta guardada', sources: [], created_at: '2026-01-01T12:00:02Z', feedback: null },
        ],
      }),
    )
    await sendAndWait(api, '  texto escrito  ')
    await waitFor(() => {
      expect(queryAllByText('Respuesta guardada', assistantMessages()[0])).toHaveLength(1)
    })
    expect(queryAllByText('Pregunta guardada', userMessages()[0])).toHaveLength(1)
    expect(document.body.textContent).not.toContain('TEXTO-DEL-STREAM')
    expect(document.body.textContent).not.toContain('texto escrito')
    expect(messageArticles()).toHaveLength(2)
  })

  it('AC-5.6 varios envíos muestran los mensajes en el orden del GET', async () => {
    await renderReadyApp()
    await sendAndWait(api, '¿Cómo pido vacaciones?')
    await sendAndWait(api, '¿Dónde veo mi recibo?')
    await waitFor(() => {
      expect(messageArticles()).toHaveLength(4)
    })
    const articles = messageArticles()
    expect(userMessages()).toEqual([articles[0], articles[2]])
    expect(assistantMessages()).toEqual([articles[1], articles[3]])
    expect(queryAllByText('¿Dónde veo mi recibo?', articles[2])).toHaveLength(1)
  })

  it('AC-5.6 todas las llamadas usan rutas relativas /api/...', async () => {
    await renderReadyApp()
    await sendAndWait(api, 'hola')
    expect(api.calls.length).toBeGreaterThan(0)
    for (const call of api.calls) {
      expect(call.raw.startsWith('/api/'), call.raw).toBe(true)
      expect(call.route, call.raw).not.toBeNull()
    }
    expect(api.callsTo('PUT /api/messages/:id/feedback')).toHaveLength(0)
  })
})

describeStage(5, 'AC-5.7 errores al enviar', () => {
  it.each([
    ['falla de red', () => networkError()],
    ['500', () => jsonResponse({ detail: 'error' }, 500)],
    ['503', () => jsonResponse({ detail: 'error' }, 503)],
  ])('AC-5.7 %s muestra error.send con Reintentar el envío y conserva el texto', async (_, failure) => {
    api.queue('POST /api/conversations/:id/messages', failure)
    await renderReadyApp()
    const text = '  ¿Cómo pido vacaciones?  '
    await typeAndSend(text)
    const message = await waitFor(() => getByText(COPY['error.send']))
    expect(closestAlert(message)).not.toBeNull()
    expect(getComposer().value).toBe(text)
    expect(busyRegion()).toBeNull()
    expect(queryAllByText(COPY['status.waiting'])).toHaveLength(0)
    expect(conversationGets(api)).toHaveLength(0)
    await click(getButton(COPY['action.retrySend']))
    await waitFor(() => {
      expect(messagePosts(api)).toHaveLength(2)
      expect(conversationGets(api)).toHaveLength(1)
      expect(assistantMessages()).toHaveLength(1)
    })
    expect(messagePosts(api)[1].json).toEqual({ content: text })
    expect(messagePosts(api)[1].path).toBe(messagePosts(api)[0].path)
    await waitFor(() => {
      expect(queryAllByText(COPY['error.send'])).toHaveLength(0)
    })
    expect(queryAllButtons(COPY['action.retrySend'])).toHaveLength(0)
  })

  it('AC-5.7 404 muestra error.conversationNotFound y Empezar una conversación nueva crea otra, limpia la lista y conserva el texto', async () => {
    await renderReadyApp()
    await sendAndWait(api, '¿Cómo pido vacaciones?')
    const firstId = api.lastConversationId()
    api.queue('POST /api/conversations/:id/messages', () => jsonResponse({ detail: 'Not Found' }, 404))
    const text = '¿Dónde veo mi recibo?'
    await typeAndSend(text)
    const message = await waitFor(() => getByText(COPY['error.conversationNotFound']))
    expect(closestAlert(message)).not.toBeNull()
    expect(getComposer().value).toBe(text)
    expect(busyRegion()).toBeNull()
    await click(getButton(COPY['action.newConversation']))
    await waitFor(() => {
      expect(api.callsTo('POST /api/conversations')).toHaveLength(2)
      expect(messageArticles()).toHaveLength(0)
      expect(getComposer().disabled).toBe(false)
    })
    expect(getComposer().value).toBe(text)
    expect(queryAllByText(COPY['error.conversationNotFound'])).toHaveLength(0)
    await waitFor(() => {
      expect(document.activeElement).toBe(getComposer())
    })
    const secondId = api.lastConversationId()
    expect(secondId).not.toBe(firstId)
    await sendAndWait(api, text)
    expect(messagePosts(api).at(-1).path).toBe(`/api/conversations/${secondId}/messages`)
  })

  it('AC-5.7 422 muestra error.validation, conserva el texto y no ofrece reenviar', async () => {
    api.queue('POST /api/conversations/:id/messages', () => jsonResponse({ detail: [{ msg: 'invalid' }] }, 422))
    await renderReadyApp()
    const text = 'hola'
    await typeAndSend(text)
    const message = await waitFor(() => getByText(COPY['error.validation']))
    expect(closestAlert(message)).not.toBeNull()
    expect(getComposer().value).toBe(text)
    expect(queryAllButtons(COPY['action.retrySend'])).toHaveLength(0)
    expect(busyRegion()).toBeNull()
    expect(getSendButton().disabled).toBe(false)
    expect(conversationGets(api)).toHaveLength(0)
  })

  it('AC-5.7 los errores no muestran códigos de estado ni detalles técnicos', async () => {
    api.queue('POST /api/conversations/:id/messages', () => jsonResponse({ detail: 'DETALLE-TECNICO' }, 500))
    await renderReadyApp()
    await typeAndSend('hola')
    await waitFor(() => getByText(COPY['error.send']))
    expect(document.body.textContent).not.toContain('DETALLE-TECNICO')
    expect(document.body.textContent).not.toMatch(/\b500\b/)
  })
})
