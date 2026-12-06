import { StrictMode, createElement } from 'react'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { describeStage } from './test/stage.js'
import { COPY } from './test/microcopy.js'
import {
  CAPABILITIES,
  PAYSLIP_ANSWER,
  SOURCES_ONE,
  SOURCES_TWO,
  VACATION_ANSWER,
  controlledStreamResponse,
  deferred,
  jsonResponse,
  networkError,
  sseResponse,
} from './test/fakeApi.js'
import {
  cleanup,
  click,
  closestAlert,
  getButton,
  getByText,
  pressKey,
  queryAllButtons,
  queryAllByText,
  render,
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
  loadApp,
  messageArticles,
  messagePosts,
  renderReadyApp,
  teardown,
  typeAndSend,
  userMessages,
} from './test/app.js'
import {
  ERROR_MESSAGE,
  MESSAGES_ROUTE,
  OTHER_ID,
  QUESTION,
  busyRegion,
  countExactInMessages,
  doneEvent,
  errorEvent,
  expectAlertInAssistant,
  expectExactText,
  expectNoFeedbackControls,
  expectNoFollowUpRequests,
  exactTextIn,
  lastAssistant,
  liveText,
  metaEvent,
  postSignal,
  push,
  queueChunks,
  sendWithControlledStream,
  sourcesEvent,
  startStreaming,
  tokenEvent,
  waitForAssistantText,
  waitForCompletion,
} from './test/stream.js'

let api

beforeEach(() => {
  api = installFakeApi()
})

afterEach(async () => {
  await teardown()
})

const PARTIAL = 'Texto parcial de prueba'

async function expectSendError(text = QUESTION) {
  const message = await waitFor(() => getByText(COPY['error.send']))
  expect(closestAlert(message)).not.toBeNull()
  expect(queryAllButtons(COPY['action.retrySend'])).toHaveLength(1)
  expect(queryAllByText(COPY['error.streamCut'])).toHaveLength(0)
  expect(queryAllButtons(COPY['action.reloadConversation'])).toHaveLength(0)
  expect(queryAllByText(COPY['status.waiting'])).toHaveLength(0)
  expect(queryAllByText(COPY['status.streaming'])).toHaveLength(0)
  expect(busyRegion()).toBeNull()
  expect(getComposer().value).toBe(text)
  expect(userMessages()).toHaveLength(1)
  expect(queryAllByText(text.trim(), userMessages()[0])).toHaveLength(1)
}

async function expectCutAfterMeta(partial) {
  await waitFor(() => {
    expectAlertInAssistant('error.streamCut')
    expect(busyRegion()).toBeNull()
  })
  const article = lastAssistant()
  if (partial) {
    expectExactText(article, partial)
    expect(queryAllByText(COPY['message.incomplete'], article)).toHaveLength(1)
  }
  expect(queryAllButtons(COPY['action.reloadConversation'])).toHaveLength(1)
  expect(queryAllButtons(COPY['action.retrySend'])).toHaveLength(0)
  expect(queryAllByText(COPY['error.send'])).toHaveLength(0)
  expect(queryAllByText(COPY['status.waiting'])).toHaveLength(0)
  expect(queryAllByText(COPY['status.streaming'])).toHaveLength(0)
  expectNoFeedbackControls()
  expect(liveText()).not.toContain(COPY['a11y.responseDone'])
  expect(getComposer().value).toBe('')
  return article
}

function persistedExchange() {
  const holder = { exchange: null, stream: controlledStreamResponse() }
  api.queueExchange((exchange) => {
    holder.exchange = exchange
    return holder.stream.response
  })
  return holder
}

function metaFor(exchange) {
  return metaEvent(exchange.user.id, exchange.assistant.id)
}

async function cutPersistedExchange(text = '¿Cómo pido vacaciones?') {
  await renderReadyApp()
  const holder = persistedExchange()
  await typeAndSend(text)
  await waitFor(() => {
    expect(holder.exchange).not.toBeNull()
  })
  const firstToken = holder.exchange.events[1][1].text
  await push(holder.stream, metaFor(holder.exchange), tokenEvent(firstToken))
  holder.stream.close()
  await expectCutAfterMeta(firstToken)
  return holder
}

