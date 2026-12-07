import { act } from 'react'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { describeStage } from './test/stage.js'
import { COPY, fill } from './test/microcopy.js'
import { deferred, jsonResponse, networkError } from './test/fakeApi.js'
import {
  click,
  closestAlert,
  getButton,
  getByLabelText,
  getByText,
  pressKey,
  queryAllButtons,
  queryAllByText,
  queryByLabelText,
  setFieldValue,
  settle,
  waitFor,
} from './test/dom.js'
import {
  STORAGE_KEY,
  conversationGets,
  getComposer,
  installFakeApi,
  messagePosts,
  renderReadyApp,
  sendAndWait,
  teardown,
} from './test/app.js'
import {
  errorEvent,
  expectNoFeedbackControls,
  lastAssistant,
  metaEvent,
  push,
  startStreaming,
  tokenEvent,
} from './test/stream.js'

const PUT_ROUTE = 'PUT /api/messages/:id/feedback'
const QUESTION = '¿Cómo pido vacaciones?'
const SAVED_COMMENT = 'Comentario guardado de prueba'
const NEW_COMMENT = 'Comentario nuevo de prueba'

let api

beforeEach(() => {
  api = installFakeApi()
})

afterEach(async () => {
  await teardown()
})

function positive() {
  return getButton(COPY['feedback.positive'], lastAssistant())
}

function negative() {
  return getButton(COPY['feedback.negative'], lastAssistant())
}

function pressed() {
  return [positive().getAttribute('aria-pressed'), negative().getAttribute('aria-pressed')]
}

function puts() {
  return api.feedbackPuts()
}

function commentButtons() {
  const article = lastAssistant()
  return [
    ...queryAllButtons(COPY['feedback.addComment'], article),
    ...queryAllButtons(COPY['feedback.editComment'], article),
  ]
}

function commentButton() {
  const found = commentButtons()
  expect(found, 'botón de comentario').toHaveLength(1)
  return found[0]
}

function commentField() {
  return getByLabelText(COPY['feedback.commentLabel'])
}

function textIn(key) {
  return queryAllByText(COPY[key], lastAssistant())
}

async function waitForFeedbackControls() {
  await waitFor(() => {
    expect(queryAllByText(COPY['feedback.prompt'], lastAssistant())).toHaveLength(1)
  })
}

async function completeExchange() {
  await renderReadyApp()
  await sendAndWait(api, QUESTION)
  await waitForFeedbackControls()
  const conversation = api.conversations.get(api.lastConversationId())
  return { conversation, assistantId: conversation.messages[1].id }
}

async function renderRestored(feedback) {
  const conversation = api.seedConversation([{ question: QUESTION, feedback }])
  globalThis.localStorage.setItem(STORAGE_KEY, conversation.id)
  await renderReadyApp()
  await waitForFeedbackControls()
  return { conversation, assistantId: conversation.messages[1].id }
}

async function waitForIdle(expectedPuts) {
  await waitFor(() => {
    expect(puts()).toHaveLength(expectedPuts)
    expect(queryAllByText(COPY['feedback.saving'])).toHaveLength(0)
    expect(positive().disabled).toBe(false)
    expect(negative().disabled).toBe(false)
  })
}

async function rateAndConfirm(getter) {
  const before = puts().length
  await click(getter())
  await waitForIdle(before + 1)
  await waitFor(() => {
    expect(getter().getAttribute('aria-pressed')).toBe('true')
  })
}

async function openComment() {
  await click(commentButton())
  return waitFor(() => commentField())
}

async function saveComment(text) {
  const field = await openComment()
  await setFieldValue(field, text)
  const before = puts().length
  await click(getButton(COPY['feedback.submitComment'], lastAssistant()))
  await waitFor(() => {
    expect(puts()).toHaveLength(before + 1)
    expect(queryAllByText(COPY['feedback.saving'])).toHaveLength(0)
  })
}

describeStage(7, 'AC-7.1 controles de feedback habilitados', () => {
  it('AC-7.1 con done los botones de feedback quedan habilitados con aria-pressed="false"', async () => {
    await completeExchange()
    expect(positive().disabled).toBe(false)
    expect(negative().disabled).toBe(false)
    expect(pressed()).toEqual(['false', 'false'])
    expect(puts()).toHaveLength(0)
  })

  it('AC-7.1 una respuesta venida del GET tiene los botones habilitados y aria-pressed según el feedback guardado', async () => {
    await renderRestored({ rating: 'negative', comment: null })
    expect(positive().disabled).toBe(false)
    expect(negative().disabled).toBe(false)
    expect(pressed()).toEqual(['false', 'true'])
  })

  it('AC-7.1 no se ofrece feedback en la burbuja en streaming ni en una respuesta incompleta', async () => {
    const stream = await startStreaming(api)
    await push(stream, metaEvent(), tokenEvent('Texto parcial'))
    expectNoFeedbackControls()
    await push(stream, errorEvent())
    await waitFor(() => {
      expect(queryAllByText(COPY['error.stream'])).toHaveLength(1)
    })
    expectNoFeedbackControls()
    expect(puts()).toHaveLength(0)
  })
})

