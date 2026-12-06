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

export function sseResponse(events) {
  return new Response(streamFromChunks([sseBody(events)]), {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  })
}

export function networkError() {
  return Promise.reject(new TypeError('Failed to fetch'))
}

export function controlledStreamResponse() {
  const encoder = new TextEncoder()
  let controller
  const stream = new ReadableStream({
    start(value) {
      controller = value
    },
  })
  return {
    response: new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }),
    push(text) {
      controller.enqueue(encoder.encode(text))
    },
    close() {
      controller.close()
    },
  }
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
      const conversation = conversations.get(call.param)
      if (!conversation) {
        return jsonResponse({ detail: 'Not Found' }, 404)
      }
      const content = call.json && typeof call.json.content === 'string' ? call.json.content.trim() : ''
      const length = [...content].length
      if (length < 1 || length > 1000) {
        return jsonResponse({ detail: [{ msg: 'invalid' }] }, 422)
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
      return sseResponse([
        ['meta', { user_message_id: user.id, assistant_message_id: assistant.id }],
        ...tokensOf(answer.text).map((text) => ['token', { text }]),
        ['sources', answer.sources],
        ['done', { assistant_message_id: assistant.id }],
      ])
    },
    'PUT /api/messages/:id/feedback': () => jsonResponse({ detail: 'no previsto en la etapa 5' }, 500),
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
    callsTo(route) {
      return calls.filter((call) => call.route === route)
    },
    lastConversationId() {
      return [...conversations.keys()].at(-1)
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
    const call = { route, method, raw, path, body, json, headers, param }
    calls.push(call)
    if (route === null) {
      throw new TypeError(`ruta no prevista: ${method} ${raw}`)
    }
    const queue = queues.get(route)
    const handler = queue && queue.length > 0 ? queue.shift() : defaults[route]
    return handler(call)
  })

  return api
}