describeStage(6, 'AC-6.5 validación del orden de los eventos', () => {
  it.each([
    ['done sin sources', [tokenEvent(PARTIAL), doneEvent()], PARTIAL],
    ['done con otro assistant_message_id', [tokenEvent(PARTIAL), sourcesEvent([]), doneEvent(OTHER_ID)], PARTIAL],
    ['sources sin ningún token', [sourcesEvent([]), doneEvent()], null],
    ['done sin ningún token', [doneEvent()], null],
    ['un token después de sources', [tokenEvent(PARTIAL), sourcesEvent([]), tokenEvent(' TARDE'), doneEvent()], PARTIAL],
    ['un segundo meta', [tokenEvent(PARTIAL), metaEvent(), tokenEvent(' TARDE'), sourcesEvent([]), doneEvent()], PARTIAL],
    ['un evento desconocido (SseFormatError)', [tokenEvent(PARTIAL), 'event: ping\ndata: {}\n\n', tokenEvent(' TARDE'), sourcesEvent([]), doneEvent()], PARTIAL],
    ['un JSON inválido (SseFormatError)', [tokenEvent(PARTIAL), 'event: token\ndata: {roto}\n\n', tokenEvent(' TARDE'), sourcesEvent([]), doneEvent()], PARTIAL],
    ['un bloque sin data (SseFormatError)', [tokenEvent(PARTIAL), 'event: token\n\n', tokenEvent(' TARDE'), sourcesEvent([]), doneEvent()], PARTIAL],
  ])('AC-6.5 después de meta, %s se trata como corte y cancela la recepción', async (_, rest, partial) => {
    const stream = await startStreaming(api)
    await push(stream, metaEvent(), ...rest)
    await expectCutAfterMeta(partial)
    expect(document.body.textContent).not.toContain('TARDE')
    expect(postSignal(api).aborted).toBe(true)
    await expectNoFollowUpRequests(api)
  })

  it.each([
    ['un token antes de meta', [tokenEvent('TEMPRANO'), metaEvent(), sourcesEvent([]), doneEvent()]],
    ['sources antes de meta', [sourcesEvent([]), metaEvent(), tokenEvent('TEMPRANO'), sourcesEvent([]), doneEvent()]],
    ['done antes de meta', [doneEvent(), metaEvent(), tokenEvent('TEMPRANO'), sourcesEvent([]), doneEvent()]],
    ['error antes de meta', [errorEvent('TEMPRANO'), metaEvent(), tokenEvent('TEMPRANO'), sourcesEvent([]), doneEvent()]],
    ['un bloque sin event: (SseFormatError)', ['data: {}\n\n', metaEvent(), tokenEvent('TEMPRANO'), sourcesEvent([]), doneEvent()]],
    ['un evento desconocido (SseFormatError)', ['event: ping\ndata: {}\n\n', metaEvent(), tokenEvent('TEMPRANO'), sourcesEvent([]), doneEvent()]],
  ])('AC-6.5 antes de meta, %s se trata como error.send y cancela la recepción', async (_, events) => {
    const stream = await startStreaming(api)
    await push(stream, ...events)
    await expectSendError()
    expect(document.body.textContent).not.toContain('TEMPRANO')
    expect(postSignal(api).aborted).toBe(true)
    await expectNoFollowUpRequests(api)
  })
})

describeStage(6, 'AC-6.6 errores antes de meta', () => {
  it.each([
    ['falla de red', () => networkError()],
    ['500', () => jsonResponse({ detail: 'error' }, 500)],
    ['503', () => jsonResponse({ detail: 'error' }, 503)],
  ])('AC-6.6 %s muestra error.send y solo reenvía cuando la persona activa Reintentar el envío', async (_, failure) => {
    api.queue(MESSAGES_ROUTE, failure)
    await renderReadyApp()
    const text = '¿Cómo pido vacaciones?'
    await typeAndSend(text)
    await expectSendError(text)
    await expectNoFollowUpRequests(api)
    await click(getButton(COPY['action.retrySend']))
    await waitForCompletion(api)
    expect(messagePosts(api)).toHaveLength(2)
    expect(messagePosts(api)[1].json).toEqual({ content: text })
    expect(messagePosts(api)[1].path).toBe(messagePosts(api)[0].path)
    expectExactText(lastAssistant(), VACATION_ANSWER)
    expect(queryAllByText(COPY['error.send'])).toHaveLength(0)
    expect(userMessages()).toHaveLength(1)
    expect(conversationGets(api)).toHaveLength(0)
  })

  it.each([
    ['el stream termina sin eventos', (stream) => stream.close()],
    ['el stream termina con meta incompleto', (stream) => {
      stream.push(metaEvent().slice(0, 30))
      stream.close()
    }],
    ['el reader falla antes de meta', (stream) => stream.error(new TypeError('corte de prueba'))],
    ['el reader falla con meta a medias', (stream) => {
      stream.push(metaEvent().slice(0, 30))
      stream.error(new TypeError('corte de prueba'))
    }],
  ])('AC-6.6 si %s se trata como error.send, conserva el texto y no reenvía', async (_, finish) => {
    const stream = await startStreaming(api)
    finish(stream)
    await expectSendError()
    await expectNoFollowUpRequests(api)
  })

  it('AC-6.6 un 200 con cuerpo vacío se trata como error.send', async () => {
    queueChunks(api, [])
    await renderReadyApp()
    await typeAndSend(QUESTION)
    await expectSendError()
    await expectNoFollowUpRequests(api)
  })

  it('AC-6.6 404 muestra error.conversationNotFound con Empezar una conversación nueva', async () => {
    api.queue(MESSAGES_ROUTE, () => jsonResponse({ detail: 'Not Found' }, 404))
    await renderReadyApp()
    await typeAndSend(QUESTION)
    const message = await waitFor(() => getByText(COPY['error.conversationNotFound']))
    expect(closestAlert(message)).not.toBeNull()
    expect(queryAllButtons(COPY['action.newConversation'])).toHaveLength(1)
    expect(busyRegion()).toBeNull()
    expect(getComposer().value).toBe(QUESTION)
    await expectNoFollowUpRequests(api)
  })

  it('AC-6.6 422 muestra error.validation sin reenviar', async () => {
    api.queue(MESSAGES_ROUTE, () => jsonResponse({ detail: [{ msg: 'invalid' }] }, 422))
    await renderReadyApp()
    await typeAndSend(QUESTION)
    const message = await waitFor(() => getByText(COPY['error.validation']))
    expect(closestAlert(message)).not.toBeNull()
    expect(queryAllButtons(COPY['action.retrySend'])).toHaveLength(0)
    expect(busyRegion()).toBeNull()
    expect(getComposer().value).toBe(QUESTION)
    await expectNoFollowUpRequests(api)
  })
})

