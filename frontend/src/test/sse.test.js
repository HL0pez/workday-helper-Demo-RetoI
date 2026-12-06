import { describe, expect, it } from 'vitest'
import {
  chunkBytes,
  encodeUtf8,
  multibyteSplits,
  sseBody,
  sseEvent,
  streamFromChunks,
  twoPartSplits,
} from './sse.js'

const SAMPLE = 'Año ñ € 𝄞'

async function readAll(stream) {
  const reader = stream.getReader()
  const parts = []
  for (;;) {
    const { done, value } = await reader.read()
    if (done) {
      break
    }
    parts.push(value)
  }
  return parts
}

function concat(parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const result = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    result.set(part, offset)
    offset += part.length
  }
  return result
}

function decodeStrict(bytes) {
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
}

describe('AC-1.8 utilidades SSE del frontend', () => {
  it('AC-1.8 sseEvent arma un evento con el formato del contrato', () => {
    expect(sseEvent('token', { text: 'Año' })).toBe('event: token\ndata: {"text":"Año"}\n\n')
  })

  it('AC-1.8 sseEvent no escapa caracteres no ASCII', () => {
    expect(sseEvent('token', { text: 'ñandú' })).not.toContain('\\u')
  })

  it('AC-1.8 sseBody concatena eventos en orden', () => {
    const body = sseBody([
      ['token', { text: 'a' }],
      ['sources', []],
    ])
    expect(body).toBe('event: token\ndata: {"text":"a"}\n\nevent: sources\ndata: []\n\n')
  })

  it('AC-1.8 encodeUtf8 produce los bytes UTF-8', () => {
    expect(Array.from(encodeUtf8('ñ€'))).toEqual([0xc3, 0xb1, 0xe2, 0x82, 0xac])
  })

  it.each([1, 2, 3, 7, 100])('AC-1.8 chunkBytes de tamano %i reconstruye el original', (size) => {
    const bytes = encodeUtf8(SAMPLE)
    const chunks = chunkBytes(bytes, size)
    expect(chunks.every((chunk) => chunk.length > 0 && chunk.length <= size)).toBe(true)
    expect(decodeStrict(concat(chunks))).toBe(SAMPLE)
  })

  it.each([0, -1, 1.5])('AC-1.8 chunkBytes rechaza el tamano %s', (size) => {
    expect(() => chunkBytes(encodeUtf8(SAMPLE), size)).toThrow()
  })

  it('AC-1.8 twoPartSplits cubre todos los cortes', () => {
    const splits = twoPartSplits(encodeUtf8('abcd'))
    expect(splits.map(([head, tail]) => [Array.from(head), Array.from(tail)])).toEqual([
      [[97], [98, 99, 100]],
      [[97, 98], [99, 100]],
      [[97, 98, 99], [100]],
    ])
  })

  it('AC-1.8 multibyteSplits corta dentro de cada caracter multibyte', () => {
    const splits = multibyteSplits(SAMPLE)
    expect(splits).toHaveLength(1 + 1 + 2 + 3)
    for (const [head, tail] of splits) {
      expect(() => decodeStrict(head)).toThrow()
      expect(decodeStrict(concat([head, tail]))).toBe(SAMPLE)
    }
  })

  it('AC-1.8 multibyteSplits exige texto con caracteres multibyte', () => {
    expect(() => multibyteSplits('solo ascii')).toThrow()
  })

  it('AC-1.8 streamFromChunks entrega los chunks en orden y cierra', async () => {
    const chunks = chunkBytes(encodeUtf8(SAMPLE), 2)
    const parts = await readAll(streamFromChunks(chunks))
    expect(parts.map((part) => Array.from(part))).toEqual(chunks.map((chunk) => Array.from(chunk)))
  })

  it('AC-1.8 streamFromChunks acepta texto y lo codifica en UTF-8', async () => {
    const parts = await readAll(streamFromChunks(['event: ', 'token']))
    expect(decodeStrict(concat(parts))).toBe('event: token')
  })

  it('AC-1.8 un stream cortado dentro de un caracter se decodifica completo en modo stream', async () => {
    const body = sseBody([['token', { text: 'Pedí días €' }]])
    for (const [head, tail] of multibyteSplits(body)) {
      const decoder = new TextDecoder('utf-8', { fatal: true })
      const parts = await readAll(streamFromChunks([head, tail]))
      const text = parts.map((part) => decoder.decode(part, { stream: true })).join('') + decoder.decode()
      expect(text).toBe(body)
    }
  })
})
