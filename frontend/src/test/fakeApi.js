import { vi } from 'vitest'
import { sseBody, streamFromChunks } from './sse.js'

export const CAPABILITIES = {
  capabilities: ['Capacidad de prueba uno', 'Capacidad de prueba dos'],
  limitations: ['Limitación de prueba uno', 'Limitación de prueba dos', 'Limitación de prueba tres'],
  examples: ['¿Cómo pido vacaciones?', '¿Dónde veo mi recibo?'],
  disclaimer: 'Descargo de prueba: las respuestas son simuladas.',
}

export const SOURCES_TWO = [
  {
    title: 'Guía de prueba de vacaciones (Ejemplo ficticio)',
    url: null,
    excerpt: 'Extracto de prueba sobre cómo pedir vacaciones.',
    is_example: true,
  },
  {
    title: 'Política de prueba de licencia anual (Ejemplo ficticio)',
    url: null,
    excerpt: 'Extracto de prueba sobre la anticipación del pedido.',
    is_example: true,
  },
]

export const SOURCES_ONE = [
  {
    title: 'Guía de prueba de recibos (Ejemplo ficticio)',
    url: null,
    excerpt: 'Extracto de prueba sobre la descarga del recibo.',
    is_example: true,
  },
]

export const VACATION_ANSWER = 'Respuesta de prueba sobre vacaciones.\nSegundo paso de prueba.'
export const PAYSLIP_ANSWER = 'Respuesta de prueba sobre el recibo.'
export const FALLBACK_ANSWER = 'Respuesta de respaldo de prueba.'

export const ROUTES = [
  ['GET /api/capabilities', 'GET', /^\/api\/capabilities$/],
  ['POST /api/conversations', 'POST', /^\/api\/conversations$/],
  ['GET /api/conversations/:id', 'GET', /^\/api\/conversations\/([^/]+)$/],
  ['POST /api/conversations/:id/messages', 'POST', /^\/api\/conversations\/([^/]+)\/messages$/],
  ['PUT /api/messages/:id/feedback', 'PUT', /^\/api\/messages\/([^/]+)\/feedback$/],
]

export function simulateAnswer(content) {
  const text = content.toLowerCase()
  if (text.includes('vacaciones')) {
    return { text: VACATION_ANSWER, sources: SOURCES_TWO }
  }
  if (text.includes('recibo')) {
    return { text: PAYSLIP_ANSWER, sources: SOURCES_ONE }
  }
  return { text: FALLBACK_ANSWER, sources: [] }
}

export function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

export function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

export function streamResponse(chunks) {
  return new Response(streamFromChunks(chunks), {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  })
}

export function sseResponse(events) {
  return streamResponse([sseBody(events)])
}

export function networkError() {
  return Promise.reject(new TypeError('Failed to fetch'))
}

export function controlledStreamResponse() {
  const encoder = new TextEncoder()
  let controller
  let open = true
  const stream = new ReadableStream({
    start(value) {
      controller = value
    },
    cancel() {
      open = false
    },
  })
  return {
    response: new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }),
    push(chunk) {
      if (!open) {
        return
      }
      try {
        controller.enqueue(typeof chunk === 'string' ? encoder.encode(chunk) : chunk)
      } catch {
        open = false
      }
    },
    close() {
      if (!open) {
        return
      }
      open = false
      try {
        controller.close()
      } catch {
        open = false
      }
    },
    error(reason = new TypeError('corte de prueba')) {
      if (!open) {
        return
      }
      open = false
      try {
        controller.error(reason)
      } catch {
        open = false
      }
    },
  }
}

function abortError() {
  return new DOMException('The operation was aborted.', 'AbortError')
}

function raceAbort(promise, signal) {
  if (signal.aborted) {
    return Promise.reject(abortError())
  }
  return new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(abortError()), { once: true })
    promise.then(resolve, reject)
  })
}

function bindSignal(response, signal) {
  if (!response || !response.body) {
    return response
  }
  const reader = response.body.getReader()
  let finished = false
  const body = new ReadableStream({
    start(controller) {
      const onAbort = () => {
        if (finished) {
          return
        }
        finished = true
        controller.error(abortError())
        reader.cancel().catch(() => {})
      }
      if (signal.aborted) {
        onAbort()
      } else {
        signal.addEventListener('abort', onAbort, { once: true })
      }
    },
    async pull(controller) {
      try {
        const { done, value } = await reader.read()
        if (finished) {
          return
        }
        if (done) {
          finished = true
          controller.close()
        } else {
          controller.enqueue(value)
        }
      } catch (error) {
        if (!finished) {
          finished = true
          controller.error(error)
        }
      }
    },
    cancel(reason) {
      finished = true
      return reader.cancel(reason)
    },
  })
  return new Response(body, { status: response.status, headers: response.headers })
}

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