describeStage(6, 'AC-6.7 evento error después de meta', () => {
  it('AC-6.7 muestra error.stream y el message en la burbuja, conserva el texto parcial con message.incomplete y ofrece recargar', async () => {
    const stream = await startStreaming(api)
    await push(stream, metaEvent(), tokenEvent(PARTIAL))
    await waitForAssistantText(PARTIAL)
    await push(stream, errorEvent())
    await waitFor(() => {
      expectAlertInAssistant('error.stream')
      expect(busyRegion()).toBeNull()
    })
    const article = lastAssistant()
    expect(queryAllByText(ERROR_MESSAGE, article)).toHaveLength(1)
    expectExactText(article, PARTIAL)
    expect(queryAllByText(COPY['message.incomplete'], article)).toHaveLength(1)
    expectNoFeedbackControls()
    expect(queryAllButtons(COPY['action.reloadConversation'])).toHaveLength(1)
    expect(queryAllButtons(COPY['action.retrySend'])).toHaveLength(0)
    expect(queryAllByText(COPY['error.streamCut'])).toHaveLength(0)
    expect(queryAllByText(COPY['status.streaming'])).toHaveLength(0)
    expect(liveText()).not.toContain(COPY['a11y.responseDone'])
  })

  it('AC-6.7 al recibir error aborta la recepción: los eventos posteriores no cambian la burbuja', async () => {
    const stream = await startStreaming(api)
    await push(stream, metaEvent(), tokenEvent(PARTIAL), errorEvent())
    await waitFor(() => {
      expectAlertInAssistant('error.stream')
    })
    expect(postSignal(api).aborted).toBe(true)
    await push(stream, tokenEvent(' TARDE'), sourcesEvent(SOURCES_TWO), doneEvent())
    await settle()
    expect(document.body.textContent).not.toContain('TARDE')
    expect(queryAllByText(COPY['sources.badge'])).toHaveLength(0)
    expectNoFeedbackControls()
    await expectNoFollowUpRequests(api)
  })

  it('AC-6.7 un error justo después de meta muestra error.stream y Recargar la conversación', async () => {
    const stream = await startStreaming(api)
    await push(stream, metaEvent(), errorEvent())
    await waitFor(() => {
      expectAlertInAssistant('error.stream')
    })
    expect(queryAllByText(ERROR_MESSAGE, lastAssistant())).toHaveLength(1)
    expect(queryAllButtons(COPY['action.reloadConversation'])).toHaveLength(1)
    expectNoFeedbackControls()
    expect(busyRegion()).toBeNull()
    await expectNoFollowUpRequests(api)
  })

  it('AC-6.7 después del error se libera el envío y el siguiente mensaje se envía a la misma conversación', async () => {
    const stream = await startStreaming(api)
    await push(stream, metaEvent(), tokenEvent(PARTIAL), errorEvent())
    await waitFor(() => {
      expectAlertInAssistant('error.stream')
    })
    expect(getComposer().value).toBe('')
    await setFieldValue(getComposer(), '¿Cómo pido vacaciones?')
    expect(getSendButton().disabled).toBe(false)
    await typeAndSend('¿Cómo pido vacaciones?')
    await waitFor(() => {
      expect(messagePosts(api)).toHaveLength(2)
      expect(exactTextIn(lastAssistant(), VACATION_ANSWER).length).toBeGreaterThan(0)
      expect(busyRegion()).toBeNull()
    })
    expect(messagePosts(api)[1].path).toBe(messagePosts(api)[0].path)
    expect(conversationGets(api)).toHaveLength(0)
  })
})

describeStage(6, 'AC-6.8 corte después de meta sin done ni error', () => {
  it.each([
    ['el stream termina después de un token', (stream) => {
      stream.push(tokenEvent(PARTIAL))
      stream.close()
    }, PARTIAL],
    ['el reader falla después de un token', (stream) => {
      stream.push(tokenEvent(PARTIAL))
      stream.error(new TypeError('corte de prueba'))
    }, PARTIAL],
    ['el stream termina con un evento incompleto', (stream) => {
      stream.push(tokenEvent(PARTIAL))
      stream.push('event: token\ndata: {"te')
      stream.close()
    }, PARTIAL],
    ['el stream termina después de sources', (stream) => {
      stream.push(tokenEvent(PARTIAL))
      stream.push(sourcesEvent([]))
      stream.close()
    }, PARTIAL],
    ['el stream termina justo después de meta', (stream) => {
      stream.close()
    }, null],
    ['el reader falla justo después de meta', (stream) => {
      stream.error(new TypeError('corte de prueba'))
    }, null],
  ])('AC-6.8 si %s muestra error.streamCut con Recargar la conversación y no reenvía', async (_, finish, partial) => {
    const stream = await startStreaming(api)
    await push(stream, metaEvent())
    finish(stream)
    await expectCutAfterMeta(partial)
    await expectNoFollowUpRequests(api)
  })

  it('AC-6.8 un 200 cuyo cuerpo termina después de meta y un token se informa como corte', async () => {
    queueChunks(api, [metaEvent() + tokenEvent(PARTIAL)])
    await renderReadyApp()
    await typeAndSend(QUESTION)
    await expectCutAfterMeta(PARTIAL)
    await expectNoFollowUpRequests(api)
  })
})