describeStage(7, 'AC-7.2 calificar una respuesta', () => {
  it.each([
    ['positive', positive, ['true', 'false']],
    ['negative', negative, ['false', 'true']],
  ])('AC-7.2 clic en %s hace PUT con rating y comment null y con 200 muestra aria-pressed, feedback.thanks y feedback.addComment', async (rating, getter, expected) => {
    const { assistantId } = await completeExchange()
    await click(getter())
    await waitForIdle(1)
    const put = puts()[0]
    expect(put.path).toBe(`/api/messages/${assistantId}/feedback`)
    expect(put.raw.startsWith('/api/')).toBe(true)
    expect(put.json).toEqual({ rating, comment: null })
    expect(put.headers.get('content-type') ?? '').toContain('application/json')
    await waitFor(() => {
      expect(pressed()).toEqual(expected)
      expect(textIn('feedback.thanks')).toHaveLength(1)
    })
    expect(queryAllButtons(COPY['feedback.addComment'], lastAssistant())).toHaveLength(1)
    expect(queryAllButtons(COPY['feedback.editComment'], lastAssistant())).toHaveLength(0)
  })

  it('AC-7.2 mientras el PUT está pendiente los dos botones se deshabilitan y se ve feedback.saving', async () => {
    await completeExchange()
    const pending = deferred()
    api.queue(PUT_ROUTE, (call) => pending.promise.then(() => api.byDefault(PUT_ROUTE, call)))
    await click(positive())
    await waitFor(() => {
      expect(textIn('feedback.saving')).toHaveLength(1)
    })
    expect(positive().disabled).toBe(true)
    expect(negative().disabled).toBe(true)
    expect(textIn('feedback.thanks')).toHaveLength(0)
    await act(async () => {
      pending.resolve()
    })
    await waitForIdle(1)
    await waitFor(() => {
      expect(textIn('feedback.thanks')).toHaveLength(1)
      expect(pressed()).toEqual(['true', 'false'])
    })
  })
})

describeStage(7, 'AC-7.3 cambiar la calificación', () => {
  it('AC-7.3 clic en la calificación ya seleccionada no hace PUT', async () => {
    await completeExchange()
    await rateAndConfirm(positive)
    await click(positive())
    await settle()
    expect(puts()).toHaveLength(1)
    expect(pressed()).toEqual(['true', 'false'])
  })

  it('AC-7.3 clic en la otra calificación hace un nuevo PUT con la nueva calificación', async () => {
    await completeExchange()
    await rateAndConfirm(positive)
    await rateAndConfirm(negative)
    expect(puts()[1].json).toEqual({ rating: 'negative', comment: null })
    expect(puts()[1].path).toBe(puts()[0].path)
    expect(pressed()).toEqual(['false', 'true'])
  })

  it('AC-7.3 con un comentario guardado, la calificación seleccionada no hace PUT y la otra lo reenvía', async () => {
    await renderRestored({ rating: 'positive', comment: SAVED_COMMENT })
    await click(positive())
    await settle()
    expect(puts()).toHaveLength(0)
    await rateAndConfirm(negative)
    expect(puts()[0].json).toEqual({ rating: 'negative', comment: SAVED_COMMENT })
    expect(queryAllButtons(COPY['feedback.editComment'], lastAssistant())).toHaveLength(1)
  })

  it('AC-7.3 cambiar la calificación después de guardar un comentario envía ese comentario', async () => {
    await completeExchange()
    await rateAndConfirm(positive)
    await saveComment(NEW_COMMENT)
    await rateAndConfirm(negative)
    expect(puts().at(-1).json).toEqual({ rating: 'negative', comment: NEW_COMMENT })
  })
})

