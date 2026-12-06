const EVENT_NAMES = new Set(['meta', 'token', 'sources', 'done', 'error'])

export class SseFormatError extends Error {
  constructor(message) {
    super(message)
    this.name = 'SseFormatError'
  }
}

function parseBlock(block) {
  let event = null
  const data = []
  for (const line of block.split('\n')) {
    if (line === '' || line.startsWith(':')) {
      continue
    }
    const colon = line.indexOf(':')
    const field = colon === -1 ? line : line.slice(0, colon)
    let value = colon === -1 ? '' : line.slice(colon + 1)
    if (value.startsWith(' ')) {
      value = value.slice(1)
    }
    if (field === 'event') {
      event = value
    } else if (field === 'data') {
      data.push(value)
    }
  }
  if (event === null) {
    throw new SseFormatError('SSE block without event')
  }
  if (!EVENT_NAMES.has(event)) {
    throw new SseFormatError(`unknown SSE event: ${event}`)
  }
  if (data.length === 0) {
    throw new SseFormatError(`SSE event without data: ${event}`)
  }
  try {
    return { event, data: JSON.parse(data.join('\n')) }
  } catch {
    throw new SseFormatError(`invalid JSON in SSE event: ${event}`)
  }
}

export async function* parseSseStream(stream) {
  const reader = stream.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  let finished = false
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) {
        finished = true
        decoder.decode()
        return
      }
      buffer = (buffer + decoder.decode(value, { stream: true })).replace(/\r\n/g, '\n')
      let index = buffer.indexOf('\n\n')
      while (index !== -1) {
        const block = buffer.slice(0, index)
        buffer = buffer.slice(index + 2)
        if (block !== '') {
          yield parseBlock(block)
        }
        index = buffer.indexOf('\n\n')
      }
    }
  } finally {
    if (!finished) {
      await reader.cancel().catch(() => {})
    }
    reader.releaseLock()
  }
}
