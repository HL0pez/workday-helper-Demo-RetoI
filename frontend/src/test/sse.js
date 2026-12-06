const encoder = new TextEncoder()

export function encodeUtf8(text) {
  return encoder.encode(text)
}

export function sseEvent(name, data) {
  return `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`
}

export function sseBody(events) {
  return events.map(([name, data]) => sseEvent(name, data)).join('')
}

export function chunkBytes(bytes, size) {
  if (!Number.isInteger(size) || size < 1) {
    throw new Error('el tamano de fragmento debe ser un entero mayor que cero')
  }
  const chunks = []
  for (let start = 0; start < bytes.length; start += size) {
    chunks.push(bytes.slice(start, start + size))
  }
  return chunks
}

export function twoPartSplits(bytes) {
  const splits = []
  for (let cut = 1; cut < bytes.length; cut += 1) {
    splits.push([bytes.slice(0, cut), bytes.slice(cut)])
  }
  return splits
}

export function multibyteSplits(text) {
  const bytes = encodeUtf8(text)
  const splits = []
  let offset = 0
  for (const char of text) {
    const width = encodeUtf8(char).length
    for (let inner = 1; inner < width; inner += 1) {
      splits.push([bytes.slice(0, offset + inner), bytes.slice(offset + inner)])
    }
    offset += width
  }
  if (splits.length === 0) {
    throw new Error('el texto no contiene caracteres multibyte')
  }
  return splits
}

export function streamFromChunks(chunks) {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(typeof chunk === 'string' ? encodeUtf8(chunk) : chunk)
      }
      controller.close()
    },
  })
}