describeStage(6, 'AC-6.9 recargar la conversación', () => {
  it('AC-6.9 tras un corte, Recargar la conversación hace GET y redibuja la respuesta completa persistida con fuentes y feedback, sin POST', async () => {
    await cutPersistedExchange()
    const id = api.lastConversationId()
    const reload = getButton(COPY['action.reloadConversation'])
    reload.focus()
    await click(reload)
    await waitFor(() => {
      expect(conversationGets(api)).toHaveLength(1)
      expect(queryAllByText(COPY['error.streamCut'])).toHaveLength(0)
      expectExactText(lastAssistant(), VACATION_ANSWER)
    })
    expect(conversationGets(api)[0].path).toBe(`/api/conversations/${id}`)
    expect(messagePosts(api)).toHaveLength(1)
    expect(messageArticles()).toHaveLength(2)
    expect(countExactInMessages('¿Cómo pido vacaciones?')).toBe(1)
    expect(countExactInMessages(VACATION_ANSWER)).toBe(1)
    const article = lastAssistant()
    expect(queryAllByText(COPY['sources.badge'], article)).toHaveLength(SOURCES_TWO.length)
    expect(queryAllByText(COPY['feedback.prompt'], article)).toHaveLength(1)
    expect(queryAllByText(COPY['message.incomplete'])).toHaveLength(0)
    expect(queryAllButtons(COPY['action.reloadConversation'])).toHaveLength(0)
    await waitFor(() => {
      expect(document.activeElement).toBe(getComposer())
    })
  })

  it('AC-6.9 tras un evento error, Recargar la conversación muestra la respuesta completa y quita el error', async () => {
    await renderReadyApp()
    const holder = persistedExchange()
    await typeAndSend('¿Cómo pido vacaciones?')
    await waitFor(() => {
      expect(holder.exchange).not.toBeNull()
    })
    await push(holder.stream, metaFor(holder.exchange), tokenEvent(holder.exchange.events[1][1].text), errorEvent())
    await waitFor(() => {
      expectAlertInAssistant('error.stream')
    })
    await click(getButton(COPY['action.reloadConversation']))
    await waitFor(() => {
      expectExactText(lastAssistant(), VACATION_ANSWER)
      expect(queryAllByText(COPY['error.stream'])).toHaveLength(0)
    })
    expect(queryAllByText(ERROR_MESSAGE)).toHaveLength(0)
    expect(queryAllByText(COPY['message.incomplete'])).toHaveLength(0)
    expect(messageArticles()).toHaveLength(2)
    expect(messagePosts(api)).toHaveLength(1)
    expect(conversationGets(api)).toHaveLength(1)
  })

  it.each([
    ['positive', 'true', 'false'],
    ['negative', 'false', 'true'],
  ])('AC-6.9 la recarga refleja el feedback guardado %s en aria-pressed', async (rating, positivePressed, negativePressed) => {
    const holder = await cutPersistedExchange()
    holder.exchange.assistant.feedback = { rating, comment: null }
    await click(getButton(COPY['action.reloadConversation']))
    const article = await waitFor(() => {
      expect(queryAllByText(COPY['feedback.prompt'], lastAssistant())).toHaveLength(1)
      return lastAssistant()
    })
    expect(getButton(COPY['feedback.positive'], article).getAttribute('aria-pressed')).toBe(positivePressed)
    expect(getButton(COPY['feedback.negative'], article).getAttribute('aria-pressed')).toBe(negativePressed)
  })

  it('AC-6.9 la recarga no anuncia la respuesta en role=status', async () => {
    await cutPersistedExchange()
    await click(getButton(COPY['action.reloadConversation']))
    await waitFor(() => {
      expectExactText(lastAssistant(), VACATION_ANSWER)
    })
    await settle()
    expect(liveText()).not.toContain(COPY['a11y.responseDone'])
  })

  it('AC-6.9 un 404 al recargar muestra error.conversationNotFound y Empezar una conversación nueva', async () => {
    await cutPersistedExchange()
    api.queue('GET /api/conversations/:id', () => jsonResponse({ detail: 'Not Found' }, 404))
    await click(getButton(COPY['action.reloadConversation']))
    const message = await waitFor(() => getByText(COPY['error.conversationNotFound']))
    expect(closestAlert(message)).not.toBeNull()
    expect(queryAllButtons(COPY['action.newConversation'])).toHaveLength(1)
    expect(messagePosts(api)).toHaveLength(1)
    await click(getButton(COPY['action.newConversation']))
    await waitFor(() => {
      expect(api.callsTo('POST /api/conversations')).toHaveLength(2)
      expect(messageArticles()).toHaveLength(0)
      expect(getComposer().disabled).toBe(false)
    })
  })

  it('AC-6.9 después de recargar, un envío nuevo se agrega al historial sin duplicar', async () => {
    await cutPersistedExchange()
    await click(getButton(COPY['action.reloadConversation']))
    await waitFor(() => {
      expectExactText(lastAssistant(), VACATION_ANSWER)
    })
    await typeAndSend('¿Dónde veo mi recibo?')
    await waitForCompletion(api)
    expect(messageArticles()).toHaveLength(4)
    expect(countExactInMessages('¿Cómo pido vacaciones?')).toBe(1)
    expect(countExactInMessages('¿Dónde veo mi recibo?')).toBe(1)
    expect(countExactInMessages(VACATION_ANSWER)).toBe(1)
    expect(conversationGets(api)).toHaveLength(1)
  })
})