describeStage(7, 'AC-7.4 comentario', () => {
  it('AC-7.4 Agregar un comentario abre un área con label, placeholder, contador, Guardar y Cancelar, y le pone el foco', async () => {
    await completeExchange()
    await rateAndConfirm(positive)
    const field = await openComment()
    expect(field.tagName).toBe('TEXTAREA')
    expect(lastAssistant().contains(field)).toBe(true)
    expect(field.getAttribute('placeholder')).toBe(COPY['feedback.commentPlaceholder'])
    expect(field.value).toBe('')
    expect(getButton(COPY['feedback.submitComment'], lastAssistant()).tagName).toBe('BUTTON')
    expect(getButton(COPY['feedback.cancel'], lastAssistant()).tagName).toBe('BUTTON')
    expect(queryAllByText(fill(COPY['feedback.commentCounter'], 0), lastAssistant())).toHaveLength(1)
    await waitFor(() => {
      expect(document.activeElement).toBe(field)
    })
    await setFieldValue(field, 'hola')
    expect(queryAllByText(fill(COPY['feedback.commentCounter'], 4), lastAssistant())).toHaveLength(1)
  })

  it('AC-7.4 guardar repite el PUT con la calificación actual y el comentario; con 200 muestra feedback.commentSaved y el foco vuelve al botón', async () => {
    await completeExchange()
    await rateAndConfirm(negative)
    await saveComment(NEW_COMMENT)
    expect(puts()[1].json).toEqual({ rating: 'negative', comment: NEW_COMMENT })
    expect(puts()[1].path).toBe(puts()[0].path)
    await waitFor(() => {
      expect(textIn('feedback.commentSaved')).toHaveLength(1)
      expect(queryByLabelText(COPY['feedback.commentLabel'])).toBeNull()
      expect(document.activeElement).toBe(commentButton())
    })
    expect(queryAllButtons(COPY['feedback.editComment'], lastAssistant())).toHaveLength(1)
    expect(pressed()).toEqual(['false', 'true'])
  })

  it.each([
    ['vacío', ''],
    ['solo espacios', '   '],
  ])('AC-7.4 un comentario %s se envía como null', async (_, text) => {
    await completeExchange()
    await rateAndConfirm(positive)
    await saveComment(text)
    expect(puts()[1].json).toEqual({ rating: 'positive', comment: null })
  })

  it('AC-7.4 más de 500 caracteres muestra feedback.commentTooLong en role=alert y deshabilita Guardar comentario', async () => {
    await completeExchange()
    await rateAndConfirm(positive)
    const field = await openComment()
    await setFieldValue(field, 'a'.repeat(501))
    const message = await waitFor(() => getByText(COPY['feedback.commentTooLong'], lastAssistant()))
    expect(closestAlert(message)).not.toBeNull()
    const submit = getButton(COPY['feedback.submitComment'], lastAssistant())
    expect(submit.disabled).toBe(true)
    await click(submit)
    await settle()
    expect(puts()).toHaveLength(1)
    expect(field.value).toHaveLength(501)
    await setFieldValue(field, 'a'.repeat(500))
    await waitFor(() => {
      expect(queryAllByText(COPY['feedback.commentTooLong'])).toHaveLength(0)
      expect(getButton(COPY['feedback.submitComment'], lastAssistant()).disabled).toBe(false)
    })
  })

  it.each([
    ['Cancelar', async () => click(getButton(COPY['feedback.cancel'], lastAssistant()))],
    ['Escape', async () => pressKey(commentField(), 'Escape')],
  ])('AC-7.4 %s cierra el comentario sin PUT y devuelve el foco al botón', async (_, close) => {
    await completeExchange()
    await rateAndConfirm(positive)
    const field = await openComment()
    await setFieldValue(field, NEW_COMMENT)
    await close()
    await waitFor(() => {
      expect(queryByLabelText(COPY['feedback.commentLabel'])).toBeNull()
    })
    await settle()
    expect(puts()).toHaveLength(1)
    await waitFor(() => {
      expect(document.activeElement).toBe(commentButton())
    })
  })

  it('AC-7.4 Enter en el área del comentario no envía nada', async () => {
    await completeExchange()
    await rateAndConfirm(positive)
    const field = await openComment()
    await setFieldValue(field, NEW_COMMENT)
    await pressKey(field, 'Enter')
    await settle()
    expect(puts()).toHaveLength(1)
    expect(messagePosts(api)).toHaveLength(1)
    expect(commentField()).toBe(field)
  })

  it('AC-7.4 con un comentario guardado el botón dice Editar el comentario y el área se abre con ese texto', async () => {
    await renderRestored({ rating: 'positive', comment: SAVED_COMMENT })
    expect(queryAllButtons(COPY['feedback.addComment'], lastAssistant())).toHaveLength(0)
    expect(queryAllButtons(COPY['feedback.editComment'], lastAssistant())).toHaveLength(1)
    const field = await openComment()
    expect(field.value).toBe(SAVED_COMMENT)
  })
})

