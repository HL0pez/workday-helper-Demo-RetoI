import { expect, it } from 'vitest'
import { describeStage } from '../test/stage.js'
import { SOURCES_TWO } from '../test/fakeApi.js'
import { yieldToEventLoop } from '../test/dom.js'
import {
  chunkBytes,
  encodeUtf8,
  multibyteSplits,
  sseBody,
  sseEvent,
  streamFromChunks,
  twoPartSplits,
} from '../test/sse.js'

const SSE_MODULE = './sse.js'

const META = {
  user_message_id: '00000000-0000-4000-8000-00000000f001',
  assistant_message_id: '00000000-0000-4000-8000-00000000f002',
}

const EVENTS = [
  ['meta', META],
  ['token', { text: '¿Cómo pedís días? ' }],
  ['token', { text: 'Año, ñandú, á y 😀\nsegunda línea ' }],
  ['token', { text: 'data: event: texto con dos puntos: sí' }],
  ['sources', SOURCES_TWO],
  ['done', { assistant_message_id: META.assistant_message_id }],
]

const BODY = sseBody(EVENTS)
const BYTES = encodeUtf8(BODY)
const EXPECTED = EVENTS.map(([event, data]) => ({ event, data }))
const META_ONLY = [{ event: 'meta', data: META }]

async function loadSse() {
  return import(SSE_MODULE)
}

async function collect(stream) {
  const { parseSseStream } = await loadSse()
  const events = []
  for await (const item of parseSseStream(stream)) {
    events.push(item)
  }
  return events
}

async function collectUntilError(stream) {
  const { parseSseStream } = await loadSse()
  const events = []
  try {
    for await (const item of parseSseStream(stream)) {
      events.push(item)
    }
  } catch (error) {
    return { events, error }
  }
  return { events, error: null }
}

function irregularChunks(bytes, sizes) {
  const chunks = []
  let offset = 0
  let index = 0
  while (offset < bytes.length) {
    const size = sizes[index % sizes.length]
    chunks.push(bytes.slice(offset, offset + size))
    offset += size
    index += 1
  }
  return chunks
}

function controlledStream() {
  let controller
  const stream = new ReadableStream({
    start(value) {
      controller = value
    },
  })
  return {
    stream,
    push(text) {
      controller.enqueue(encodeUtf8(text))
    },
    close() {
      controller.close()
    },
  }
}

async function nextWithin(iterator, rounds = 50) {
  let settled = false
  const result = iterator.next().then((value) => {
    settled = true
    return value
  })
  for (let i = 0; i < rounds && !settled; i += 1) {
    await yieldToEventLoop()
  }
  expect(settled, 'el parser emite el evento sin esperar el fin del stream').toBe(true)
  return result
}

