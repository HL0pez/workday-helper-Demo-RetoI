import { StrictMode, act, createElement } from 'react'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { describeStage } from './test/stage.js'
import { COPY } from './test/microcopy.js'
import { SOURCES_TWO, VACATION_ANSWER, deferred, jsonResponse, networkError, sseResponse } from './test/fakeApi.js'
import {
  cleanup,
  click,
  closestAlert,
  getButton,
  getByLabelText,
  getByText,
  queryAllButtons,
  queryAllByText,
  render,
  setFieldValue,
  settle,
  waitFor,
} from './test/dom.js'
import {
  STORAGE_KEY,
  conversationGets,
  getComposer,
  getHeaderNewConversation,
  getNotFoundAction,
  getSendButton,
  installFakeApi,
  loadApp,
  messageArticles,
  messagePosts,
  renderApp,
  renderReadyApp,
  sendAndWait,
  storageKeys,
  teardown,
} from './test/app.js'
import {
  countExactInMessages,
  lastAssistant,
  liveText,
  metaEvent,
  push,
  startStreaming,
  tokenEvent,
} from './test/stream.js'

const CONVERSATION_ROUTE = 'GET /api/conversations/:id'
const CREATE_ROUTE = 'POST /api/conversations'
const PUT_ROUTE = 'PUT /api/messages/:id/feedback'
const QUESTION = '¿Cómo pido vacaciones?'
const SAVED_COMMENT = 'Comentario guardado de prueba'
const MISSING_ID = '00000000-0000-4000-8000-0000000fffff'

let api

beforeEach(() => {
  api = installFakeApi()
})

afterEach(async () => {
  await teardown()
})

function storedId() {
  return globalThis.localStorage.getItem(STORAGE_KEY)
}

function creates() {
  return api.callsTo(CREATE_ROUTE)
}

function seedSaved(feedback = { rating: 'positive', comment: SAVED_COMMENT }) {
  const conversation = api.seedConversation([{ question: QUESTION, feedback }])
  globalThis.localStorage.setItem(STORAGE_KEY, conversation.id)
  return conversation
}

function delayed(route, pending) {
  return (call) => pending.promise.then(() => api.byDefault(route, call))
}

async function waitForRestored(count) {
  await waitFor(() => {
    expect(messageArticles()).toHaveLength(count)
    expect(queryAllByText(COPY['feedback.prompt'], lastAssistant())).toHaveLength(1)
    expect(getComposer().disabled).toBe(false)
  })
}

function expectRestoredExchange(rating) {
  const article = lastAssistant()
  expect(countExactInMessages(QUESTION)).toBe(1)
  expect(countExactInMessages(VACATION_ANSWER)).toBe(1)
  expect(queryAllByText(COPY['sources.badge'], article)).toHaveLength(SOURCES_TWO.length)
  for (const source of SOURCES_TWO) {
    expect(queryAllByText(source.title, article)).toHaveLength(1)
  }
  const positive = getButton(COPY['feedback.positive'], article)
  const negative = getButton(COPY['feedback.negative'], article)
  expect(positive.getAttribute('aria-pressed')).toBe(rating === 'positive' ? 'true' : 'false')
  expect(negative.getAttribute('aria-pressed')).toBe(rating === 'negative' ? 'true' : 'false')
}

describeStage(7, 'AC-7.7 localStorage guarda solo el id', () => {
  it('AC-7.7 al crear la conversación guarda su id en workday-helper.conversationId y ninguna otra clave', async () => {
    expect(storageKeys()).toEqual([])
    await renderReadyApp()
    expect(creates()).toHaveLength(1)
    expect(storageKeys()).toEqual([STORAGE_KEY])
    expect(storedId()).toBe(api.lastConversationId())
  })

  it('AC-7.7 tras un intercambio y un feedback guardado, localStorage sigue teniendo solo el id', async () => {
    await renderReadyApp()
    const id = api.lastConversationId()
    await sendAndWait(api, QUESTION)
    await click(getButton(COPY['feedback.positive'], lastAssistant()))
    await waitFor(() => {
      expect(api.feedbackPuts()).toHaveLength(1)
      expect(queryAllByText(COPY['feedback.thanks'])).toHaveLength(1)
    })
    expect(storageKeys()).toEqual([STORAGE_KEY])
    expect(storedId()).toBe(id)
  })

  it('AC-7.7 si falla la creación de la conversación no se guarda nada', async () => {
    api.queue(CREATE_ROUTE, () => jsonResponse({ detail: 'error' }, 500))
    await renderApp()
    await waitFor(() => getByText(COPY['error.createConversation']))
    expect(storageKeys()).toEqual([])
  })
})