describeStage(6, 'AC-6.11 AbortController por envío', () => {
  it('AC-6.11 desmontar la App durante el stream aborta la señal del POST', async () => {
    const stream = await startStreaming(api)
    await push(stream, metaEvent(), tokenEvent(PARTIAL))
    await waitForAssistantText(PARTIAL)
    const signal = postSignal(api)
    expect(signal.aborted).toBe(false)
    await cleanup()
    expect(signal.aborted).toBe(true)
  })

  it('AC-6.11 desmontar la App con el POST pendiente aborta la señal', async () => {
    const pending = deferred()
    api.queue(MESSAGES_ROUTE, () => pending.promise)
    await renderReadyApp()
    await typeAndSend(QUESTION)
    await waitFor(() => {
      expect(messagePosts(api)).toHaveLength(1)
    })
    const signal = postSignal(api)
    expect(signal).toBeInstanceOf(AbortSignal)
    expect(signal.aborted).toBe(false)
    await cleanup()
    expect(signal.aborted).toBe(true)
  })

  it('AC-6.11 cada envío usa su propia señal', async () => {
    await renderReadyApp()
    await typeAndSend('¿Cómo pido vacaciones?')
    await waitForCompletion(api)
    const stream = controlledStreamResponse()
    api.queue(MESSAGES_ROUTE, () => stream.response)
    await typeAndSend('¿Dónde veo mi recibo?')
    await waitFor(() => {
      expect(messagePosts(api)).toHaveLength(2)
    })
    const first = postSignal(api, 0)
    const second = postSignal(api, 1)
    expect(second).toBeInstanceOf(AbortSignal)
    expect(second).not.toBe(first)
    expect(second.aborted).toBe(false)
  })

  it('AC-6.11 montada en StrictMode el stream se completa sin abortar la señal', async () => {
    const App = await loadApp()
    const Wrapped = () => createElement(StrictMode, null, createElement(App))
    await render(Wrapped)
    await waitFor(() => {
      expect(getComposer().disabled).toBe(false)
    })
    await typeAndSend('¿Cómo pido vacaciones?')
    await waitForCompletion(api)
    expectExactText(lastAssistant(), VACATION_ANSWER)
    expect(postSignal(api).aborted).toBe(false)
    expect(messagePosts(api)).toHaveLength(1)
    expect(assistantMessages()).toHaveLength(1)
  })

  it('AC-6.11 una respuesta SSE completa no deja reintentos ni recargas pendientes', async () => {
    api.queue(MESSAGES_ROUTE, () =>
      sseResponse([
        ['meta', { user_message_id: 'u-x', assistant_message_id: 'a-x' }],
        ['token', { text: 'Fin' }],
        ['sources', []],
        ['done', { assistant_message_id: 'a-x' }],
      ]),
    )
    await renderReadyApp()
    await typeAndSend(QUESTION)
    await waitForCompletion(api)
    expect(queryAllButtons(COPY['action.retrySend'])).toHaveLength(0)
    expect(queryAllButtons(COPY['action.reloadConversation'])).toHaveLength(0)
    await expectNoFollowUpRequests(api)
  })
})

const RELOAD = COPY['action.reloadConversation']

function trackedStreamResponse() {
  const encoder = new TextEncoder()
  const state = { cancelled: false }
  let controller
  const stream = new ReadableStream({
    start(value) {
      controller = value
    },
    cancel() {
      state.cancelled = true
    },
  })
  return {
    state,
    response: new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }),
    push(chunk) {
      if (!state.cancelled) {
        controller.enqueue(encoder.encode(chunk))
      }
    },
  }
}

describeStage(6, 'AC-6.12 la App no deja el stream abierto', () => {
  it('AC-6.12 con done y el stream todavía abierto, la App cancela el cuerpo de la respuesta', async () => {
    const tracked = trackedStreamResponse()
    api.queue(MESSAGES_ROUTE, () => tracked.response)
    await renderReadyApp()
    await typeAndSend(QUESTION)
    await waitFor(() => {
      expect(messagePosts(api)).toHaveLength(1)
    })
    await settle(3)
    tracked.push(metaEvent() + tokenEvent('Respuesta completa') + sourcesEvent([]) + doneEvent())
    await waitForCompletion(api)
    await waitFor(() => {
      expect(tracked.state.cancelled).toBe(true)
    })
  })
})