describeStage(6, 'AC-6.1 parseSseStream: interpretación de eventos', () => {
  it('AC-6.1 un cuerpo completo en un solo chunk emite { event, data } en orden con data parseado', async () => {
    expect(await collect(streamFromChunks([BYTES]))).toEqual(EXPECTED)
  })

  it('AC-6.1 un stream vacío no emite eventos', async () => {
    expect(await collect(streamFromChunks([]))).toEqual([])
  })

  it('AC-6.1 todos los cortes en dos partes del cuerpo completo emiten los mismos eventos', async () => {
    const splits = twoPartSplits(BYTES)
    expect(splits.length).toBe(BYTES.length - 1)
    for (const [index, [head, tail]] of splits.entries()) {
      expect(await collect(streamFromChunks([head, tail])), `corte en el byte ${index + 1}`).toEqual(EXPECTED)
    }
  })

  it('AC-6.1 chunks de 1 byte emiten los mismos eventos', async () => {
    expect(await collect(streamFromChunks(chunkBytes(BYTES, 1)))).toEqual(EXPECTED)
  })

  it.each([2, 3, 4, 5, 7, 10, 16, 64, 1024])('AC-6.1 chunks de %i bytes emiten los mismos eventos', async (size) => {
    expect(await collect(streamFromChunks(chunkBytes(BYTES, size)))).toEqual(EXPECTED)
  })

  it.each([
    [[1, 5, 2, 13, 3, 8, 21]],
    [[7, 1, 1, 30, 2]],
    [[100, 1, 4, 1, 50]],
  ])('AC-6.1 chunks de tamaños variados %j emiten los mismos eventos', async (sizes) => {
    expect(await collect(streamFromChunks(irregularChunks(BYTES, sizes)))).toEqual(EXPECTED)
  })

  it('AC-6.1 varios eventos en un mismo chunk y un evento repartido en varios chunks', async () => {
    const parts = EVENTS.map(([name, data]) => sseEvent(name, data))
    const chunks = [
      parts[0] + parts[1] + parts[2].slice(0, 9),
      parts[2].slice(9, 20),
      parts[2].slice(20) + parts[3] + parts[4].slice(0, 1),
      parts[4].slice(1) + parts[5],
    ]
    expect(chunks.join('')).toBe(BODY)
    expect(await collect(streamFromChunks(chunks))).toEqual(EXPECTED)
  })

  it('AC-6.1 el separador \\n\\n repartido entre dos chunks', async () => {
    const parts = EVENTS.map(([name, data]) => sseEvent(name, data))
    const chunks = []
    for (const part of parts) {
      chunks.push(part.slice(0, -1), part.slice(-1))
    }
    expect(await collect(streamFromChunks(chunks))).toEqual(EXPECTED)
  })

  it('AC-6.1 todos los cortes dentro de caracteres multibyte del cuerpo completo', async () => {
    const splits = multibyteSplits(BODY)
    expect(splits.length).toBeGreaterThan(10)
    for (const [head, tail] of splits) {
      expect(await collect(streamFromChunks([head, tail])), `corte en el byte ${head.length}`).toEqual(EXPECTED)
    }
  })

  it.each([
    ['á', 1],
    ['ñ', 1],
    ['¿', 1],
    ['😀', 3],
  ])('AC-6.1 el carácter %s dividido entre chunks se decodifica completo', async (char, expectedSplits) => {
    const text = `antes ${char} despues`
    const body = sseBody([['token', { text }]])
    const splits = multibyteSplits(body).filter(([head]) => {
      const before = encodeUtf8(body.slice(0, body.indexOf(char))).length
      return head.length > before && head.length < before + encodeUtf8(char).length
    })
    expect(splits).toHaveLength(expectedSplits)
    for (const [head, tail] of splits) {
      expect(await collect(streamFromChunks([head, tail]))).toEqual([{ event: 'token', data: { text } }])
    }
  })

  it('AC-6.1 el emoji de 4 bytes en cuatro chunks de 1 byte', async () => {
    const body = sseBody([['token', { text: '😀' }]])
    const bytes = encodeUtf8(body)
    const start = encodeUtf8(body.slice(0, body.indexOf('😀'))).length
    const chunks = [bytes.slice(0, start + 1), bytes.slice(start + 1, start + 2), bytes.slice(start + 2, start + 3), bytes.slice(start + 3)]
    expect(await collect(streamFromChunks(chunks))).toEqual([{ event: 'token', data: { text: '😀' } }])
  })

  it('AC-6.1 emite cada evento apenas llega, sin esperar el fin del stream', async () => {
    const { parseSseStream } = await loadSse()
    const source = controlledStream()
    const iterator = parseSseStream(source.stream)[Symbol.asyncIterator]()
    source.push(sseEvent('meta', META))
    expect((await nextWithin(iterator)).value).toEqual(META_ONLY[0])
    source.push(sseEvent('token', { text: 'Ho' }).slice(0, 12))
    source.push(sseEvent('token', { text: 'Ho' }).slice(12))
    expect((await nextWithin(iterator)).value).toEqual({ event: 'token', data: { text: 'Ho' } })
    source.close()
    expect((await nextWithin(iterator)).done).toBe(true)
  })

  it.each([
    ['sin el separador final', sseEvent('token', { text: 'x' }).slice(0, -2)],
    ['con un solo salto final', sseEvent('token', { text: 'x' }).slice(0, -1)],
    ['cortado dentro del JSON', 'event: token\ndata: {"te'],
    ['con solo la línea event', 'event: token\n'],
    ['cortado dentro de un carácter multibyte', encodeUtf8(sseEvent('token', { text: 'ñ' })).slice(0, sseEvent('token', { text: 'ñ' }).indexOf('ñ') + 1)],
  ])('AC-6.1 un evento incompleto al final del stream (%s) no se emite', async (_, tail) => {
    const head = encodeUtf8(sseEvent('meta', META))
    const tailBytes = typeof tail === 'string' ? encodeUtf8(tail) : tail
    const { events } = await collectUntilError(streamFromChunks([head, tailBytes]))
    expect(events).toEqual(META_ONLY)
  })

  it('AC-6.1 SseFormatError es una subclase de Error', async () => {
    const { SseFormatError } = await loadSse()
    expect(typeof SseFormatError).toBe('function')
    expect(new SseFormatError('formato inválido')).toBeInstanceOf(Error)
  })

  it.each([
    ['falta la línea event:', 'data: {"text":"x"}\n\n'],
    ['falta la línea data:', 'event: token\n\n'],
    ['el JSON es inválido', 'event: token\ndata: {texto}\n\n'],
    ['data está vacío', 'event: token\ndata: \n\n'],
    ['el evento es desconocido', 'event: ping\ndata: {}\n\n'],
  ])('AC-6.1 lanza SseFormatError cuando %s', async (_, block) => {
    const { SseFormatError } = await loadSse()
    const body = sseEvent('meta', META) + block + sseEvent('token', { text: 'después' })
    const { events, error } = await collectUntilError(streamFromChunks([body]))
    expect(error).toBeInstanceOf(SseFormatError)
    expect(events).toEqual(META_ONLY)
  })

  it('AC-6.1 un bloque mal formado repartido en chunks de 1 byte también lanza SseFormatError', async () => {
    const { SseFormatError } = await loadSse()
    const body = sseEvent('meta', META) + 'event: ping\ndata: {}\n\n'
    const { events, error } = await collectUntilError(streamFromChunks(chunkBytes(encodeUtf8(body), 1)))
    expect(error).toBeInstanceOf(SseFormatError)
    expect(events).toEqual(META_ONLY)
  })

  it('AC-6.1 si el reader falla, el error se propaga después de los eventos ya emitidos', async () => {
    let sent = false
    const stream = new ReadableStream({
      pull(controller) {
        if (!sent) {
          sent = true
          controller.enqueue(encodeUtf8(sseEvent('meta', META)))
        } else {
          controller.error(new TypeError('corte de prueba'))
        }
      },
    })
    const { events, error } = await collectUntilError(stream)
    expect(events).toEqual(META_ONLY)
    expect(error).toBeInstanceOf(TypeError)
  })
})