describeStage(7, 'AC-7.8 recuperación al iniciar', () => {
  it('AC-7.8 con un id válido hace GET sin POST, redibuja mensajes, fuentes y feedback guardado, sin anuncio y con el foco en el área', async () => {
    const conversation = seedSaved()
    await renderReadyApp()
    await waitForRestored(2)
    await settle()
    expect(creates()).toHaveLength(0)
    expect(conversationGets(api)).toHaveLength(1)
    expect(conversationGets(api)[0].path).toBe(`/api/conversations/${conversation.id}`)
    expectRestoredExchange('positive')
    const article = lastAssistant()
    expect(queryAllButtons(COPY['feedback.editComment'], article)).toHaveLength(1)
    expect(queryAllByText(COPY['feedback.thanks'])).toHaveLength(0)
    expect(queryAllByText(COPY['feedback.commentSaved'])).toHaveLength(0)
    expect(liveText()).not.toContain(COPY['a11y.responseDone'])
    expect(storedId()).toBe(conversation.id)
    await waitFor(() => {
      expect(document.activeElement).toBe(getComposer())
    })
  })

  it('AC-7.8 mientras carga muestra conversation.loading con el compositor deshabilitado', async () => {
    seedSaved()
    const pending = deferred()
    api.queue(CONVERSATION_ROUTE, delayed(CONVERSATION_ROUTE, pending))
    await renderApp()
    await waitFor(() => {
      expect(queryAllByText(COPY['conversation.loading'])).toHaveLength(1)
    })
    expect(getComposer().disabled).toBe(true)
    expect(getSendButton().disabled).toBe(true)
    expect(creates()).toHaveLength(0)
    await act(async () => {
      pending.resolve()
    })
    await waitForRestored(2)
    expect(queryAllByText(COPY['conversation.loading'])).toHaveLength(0)
  })

  it('AC-7.8 los envíos siguientes van a la conversación recuperada y se agregan al historial', async () => {
    const conversation = seedSaved()
    await renderReadyApp()
    await waitForRestored(2)
    await sendAndWait(api, '¿Dónde veo mi recibo?')
    await waitFor(() => {
      expect(messageArticles()).toHaveLength(4)
    })
    expect(messagePosts(api)[0].path).toBe(`/api/conversations/${conversation.id}/messages`)
    expect(creates()).toHaveLength(0)
    expect(countExactInMessages(VACATION_ANSWER)).toBe(1)
  })

  it('AC-7.8 montada en StrictMode hace un solo GET y ningún POST de conversación', async () => {
    seedSaved()
    const App = await loadApp()
    await render(() => createElement(StrictMode, null, createElement(App)))
    await waitForRestored(2)
    await settle()
    expect(conversationGets(api)).toHaveLength(1)
    expect(creates()).toHaveLength(0)
    expect(messageArticles()).toHaveLength(2)
  })
})

describeStage(7, 'AC-7.9 id guardado inválido', () => {
  it.each([
    ['texto que no es UUID', 'no-es-un-uuid'],
    ['vacío', ''],
    ['solo espacios', '   '],
    ['JSON', '{"id":1}'],
    ['UUID con un carácter no hexadecimal', '00000000-0000-4000-8000-00000000000g'],
    ['UUID con texto extra', '00000000-0000-4000-8000-000000000001x'],
  ])('AC-7.9 %s se descarta y se crea una conversación nueva sin GET', async (_, value) => {
    globalThis.localStorage.setItem(STORAGE_KEY, value)
    await renderReadyApp()
    await settle()
    expect(conversationGets(api)).toHaveLength(0)
    expect(creates()).toHaveLength(1)
    expect(storageKeys()).toEqual([STORAGE_KEY])
    expect(storedId()).toBe(api.lastConversationId())
  })
})

