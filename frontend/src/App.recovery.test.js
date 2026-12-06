import { StrictMode, createElement } from 'react'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { describeStage } from './test/stage.js'
import { COPY } from './test/microcopy.js'
import { deferred, jsonResponse, networkError, sseResponse } from './test/fakeApi.js'
import {
  click,
  closestAlert,
  describedByText,
  getButton,
  getByText,
  queryAllButtons,
  queryAllByText,
  render,
  setFieldValue,
  settle,
  waitFor,
} from './test/dom.js'
import {
  assistantMessages,
  getComposer,
  getSendButton,
  installFakeApi,
  loadApp,
  messagePosts,
  renderReadyApp,
  teardown,
  typeAndSend,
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

function savedConversation(id, question, answer) {
  return {
    id,
    created_at: '2026-01-01T12:00:00Z',
    messages: [
      { id: 'u-1', role: 'user', content: question, sources: null, created_at: '2026-01-01T12:00:01Z', feedback: null },
      { id: 'a-1', role: 'assistant', content: answer, sources: [], created_at: '2026-01-01T12:00:02Z', feedback: null },
    ],
  }
}

describeStage(5, 'AC-5.15 foco al activar botones que desaparecen o se deshabilitan', () => {
  it('AC-5.15 Reintentar de capacidades deja el foco en el área de texto', async () => {
    api.queue('GET /api/capabilities', () => jsonResponse({ detail: 'error' }, 500))
    await renderReadyApp()
    const retry = await waitFor(() => getButton(COPY['action.retry']))
    retry.focus()
    await click(retry)
    await settle()
    expect(document.activeElement).not.toBe(document.body)
    expect(document.activeElement).toBe(getComposer())
  })

  it('AC-5.15 Reintentar la creación de la conversación no deja el foco en body y termina en el área de texto', async () => {
    api.queue('POST /api/conversations', () => networkError())
    const pending = deferred()
    api.queue('POST /api/conversations', () => pending.promise)
    const App = await loadApp()
    await render(App)
    const retry = await waitFor(() => getButton(COPY['action.retry']))
    retry.focus()
    await click(retry)
    await settle()
    expect(document.activeElement).not.toBe(document.body)
    expect(document.activeElement).not.toBeNull()
    pending.resolve(jsonResponse({ id: '00000000-0000-4000-8000-0000000000aa', created_at: '2026-01-01T12:00:00Z' }, 201))
    await waitFor(() => {
      expect(getComposer().disabled).toBe(false)
      expect(document.activeElement).toBe(getComposer())
    })
  })

  it('AC-5.15 enviar con el botón pasa el foco al área de texto durante la espera y después', async () => {
    const pending = deferred()
    api.queue('POST /api/conversations/:id/messages', () => pending.promise)
    await renderReadyApp()
    await setFieldValue(getComposer(), 'hola')
    const send = getSendButton()
    send.focus()
    await click(send)
    await waitFor(() => {
      expect(busyRegion()).not.toBeNull()
    })
    expect(getSendButton().disabled).toBe(true)
    expect(document.activeElement).toBe(getComposer())
    pending.resolve(jsonResponse({ detail: 'error' }, 503))
    await waitFor(() => getByText(COPY['error.send']))
    expect(document.activeElement).toBe(getComposer())
  })

  it('AC-5.15 Reintentar el envío deja el foco en el área de texto', async () => {
    api.queue('POST /api/conversations/:id/messages', () => networkError())
    const pending = deferred()
    api.queue('POST /api/conversations/:id/messages', () => pending.promise)
    await renderReadyApp()
    await typeAndSend('hola')
    const retry = await waitFor(() => getButton(COPY['action.retrySend']))
    retry.focus()
    await click(retry)
    await waitFor(() => {
      expect(messagePosts(api)).toHaveLength(2)
      expect(queryAllButtons(COPY['action.retrySend'])).toHaveLength(0)
    })
    expect(document.activeElement).toBe(getComposer())
  })
})

describeStage(5, 'AC-5.16 limpieza de errores de validación y descripción del área', () => {
  it('AC-5.16 error.validation desaparece al editar el texto', async () => {
    api.queue('POST /api/conversations/:id/messages', () => jsonResponse({ detail: [{ msg: 'invalid' }] }, 422))
    await renderReadyApp()
    await typeAndSend('hola')
    await waitFor(() => getByText(COPY['error.validation']))
    await setFieldValue(getComposer(), 'hola!')
    await settle(2)
    expect(queryAllByText(COPY['error.validation'])).toHaveLength(0)
    expect(getSendButton().disabled).toBe(false)
  })

  it('AC-5.16 aria-describedby incluye composer.tooLong solo mientras el texto supera 1000', async () => {
    await renderReadyApp()
    const composer = getComposer()
    await setFieldValue(composer, 'a'.repeat(1001))
    const alert = await waitFor(() => getByText(COPY['composer.tooLong']))
    expect(closestAlert(alert)).not.toBeNull()
    expect(describedByText(composer)).toContain(COPY['composer.tooLong'])
    await setFieldValue(composer, 'a'.repeat(1000))
    await settle(2)
    expect(queryAllByText(COPY['composer.tooLong'])).toHaveLength(0)
    expect(describedByText(composer)).not.toContain(COPY['composer.tooLong'])
  })
})

describeStage(5, 'AC-5.17 StrictMode', () => {
  it('AC-5.17 montada en StrictMode crea una sola conversación y pide las capacidades una vez', async () => {
    const App = await loadApp()
    const Wrapped = () => createElement(StrictMode, null, createElement(App))
    await render(Wrapped)
    await waitFor(() => {
      expect(getComposer().disabled).toBe(false)
    })
    await settle()
    expect(api.callsTo('POST /api/conversations')).toHaveLength(1)
    expect(api.callsTo('GET /api/capabilities')).toHaveLength(1)
    await typeAndSend('¿Cómo pido vacaciones?')
    await waitFor(() => {
      expect(assistantMessages()).toHaveLength(1)
    })
    expect(messagePosts(api)[0].path).toBe(`/api/conversations/${api.lastConversationId()}/messages`)
  })
})

describeStage(5, 'AC-5.18 texto editado durante la espera', () => {
  it('AC-5.18 si se editó el área mientras esperaba, el 200 conserva el texto nuevo', async () => {
    const pending = deferred()
    api.queue('POST /api/conversations/:id/messages', () => pending.promise)
    await renderReadyApp()
    const id = api.lastConversationId()
    await typeAndSend('primera')
    await waitFor(() => {
      expect(busyRegion()).not.toBeNull()
    })
    await setFieldValue(getComposer(), 'segunda pregunta')
    api.queue('GET /api/conversations/:id', () => jsonResponse(savedConversation(id, 'primera', 'Respuesta guardada')))
    pending.resolve(
      sseResponse([
        ['meta', { user_message_id: 'u-1', assistant_message_id: 'a-1' }],
        ['token', { text: 'Respuesta guardada' }],
        ['sources', []],
        ['done', { assistant_message_id: 'a-1' }],
      ]),
    )
    await waitFor(() => {
      expect(assistantMessages()).toHaveLength(1)
      expect(queryAllByText('Respuesta guardada', assistantMessages()[0])).toHaveLength(1)
      expect(busyRegion()).toBeNull()
    })
    expect(getComposer().value).toBe('segunda pregunta')
  })
})