describeStage(6, 'AC-6.13 eventos después de done', () => {
  it.each([
    ['un token extra', (stream) => stream.push(tokenEvent(' EXTRA'))],
    ['un evento desconocido', (stream) => stream.push('event: ping\ndata: {}\n\n')],
    ['un evento error', (stream) => stream.push(errorEvent('EXTRA'))],
    ['el cierre del stream', (stream) => stream.close()],
    ['una falla del reader', (stream) => stream.error(new TypeError('corte de prueba'))],
  ])('AC-6.13 %s después de done se ignora sin mostrar un corte', async (_, after) => {
    const stream = await startStreaming(api)
    await push(stream, metaEvent(), tokenEvent('Respuesta completa'), sourcesEvent(SOURCES_ONE), doneEvent())
    after(stream)
    await waitForCompletion(api)
    await settle()
    const article = lastAssistant()
    expectExactText(article, 'Respuesta completa')
    expect(queryAllByText(COPY['sources.badge'], article)).toHaveLength(1)
    expect(document.body.textContent).not.toContain('EXTRA')
    expect(document.querySelector('[role="alert"]')).toBeNull()
    expect(queryAllByText(COPY['message.incomplete'])).toHaveLength(0)
    expect(queryAllButtons(RELOAD)).toHaveLength(0)
    expect(liveText()).toContain(COPY['a11y.responseDone'])
    expect(messageArticles()).toHaveLength(2)
    await expectNoFollowUpRequests(api)
  })
})

describeStage(6, 'AC-6.14 botón Recargar la conversación', () => {
  it('AC-6.14 con dos respuestas interrumpidas hay un solo botón de recarga y la recarga completa ambas', async () => {
    await cutPersistedExchange()
    const holder = persistedExchange()
    await typeAndSend('¿Dónde veo mi recibo?')
    await waitFor(() => {
      expect(holder.exchange).not.toBeNull()
    })
    await push(holder.stream, metaFor(holder.exchange), errorEvent())
    await waitFor(() => {
      expectAlertInAssistant('error.stream')
      expect(busyRegion()).toBeNull()
    })
    expect(assistantMessages()).toHaveLength(2)
    expect(queryAllButtons(RELOAD)).toHaveLength(1)
    await click(getButton(RELOAD))
    await waitFor(() => {
      expect(queryAllButtons(RELOAD)).toHaveLength(0)
      expectExactText(lastAssistant(), PAYSLIP_ANSWER)
    })
    expect(messageArticles()).toHaveLength(4)
    expect(countExactInMessages(VACATION_ANSWER)).toBe(1)
    expect(countExactInMessages(PAYSLIP_ANSWER)).toBe(1)
    expect(queryAllByText(COPY['message.incomplete'])).toHaveLength(0)
    expect(conversationGets(api)).toHaveLength(1)
    expect(messagePosts(api)).toHaveLength(2)
  })

  it('AC-6.14 durante un envío posterior el botón de recarga está deshabilitado y vuelve a habilitarse al terminar', async () => {
    await cutPersistedExchange()
    const stream = await sendWithControlledStream(api, '¿Dónde veo mi recibo?')
    expect(queryAllButtons(RELOAD)).toHaveLength(1)
    expect(getButton(RELOAD).disabled).toBe(true)
    await push(stream, metaEvent(), tokenEvent('Otra respuesta'))
    await waitForAssistantText('Otra respuesta')
    expect(getButton(RELOAD).disabled).toBe(true)
    await push(stream, sourcesEvent([]), doneEvent())
    await waitFor(() => {
      expect(busyRegion()).toBeNull()
      expect(queryAllByText(COPY['feedback.prompt'], lastAssistant())).toHaveLength(1)
    })
    expect(queryAllButtons(RELOAD)).toHaveLength(1)
    expect(getButton(RELOAD).disabled).toBe(false)
    expect(conversationGets(api)).toHaveLength(0)
  })

  it.each([
    ['falla de red', () => networkError()],
    ['500', () => jsonResponse({ detail: 'error' }, 500)],
  ])('AC-6.14 si el GET de la recarga falla (%s) queda un solo botón habilitado y un segundo intento redibuja', async (_, failure) => {
    await cutPersistedExchange()
    api.queue('GET /api/conversations/:id', failure)
    await click(getButton(RELOAD))
    await waitFor(() => {
      expect(conversationGets(api)).toHaveLength(1)
    })
    await settle()
    expect(queryAllButtons(RELOAD)).toHaveLength(1)
    expect(getButton(RELOAD).disabled).toBe(false)
    expect(messageArticles()).toHaveLength(2)
    expect(queryAllByText(COPY['message.incomplete'])).toHaveLength(1)
    expect(messagePosts(api)).toHaveLength(1)
    await click(getButton(RELOAD))
    await waitFor(() => {
      expect(queryAllButtons(RELOAD)).toHaveLength(0)
      expectExactText(lastAssistant(), VACATION_ANSWER)
    })
    expect(conversationGets(api)).toHaveLength(2)
    expect(messageArticles()).toHaveLength(2)
    expect(countExactInMessages(VACATION_ANSWER)).toBe(1)
  })
})