describeStage(7, 'AC-7.10 conversación guardada inexistente', () => {
  it('AC-7.10 un 404 borra la clave y muestra error.conversationNotFound; Empezar una conversación nueva hace POST y guarda el id nuevo', async () => {
    globalThis.localStorage.setItem(STORAGE_KEY, MISSING_ID)
    await renderApp()
    const message = await waitFor(() => getByText(COPY['error.conversationNotFound']))
    expect(closestAlert(message)).not.toBeNull()
    expect(conversationGets(api)).toHaveLength(1)
    expect(conversationGets(api)[0].path).toBe(`/api/conversations/${MISSING_ID}`)
    expect(storedId()).toBeNull()
    expect(creates()).toHaveLength(0)
    const composer = getComposer()
    await setFieldValue(composer, 'Borrador de prueba')
    const action = getNotFoundAction()
    action.focus()
    await click(action)
    await waitFor(() => {
      expect(creates()).toHaveLength(1)
      expect(getComposer().disabled).toBe(false)
    })
    expect(storedId()).toBe(api.lastConversationId())
    expect(queryAllByText(COPY['error.conversationNotFound'])).toHaveLength(0)
    expect(getComposer().value).toBe('Borrador de prueba')
    await waitFor(() => {
      expect(document.activeElement).toBe(getComposer())
    })
  })
})

describeStage(7, 'AC-7.11 falla del GET al iniciar', () => {
  it.each([
    ['falla de red', () => networkError()],
    ['500', () => jsonResponse({ detail: 'error' }, 500)],
    ['503', () => jsonResponse({ detail: 'error' }, 503)],
  ])('AC-7.11 %s muestra error.reload con Reintentar, conserva la clave y no crea otra conversación', async (_, failure) => {
    const conversation = seedSaved()
    api.queue(CONVERSATION_ROUTE, failure)
    await renderApp()
    const message = await waitFor(() => getByText(COPY['error.reload']))
    const alert = closestAlert(message)
    expect(alert).not.toBeNull()
    expect(storedId()).toBe(conversation.id)
    expect(creates()).toHaveLength(0)
    await click(getButton(COPY['action.retry'], alert))
    await waitForRestored(2)
    expect(conversationGets(api)).toHaveLength(2)
    expect(conversationGets(api)[1].path).toBe(conversationGets(api)[0].path)
    expect(queryAllByText(COPY['error.reload'])).toHaveLength(0)
    expect(creates()).toHaveLength(0)
    expect(storedId()).toBe(conversation.id)
    expectRestoredExchange('positive')
  })
})

