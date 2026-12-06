import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { describeStage } from './test/stage.js'
import { COPY, fill } from './test/microcopy.js'
import {
  FALLBACK_ANSWER,
  PAYSLIP_ANSWER,
  SOURCES_ONE,
  SOURCES_TWO,
  VACATION_ANSWER,
  deferred,
  jsonResponse,
} from './test/fakeApi.js'
import {
  click,
  getButton,
  normalizeText,
  queryAllButtons,
  queryAllByExactContent,
  queryAllByText,
  textOf,
  waitFor,
} from './test/dom.js'
import {
  assistantMessages,
  installFakeApi,
  renderReadyApp,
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

function savedConversation(id, assistant, user = {}) {
  return jsonResponse({
    id,
    created_at: '2026-01-01T12:00:00Z',
    messages: [
      {
        id: '00000000-0000-4000-8000-0000000000u1',
        role: 'user',
        content: 'Pregunta de prueba',
        sources: null,
        created_at: '2026-01-01T12:00:01Z',
        feedback: null,
        ...user,
      },
      {
        id: '00000000-0000-4000-8000-0000000000a1',
        role: 'assistant',
        content: 'Respuesta de prueba',
        sources: [],
        created_at: '2026-01-01T12:00:02Z',
        feedback: null,
        ...assistant,
      },
    ],
  })
}

async function exchangeWithSaved(assistant, user) {
  await renderReadyApp()
  const id = api.lastConversationId()
  api.queue('GET /api/conversations/:id', () => savedConversation(id, assistant, user))
  await sendAndWait(api, 'Pregunta de prueba')
  await waitFor(() => {
    expect(userMessages()).toHaveLength(1)
    expect(assistantMessages()).toHaveLength(1)
  })
}

function sourceCard(article, source) {
  const titles = queryAllByText(source.title, article)
  expect(titles, source.title).toHaveLength(1)
  let card = titles[0]
  while (card !== article && !(textOf(card).includes(source.excerpt) && queryAllByText(COPY['sources.badge'], card).length > 0)) {
    card = card.parentElement
  }
  expect(card, source.title).not.toBe(article)
  return card
}

function liveRegions() {
  return [...document.querySelectorAll('[role="status"]')]
}

function sourceFiles(directory) {
  const files = []
  for (const name of readdirSync(directory)) {
    const path = join(directory, name)
    if (statSync(path).isDirectory()) {
      if (name !== 'test') {
        files.push(...sourceFiles(path))
      }
    } else if (/\.(jsx?|css)$/.test(name) && !/\.test\./.test(name)) {
      files.push(path)
    }
  }
  return files
}

describeStage(5, 'AC-5.8 mensajes', () => {
  it('AC-5.8 cada mensaje lleva su rótulo de texto: Vos y Workday Helper', async () => {
    await renderReadyApp()
    await sendAndWait(api, '¿Cómo pido vacaciones?')
    await waitFor(() => {
      expect(userMessages()).toHaveLength(1)
      expect(assistantMessages()).toHaveLength(1)
    })
    expect(queryAllByText(COPY['message.userLabel'], userMessages()[0])).toHaveLength(1)
    expect(queryAllByText(COPY['message.assistantLabel'], assistantMessages()[0])).toHaveLength(1)
    expect(queryAllByText('¿Cómo pido vacaciones?', userMessages()[0])).toHaveLength(1)
    expect(queryAllByExactContent(VACATION_ANSWER, assistantMessages()[0]).length).toBeGreaterThan(0)
  })

  it('AC-5.8 el contenido se muestra como texto plano: el HTML queda literal y se conservan los saltos de línea', async () => {
    const assistantContent = '<b>negrita</b> y <img src=x onerror=alert(1)>\nsegunda línea'
    const userContent = '<i>cursiva</i>\notra línea'
    await exchangeWithSaved({ content: assistantContent }, { content: userContent })
    const assistant = assistantMessages()[0]
    const user = userMessages()[0]
    expect(assistant.querySelector('b, img')).toBeNull()
    expect(user.querySelector('i')).toBeNull()
    expect(queryAllByExactContent(assistantContent, assistant).length).toBeGreaterThan(0)
    expect(queryAllByExactContent(userContent, user).length).toBeGreaterThan(0)
  })

  it('AC-5.8 los estilos declaran white-space: pre-wrap para el contenido', () => {
    const root = join(process.cwd(), 'src')
    const declared = sourceFiles(root).some((file) =>
      /white-?space['"]?\s*:\s*['"]?pre-wrap/i.test(readFileSync(file, 'utf8')),
    )
    expect(declared).toBe(true)
  })
})

describeStage(5, 'AC-5.9 fuentes', () => {
  it('AC-5.9 una respuesta con fuentes muestra la sección Fuentes con insignia, título y extracto por tarjeta', async () => {
    await renderReadyApp()
    await sendAndWait(api, '¿Cómo pido vacaciones?')
    const article = await waitFor(() => {
      expect(assistantMessages()).toHaveLength(1)
      return assistantMessages()[0]
    })
    const headings = queryAllByText(COPY['sources.heading'], article)
    expect(headings).toHaveLength(1)
    expect(headings[0].tagName).toMatch(/^H[2-6]$/)
    expect(queryAllByText(COPY['sources.badge'], article)).toHaveLength(SOURCES_TWO.length)
    const cards = SOURCES_TWO.map((source) => sourceCard(article, source))
    expect(cards[0]).not.toBe(cards[1])
    expect(cards[0].contains(cards[1])).toBe(false)
    expect(cards[1].contains(cards[0])).toBe(false)
  })

  it('AC-5.9 una sola fuente también se muestra con su insignia', async () => {
    await renderReadyApp()
    await sendAndWait(api, '¿Dónde veo mi recibo?')
    const article = await waitFor(() => {
      expect(assistantMessages()).toHaveLength(1)
      return assistantMessages()[0]
    })
    expect(queryAllByExactContent(PAYSLIP_ANSWER, article).length).toBeGreaterThan(0)
    expect(queryAllByText(COPY['sources.heading'], article)).toHaveLength(1)
    expect(queryAllByText(COPY['sources.badge'], article)).toHaveLength(1)
    sourceCard(article, SOURCES_ONE[0])
  })

  it('AC-5.9 las fuentes no tienen ningún enlace', async () => {
    await renderReadyApp()
    await sendAndWait(api, '¿Cómo pido vacaciones?')
    await waitFor(() => {
      expect(queryAllByText(COPY['sources.badge']).length).toBeGreaterThan(0)
    })
    expect(document.querySelectorAll('a')).toHaveLength(0)
    expect(document.querySelectorAll('[href], [role="link"]')).toHaveLength(0)
  })

  it('AC-5.9 si la lista de fuentes está vacía no hay sección de fuentes', async () => {
    await renderReadyApp()
    await sendAndWait(api, 'Hola')
    const article = await waitFor(() => {
      expect(assistantMessages()).toHaveLength(1)
      return assistantMessages()[0]
    })
    expect(queryAllByExactContent(FALLBACK_ANSWER, article).length).toBeGreaterThan(0)
    expect(queryAllByText(COPY['sources.heading'])).toHaveLength(0)
    expect(queryAllByText(COPY['sources.badge'])).toHaveLength(0)
  })

  it('AC-5.9 el mensaje del usuario no tiene sección de fuentes', async () => {
    await renderReadyApp()
    await sendAndWait(api, '¿Cómo pido vacaciones?')
    await waitFor(() => {
      expect(userMessages()).toHaveLength(1)
    })
    expect(queryAllByText(COPY['sources.heading'], userMessages()[0])).toHaveLength(0)
  })
})

describeStage(5, 'AC-5.10 controles de feedback (visual)', () => {
  it('AC-5.10 la respuesta del asistente muestra feedback.prompt y dos botones deshabilitados con aria-pressed="false"', async () => {
    await exchangeWithSaved({ feedback: null })
    const article = assistantMessages()[0]
    expect(queryAllByText(COPY['feedback.prompt'], article)).toHaveLength(1)
    const positive = getButton(COPY['feedback.positive'], article)
    const negative = getButton(COPY['feedback.negative'], article)
    expect(positive.tagName).toBe('BUTTON')
    expect(negative.tagName).toBe('BUTTON')
    expect(positive.getAttribute('aria-pressed')).toBe('false')
    expect(negative.getAttribute('aria-pressed')).toBe('false')
    expect(positive.disabled).toBe(true)
    expect(negative.disabled).toBe(true)
  })

  it.each([
    ['positive', 'true', 'false'],
    ['negative', 'false', 'true'],
  ])('AC-5.10 con feedback guardado %s aria-pressed lo refleja', async (rating, positivePressed, negativePressed) => {
    await exchangeWithSaved({ feedback: { rating, comment: null } })
    const article = assistantMessages()[0]
    expect(getButton(COPY['feedback.positive'], article).getAttribute('aria-pressed')).toBe(positivePressed)
    expect(getButton(COPY['feedback.negative'], article).getAttribute('aria-pressed')).toBe(negativePressed)
  })

  it('AC-5.10 el mensaje del usuario no tiene controles de feedback', async () => {
    await exchangeWithSaved({})
    const user = userMessages()[0]
    expect(queryAllByText(COPY['feedback.prompt'], user)).toHaveLength(0)
    expect(queryAllButtons(COPY['feedback.positive'], user)).toHaveLength(0)
    expect(queryAllButtons(COPY['feedback.negative'], user)).toHaveLength(0)
    expect(queryAllButtons(COPY['feedback.positive'])).toHaveLength(1)
  })

  it('AC-5.10 la burbuja en espera no tiene controles de feedback', async () => {
    const pending = deferred()
    api.queue('POST /api/conversations/:id/messages', () => pending.promise)
    await renderReadyApp()
    await typeAndSend('hola')
    await waitFor(() => {
      expect(queryAllByText(COPY['status.waiting'])).toHaveLength(1)
    })
    expect(queryAllByText(COPY['feedback.prompt'])).toHaveLength(0)
    expect(queryAllButtons(COPY['feedback.positive'])).toHaveLength(0)
  })

  it('AC-5.10 en esta etapa no se hace ningún PUT de feedback', async () => {
    await exchangeWithSaved({ feedback: null })
    const article = assistantMessages()[0]
    await click(getButton(COPY['feedback.positive'], article))
    await click(getButton(COPY['feedback.negative'], article))
    expect(api.callsTo('PUT /api/messages/:id/feedback')).toHaveLength(0)
  })
})

describeStage(5, 'AC-5.11 región de anuncios', () => {
  it('AC-5.11 hay una única región role=status con aria-live="polite", vacía al inicio', async () => {
    await renderReadyApp()
    const regions = liveRegions()
    expect(regions).toHaveLength(1)
    expect(regions[0].getAttribute('aria-live')).toBe('polite')
    expect(regions[0].closest('[aria-hidden="true"]')).toBeNull()
    expect(textOf(regions[0])).toBe('')
  })

  it('AC-5.11 al completar un envío anuncia a11y.responseDone, el contenido y la cantidad de fuentes', async () => {
    await renderReadyApp()
    await sendAndWait(api, '¿Cómo pido vacaciones?')
    const text = await waitFor(() => {
      const value = textOf(liveRegions()[0])
      expect(value).toContain(COPY['a11y.responseDone'])
      return value
    })
    const done = text.indexOf(COPY['a11y.responseDone'])
    const content = text.indexOf(normalizeText(VACATION_ANSWER))
    const count = text.indexOf(fill(COPY['a11y.sourcesCount'], SOURCES_TWO.length))
    expect(content).toBeGreaterThan(done)
    expect(count).toBeGreaterThan(content)
  })

  it('AC-5.11 con una sola fuente usa a11y.sourcesCountOne', async () => {
    await renderReadyApp()
    await sendAndWait(api, '¿Dónde veo mi recibo?')
    const text = await waitFor(() => {
      const value = textOf(liveRegions()[0])
      expect(value).toContain(COPY['a11y.responseDone'])
      return value
    })
    expect(text).toContain(PAYSLIP_ANSWER)
    expect(text).toContain(COPY['a11y.sourcesCountOne'])
    expect(text).not.toContain(fill(COPY['a11y.sourcesCount'], 1))
  })

  it('AC-5.11 sin fuentes no menciona fuentes', async () => {
    await renderReadyApp()
    await sendAndWait(api, 'Hola')
    const text = await waitFor(() => {
      const value = textOf(liveRegions()[0])
      expect(value).toContain(COPY['a11y.responseDone'])
      return value
    })
    expect(text).toContain(FALLBACK_ANSWER)
    expect(text).not.toContain('Incluye')
  })

  it('AC-5.11 no anuncia nada mientras se espera la respuesta', async () => {
    const pending = deferred()
    api.queue('POST /api/conversations/:id/messages', () => pending.promise)
    await renderReadyApp()
    await typeAndSend('hola')
    await waitFor(() => {
      expect(queryAllByText(COPY['status.waiting'])).toHaveLength(1)
    })
    expect(liveRegions()).toHaveLength(1)
    expect(textOf(liveRegions()[0])).not.toContain(COPY['a11y.responseDone'])
  })
})