describeStage(6, 'AC-6.15 200 sin cuerpo', () => {
  it('AC-6.15 un 200 sin cuerpo (body nulo) se trata como error.send', async () => {
    api.queue(MESSAGES_ROUTE, () => new Response(null, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }))
    await renderReadyApp()
    await typeAndSend(QUESTION)
    await expectSendError()
    await expectNoFollowUpRequests(api)
  })
})

describeStage(6, 'AC-6.16 recarga pendiente y envío', () => {
  it('AC-6.16 un envío hecho mientras la recarga está pendiente no desaparece cuando llega la respuesta del GET', async () => {
    await cutPersistedExchange()
    const pending = deferred()
    api.queue('GET /api/conversations/:id', (call) => {
      const snapshot = JSON.parse(JSON.stringify(api.conversations.get(call.param)))
      return pending.promise.then(() => jsonResponse(snapshot))
    })
    await click(getButton(RELOAD))
    await waitFor(() => {
      expect(conversationGets(api)).toHaveLength(1)
    })
    await setFieldValue(getComposer(), '¿Dónde veo mi recibo?')
    await pressKey(getComposer(), 'Enter')
    await settle()
    pending.resolve()
    await waitFor(() => {
      expect(busyRegion()).toBeNull()
      expect(queryAllButtons(RELOAD)).toHaveLength(0)
    })
    await settle()
    if (messagePosts(api).length === 1) {
      await typeAndSend('¿Dónde veo mi recibo?')
      await waitForCompletion(api)
    }
    expect(messagePosts(api)).toHaveLength(2)
    expect(messageArticles()).toHaveLength(4)
    expect(countExactInMessages('¿Dónde veo mi recibo?')).toBe(1)
    expect(countExactInMessages(PAYSLIP_ANSWER)).toBe(1)
    expect(countExactInMessages(VACATION_ANSWER)).toBe(1)
  })
})

const CONVERSATION_ROUTE = 'GET /api/conversations/:id'

function delayedConversation(pending) {
  return (call) => pending.promise.then(() => jsonResponse(JSON.parse(JSON.stringify(api.conversations.get(call.param)))))
}

async function activateReload() {
  const button = getButton(RELOAD)
  button.focus()
  await click(button)
}

function expectReloadErrorIn(errorKey) {
  const article = lastAssistant()
  const reloadMessage = getByText(COPY['error.reload'], article)
  const alert = closestAlert(reloadMessage)
  expect(alert, 'error.reload dentro de role="alert"').not.toBeNull()
  expect(closestAlert(getByText(COPY[errorKey], article))).toBe(alert)
  expect(queryAllButtons(RELOAD)).toHaveLength(1)
  expect(queryAllButtons(RELOAD, alert)).toHaveLength(1)
  expect(alert.querySelectorAll('button')).toHaveLength(1)
  expect(queryAllByText(COPY['message.incomplete'], article)).toHaveLength(1)
  return alert
}

async function expectFocusOnComposer() {
  await waitFor(() => {
    expect(document.activeElement).toBe(getComposer())
  })
}

describeStage(6, 'AC-6.17 falla del GET de la recarga', () => {
  it.each([
    ['falla de red', () => networkError()],
    ['500', () => jsonResponse({ detail: 'error' }, 500)],
    ['503', () => jsonResponse({ detail: 'error' }, 503)],
  ])('AC-6.17 si el GET de la recarga falla (%s) muestra error.reload en la misma alerta, se quita al reintentar, reaparece si vuelve a fallar y desaparece al recargar', async (_, failure) => {
    await cutPersistedExchange()
    expect(queryAllByText(COPY['error.reload'])).toHaveLength(0)
    api.queue(CONVERSATION_ROUTE, failure)
    await activateReload()
    await waitFor(() => {
      expectReloadErrorIn('error.streamCut')
    })
    await expectFocusOnComposer()
    const second = deferred()
    api.queue(CONVERSATION_ROUTE, () => second.promise.then(() => failure()))
    await activateReload()
    await waitFor(() => {
      expect(conversationGets(api)).toHaveLength(2)
      expect(queryAllByText(COPY['error.reload'])).toHaveLength(0)
    })
    second.resolve()
    await waitFor(() => {
      expectReloadErrorIn('error.streamCut')
    })
    await expectFocusOnComposer()
    await activateReload()
    await waitFor(() => {
      expect(queryAllButtons(RELOAD)).toHaveLength(0)
      expectExactText(lastAssistant(), VACATION_ANSWER)
    })
    expect(queryAllByText(COPY['error.reload'])).toHaveLength(0)
    expect(queryAllByText(COPY['error.streamCut'])).toHaveLength(0)
    expect(conversationGets(api)).toHaveLength(3)
    expect(messagePosts(api)).toHaveLength(1)
    expect(messageArticles()).toHaveLength(2)
    await expectFocusOnComposer()
  })

  it('AC-6.17 tras un evento error, la falla del GET de la recarga muestra error.reload en la alerta de error.stream', async () => {
    await renderReadyApp()
    const holder = persistedExchange()
    await typeAndSend('¿Cómo pido vacaciones?')
    await waitFor(() => {
      expect(holder.exchange).not.toBeNull()
    })
    await push(holder.stream, metaFor(holder.exchange), tokenEvent(holder.exchange.events[1][1].text), errorEvent())
    await waitFor(() => {
      expectAlertInAssistant('error.stream')
    })
    api.queue(CONVERSATION_ROUTE, () => networkError())
    await activateReload()
    await waitFor(() => {
      expectReloadErrorIn('error.stream')
    })
    expect(queryAllByText(ERROR_MESSAGE, lastAssistant())).toHaveLength(1)
    await expectFocusOnComposer()
  })
})