describeStage(7, 'AC-7.12 conversación nueva desde el encabezado', () => {
  it('AC-7.12 el encabezado tiene el botón Empezar una conversación nueva, habilitado con la conversación lista', async () => {
    await renderReadyApp()
    const button = getHeaderNewConversation()
    expect(button.tagName).toBe('BUTTON')
    expect(button.disabled).toBe(false)
  })

  it('AC-7.12 está deshabilitado durante la creación inicial y durante la carga de la conversación guardada', async () => {
    const pendingCreate = deferred()
    api.queue(CREATE_ROUTE, delayed(CREATE_ROUTE, pendingCreate))
    await renderApp()
    await waitFor(() => {
      expect(creates()).toHaveLength(1)
    })
    expect(getHeaderNewConversation().disabled).toBe(true)
    await act(async () => {
      pendingCreate.resolve()
    })
    await waitFor(() => {
      expect(getHeaderNewConversation().disabled).toBe(false)
    })
    await cleanup()
    seedSaved()
    const pendingGet = deferred()
    api.queue(CONVERSATION_ROUTE, delayed(CONVERSATION_ROUTE, pendingGet))
    await renderApp()
    await waitFor(() => {
      expect(conversationGets(api)).toHaveLength(1)
    })
    expect(getHeaderNewConversation().disabled).toBe(true)
    await act(async () => {
      pendingGet.resolve()
    })
    await waitForRestored(2)
    expect(getHeaderNewConversation().disabled).toBe(false)
  })

  it('AC-7.12 está deshabilitado durante un envío y durante la recarga de la conversación', async () => {
    const stream = await startStreaming(api)
    await push(stream, metaEvent(), tokenEvent('Texto parcial'))
    expect(getHeaderNewConversation().disabled).toBe(true)
    stream.close()
    await waitFor(() => {
      expect(queryAllByText(COPY['error.streamCut'])).toHaveLength(1)
      expect(getHeaderNewConversation().disabled).toBe(false)
    })
    const pendingGet = deferred()
    api.queue(CONVERSATION_ROUTE, delayed(CONVERSATION_ROUTE, pendingGet))
    await click(getButton(COPY['action.reloadConversation']))
    await waitFor(() => {
      expect(conversationGets(api)).toHaveLength(1)
    })
    expect(getHeaderNewConversation().disabled).toBe(true)
    await act(async () => {
      pendingGet.resolve()
    })
    await waitFor(() => {
      expect(getHeaderNewConversation().disabled).toBe(false)
    })
  })

  it('AC-7.12 al activarlo limpia la lista, crea otra conversación, reemplaza el id guardado, conserva el borrador y lleva el foco al área, sin borrar nada en el backend', async () => {
    await renderReadyApp()
    const firstId = api.lastConversationId()
    await sendAndWait(api, QUESTION)
    await waitFor(() => {
      expect(messageArticles()).toHaveLength(2)
    })
    await setFieldValue(getComposer(), 'Borrador de prueba')
    const callsBefore = api.calls.length
    const button = getHeaderNewConversation()
    button.focus()
    await click(button)
    await waitFor(() => {
      expect(creates()).toHaveLength(2)
      expect(messageArticles()).toHaveLength(0)
      expect(getComposer().disabled).toBe(false)
    })
    const secondId = api.lastConversationId()
    expect(secondId).not.toBe(firstId)
    expect(storageKeys()).toEqual([STORAGE_KEY])
    expect(storedId()).toBe(secondId)
    expect(getComposer().value).toBe('Borrador de prueba')
    await waitFor(() => {
      expect(document.activeElement).toBe(getComposer())
    })
    await settle()
    const after = api.calls.slice(callsBefore)
    expect(after.map((call) => call.route)).toEqual([CREATE_ROUTE])
    expect(api.calls.filter((call) => call.method === 'DELETE')).toHaveLength(0)
    expect(api.conversations.get(firstId).messages).toHaveLength(2)
    await sendAndWait(api, QUESTION)
    expect(messagePosts(api).at(-1).path).toBe(`/api/conversations/${secondId}/messages`)
  })
})

describeStage(7, 'AC-7.13 recarga de la página', () => {
  it('AC-7.13 al volver a montar la App se recupera la conversación completa con fuentes, calificación y comentario, sin duplicados', async () => {
    await renderReadyApp()
    const id = api.lastConversationId()
    await sendAndWait(api, QUESTION)
    await click(getButton(COPY['feedback.negative'], lastAssistant()))
    await waitFor(() => {
      expect(api.feedbackPuts()).toHaveLength(1)
      expect(queryAllButtons(COPY['feedback.addComment'], lastAssistant())).toHaveLength(1)
    })
    await click(getButton(COPY['feedback.addComment'], lastAssistant()))
    const field = await waitFor(() => getByLabelText(COPY['feedback.commentLabel']))
    await setFieldValue(field, SAVED_COMMENT)
    await click(getButton(COPY['feedback.submitComment'], lastAssistant()))
    await waitFor(() => {
      expect(api.feedbackPuts()).toHaveLength(2)
      expect(queryAllByText(COPY['feedback.commentSaved'])).toHaveLength(1)
    })
    await cleanup()
    expect(storedId()).toBe(id)
    await renderApp()
    await waitForRestored(2)
    await settle()
    expect(creates()).toHaveLength(1)
    expect(messagePosts(api)).toHaveLength(1)
    expect(conversationGets(api)).toHaveLength(1)
    expect(conversationGets(api)[0].path).toBe(`/api/conversations/${id}`)
    expectRestoredExchange('negative')
    await click(getButton(COPY['feedback.editComment'], lastAssistant()))
    const restoredField = await waitFor(() => getByLabelText(COPY['feedback.commentLabel']))
    expect(restoredField.value).toBe(SAVED_COMMENT)
    expect(liveText()).not.toContain(COPY['a11y.responseDone'])
  })
})

