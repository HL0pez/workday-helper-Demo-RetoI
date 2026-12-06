import { expect } from 'vitest'
import { COPY } from './microcopy.js'
import { sseEvent } from './sse.js'
import { controlledStreamResponse, streamResponse } from './fakeApi.js'
import { closestAlert, getByText, queryAllByExactContent, queryAllByText, settle, textOf, waitFor } from './dom.js'
import {
  assistantMessages,
  conversationGets,
  getComposer,
  messageArticles,
  messagePosts,
  renderReadyApp,
  typeAndSend,
} from './app.js'

export const MESSAGES_ROUTE = 'POST /api/conversations/:id/messages'
export const USER_ID = '00000000-0000-4000-8000-00000000f001'
export const ASSISTANT_ID = '00000000-0000-4000-8000-00000000f002'
export const OTHER_ID = '00000000-0000-4000-8000-00000000f003'
export const QUESTION = 'Pregunta de prueba del stream'
export const ERROR_MESSAGE = 'Mensaje de error de prueba del backend'

export function metaEvent(userId = USER_ID, assistantId = ASSISTANT_ID) {
  return sseEvent('meta', { user_message_id: userId, assistant_message_id: assistantId })
}

export function tokenEvent(text) {
  return sseEvent('token', { text })
}

export function sourcesEvent(list) {
  return sseEvent('sources', list)
}

export function doneEvent(assistantId = ASSISTANT_ID) {
  return sseEvent('done', { assistant_message_id: assistantId })
}

export function errorEvent(message = ERROR_MESSAGE) {
  return sseEvent('error', { message })
}

export function queueControlledStream(api) {
  const stream = controlledStreamResponse()
  api.queue(MESSAGES_ROUTE, () => stream.response)
  return stream
}

export function queueChunks(api, chunks) {
  api.queue(MESSAGES_ROUTE, () => streamResponse(chunks))
}

export async function sendWithControlledStream(api, text = QUESTION) {
  const stream = queueControlledStream(api)
  await typeAndSend(text)
  await waitFor(() => {
    expect(messagePosts(api).length).toBeGreaterThan(0)
  })
  await settle(3)
  return stream
}

export async function startStreaming(api, text = QUESTION) {
  await renderReadyApp()
  return sendWithControlledStream(api, text)
}

export async function push(stream, ...chunks) {
  for (const chunk of chunks) {
    stream.push(chunk)
  }
  await settle(3)
}

export function busyRegion() {
  return document.querySelector('[aria-busy="true"]')
}

export function liveRegion() {
  const regions = [...document.querySelectorAll('[role="status"]')]
  expect(regions).toHaveLength(1)
  return regions[0]
}

export function lastAssistant() {
  const list = assistantMessages()
  expect(list.length).toBeGreaterThan(0)
  return list.at(-1)
}

export function exactTextIn(root, text) {
  return queryAllByExactContent(text, root)
}

export function expectExactText(root, text) {
  const found = exactTextIn(root, text)
  expect(found.length, `texto exacto "${text}"`).toBeGreaterThan(0)
  return found[0]
}

export async function waitForAssistantText(text) {
  return waitFor(() => expectExactText(lastAssistant(), text))
}

export function countExactInMessages(text) {
  return messageArticles().reduce((total, article) => total + exactTextIn(article, text).length, 0)
}

export async function waitForCompletion(api) {
  await waitFor(() => {
    expect(messagePosts(api).length).toBeGreaterThan(0)
    expect(busyRegion()).toBeNull()
    expect(queryAllByText(COPY['status.waiting'])).toHaveLength(0)
    expect(queryAllByText(COPY['status.streaming'])).toHaveLength(0)
    expect(queryAllByText(COPY['feedback.prompt'], lastAssistant())).toHaveLength(1)
  })
}

export function postSignal(api, index = 0) {
  const post = messagePosts(api)[index]
  expect(post, 'POST de mensajes').toBeTruthy()
  return post.signal
}

export async function expectNoFollowUpRequests(api, posts = 1) {
  await settle()
  expect(messagePosts(api)).toHaveLength(posts)
  expect(conversationGets(api)).toHaveLength(0)
}

export function expectAlertInAssistant(key) {
  const article = lastAssistant()
  const message = getByText(COPY[key], article)
  expect(closestAlert(message), `${key} dentro de role="alert"`).not.toBeNull()
  return article
}

export function expectNoFeedbackControls(root = document.body) {
  expect(queryAllByText(COPY['feedback.prompt'], root)).toHaveLength(0)
  expect(queryAllByText(COPY['feedback.positive'], root)).toHaveLength(0)
  expect(queryAllByText(COPY['feedback.negative'], root)).toHaveLength(0)
}

export function liveText() {
  return textOf(liveRegion())
}

export function composerValue() {
  return getComposer().value
}
