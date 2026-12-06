import { act } from 'react'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { describeStage } from './test/stage.js'
import { COPY, fill } from './test/microcopy.js'
import { chunkBytes, encodeUtf8, multibyteSplits, sseBody, twoPartSplits } from './test/sse.js'
import { CAPABILITIES, SOURCES_ONE, SOURCES_TWO, VACATION_ANSWER, jsonResponse, sseResponse } from './test/fakeApi.js'
import {
  getButton,
  getByText,
  normalizeText,
  queryAllButtons,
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
import {
  ASSISTANT_ID,
  QUESTION,
  USER_ID,
  busyRegion,
  countExactInMessages,
  doneEvent,
  expectExactText,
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

const FRAGMENT_TOKENS = ['Paso uno: pedí días. ', 'Paso dos: ñandú 😀.\n', 'Fin ¿listo?']
const FRAGMENT_TEXT = FRAGMENT_TOKENS.join('')
const FRAGMENT_BODY = sseBody([
  ['meta', { user_message_id: USER_ID, assistant_message_id: ASSISTANT_ID }],
  ...FRAGMENT_TOKENS.map((text) => ['token', { text }]),
  ['sources', SOURCES_ONE],
  ['done', { assistant_message_id: ASSISTANT_ID }],
])
const FRAGMENT_BYTES = encodeUtf8(FRAGMENT_BODY)

function boundaryCuts(bytes) {
  const cuts = new Set()
  for (let index = 0; index < bytes.length - 1; index += 1) {
    if (bytes[index] === 10 && bytes[index + 1] === 10) {
      for (const cut of [index, index + 1, index + 2]) {
        if (cut > 0 && cut < bytes.length) {
          cuts.add(cut)
        }
      }
    }
  }
  for (let cut = 1; cut < bytes.length; cut += 29) {
    cuts.add(cut)
  }
  return [...cuts].sort((a, b) => a - b)
}

const SAMPLE_CUTS = boundaryCuts(FRAGMENT_BYTES)
const SAMPLE_SPLITS = twoPartSplits(FRAGMENT_BYTES).filter(([head]) => SAMPLE_CUTS.includes(head.length))

const MULTIBYTE_TEXT = '¿Año ñ á 😀?'
const MULTIBYTE_BODY = sseBody([
  ['meta', { user_message_id: USER_ID, assistant_message_id: ASSISTANT_ID }],
  ['token', { text: MULTIBYTE_TEXT }],
  ['sources', []],
  ['done', { assistant_message_id: ASSISTANT_ID }],
])
const MULTIBYTE_SPLITS = multibyteSplits(MULTIBYTE_BODY).map((split) => [split[0].length, split])

async function expectFragmentedExchange() {
  await waitForCompletion(api)
  const article = lastAssistant()
  expectExactText(article, FRAGMENT_TEXT)
  expect(queryAllByText(COPY['sources.badge'], article)).toHaveLength(1)
  expect(queryAllByText(SOURCES_ONE[0].title, article)).toHaveLength(1)
  expect(document.body.textContent).not.toContain('�')
  expect(messagePosts(api)).toHaveLength(1)
  expect(conversationGets(api)).toHaveLength(0)
}

describeStage(6, 'AC-6.2 envío y espera durante el stream', () => {
  it('AC-6.2 hace un solo POST con el texto tal cual y le pasa a fetch un AbortSignal sin abortar', async () => {
    await startStreaming(api, '  ¿Cómo pido vacaciones?  ')
    await settle()
    expect(messagePosts(api)).toHaveLength(1)
    expect(messagePosts(api)[0].json).toEqual({ content: '  ¿Cómo pido vacaciones?  ' })
    const signal = postSignal(api)
    expect(signal).toBeInstanceOf(AbortSignal)
    expect(signal.aborted).toBe(false)
  })

  it('AC-6.2 antes del primer token se ven el mensaje del usuario y la burbuja con status.waiting oculta para lectores', async () => {
    const stream = await startStreaming(api)
    for (const step of [null, metaEvent()]) {
      if (step) {
        await push(stream, step)
      }
      expect(userMessages()).toHaveLength(1)
      expect(queryAllByText(QUESTION, userMessages()[0])).toHaveLength(1)
      expect(assistantMessages()).toHaveLength(1)
      const waiting = getByText(COPY['status.waiting'], lastAssistant())
      expect(waiting.closest('[aria-hidden="true"]')).not.toBeNull()
      expect(queryAllByText(COPY['status.streaming'])).toHaveLength(0)
    }
  })

  it('AC-6.2 mientras dura el stream Enviar, Enter y los ejemplos están bloqueados, el área sigue editable y la lista tiene aria-busy', async () => {
    await renderReadyAppWithWelcome(CAPABILITIES.examples)
    const stream = await sendWithControlledStream(api)
    await push(stream, metaEvent(), tokenEvent('Texto parcial'))
    await waitForAssistantText('Texto parcial')
    expect(busyRegion()).not.toBeNull()
    expect(busyRegion().contains(userMessages()[0])).toBe(true)
    expect(busyRegion().contains(lastAssistant())).toBe(true)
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
    await typeAndSend('Próxima pregunta')
    await settle()
    expect(messagePosts(api)).toHaveLength(1)
    expect(document.activeElement).toBe(getComposer())
  })

  it('AC-6.2 al recibir meta vacía el área si conserva el texto enviado y no hace ningún GET', async () => {
    const stream = await startStreaming(api)
    await settle()
    expect(getComposer().value).toBe(QUESTION)
    await push(stream, metaEvent())
    await waitFor(() => {
      expect(getComposer().value).toBe('')
    })
    expect(document.activeElement).toBe(getComposer())
    await settle()
    expect(conversationGets(api)).toHaveLength(0)
  })

  it('AC-6.2 si el texto se editó antes de meta, meta lo conserva', async () => {
    const stream = await startStreaming(api)
    await setFieldValue(getComposer(), 'Texto nuevo')
    await push(stream, metaEvent(), tokenEvent('Algo'))
    await waitForAssistantText('Algo')
    expect(getComposer().value).toBe('Texto nuevo')
  })
})

describeStage(6, 'AC-6.3 render progresivo y fuentes', () => {
  it('AC-6.3 el texto del asistente crece con cada token y se ve status.streaming oculto para lectores', async () => {
    const stream = await startStreaming(api)
    await push(stream, metaEvent(), tokenEvent('Primer'))
    const first = await waitForAssistantText('Primer')
    expect(exactTextIn(lastAssistant(), 'Primer tramo')).toHaveLength(0)
    expect(queryAllByText(COPY['status.waiting'])).toHaveLength(0)
    const streaming = getByText(COPY['status.streaming'], lastAssistant())
    expect(streaming.closest('[aria-hidden="true"]')).not.toBeNull()
    expect(first.closest('[aria-hidden="true"]')).toBeNull()
    await push(stream, tokenEvent(' tramo'))
    await waitForAssistantText('Primer tramo')
    await push(stream, tokenEvent('\ny segunda línea'))
    await waitForAssistantText('Primer tramo\ny segunda línea')
    expect(queryAllByText(COPY['status.streaming'], lastAssistant())).toHaveLength(1)
    expect(busyRegion()).not.toBeNull()
  })

  it('AC-6.3 un token repartido en varios chunks se muestra recién cuando el evento está completo', async () => {
    const stream = await startStreaming(api)
    const token = tokenEvent('Completo')
    await push(stream, metaEvent(), tokenEvent('Uno '), token.slice(0, 20))
    await waitForAssistantText('Uno ')
    await settle()
    expect(exactTextIn(lastAssistant(), 'Uno Completo')).toHaveLength(0)
    await push(stream, token.slice(20))
    await waitForAssistantText('Uno Completo')
  })

  it('AC-6.3 el contenedor del texto no es una región live y la región role=status no recibe los tokens', async () => {
    const stream = await startStreaming(api)
    await push(stream, metaEvent(), tokenEvent('Texto que no se anuncia'))
    const text = await waitForAssistantText('Texto que no se anuncia')
    expect(text.closest('[aria-live], [role="status"], [role="log"], [role="alert"]')).toBeNull()
    expect(liveText()).not.toContain('Texto que no se anuncia')
    expect(liveText()).not.toContain(COPY['a11y.responseDone'])
  })

  it('AC-6.3 no muestra fuentes durante el streaming y aparecen al recibir sources con la insignia y sin enlaces', async () => {
    const stream = await startStreaming(api)
    await push(stream, metaEvent(), tokenEvent('Respuesta con fuentes'))
    await waitForAssistantText('Respuesta con fuentes')
    await settle()
    expect(queryAllByText(COPY['sources.heading'])).toHaveLength(0)
    expect(queryAllByText(COPY['sources.badge'])).toHaveLength(0)
    expect(queryAllByText(SOURCES_TWO[0].title)).toHaveLength(0)
    await push(stream, sourcesEvent(SOURCES_TWO))
    const article = lastAssistant()
    await waitFor(() => {
      expect(queryAllByText(COPY['sources.badge'], article)).toHaveLength(SOURCES_TWO.length)
    })
    const headings = queryAllByText(COPY['sources.heading'], article)
    expect(headings).toHaveLength(1)
    expect(headings[0].tagName).toMatch(/^H[2-6]$/)
    for (const source of SOURCES_TWO) {
      expect(queryAllByText(source.title, article)).toHaveLength(1)
      expect(queryAllByText(source.excerpt, article)).toHaveLength(1)
    }
    expect(document.querySelectorAll('a, [href], [role="link"]')).toHaveLength(0)
  })

  it('AC-6.3 con sources vacío no hay sección de fuentes', async () => {
    const stream = await startStreaming(api)
    await push(stream, metaEvent(), tokenEvent('Respuesta de respaldo'), sourcesEvent([]), doneEvent())
    await waitForCompletion(api)
    expectExactText(lastAssistant(), 'Respuesta de respaldo')
    expect(queryAllByText(COPY['sources.heading'])).toHaveLength(0)
    expect(queryAllByText(COPY['sources.badge'])).toHaveLength(0)
  })

  it.each(MULTIBYTE_SPLITS)('AC-6.3 un carácter UTF-8 cortado en el byte %i se muestra completo y sin caracteres de reemplazo', async (_, [head, tail]) => {
    const stream = await startStreaming(api)
    await push(stream, head)
    await settle()
    expect(document.body.textContent).not.toContain('�')
    await push(stream, tail)
    stream.close()
    await waitForCompletion(api)
    expectExactText(lastAssistant(), MULTIBYTE_TEXT)
    expect(document.body.textContent).not.toContain('�')
  })

  it('AC-6.3 chunks de 1 byte muestran la respuesta completa con sus fuentes', async () => {
    queueChunks(api, chunkBytes(FRAGMENT_BYTES, 1))
    await renderReadyApp()
    await typeAndSend(QUESTION)
    await expectFragmentedExchange()
  })

  it.each([2, 3, 7, 13, 64])('AC-6.3 chunks de %i bytes muestran la respuesta completa con sus fuentes', async (size) => {
    queueChunks(api, chunkBytes(FRAGMENT_BYTES, size))
    await renderReadyApp()
    await typeAndSend(QUESTION)
    await expectFragmentedExchange()
  })

  it.each(SAMPLE_SPLITS.map((split) => [split[0].length, split]))('AC-6.3 el cuerpo cortado en dos partes en el byte %i muestra la respuesta completa', async (_, split) => {
    queueChunks(api, split)
    await renderReadyApp()
    await typeAndSend(QUESTION)
    await expectFragmentedExchange()
  })

  it('AC-6.3 varios eventos en un mismo chunk se muestran todos', async () => {
    const stream = await startStreaming(api)
    await push(stream, metaEvent() + tokenEvent('Uno ') + tokenEvent('dos ') + tokenEvent('tres'))
    await waitForAssistantText('Uno dos tres')
    await push(stream, sourcesEvent(SOURCES_ONE) + doneEvent())
    await waitForCompletion(api)
    expectExactText(lastAssistant(), 'Uno dos tres')
    expect(queryAllByText(COPY['sources.badge'], lastAssistant())).toHaveLength(1)
  })
})

describeStage(6, 'AC-6.4 respuesta completa al recibir done', () => {
  it('AC-6.4 hasta done no hay controles de feedback; con done desaparece status.streaming y aparecen deshabilitados', async () => {
    const stream = await startStreaming(api)
    await push(stream, metaEvent(), tokenEvent('Respuesta final'), sourcesEvent(SOURCES_ONE))
    await waitFor(() => {
      expect(queryAllByText(COPY['sources.badge'], lastAssistant())).toHaveLength(1)
    })
    expect(queryAllByText(COPY['feedback.prompt'])).toHaveLength(0)
    expect(queryAllButtons(COPY['feedback.positive'])).toHaveLength(0)
    await push(stream, doneEvent())
    await waitForCompletion(api)
    const article = lastAssistant()
    expectExactText(article, 'Respuesta final')
    expect(queryAllByText(COPY['status.streaming'])).toHaveLength(0)
    expect(queryAllByText(COPY['message.incomplete'])).toHaveLength(0)
    const positive = getButton(COPY['feedback.positive'], article)
    const negative = getButton(COPY['feedback.negative'], article)
    expect(positive.disabled).toBe(true)
    expect(negative.disabled).toBe(true)
    expect(positive.getAttribute('aria-pressed')).toBe('false')
    expect(negative.getAttribute('aria-pressed')).toBe('false')
  })

  it('AC-6.4 anuncia a11y.responseDone, el contenido completo y la cantidad de fuentes solo al recibir done', async () => {
    const stream = await startStreaming(api)
    await push(stream, metaEvent(), tokenEvent('Primera parte. '), tokenEvent('Segunda parte.'), sourcesEvent(SOURCES_TWO))
    await waitFor(() => {
      expect(queryAllByText(COPY['sources.badge'], lastAssistant())).toHaveLength(2)
    })
    expect(liveText()).not.toContain(COPY['a11y.responseDone'])
    await push(stream, doneEvent())
    const text = await waitFor(() => {
      const value = liveText()
      expect(value).toContain(COPY['a11y.responseDone'])
      return value
    })
    const done = text.indexOf(COPY['a11y.responseDone'])
    const content = text.indexOf('Primera parte. Segunda parte.')
    const count = text.indexOf(fill(COPY['a11y.sourcesCount'], 2))
    expect(content).toBeGreaterThan(done)
    expect(count).toBeGreaterThan(content)
  })

  it('AC-6.4 con done libera el envío, quita aria-busy, deja el foco en el área y no hace GET', async () => {
    await renderReadyAppWithWelcome(CAPABILITIES.examples)
    const stream = await sendWithControlledStream(api)
    await push(stream, metaEvent(), tokenEvent('Listo'), sourcesEvent([]), doneEvent())
    await waitForCompletion(api)
    expect(busyRegion()).toBeNull()
    expect(document.activeElement).toBe(getComposer())
    for (const example of CAPABILITIES.examples) {
      expect(getButton(example).disabled, example).toBe(false)
    }
    await setFieldValue(getComposer(), 'otra pregunta')
    expect(getSendButton().disabled).toBe(false)
    await settle()
    expect(conversationGets(api)).toHaveLength(0)
  })

  it('AC-6.4 la respuesta se muestra desde el stream y no desde un GET', async () => {
    await renderReadyApp()
    const id = api.lastConversationId()
    api.queue('POST /api/conversations/:id/messages', () =>
      sseResponse([
        ['meta', { user_message_id: USER_ID, assistant_message_id: ASSISTANT_ID }],
        ['token', { text: 'TEXTO-DEL-STREAM' }],
        ['sources', []],
        ['done', { assistant_message_id: ASSISTANT_ID }],
      ]),
    )
    api.queue('GET /api/conversations/:id', () =>
      jsonResponse({
        id,
        created_at: '2026-01-01T12:00:00Z',
        messages: [
          { id: USER_ID, role: 'user', content: 'TEXTO-DEL-GET', sources: null, created_at: '2026-01-01T12:00:01Z', feedback: null },
          { id: ASSISTANT_ID, role: 'assistant', content: 'TEXTO-DEL-GET', sources: [], created_at: '2026-01-01T12:00:02Z', feedback: null },
        ],
      }),
    )
    await typeAndSend(QUESTION)
    await waitForCompletion(api)
    await settle()
    expectExactText(lastAssistant(), 'TEXTO-DEL-STREAM')
    expect(document.body.textContent).not.toContain('TEXTO-DEL-GET')
    expect(conversationGets(api)).toHaveLength(0)
  })

  it('AC-6.4 una respuesta del API falso completa el intercambio con sus fuentes y sin GET', async () => {
    await renderReadyApp()
    await typeAndSend('¿Cómo pido vacaciones?')
    await waitForCompletion(api)
    const article = lastAssistant()
    expectExactText(article, VACATION_ANSWER)
    expect(queryAllByText(COPY['sources.badge'], article)).toHaveLength(SOURCES_TWO.length)
    expect(normalizeText(liveText())).toContain(normalizeText(VACATION_ANSWER))
    expect(conversationGets(api)).toHaveLength(0)
  })
})

describeStage(6, 'AC-6.10 sin duplicados', () => {
  it('AC-6.10 tras done cada mensaje aparece una sola vez', async () => {
    const stream = await startStreaming(api)
    await push(stream, metaEvent(), tokenEvent('Respuesta única'), sourcesEvent([]), doneEvent())
    await waitForCompletion(api)
    await settle()
    expect(messageArticles()).toHaveLength(2)
    expect(userMessages()).toHaveLength(1)
    expect(assistantMessages()).toHaveLength(1)
    expect(countExactInMessages(QUESTION)).toBe(1)
    expect(countExactInMessages('Respuesta única')).toBe(1)
  })

  it('AC-6.10 un doble Enter hace un solo POST', async () => {
    await renderReadyApp()
    const composer = getComposer()
    await setFieldValue(composer, QUESTION)
    await act(async () => {
      composer.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
      composer.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    })
    await waitForCompletion(api)
    await settle()
    expect(messagePosts(api)).toHaveLength(1)
    expect(userMessages()).toHaveLength(1)
    expect(assistantMessages()).toHaveLength(1)
  })

  it('AC-6.10 un doble clic en Enviar hace un solo POST', async () => {
    await renderReadyApp()
    await setFieldValue(getComposer(), QUESTION)
    const send = getSendButton()
    await act(async () => {
      send.click()
      send.click()
    })
    await waitForCompletion(api)
    await settle()
    expect(messagePosts(api)).toHaveLength(1)
    expect(userMessages()).toHaveLength(1)
    expect(assistantMessages()).toHaveLength(1)
  })

  it('AC-6.10 eventos extra después de done no duplican ni agregan texto', async () => {
    const stream = await startStreaming(api)
    await push(
      stream,
      metaEvent(),
      tokenEvent('Una sola vez'),
      sourcesEvent([]),
      doneEvent(),
      tokenEvent(' EXTRA'),
      sourcesEvent(SOURCES_ONE),
      doneEvent(),
    )
    stream.close()
    await waitFor(() => {
      expect(busyRegion()).toBeNull()
      expect(queryAllByText(COPY['status.streaming'])).toHaveLength(0)
    })
    await settle()
    expect(countExactInMessages('Una sola vez')).toBe(1)
    expect(document.body.textContent).not.toContain('EXTRA')
    expect(queryAllByText(COPY['sources.badge'])).toHaveLength(0)
    expect(messageArticles()).toHaveLength(2)
    expect(messagePosts(api)).toHaveLength(1)
  })

  it('AC-6.10 dos intercambios seguidos muestran cuatro mensajes en orden, cada uno una vez', async () => {
    await renderReadyApp()
    await sendAndWait(api, '¿Cómo pido vacaciones?')
    await sendAndWait(api, '¿Dónde veo mi recibo?')
    await waitFor(() => {
      expect(messageArticles()).toHaveLength(4)
    })
    const articles = messageArticles()
    expect(userMessages()).toEqual([articles[0], articles[2]])
    expect(assistantMessages()).toEqual([articles[1], articles[3]])
    expect(countExactInMessages('¿Cómo pido vacaciones?')).toBe(1)
    expect(countExactInMessages('¿Dónde veo mi recibo?')).toBe(1)
    expect(countExactInMessages(VACATION_ANSWER)).toBe(1)
    expect(messagePosts(api)).toHaveLength(2)
    expect(conversationGets(api)).toHaveLength(0)
  })
})
