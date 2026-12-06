import { parseSseStream } from './sse.js'

function isId(value) {
  return typeof value === 'string' && value !== ''
}

function isMeta(data) {
  return data !== null && typeof data === 'object' && isId(data.user_message_id) && isId(data.assistant_message_id)
}

function isToken(data) {
  return data !== null && typeof data === 'object' && typeof data.text === 'string'
}

function isSource(source) {
  return (
    source !== null &&
    typeof source === 'object' &&
    typeof source.title === 'string' &&
    typeof source.excerpt === 'string' &&
    source.url === null &&
    source.is_example === true
  )
}

function isSourceList(data) {
  return Array.isArray(data) && data.every(isSource)
}

function errorMessageOf(data) {
  return data !== null && typeof data === 'object' && typeof data.message === 'string' ? data.message : ''
}

export async function consumeExchange(body, signal, { onMeta, onToken, onSources }) {
  let phase = 'start'
  let assistantId = null
  try {
    for await (const { event, data } of parseSseStream(body)) {
      if (signal.aborted) {
        return { outcome: 'aborted' }
      }
      if (phase === 'start') {
        if (event !== 'meta' || !isMeta(data)) {
          return { outcome: 'failed', afterMeta: false }
        }
        phase = 'meta'
        assistantId = data.assistant_message_id
        onMeta(data)
      } else if (event === 'error') {
        return { outcome: 'error', message: errorMessageOf(data) }
      } else if (event === 'token' && (phase === 'meta' || phase === 'token') && isToken(data)) {
        phase = 'token'
        onToken(data.text)
      } else if (event === 'sources' && phase === 'token' && isSourceList(data)) {
        phase = 'sources'
        onSources(data)
      } else if (event === 'done' && phase === 'sources' && data !== null && data.assistant_message_id === assistantId) {
        return { outcome: 'done' }
      } else {
        return { outcome: 'failed', afterMeta: true }
      }
    }
  } catch {
    return signal.aborted ? { outcome: 'aborted' } : { outcome: 'failed', afterMeta: phase !== 'start' }
  }
  return signal.aborted ? { outcome: 'aborted' } : { outcome: 'failed', afterMeta: phase !== 'start' }
}
