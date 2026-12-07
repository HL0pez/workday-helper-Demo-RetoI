export class ApiError extends Error {
  constructor(status) {
    super(`HTTP ${status}`)
    this.status = status
  }
}

async function request(path, init) {
  const response = await fetch(path, init)
  if (!response.ok) {
    throw new ApiError(response.status)
  }
  return response
}

async function requestJson(path, init) {
  const response = await request(path, init)
  return response.json()
}

export function getCapabilities() {
  return requestJson('/api/capabilities')
}

export function createConversation() {
  return requestJson('/api/conversations', { method: 'POST' })
}

export function getConversation(id) {
  return requestJson(`/api/conversations/${encodeURIComponent(id)}`)
}

export function putFeedback(messageId, { rating, comment }) {
  return requestJson(`/api/messages/${encodeURIComponent(messageId)}/feedback`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rating, comment }),
  })
}

export function sendMessage(id, content, signal) {
  return request(`/api/conversations/${encodeURIComponent(id)}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content }),
    signal,
  })
}