export function createFakeApi() {
  const conversations = new Map()
  const queues = new Map()
  const calls = []
  let counter = 0
  let clock = Date.UTC(2026, 0, 1, 12, 0, 0)

  function nextId() {
    counter += 1
    return `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`
  }

  function nextDate() {
    clock += 1000
    return new Date(clock).toISOString()
  }

  function tokensOf(text) {
    const parts = text.match(/\s*\S+\s*/g)
    return parts && parts.length > 0 ? parts : [text]
  }

  function persistExchange(call) {
    const conversation = conversations.get(call.param)
    if (!conversation) {
      return { response: jsonResponse({ detail: 'Not Found' }, 404) }
    }
    const content = call.json && typeof call.json.content === 'string' ? call.json.content.trim() : ''
    const length = [...content].length
    if (length < 1 || length > 1000) {
      return { response: jsonResponse({ detail: [{ msg: 'invalid' }] }, 422) }
    }
    const answer = simulateAnswer(content)
    const user = {
      id: nextId(),
      role: 'user',
      content,
      sources: null,
      created_at: nextDate(),
      feedback: null,
    }
    const assistant = {
      id: nextId(),
      role: 'assistant',
      content: answer.text,
      sources: clone(answer.sources),
      created_at: nextDate(),
      feedback: null,
    }
    conversation.messages.push(user, assistant)
    const events = [
      ['meta', { user_message_id: user.id, assistant_message_id: assistant.id }],
      ...tokensOf(answer.text).map((text) => ['token', { text }]),
      ['sources', clone(answer.sources)],
      ['done', { assistant_message_id: assistant.id }],
    ]
    return { response: null, events, user, assistant, conversation }
  }

  const defaults = {
    'GET /api/capabilities': () => jsonResponse(CAPABILITIES),
    'POST /api/conversations': () => {
      const conversation = { id: nextId(), created_at: nextDate(), messages: [] }
      conversations.set(conversation.id, conversation)
      return jsonResponse({ id: conversation.id, created_at: conversation.created_at }, 201)
    },
    'GET /api/conversations/:id': (call) => {
      const conversation = conversations.get(call.param)
      if (!conversation) {
        return jsonResponse({ detail: 'Not Found' }, 404)
      }
      return jsonResponse(clone(conversation))
    },
    'POST /api/conversations/:id/messages': (call) => {
      const exchange = persistExchange(call)
      return exchange.response ?? sseResponse(exchange.events)
    },
    'PUT /api/messages/:id/feedback': (call) => {
      let message = null
      for (const conversation of conversations.values()) {
        message = conversation.messages.find((item) => item.id === call.param) ?? null
        if (message) {
          break
        }
      }
      if (!message) {
        return jsonResponse({ detail: 'Not Found' }, 404)
      }
      const json = call.json ?? {}
      const rating = json.rating
      const comment = 'comment' in json ? json.comment : null
      const validComment = comment === null || (typeof comment === 'string' && [...comment].length <= 500)
      if (message.role !== 'assistant' || !['positive', 'negative'].includes(rating) || !validComment) {
        return jsonResponse({ detail: [{ msg: 'invalid' }] }, 422)
      }
      message.feedback = { rating, comment }
      return jsonResponse({ message_id: message.id, rating, comment, updated_at: nextDate() })
    },
  }

  const api = {
    calls,
    conversations,
    queue(route, handler) {
      if (!(route in defaults)) {
        throw new Error(`ruta desconocida: ${route}`)
      }
      if (!queues.has(route)) {
        queues.set(route, [])
      }
      queues.get(route).push(handler)
      return api
    },
    queueExchange(build) {
      return api.queue('POST /api/conversations/:id/messages', (call) => {
        const exchange = persistExchange(call)
        return exchange.response ?? build(exchange, call)
      })
    },
    callsTo(route) {
      return calls.filter((call) => call.route === route)
    },
    lastConversationId() {
      return [...conversations.keys()].at(-1)
    },
    byDefault(route, call) {
      return defaults[route](call)
    },
    seedConversation(exchanges = []) {
      const conversation = { id: nextId(), created_at: nextDate(), messages: [] }
      for (const item of exchanges) {
        const answer = simulateAnswer(item.question)
        conversation.messages.push(
          {
            id: nextId(),
            role: 'user',
            content: item.question,
            sources: null,
            created_at: nextDate(),
            feedback: null,
          },
          {
            id: nextId(),
            role: 'assistant',
            content: item.answer ?? answer.text,
            sources: clone(item.sources ?? answer.sources),
            created_at: nextDate(),
            feedback: item.feedback ?? null,
          },
        )
      }
      conversations.set(conversation.id, conversation)
      return conversation
    },
    feedbackPuts() {
      return calls.filter((call) => call.route === 'PUT /api/messages/:id/feedback')
    },
  }

  api.fetch = vi.fn(async (input, init = {}) => {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const inputMethod = typeof input === 'object' && input !== null && !(input instanceof URL) ? input.method : undefined
    const method = String(init.method ?? inputMethod ?? 'GET').toUpperCase()
    const path = new URL(raw, 'http://localhost').pathname
    const body = init.body === undefined || init.body === null ? null : String(init.body)
    let json = null
    if (body !== null) {
      try {
        json = JSON.parse(body)
      } catch {
        json = null
      }
    }
    const headers = new Headers(init.headers ?? {})
    let route = null
    let param = null
    for (const [name, routeMethod, pattern] of ROUTES) {
      const match = pattern.exec(path)
      if (match && routeMethod === method) {
        route = name
        param = match[1] ? decodeURIComponent(match[1]) : null
        break
      }
    }
    const inputSignal = typeof input === 'object' && input !== null && !(input instanceof URL) ? input.signal : undefined
    const signal = init.signal ?? inputSignal ?? null
    const call = { route, method, raw, path, body, json, headers, param, signal }
    calls.push(call)
    if (route === null) {
      throw new TypeError(`ruta no prevista: ${method} ${raw}`)
    }
    const queue = queues.get(route)
    const handler = queue && queue.length > 0 ? queue.shift() : defaults[route]
    if (!signal) {
      return handler(call)
    }
    const response = await raceAbort(new Promise((resolve) => resolve(handler(call))), signal)
    return bindSignal(response, signal)
  })

  return api
}