function trackedStream(chunks) {
  const state = { cancelled: false }
  const queue = [...chunks]
  const stream = new ReadableStream({
    pull(controller) {
      if (queue.length > 0) {
        controller.enqueue(encodeUtf8(queue.shift()))
      }
    },
    cancel() {
      state.cancelled = true
    },
  })
  return { stream, state }
}

describeStage(6, 'AC-6.12 parseSseStream libera el reader', () => {
  it('AC-6.12 al terminar el stream libera el lock sin cancelarlo', async () => {
    const stream = streamFromChunks([BYTES])
    expect(await collect(stream)).toEqual(EXPECTED)
    expect(stream.locked).toBe(false)
  })

  it('AC-6.12 si el consumidor deja de leer, cancela el stream y libera el lock', async () => {
    const { parseSseStream } = await loadSse()
    const { stream, state } = trackedStream([sseEvent('meta', META), sseEvent('token', { text: 'x' })])
    for await (const item of parseSseStream(stream)) {
      expect(item).toEqual(META_ONLY[0])
      break
    }
    expect(state.cancelled).toBe(true)
    expect(stream.locked).toBe(false)
  })

  it('AC-6.12 al lanzar SseFormatError cancela el stream y libera el lock', async () => {
    const { SseFormatError } = await loadSse()
    const { stream, state } = trackedStream([sseEvent('meta', META) + 'event: ping\ndata: {}\n\n', sseEvent('token', { text: 'x' })])
    const { events, error } = await collectUntilError(stream)
    expect(error).toBeInstanceOf(SseFormatError)
    expect(events).toEqual(META_ONLY)
    expect(state.cancelled).toBe(true)
    expect(stream.locked).toBe(false)
  })

  it('AC-6.12 si el reader falla, libera el lock', async () => {
    const stream = new ReadableStream({
      pull(controller) {
        controller.error(new TypeError('corte de prueba'))
      },
    })
    const { error } = await collectUntilError(stream)
    expect(error).toBeInstanceOf(TypeError)
    expect(stream.locked).toBe(false)
  })
})