describeStage(7, 'AC-7.5 errores al guardar feedback', () => {
  it.each([
    ['falla de red', () => networkError()],
    ['500', () => jsonResponse({ detail: 'error' }, 500)],
    ['503', () => jsonResponse({ detail: 'error' }, 503)],
  ])('AC-7.5 %s muestra error.feedback con Reintentar, mantiene la selección confirmada y el reintento repite el mismo PUT', async (_, failure) => {
    await completeExchange()
    await rateAndConfirm(negative)
    api.queue(PUT_ROUTE, failure)
    await click(positive())
    const message = await waitFor(() => getByText(COPY['error.feedback'], lastAssistant()))
    expect(closestAlert(message)).not.toBeNull()
    await waitForIdle(2)
    expect(pressed()).toEqual(['false', 'true'])
    await click(getButton(COPY['action.retry'], lastAssistant()))
    await waitForIdle(3)
    expect(puts()[2].json).toEqual(puts()[1].json)
    expect(puts()[2].json).toEqual({ rating: 'positive', comment: null })
    expect(puts()[2].path).toBe(puts()[1].path)
    await waitFor(() => {
      expect(pressed()).toEqual(['true', 'false'])
      expect(queryAllByText(COPY['error.feedback'])).toHaveLength(0)
    })
  })

  it('AC-7.5 un 404 muestra error.feedbackNotFound con Recargar la conversación, que hace el GET', async () => {
    await completeExchange()
    api.queue(PUT_ROUTE, () => jsonResponse({ detail: 'Not Found' }, 404))
    await click(positive())
    const message = await waitFor(() => getByText(COPY['error.feedbackNotFound']))
    expect(closestAlert(message)).not.toBeNull()
    expect(queryAllByText(COPY['feedback.thanks'])).toHaveLength(0)
    const reload = getButton(COPY['action.reloadConversation'])
    expect(conversationGets(api)).toHaveLength(0)
    await click(reload)
    await waitFor(() => {
      expect(conversationGets(api)).toHaveLength(1)
    })
    expect(conversationGets(api)[0].path).toBe(`/api/conversations/${api.lastConversationId()}`)
  })

  it('AC-7.5 un 422 al guardar el comentario muestra error.feedbackValidation y conserva el comentario en el campo', async () => {
    await completeExchange()
    await rateAndConfirm(positive)
    const field = await openComment()
    await setFieldValue(field, NEW_COMMENT)
    api.queue(PUT_ROUTE, () => jsonResponse({ detail: [{ msg: 'invalid' }] }, 422))
    await click(getButton(COPY['feedback.submitComment'], lastAssistant()))
    const message = await waitFor(() => getByText(COPY['error.feedbackValidation'], lastAssistant()))
    expect(closestAlert(message)).not.toBeNull()
    expect(commentField().value).toBe(NEW_COMMENT)
    expect(queryAllByText(COPY['feedback.commentSaved'])).toHaveLength(0)
  })
})

describeStage(7, 'AC-7.6 sin duplicados', () => {
  it('AC-7.6 un doble clic en la misma calificación dentro del mismo turno hace un solo PUT', async () => {
    await completeExchange()
    const button = positive()
    await act(async () => {
      button.click()
      button.click()
    })
    await waitForIdle(1)
    await settle()
    expect(puts()).toHaveLength(1)
  })
})

function expectUsableFocus() {
  const active = document.activeElement
  expect(active).not.toBe(document.body)
  expect(active).not.toBeNull()
  expect(document.body.contains(active)).toBe(true)
  expect(active.disabled).not.toBe(true)
}

describeStage(7, 'AC-7.18 foco al reintentar el feedback', () => {
  it('AC-7.18 Reintentar de error.feedback no deja el foco en body ni en un botón quitado o deshabilitado y termina en el área de texto', async () => {
    await completeExchange()
    api.queue(PUT_ROUTE, () => jsonResponse({ detail: 'error' }, 500))
    const pending = deferred()
    api.queue(PUT_ROUTE, (call) => pending.promise.then(() => api.byDefault(PUT_ROUTE, call)))
    await click(positive())
    const message = await waitFor(() => getByText(COPY['error.feedback'], lastAssistant()))
    const retry = getButton(COPY['action.retry'], closestAlert(message))
    retry.focus()
    await click(retry)
    await waitFor(() => {
      expect(textIn('feedback.saving')).toHaveLength(1)
    })
    expectUsableFocus()
    await act(async () => {
      pending.resolve()
    })
    await waitForIdle(2)
    await waitFor(() => {
      expect(queryAllByText(COPY['error.feedback'])).toHaveLength(0)
      expect(pressed()).toEqual(['true', 'false'])
    })
    expectUsableFocus()
    expect(document.activeElement).toBe(getComposer())
  })
})