describeStage(6, 'AC-6.18 envío bloqueado durante la recarga', () => {
  it('AC-6.18 con el GET de la recarga pendiente Enviar, Enter y los ejemplos están bloqueados, el área sigue editable y la lista tiene aria-busy', async () => {
    await cutPersistedExchange()
    await waitFor(() => {
      for (const example of CAPABILITIES.examples) {
        expect(queryAllButtons(example)).toHaveLength(1)
      }
    })
    const pending = deferred()
    api.queue(CONVERSATION_ROUTE, delayedConversation(pending))
    await activateReload()
    await waitFor(() => {
      expect(conversationGets(api)).toHaveLength(1)
      expect(busyRegion()).not.toBeNull()
    })
    expect(busyRegion().contains(messageArticles()[0])).toBe(true)
    expect(getComposer().disabled).toBe(false)
    await setFieldValue(getComposer(), '¿Dónde veo mi recibo?')
    expect(getComposer().value).toBe('¿Dónde veo mi recibo?')
    expect(getSendButton().disabled).toBe(true)
    for (const example of CAPABILITIES.examples) {
      expect(getButton(example).disabled).toBe(true)
    }
    await pressKey(getComposer(), 'Enter')
    await click(getSendButton())
    await settle()
    expect(messagePosts(api)).toHaveLength(1)
    pending.resolve()
    await waitFor(() => {
      expect(busyRegion()).toBeNull()
      expect(queryAllButtons(RELOAD)).toHaveLength(0)
      expectExactText(lastAssistant(), VACATION_ANSWER)
    })
    expect(getSendButton().disabled).toBe(false)
    expect(getComposer().value).toBe('¿Dónde veo mi recibo?')
    for (const example of CAPABILITIES.examples) {
      expect(getButton(example).disabled).toBe(false)
    }
    expect(messagePosts(api)).toHaveLength(1)
    await expectFocusOnComposer()
  })

  it('AC-6.18 los clics repetidos en Recargar la conversación con el GET pendiente hacen un solo GET', async () => {
    await cutPersistedExchange()
    const pending = deferred()
    api.queue(CONVERSATION_ROUTE, delayedConversation(pending))
    await activateReload()
    await waitFor(() => {
      expect(conversationGets(api)).toHaveLength(1)
    })
    for (let round = 0; round < 3; round += 1) {
      for (const button of queryAllButtons(RELOAD)) {
        await click(button)
      }
    }
    await settle()
    expect(conversationGets(api)).toHaveLength(1)
    pending.resolve()
    await waitFor(() => {
      expect(queryAllButtons(RELOAD)).toHaveLength(0)
      expectExactText(lastAssistant(), VACATION_ANSWER)
    })
    await settle()
    expect(conversationGets(api)).toHaveLength(1)
    expect(messageArticles()).toHaveLength(2)
    expect(countExactInMessages(VACATION_ANSWER)).toBe(1)
  })
})

describeStage(6, 'AC-6.19 fuentes mal formadas', () => {
  const VALID = SOURCES_ONE[0]
  it.each([
    ['un elemento null', [null]],
    ['un elemento que no es objeto', ['fuente de prueba']],
    ['una fuente sin title', [{ url: null, excerpt: VALID.excerpt, is_example: true }]],
    ['una fuente con title no string', [{ ...VALID, title: 7 }]],
    ['una fuente sin excerpt', [{ title: VALID.title, url: null, is_example: true }]],
    ['una fuente con excerpt no string', [{ ...VALID, excerpt: ['x'] }]],
    ['una fuente con url no nula', [{ ...VALID, url: 'https://ejemplo.invalid/fuente' }]],
    ['una fuente sin url', [{ title: VALID.title, excerpt: VALID.excerpt, is_example: true }]],
    ['una fuente con is_example falso', [{ ...VALID, is_example: false }]],
    ['una válida seguida de una inválida', [VALID, null]],
  ])('AC-6.19 sources con %s se trata como corte sin romper la App', async (_, list) => {
    const stream = await startStreaming(api)
    await push(stream, metaEvent(), tokenEvent(PARTIAL), sourcesEvent(list), doneEvent())
    await expectCutAfterMeta(PARTIAL)
    expect(queryAllByText(COPY['sources.badge'])).toHaveLength(0)
    expect(queryAllByText(COPY['sources.heading'])).toHaveLength(0)
    expect(postSignal(api).aborted).toBe(true)
    expect(document.querySelector('header')).not.toBeNull()
    await expectNoFollowUpRequests(api)
  })
})