async function waitForCompleteAnswer() {
  await waitFor(() => {
    expect(queryAllByText(COPY['feedback.prompt'], lastAssistant())).toHaveLength(1)
  })
}

describeStage(7, 'AC-7.16 feedback sobre la respuesta recuperada tras recargar', () => {
  it('AC-7.16 tras un streaming completo y una recarga, calificar la respuesta recuperada hace PUT al assistant_message_id de meta y otra recarga lo refleja', async () => {
    let metaAssistantId = null
    api.queueExchange((exchange) => {
      metaAssistantId = exchange.events[0][1].assistant_message_id
      return sseResponse(exchange.events)
    })
    await renderReadyApp()
    const id = api.lastConversationId()
    await sendAndWait(api, QUESTION)
    await waitForCompleteAnswer()
    expect(metaAssistantId).not.toBeNull()
    expect(api.feedbackPuts()).toHaveLength(0)
    await cleanup()
    await renderApp()
    await waitForRestored(2)
    await click(getButton(COPY['feedback.positive'], lastAssistant()))
    await waitFor(() => {
      expect(api.feedbackPuts()).toHaveLength(1)
      expect(queryAllByText(COPY['feedback.thanks'], lastAssistant())).toHaveLength(1)
    })
    expect(api.feedbackPuts()[0].path).toBe(`/api/messages/${metaAssistantId}/feedback`)
    expect(api.feedbackPuts()[0].json).toEqual({ rating: 'positive', comment: null })
    await cleanup()
    await renderApp()
    await waitForRestored(2)
    await settle()
    expectRestoredExchange('positive')
    expect(queryAllByText(COPY['feedback.thanks'])).toHaveLength(0)
    expect(creates()).toHaveLength(1)
    expect(messagePosts(api)).toHaveLength(1)
    expect(conversationGets(api)).toHaveLength(2)
    expect(storedId()).toBe(id)
  })
})

describeStage(7, 'AC-7.17 PUT de feedback en curso al empezar una conversación nueva', () => {
  it.each([
    ['200', (call) => api.byDefault(PUT_ROUTE, call)],
    ['500', () => jsonResponse({ detail: 'error' }, 500)],
  ])('AC-7.17 la respuesta %s de un PUT pendiente se ignora después de limpiar la lista', async (_, respond) => {
    await renderReadyApp()
    await sendAndWait(api, QUESTION)
    await waitForCompleteAnswer()
    const pending = deferred()
    api.queue(PUT_ROUTE, (call) => pending.promise.then(() => respond(call)))
    await click(getButton(COPY['feedback.positive'], lastAssistant()))
    await waitFor(() => {
      expect(queryAllByText(COPY['feedback.saving'])).toHaveLength(1)
    })
    const header = getHeaderNewConversation()
    expect(header.disabled).toBe(false)
    header.focus()
    await click(header)
    await waitFor(() => {
      expect(creates()).toHaveLength(2)
      expect(messageArticles()).toHaveLength(0)
      expect(getComposer().disabled).toBe(false)
    })
    const callsBefore = api.calls.length
    await act(async () => {
      pending.resolve()
    })
    await settle()
    expect(api.calls.length).toBe(callsBefore)
    expect(messageArticles()).toHaveLength(0)
    for (const key of ['feedback.saving', 'feedback.thanks', 'feedback.prompt', 'error.feedback', 'error.feedbackNotFound']) {
      expect(queryAllByText(COPY[key])).toHaveLength(0)
    }
    expect(document.querySelectorAll('[role="alert"]')).toHaveLength(0)
    expect(storageKeys()).toEqual([STORAGE_KEY])
    expect(storedId()).toBe(api.lastConversationId())
    await waitFor(() => {
      expect(document.activeElement).toBe(getComposer())
    })
  })
})
