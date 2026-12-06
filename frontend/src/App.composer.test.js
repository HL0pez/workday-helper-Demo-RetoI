import { afterEach, beforeEach, expect, it } from 'vitest'
import { describeStage } from './test/stage.js'
import { COPY, fill } from './test/microcopy.js'
import { deferred, jsonResponse, networkError } from './test/fakeApi.js'
import {
  click,
  closestAlert,
  describedByText,
  getButton,
  getByText,
  pressKey,
  queryAllButtons,
  queryAllByText,
  setFieldValue,
  settle,
  textOf,
  waitFor,
} from './test/dom.js'
import {
  getComposer,
  getSendButton,
  installFakeApi,
  messagePosts,
  queryComposer,
  renderApp,
  renderReadyApp,
  teardown,
} from './test/app.js'

let api

beforeEach(() => {
  api = installFakeApi()
})

afterEach(async () => {
  await teardown()
})

const conversationFailures = [
  ['falla de red', () => networkError()],
  ['500', () => jsonResponse({ detail: 'error' }, 500)],
]

describeStage(5, 'AC-5.4 creación de la conversación', () => {
  it('AC-5.4 al iniciar hace un POST /api/conversations y deshabilita el compositor con composer.preparing', async () => {
    const pending = deferred()
    api.queue('POST /api/conversations', () => pending.promise)
    await renderApp()
    await settle()
    expect(api.callsTo('POST /api/conversations')).toHaveLength(1)
    expect(api.callsTo('POST /api/conversations')[0].body ?? '').toBe('')
    expect(queryAllByText(COPY['composer.preparing'])).toHaveLength(1)
    const composer = queryComposer()
    expect(composer).not.toBeNull()
    expect(composer.disabled).toBe(true)
    expect(getSendButton().disabled).toBe(true)
  })

  it('AC-5.4 con la conversación creada habilita el área de texto, quita composer.preparing y le pone el foco', async () => {
    await renderReadyApp()
    const composer = getComposer()
    expect(composer.disabled).toBe(false)
    expect(queryAllByText(COPY['composer.preparing'])).toHaveLength(0)
    await waitFor(() => {
      expect(document.activeElement).toBe(composer)
    })
  })

  it.each(conversationFailures)(
    'AC-5.4 si falla el POST (%s) muestra error.createConversation en role=alert y Reintentar lo repite',
    async (_, failure) => {
      api.queue('POST /api/conversations', failure)
      await renderApp()
      const message = await waitFor(() => getByText(COPY['error.createConversation']))
      expect(closestAlert(message)).not.toBeNull()
      expect(getComposer().disabled).toBe(true)
      expect(getSendButton().disabled).toBe(true)
      await click(getButton(COPY['action.retry']))
      await waitFor(() => {
        expect(getComposer().disabled).toBe(false)
      })
      expect(api.callsTo('POST /api/conversations')).toHaveLength(2)
      expect(queryAllByText(COPY['error.createConversation'])).toHaveLength(0)
      await waitFor(() => {
        expect(document.activeElement).toBe(getComposer())
      })
    },
  )

  it('AC-5.4 los mensajes se envían a la conversación creada', async () => {
    await renderReadyApp()
    const id = api.lastConversationId()
    await setFieldValue(getComposer(), 'hola')
    await click(getSendButton())
    await waitFor(() => {
      expect(messagePosts(api)).toHaveLength(1)
    })
    expect(messagePosts(api)[0].path).toBe(`/api/conversations/${id}/messages`)
  })
})

describeStage(5, 'AC-5.5 compositor y validación', () => {
  it('AC-5.5 el área de texto tiene <label> composer.label, placeholder y no usa maxlength', async () => {
    await renderReadyApp()
    const composer = getComposer()
    expect(composer.tagName).toBe('TEXTAREA')
    expect(composer.getAttribute('placeholder')).toBe(COPY['composer.placeholder'])
    expect(composer.hasAttribute('maxlength')).toBe(false)
    expect(getSendButton().tagName).toBe('BUTTON')
  })

  it('AC-5.5 el contador {n}/1000 está asociado por aria-describedby y se actualiza', async () => {
    await renderReadyApp()
    const composer = getComposer()
    expect(queryAllByText(fill(COPY['composer.counter'], 0))).toHaveLength(1)
    expect(describedByText(composer).some((text) => text.includes(fill(COPY['composer.counter'], 0)))).toBe(true)
    await setFieldValue(composer, 'hola')
    expect(queryAllByText(fill(COPY['composer.counter'], 4))).toHaveLength(1)
    expect(describedByText(composer).some((text) => text.includes(fill(COPY['composer.counter'], 4)))).toBe(true)
  })

  it('AC-5.5 muestra la ayuda composer.hint', async () => {
    await renderReadyApp()
    expect(queryAllByText(COPY['composer.hint'])).toHaveLength(1)
  })

  it.each([
    ['vacío', ''],
    ['solo espacios', '   '],
    ['espacios y saltos de línea', ' \n\t \n '],
  ])('AC-5.5 un mensaje %s deshabilita Enviar sin mostrar error y Enter no envía', async (_, text) => {
    await renderReadyApp()
    const composer = getComposer()
    await setFieldValue(composer, text)
    expect(getSendButton().disabled).toBe(true)
    expect(queryAllByText(COPY['composer.tooLong'])).toHaveLength(0)
    expect([...document.querySelectorAll('[role="alert"]')].filter((alert) => textOf(alert) !== '')).toHaveLength(0)
    await pressKey(composer, 'Enter')
    await settle()
    expect(messagePosts(api)).toHaveLength(0)
  })

  it.each([
    ['1 carácter', 'a', 1],
    ['1000 caracteres', 'a'.repeat(1000), 1000],
    ['1000 caracteres con espacios en los extremos', `   ${'a'.repeat(1000)} \n`, 1000],
    ['1000 emojis (puntos de código)', '😀'.repeat(1000), 1000],
    ['texto con espacios internos', '  hola  mundo  ', 11],
  ])('AC-5.5 un mensaje de %s es válido y el contador cuenta puntos de código sin los extremos', async (_, text, count) => {
    await renderReadyApp()
    await setFieldValue(getComposer(), text)
    expect(getSendButton().disabled).toBe(false)
    expect(queryAllByText(fill(COPY['composer.counter'], count))).toHaveLength(1)
    expect(queryAllByText(COPY['composer.tooLong'])).toHaveLength(0)
  })

  it.each([
    ['1001 caracteres', 'a'.repeat(1001), 1001],
    ['1001 emojis', '😀'.repeat(1001), 1001],
    ['1001 caracteres con espacios en los extremos', `  ${'b'.repeat(1001)}  `, 1001],
  ])('AC-5.5 un mensaje de %s muestra composer.tooLong en role=alert, deshabilita Enviar y no corta el texto', async (_, text, count) => {
    await renderReadyApp()
    const composer = getComposer()
    await setFieldValue(composer, text)
    const message = getByText(COPY['composer.tooLong'])
    expect(closestAlert(message)).not.toBeNull()
    expect(getSendButton().disabled).toBe(true)
    expect(composer.value).toBe(text)
    expect(queryAllByText(fill(COPY['composer.counter'], count))).toHaveLength(1)
    await pressKey(composer, 'Enter')
    await settle()
    expect(messagePosts(api)).toHaveLength(0)
  })

  it('AC-5.5 al volver a un largo válido desaparece composer.tooLong', async () => {
    await renderReadyApp()
    const composer = getComposer()
    await setFieldValue(composer, 'a'.repeat(1001))
    expect(queryAllByText(COPY['composer.tooLong'])).toHaveLength(1)
    await setFieldValue(composer, 'a'.repeat(1000))
    expect(queryAllByText(COPY['composer.tooLong'])).toHaveLength(0)
    expect(getSendButton().disabled).toBe(false)
  })

  it('AC-5.5 Enter envía el texto tal cual como JSON {"content": texto}', async () => {
    await renderReadyApp()
    const composer = getComposer()
    const text = '  ¿Cómo pido vacaciones?\nGracias  '
    await setFieldValue(composer, text)
    const event = await pressKey(composer, 'Enter')
    await waitFor(() => {
      expect(messagePosts(api)).toHaveLength(1)
    })
    expect(event.defaultPrevented).toBe(true)
    const post = messagePosts(api)[0]
    expect(post.json).toEqual({ content: text })
    expect(post.headers.get('content-type') ?? '').toContain('application/json')
  })

  it('AC-5.5 Shift+Enter no envía', async () => {
    await renderReadyApp()
    const composer = getComposer()
    await setFieldValue(composer, 'hola')
    const event = await pressKey(composer, 'Enter', { shiftKey: true })
    await settle()
    expect(messagePosts(api)).toHaveLength(0)
    expect(event.defaultPrevented).toBe(false)
  })

  it('AC-5.5 el botón Enviar envía el texto tal cual', async () => {
    await renderReadyApp()
    await setFieldValue(getComposer(), ' hola ')
    await click(getSendButton())
    await waitFor(() => {
      expect(messagePosts(api)).toHaveLength(1)
    })
    expect(messagePosts(api)[0].json).toEqual({ content: ' hola ' })
  })

  it('AC-5.5 no hay botones de Enviar duplicados', async () => {
    await renderReadyApp()
    expect(queryAllButtons(COPY['composer.send'])).toHaveLength(1)
  })
})
